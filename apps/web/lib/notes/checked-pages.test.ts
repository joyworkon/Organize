import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectNoteRows, readNoteTree } from "./checked-pages";
import { createMockClient } from "@/lib/supabase/mock-client";
import { mockDb, MOCK_USER } from "@/lib/supabase/mock-data";
import { exportNotebookMarkdown } from "@/lib/export/notebook-markdown";
import { loadNoteGroups } from "./groups";
import { matchesSelectedTags, readNoteSummaries, readBodyHits, readMatchSnippets } from "./list-data";

const ids = Array.from({ length: 1001 }, (_, index) => String(index + 1).padStart(4, "0"));
const uid = MOCK_USER.id;
const stamp = "2026-01-01T01:00:00Z";

describe("分页核对", () => {
  it("侧栏和正文共用同一次刷新，切账号和下一次保存不复用旧结果", async () => {
    const client = createMockClient();
    const requests = vi.spyOn(client, "from");
    const event = new Event("organize:notes-changed");
    const first = readNoteTree(client, uid, event);
    const same = readNoteTree(client, uid, event);
    const next = readNoteTree(client, uid, new Event("organize:notes-changed"));
    const other = readNoteTree(client, "other", event);
    expect(requests).toHaveBeenCalledTimes(3);
    expect((await first).data).toEqual((await same).data);
    expect((await other).data).toEqual([]);
    expect((await next).error).toBeNull();
    await readNoteTree(client, uid);
    expect(requests).toHaveBeenCalledTimes(4);
  });

  it("实际返回上限低于请求页长时仍取齐，空库停止", async () => {
    const range = vi.fn(async (from: number) => ({
      data: ids.slice(from, from + 75).map((id) => ({ id })), count: ids.length, error: null,
    }));
    const rows = await collectNoteRows<{ id: string }>({ range }, "id");
    expect(rows.map((row) => row.id)).toEqual(ids);
    expect(range).toHaveBeenCalledTimes(14);
    const empty = { range: async () => ({ data: [], count: 0, error: null }) };
    expect(await collectNoteRows<{ id: string }>(empty, "id")).toEqual([]);
  });

  it.each([
    ["第二页断网", { data: null, count: null, error: { message: "断网" } }],
    ["前后总数变化", { data: [{ id: "b" }], count: 3, error: null }],
    ["提前空页", { data: [], count: 2, error: null }],
    ["重复前页 ID", { data: [{ id: "a" }], count: 2, error: null }],
    ["没有计数", { data: [{ id: "b" }], count: null, error: null }],
  ] as const)("%s 时中止，不能生成部分 Markdown", async (_, bad) => {
    const query = {
      select() { return this; }, eq() { return this; }, is() { return this; }, order() { return this; },
      range: vi.fn().mockResolvedValueOnce({ data: [{ id: "a" }], count: 2, error: null }).mockResolvedValueOnce(bad),
    };
    const client = { from: () => query } as unknown as SupabaseClient;
    await expect(exportNotebookMarkdown(client, uid)).rejects.toThrow();
    expect(query.range).toHaveBeenCalledTimes(2);
  });

  it("加载标签断网时不把已有结果当成无标签，仅对缺少 102 摘要列的旧库退回全文", async () => {
    const read = vi.fn();
    function builder(range: ReturnType<typeof vi.fn>) {
      return {
        select() { return this; }, eq() { return this; }, is() { return this; }, order() { return this; }, range,
      };
    }
    const row = { id: "1", user_id: uid, content: { type: "doc", content: [] } };
    const notes = { data: [row], count: 1, error: null };
    const links = vi.fn().mockResolvedValue({ data: [], count: 0, error: null });
    const db = { from: (table: string) => builder(table === "notes" ? read : links) } as unknown as SupabaseClient;
    const run = () => readNoteSummaries(db, uid, "updated_at", false);
    read.mockResolvedValue(notes);
    links.mockResolvedValueOnce({ data: [], count: 0, error: { message: "读取标签断网" } });
    await expect(run()).rejects.toThrow("读取标签断网");
    read.mockResolvedValueOnce({ error: { message: "note_list_excerpt", code: "42501" } });
    await expect(run()).rejects.toThrow("note_list_excerpt");
    expect(read).toHaveBeenCalledTimes(2);
    read.mockResolvedValueOnce({ error: { message: "column note_list_excerpt does not exist", code: "42703" } });
    const result = await run();
    expect(read).toHaveBeenCalledTimes(4);
    expect(result).toEqual([{ ...row, tags: [] }]);
    expect(result.filter((n) => matchesSelectedTags(n, new Set(["unknown"])))).toEqual([]);
    expect(result.filter((n) => matchesSelectedTags(n, new Set()))).toHaveLength(1);
  });

  it("同一时间戳 1001 篇笔记的文本、分组、树、标签与正文定位一致", async () => {
    const client = createMockClient();
    const keys = ["notes", "note_groups", "note_group_members", "tags", "note_tags"];
    const prev = Object.fromEntries(keys.map((key) => [key, mockDb[key]]));
    try {
      const rows = ids.map((id) => ({
        id, user_id: uid, title: "条目" + id, is_pinned: false,
        content: { type: "doc", content: [
          { type: "paragraph", attrs: { id: "p" + id }, content: [{ type: "text", text: "正文" + id }] },
        ] }, created_at: stamp, updated_at: stamp,
      }));
      mockDb.notes = [...rows].reverse().concat([
        { ...rows[0], id: "deleted", title: "已删除", deleted_at: stamp },
        { ...rows[1], id: "other", title: "他人的", user_id: "other" },
      ] as typeof rows);
      mockDb.note_groups = [{ id: "g", user_id: uid, name: "工作" }];
      mockDb.note_group_members = ids.map((note_id) => ({ note_id, group_id: "g", user_id: uid }));
      mockDb.tags = [{ id: "t", user_id: uid, name: "样本" }, { id: "u", user_id: uid, name: "另一个" }];
      mockDb.note_tags = ids.map((note_id) => ({ note_id, tag_id: "t" }));
      mockDb.note_tags.push({ note_id: "1001", tag_id: "u" });
      const file = await exportNotebookMarkdown(client, uid);
      expect(file.count).toBe(1001);
      expect(Array.from(file.markdown.matchAll(/条目(\d{4})/g), (match) => match[1])).toEqual(ids);
      expect(file.markdown).not.toMatch(/已删除|他人的/);
      expect((await loadNoteGroups(client, uid)).membership.size).toBe(1001);
      expect((await readNoteTree(client, uid)).data?.map((n) => n.id)).toEqual([...ids].reverse());
      const notes = await readNoteSummaries(client, uid, "updated_at", false);
      expect(notes.map((n) => n.id)).toEqual([...ids].reverse());
      expect(notes.filter((n) => matchesSelectedTags(n, new Set(["t"])))).toHaveLength(1001);
      expect(notes.filter((n) => matchesSelectedTags(n, new Set(["u", "unknown"])))).toHaveLength(1);
      const signal = new AbortController().signal;
      const hits = await readBodyHits(client, notes, "样本 正文1001", signal);
      expect(hits.size).toBe(1);
      const snippets = await readMatchSnippets(client, [notes[0]], "样本 正文1001", signal);
      expect(snippets.get("1001")?.blockId).toBe("p1001");
    } finally {
      Object.assign(mockDb, prev);
    }
  });
});
