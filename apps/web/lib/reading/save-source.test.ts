import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveReadingSource } from "./save-source";

const original = { url: "https://example.org", title: "我的标题", content: "旧正文", excerpt: "摘要", cover_image: null };
const patch = { content: "新正文", excerpt: "新摘要" };
const row = { ...original, updated_at: "2026-12-01T01:02:03.456789Z" };

function setup() {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
  };
  const client = { from: () => query } as unknown as SupabaseClient;
  const run = (isActive?: () => boolean) =>
    saveReadingSource(client, { id: "article", userId: "reader", original, patch, isActive });
  return { query, run };
}

it.each(["url", "title", "content", "excerpt", "cover_image"])("版本冲突后 %s 已被修改则不覆盖", async (key) => {
  const { query, run } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { ...row, [key]: "已修改", updated_at: "later" } });
  expect(await run()).toBe("changed");
  expect(query.update).toHaveBeenCalledTimes(1);
  expect(query.update).toHaveBeenCalledWith(patch);
  expect(query.eq).toHaveBeenCalledWith("updated_at", row.updated_at);
  expect(query.eq).toHaveBeenCalledWith("user_id", "reader");
  expect(query.eq).toHaveBeenCalledWith("id", "article");
  expect(query.is).toHaveBeenCalledWith("deleted_at", null);
});

it("连续三次竞争后停止，始终使用刚核对过的版本", async () => {
  const { query, run } = setup();
  for (let n = 1; n <= 3; n++) {
    query.maybeSingle.mockResolvedValueOnce({ data: { ...row, updated_at: "v" + n } }).mockResolvedValueOnce({ data: null });
  }
  expect(await run()).toBe("changed");
  expect(query.update).toHaveBeenCalledTimes(3);
  expect(query.eq.mock.calls.filter(([field]) => field === "updated_at").map(([, value]) => value)).toEqual(["v1", "v2", "v3"]);
});

it("切换文章后不再提交，读取失败也不发送写入", async () => {
  const { query, run } = setup();
  let active = true;
  query.maybeSingle.mockImplementationOnce(async () => { active = false; return { data: row }; });
  expect(await run(() => active)).toBe("inactive");
  query.maybeSingle.mockResolvedValueOnce({ error: { message: "offline" } });
  expect(await run()).toBe("read-error");
  expect(query.update).not.toHaveBeenCalled();
});

it("写入结果未知时不自动重复提交，兼容本机空版本", async () => {
  const { query, run } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: { ...row, updated_at: null } })
    .mockResolvedValueOnce({ error: { message: "timeout" } });
  expect(await run()).toBe("write-unconfirmed");
  expect(query.is).toHaveBeenCalledWith("updated_at", null);
  expect(query.update).toHaveBeenCalledTimes(1);
});
