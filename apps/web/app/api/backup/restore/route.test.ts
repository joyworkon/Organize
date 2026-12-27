import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BACKUP_TABLES, createBackupV2, type BackupData } from "@/lib/backup/schema";
import { historyFile, historicalVersions } from "@/lib/backup/history-fixture";
import { POST } from "./route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    rpc,
  }),
}));

const backup = createBackupV2(
  Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupData
);
function post(body: unknown = backup) {
  return POST(new NextRequest("http://localhost/api/backup/restore", {
    method: "POST", body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it("上传期间切换账户则拒绝对新账户写入", async () => {
  const res = await post({ targetUserId: "other", backup });
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ code: "ACCOUNT_CHANGED", notWritten: true });
  expect(rpc).not.toHaveBeenCalled();
});

it("锁内复查非空时明确允许清理本轮上传", async () => {
  rpc.mockResolvedValue({ data: { status: "not_empty" } });
  const res = await post();
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ code: "ACCOUNT_NOT_EMPTY", notWritten: true });
});

it("只有确认回滚的数据库异常允许清理，网络错误不得删除附件", async () => {
  rpc.mockResolvedValueOnce({ error: { code: "23503" }, status: 409 });
  const rejected = await post();
  expect(rejected.status).toBe(422);
  expect((await rejected.json()).notWritten).toBe(true);
  rpc.mockResolvedValueOnce({ error: { code: "", message: "fetch failed" }, status: 0 });
  const unknown = await post();
  expect(unknown.status).toBe(502);
  expect((await unknown.json()).notWritten).toBeUndefined();
});

it.each(["08007", "40003"])("数据库报告结果不明 %s 时保留附件", async (code) => {
  rpc.mockResolvedValue({ error: { code }, status: 500 });
  const res = await post();
  expect(res.status).toBe(502);
  expect((await res.json()).notWritten).toBeUndefined();
});

it("旧 JSON 请求继续走正式恢复 RPC", async () => {
  rpc.mockResolvedValue({ data: { status: "restored", counts: { notes: 1 } } });
  const res = await post();
  expect(await res.json()).toEqual({ success: true, counts: { notes: 1 } });
  expect(rpc).toHaveBeenCalledWith("restore_backup_v2_full", expect.any(Object));
});

it.each(historicalVersions)("v$version 丢失原有表或损坏关系先拒绝，无数据库写入", async (shape) => {
  const incomplete = historyFile(shape, true);
  delete incomplete.manifest.counts.note_tags;
  const dangling = historyFile(shape, true);
  dangling.data.tags = [];
  dangling.manifest.counts.tags = 0;
  const lost = historyFile(shape, true);
  delete lost.data.notes;
  for (const body of [incomplete, { backup: dangling }, lost]) {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_BACKUP", notWritten: true });
    expect(rpc).not.toHaveBeenCalled();
  }
});
