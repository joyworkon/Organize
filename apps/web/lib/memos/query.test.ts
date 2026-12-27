import { describe, expect, it, vi } from "vitest";
import type { Memo } from "@organize/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { memoDisplay } from "./display";
import { compareMemos, memoListUrl, memoPageCollector, parseMemoQuery, type MemoQuery } from "./query";
import { readMemoPage } from "./read-page";

const stamp = "2026-09-01T00:00:00.987654+08:00";
function row(i: number): Memo {
  return {
    id: `10300000-0000-4000-8000-${String(i).padStart(12, "0")}`, content: "正文", tags: ["书"],
    user_id: "u", created_at: stamp, updated_at: stamp,
  };
}
const options: MemoQuery = { q: "", tag: null, before: null, beforeId: null, limit: 500, includeTags: true };
const url = (raw: string) => new URL(raw, "https://example.invalid").searchParams;

describe("速记页的云端与离线范围", () => {
  it("保留游标微秒与时区，旧版仅传时间也可读；无效参数不退回第一页", () => {
    const query = parseMemoQuery(url(memoListUrl({ q: "  阅读　Ab ", tag: "a&b" }, row(2))));
    expect(query).toEqual({ q: "阅读 ab", tag: "a&b", before: stamp, beforeId: row(2).id, limit: 50, includeTags: false });
    expect(parseMemoQuery(new URLSearchParams({ before: stamp }))?.beforeId).toBeNull();
    for (const bad of ["before=invalid", "before_id=bad", "before_id=" + row(1).id, "before=2026-01-01T00:00:00Z&before_id=%22"]) {
      expect(parseMemoQuery(new URLSearchParams(bad))).toBeNull();
    }
    expect(compareMemos(row(1), { ...row(1), created_at: "2026-08-31T16:00:00.987654Z" })).toBe(0);
    expect(compareMemos(row(1), { ...row(2), created_at: stamp.replace("654", "653") })).toBeLessThan(0);
  });

  it("同一时刻的第 501 条能按关键词、标签和续页找到，过滤已删项", () => {
    const data = Array.from({ length: 501 }, (_, index) => row(index + 1)).sort(compareMemos);
    data[500] = { ...row(1), content: "阅读 100%_A", tags: ["专题", "专题"] };
    data.unshift({ ...row(502), tags: ["专题"], deleted_at: stamp });
    const first = memoPageCollector(options);
    first.accept(data);
    const { items, total, hasMore, tags } = first.result();
    expect([items.length, total, hasMore]).toEqual([500, 501, true]);
    expect(tags).toContainEqual({ tag: "专题", count: 1 });
    const cursor = items.at(-1)!;
    const next = memoPageCollector({ ...options, before: cursor.created_at, beforeId: cursor.id, includeTags: false });
    next.accept(data);
    expect(next.result()).toMatchObject({ items: [data[501]], total, hasMore: false, tags: null });
    for (const filter of [{ q: "阅读 %_a 专题" }, { tag: "专题" }, { tag: "专题", q: "阅读" }]) {
      const scoped = memoPageCollector({ ...options, ...filter });
      scoped.accept(data);
      expect(scoped.result()).toMatchObject({ total: 1, items: [data[501]] });
    }
  });

  it("云端确认过的 ID 只显示一次，待同步的其他条目使用相同的查询与标签", () => {
    const queued = (i: number, content: string) => ({ op_id: String(i), created_at: i, memo: { id: row(i).id, content } });
    const local = queued(2, "第一条 #专题");
    const queue = [queued(1, "第一条 #专题"), local, local, queued(3, "第一条 #其他"), queued(4, "第二条 #专题")];
    const result = memoDisplay([row(1)], queue, { tag: "专题", q: "第一条" }, [{ tag: "专题", count: 1 }]);
    expect(result.pending).toEqual([local]);
    expect(result.tags).toEqual([{ tag: "专题", count: 1 }, { tag: "其他", count: 0 }]);
    expect(memoDisplay([], queue, { q: "不存在", tag: "未知" }, null).tags).toEqual([{ tag: "未知", count: 0 }]);
  });

  it("旧库工作台只读取最近三条正文，保留全库计数和原有顺序", async () => {
    const source = Array.from({ length: 1207 }, (_, index) => row(1207 - index));
    const rows = source.slice(0, 3);
    const range = vi.fn().mockImplementation(async (from: number, to: number) => ({
      data: source.slice(from, to + 1), count: source.length, error: null,
    }));
    const db = {
      rpc: vi.fn().mockResolvedValue({ error: { code: "PGRST202" } }),
      from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range,
    };
    const read = () => readMemoPage(db as unknown as SupabaseClient, "u", { ...options, limit: 3, includeTags: false });
    expect(await read()).toEqual({ items: rows, total: 1207, hasMore: true, tags: null });
    expect(range).toHaveBeenCalledTimes(1);
    expect(range).toHaveBeenCalledWith(0, 2);
    expect(db.eq).toHaveBeenCalledWith("user_id", "u");
    expect(db.order).toHaveBeenNthCalledWith(2, "id", { ascending: false });
    range.mockResolvedValueOnce({ data: [], count: 0, error: null });
    expect(await read()).toEqual({ items: [], total: 0, hasMore: false, tags: null });
    range.mockResolvedValueOnce({ data: null, count: null, error: { code: "42501" } });
    await expect(read()).rejects.toMatchObject({ code: "42501" });
  });

  it("迁移前逐批核对 ID 和总数，不能将读取中断当作全库结果", async () => {
    const rows = [row(3), row(2), row(1)];
    const range = vi.fn(async (from: number) => ({ data: rows.slice(from, from + 1), count: 3, error: null }));
    const legacy = {
      rpc: vi.fn().mockResolvedValue({ error: { code: "PGRST202" } }),
      from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range,
    };
    const db = legacy as unknown as SupabaseClient;
    expect(await readMemoPage(db, "u", { ...options, limit: 2 })).toMatchObject({ items: rows.slice(0, 2), total: 3, hasMore: true });
    expect(range).toHaveBeenCalledTimes(3);
    expect(legacy.eq).toHaveBeenCalledWith("user_id", "u");
    range.mockResolvedValueOnce({ data: [], count: 3, error: null });
    await expect(readMemoPage(db, "u", options)).rejects.toThrow();
    legacy.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    await expect(readMemoPage(db, "u", options)).rejects.toMatchObject({ code: "42501" });
    expect(legacy.from).toHaveBeenCalledTimes(2);
  });
});
