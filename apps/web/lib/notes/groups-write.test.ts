import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createMockClient } from "@/lib/supabase/mock-client";
import { mockDb, MOCK_USER } from "@/lib/supabase/mock-data";
import { createNoteGroup, deleteNoteGroup, loadNoteGroups, moveNotesToGroup, normalizeGroupName } from "./groups";

describe("分组原子写入", () => {
  it("目标组断网，只有一条去重的 upsert，不先删除归属", async () => {
    const upsert = vi.fn().mockRejectedValue(new Error("网络断开"));
    const remove = vi.fn();
    const from = vi.fn().mockReturnValue({ upsert, delete: remove });
    const client = { from } as unknown as SupabaseClient;
    await moveNotesToGroup(client, "u", [], "g");
    expect(from).not.toHaveBeenCalled();
    await expect(moveNotesToGroup(client, "u", ["a", "b", "a"], "g")).rejects.toThrow("网络断开");
    expect(remove).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledExactlyOnceWith("note_group_members");
    expect(upsert).toHaveBeenCalledExactlyOnceWith([
      { note_id: "a", group_id: "g", user_id: "u" },
      { note_id: "b", group_id: "g", user_id: "u" },
    ], { onConflict: "note_id" });
  });

  it("删组失败不碰成员表", async () => {
    const eq = vi.fn().mockResolvedValue({ error: { message: "无法删除" } });
    const from = vi.fn().mockReturnValue({ delete: () => ({ eq }) });
    await expect(deleteNoteGroup({ from } as unknown as SupabaseClient, "g")).rejects.toThrow("无法删除");
    expect(from).toHaveBeenCalledExactlyOnceWith("note_groups");
    expect(eq).toHaveBeenCalledExactlyOnceWith("id", "g");
  });

  it("mock 模拟外键、整批失败、移到未分组及删除组级联", async () => {
    const db = createMockClient();
    const uid = MOCK_USER.id;
    const notes = mockDb.notes.filter((n) => n.user_id === uid && !n.deleted_at).slice(0, 2);
    const ids = notes.map((n) => n.id);
    expect(ids).toHaveLength(2);
    const groups = mockDb.note_groups;
    const members = mockDb.note_group_members;
    mockDb.note_groups = [];
    mockDb.note_group_members = [];
    try {
      const old = await createNoteGroup(db, uid, "原组");
      const next = await createNoteGroup(db, uid, "目标");
      const state = async () => (await loadNoteGroups(db, uid)).membership;
      await moveNotesToGroup(db, uid, ids, old.id);
      await expect(moveNotesToGroup(db, uid, [...ids, "gone"], next.id)).rejects.toThrow("已不存在");
      expect(await state()).toEqual(new Map(ids.map((id) => [id, old.id])));
      await moveNotesToGroup(db, uid, ids, next.id);
      await deleteNoteGroup(db, old.id);
      await expect(moveNotesToGroup(db, uid, ids, old.id)).rejects.toThrow("已不存在");
      expect(await state()).toEqual(new Map(ids.map((id) => [id, next.id])));
      await moveNotesToGroup(db, uid, [ids[0]], null);
      expect(await state()).toEqual(new Map([[ids[1], next.id]]));
      await deleteNoteGroup(db, next.id);
      expect((await state()).size).toBe(0);
      expect(mockDb.notes).toEqual(expect.arrayContaining(notes));
    } finally {
      mockDb.note_groups = groups;
      mockDb.note_group_members = members;
    }
  });

  it("名称按字符数裁剪，不拆开 emoji", () => {
    const name = "书".repeat(39) + "📔";
    expect(normalizeGroupName("  " + name + "新")).toBe(name);
  });
});
