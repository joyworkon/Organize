// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

// mock API shim 的路由级测试：在 jsdom 里安装补丁，逐条验证
// 版本 / 评论 / 建议路由的响应形状与真实 API 路由一致。
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const call = async (path: string, init?: RequestInit) => {
  const res = await (window as any).fetch(path, init);
  return { status: res.status, body: await res.json() };
};

let originalFetchRef: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.resetModules();
  originalFetchRef = vi.fn(async () => new Response("{}", { status: 200 }));
  (window as any).fetch = originalFetchRef;
  delete (window as any).__organizeMockApiShimInstalled;
  const mod = await import("@/lib/mock/api-shim");
  mod.installMockApiShim();
});

describe("mock api shim", () => {
  it.each(["memos", "canvas_documents", "collections", "note_groups", "import_tasks"])(
    "仅存在 %s 时也拒绝恢复，且不写入新行", async (table) => {
      const { mockDb, MOCK_USER } = await import("@/lib/supabase/mock-data");
      for (const name of Object.keys(mockDb)) mockDb[name] = [];
      mockDb[table] = [{ user_id: MOCK_USER.id }];
      const result = await call("/api/backup/restore", {
        method: "POST", body: JSON.stringify({ data: { tasks: [{ title: "incoming" }] } }),
      });
      expect(result.status).toBe(409);
      expect(result.body).toMatchObject({ notWritten: true, code: "ACCOUNT_NOT_EMPTY" });
      expect(mockDb.tasks).toEqual([]);
    }
  );

  it("默认清单和他人的数据不阻止空账户恢复，也不被删除", async () => {
    const { mockDb, MOCK_USER } = await import("@/lib/supabase/mock-data");
    for (const name of Object.keys(mockDb)) mockDb[name] = [];
    mockDb.memos = [{ user_id: "other" }];
    mockDb.task_lists = [{ user_id: MOCK_USER.id, is_default: true }];
    const result = await call("/api/backup/restore", {
      method: "POST", body: JSON.stringify({ data: { memos: [], task_lists: [] } }),
    });
    expect(result.status).toBe(200);
    expect(mockDb.memos).toHaveLength(1);
    expect(mockDb.task_lists).toHaveLength(1);
  });

  it("GET /versions 列出种子版本（按时间倒序，元信息形状）", async () => {
    const { status, body } = await call("/api/notes/note-1/versions");
    expect(status).toBe(200);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ message: "补充要点" });
    expect(body[1]).toMatchObject({ message: "初次保存" });
    for (const row of body) {
      expect(Object.keys(row).sort()).toEqual(["created_at", "id", "message", "title"]);
    }
  });

  it("GET /versions/[vid] 返回完整内容", async () => {
    const { status, body } = await call("/api/notes/note-1/versions/mock-version-1");
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "mock-version-1", note_id: "note-1" });
    expect((body.content as { type: string }).type).toBe("doc");
  });

  it("POST /versions/[vid] 恢复：内容回写、revision 递增、当前内容自动备份", async () => {
    const { status, body } = await call("/api/notes/note-1/versions/mock-version-1", {
      method: "POST",
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, noteRevision: 1 });

    const { mockDb } = await import("@/lib/supabase/mock-data");
    const note = mockDb.notes.find((n: any) => n.id === "note-1");
    expect(note.title).toBe("读《useEffect 完全指南》的笔记");
    expect(note.content.type).toBe("doc");
    expect(note.content_revision).toBe(1);
    // 恢复前自动备份了一条
    expect(mockDb.note_versions).toHaveLength(3);
    expect(mockDb.note_versions.at(-1).message).toBe("恢复前自动备份");
  });

  it("DELETE /versions/[vid] 删除版本", async () => {
    const { status, body } = await call("/api/notes/note-1/versions/mock-version-1", {
      method: "DELETE",
    });
    expect(status).toBe(200);
    expect(body).toEqual({ success: true });
    const { mockDb } = await import("@/lib/supabase/mock-data");
    expect(mockDb.note_versions.some((v: any) => v.id === "mock-version-1")).toBe(false);
  });

  it("未知笔记的版本列表返回 404", async () => {
    const { status, body } = await call("/api/notes/note-404/versions");
    expect(status).toBe(404);
    expect(body).toEqual({ error: "笔记不存在" });
  });

  it("GET /comments 返回线程嵌套评论（按时间正序）", async () => {
    const { status, body } = await call("/api/notes/note-1/comments");
    expect(status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0].block_id).toBe("mock-block-1");
    expect(body[0].comments).toHaveLength(2);
    expect(body[0].comments[0].body).toContain("对照原文");
  });

  it("POST /comments 新建线程返回线程（含首条评论），带 threadId 则追加评论", async () => {
    const created = await call("/api/notes/note-1/comments", {
      method: "POST",
      body: JSON.stringify({ blockId: "block-a", body: "这条要核对一下" }),
    });
    expect(created.status).toBe(201);
    expect(created.body.comments).toHaveLength(1);
    expect(created.body.comments[0].body).toBe("这条要核对一下");

    const reply = await call("/api/notes/note-1/comments", {
      method: "POST",
      // 与真实路由一致：回复同样必须带 blockId
      body: JSON.stringify({ threadId: created.body.id, blockId: "block-a", body: "已核对" }),
    });
    expect(reply.status).toBe(201);
    expect(reply.body.thread_id).toBe(created.body.id);
  });

  it("PATCH /comments 支持编辑评论与（取消）解决线程", async () => {
    const edited = await call("/api/notes/note-1/comments", {
      method: "PATCH",
      body: JSON.stringify({ commentId: "mock-comment-1", body: "改过的评论" }),
    });
    expect(edited.status).toBe(200);
    expect(edited.body.body).toBe("改过的评论");

    const resolved = await call("/api/notes/note-1/comments", {
      method: "PATCH",
      body: JSON.stringify({ threadId: "mock-thread-1", resolved: true }),
    });
    expect(resolved.status).toBe(200);
    expect(resolved.body.resolved_at).toBeTruthy();

    const unresolved = await call("/api/notes/note-1/comments", {
      method: "PATCH",
      body: JSON.stringify({ threadId: "mock-thread-1", resolved: false }),
    });
    expect(unresolved.body.resolved_at).toBeNull();
  });

  it("DELETE /comments 删除线程时级联删评论", async () => {
    const { status, body } = await call("/api/notes/note-1/comments", {
      method: "DELETE",
      body: JSON.stringify({ threadId: "mock-thread-1" }),
    });
    expect(status).toBe(200);
    expect(body).toEqual({ success: true });
    const { mockDb } = await import("@/lib/supabase/mock-data");
    expect(mockDb.note_comment_threads).toHaveLength(0);
    expect(mockDb.note_comments).toHaveLength(0);
  });

  it("建议：创建 → 接受 → 再改动返回 409", async () => {
    const created = await call("/api/notes/note-1/suggestions", {
      method: "POST",
      body: JSON.stringify({
        blockId: "block-a",
        originalBlock: { type: "paragraph" },
        proposedBlock: { type: "heading" },
      }),
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("pending");

    const accepted = await call("/api/notes/note-1/suggestions", {
      method: "PATCH",
      body: JSON.stringify({ suggestionId: created.body.id, status: "accepted" }),
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe("accepted");

    const conflict = await call("/api/notes/note-1/suggestions", {
      method: "PATCH",
      body: JSON.stringify({ suggestionId: created.body.id, status: "rejected" }),
    });
    expect(conflict.status).toBe(409);
  });

  it("移动块：块跨笔记迁移，源笔记搬空补空段落，评论线程跟随", async () => {
    const { mockDb } = await import("@/lib/supabase/mock-data");
    // 准备：源笔记一个带 attrs.id 的块，目标笔记已有内容；线程锚在该块上
    const block = { type: "paragraph", attrs: { id: "blk-1" }, content: [{ type: "text", text: "要搬的块" }] };
    const source = mockDb.notes.find((n: any) => n.id === "note-1");
    const target = mockDb.notes.find((n: any) => n.id === "note-2");
    source.content = { type: "doc", content: [block] };
    target.content = { type: "doc", content: [{ type: "paragraph", attrs: { id: "blk-0" } }] };
    const thread = mockDb.note_comment_threads.find((t: any) => t.id === "mock-thread-1");
    thread.block_id = "blk-1";
    thread.note_id = "note-1";

    const { status, body } = await call("/api/notes/note-1/move-block", {
      method: "POST",
      body: JSON.stringify({ targetNoteId: "note-2", blockId: "blk-1" }),
    });
    expect(status).toBe(200);
    expect(body).toEqual({ success: true });

    // 源笔记搬空 → 空段落占位；块追加到目标末尾
    expect(source.content.content).toEqual([{ type: "paragraph" }]);
    expect(target.content.content).toHaveLength(2);
    expect(target.content.content[1].attrs.id).toBe("blk-1");
    // 评论线程跟随到目标笔记
    expect(thread.note_id).toBe("note-2");
  });

  it("移动块：同笔记 400、块不存在 404、目标不存在 404（与真实路由映射一致）", async () => {
    const same = await call("/api/notes/note-1/move-block", {
      method: "POST",
      body: JSON.stringify({ targetNoteId: "note-1", blockId: "blk-1" }),
    });
    expect(same.status).toBe(400);
    expect(same.body).toEqual({ error: "移动目标无效" });

    const missingBlock = await call("/api/notes/note-1/move-block", {
      method: "POST",
      body: JSON.stringify({ targetNoteId: "note-2", blockId: "blk-404" }),
    });
    expect(missingBlock.status).toBe(404);
    expect(missingBlock.body).toEqual({ error: "块不存在" });

    const missingNote = await call("/api/notes/note-1/move-block", {
      method: "POST",
      body: JSON.stringify({ targetNoteId: "note-404", blockId: "blk-1" }),
    });
    expect(missingNote.status).toBe(404);
    expect(missingNote.body).toEqual({ error: "笔记不存在或无权限" });
  });

  it("移动块：非对象 body / 字段类型错 → 400（不再 String() 强转）", async () => {
    const arrayBody = await call("/api/notes/note-1/move-block", {
      method: "POST",
      body: JSON.stringify(["note-2", "blk-1"]),
    });
    expect(arrayBody.status).toBe(400);
    expect(arrayBody.body).toEqual({ error: "请求格式错误" });

    for (const payload of [
      { targetNoteId: 42, blockId: "blk-1" },
      { targetNoteId: "note-2", blockId: null },
      { targetNoteId: "note-2" },
    ]) {
      const { status, body } = await call("/api/notes/note-1/move-block", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      expect(status).toBe(400);
      expect(body).toEqual({ error: "移动目标无效" });
    }
  });

  it("建议：非对象 body → 400 请求格式错误；字段类型错 → 400；列表按 created_at 倒序", async () => {
    const arrayBody = await call("/api/notes/note-1/suggestions", {
      method: "POST",
      body: JSON.stringify([]),
    });
    expect(arrayBody.status).toBe(400);
    expect(arrayBody.body).toEqual({ error: "请求格式错误" });

    for (const payload of [
      { blockId: 42, originalBlock: {}, proposedBlock: {} },
      { blockId: "block-a", originalBlock: "text", proposedBlock: {} },
      { blockId: "block-a", originalBlock: {}, proposedBlock: [] },
      { blockId: "block-a", originalBlock: {} },
    ]) {
      const { status, body } = await call("/api/notes/note-1/suggestions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      expect(status).toBe(400);
      expect(body).toEqual({ error: "建议内容不完整" });
    }

    const patchBad = await call("/api/notes/note-1/suggestions", {
      method: "PATCH",
      body: JSON.stringify({ suggestionId: 42, status: "accepted" }),
    });
    expect(patchBad.status).toBe(400);
    expect(patchBad.body).toEqual({ error: "无效状态" });

    // 与真实路由一致：GET 按 created_at 倒序（新建在前）；显式设定时间戳避免同毫秒并列
    const first = await call("/api/notes/note-1/suggestions", {
      method: "POST",
      body: JSON.stringify({ blockId: "block-a", originalBlock: { type: "paragraph" }, proposedBlock: { type: "paragraph" } }),
    });
    const second = await call("/api/notes/note-1/suggestions", {
      method: "POST",
      body: JSON.stringify({ blockId: "block-a", originalBlock: { type: "paragraph" }, proposedBlock: { type: "heading" } }),
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const { mockDb } = await import("@/lib/supabase/mock-data");
    mockDb.note_suggestions.find((s: any) => s.id === first.body.id)!.created_at = "2026-01-01T00:00:00.000Z";
    mockDb.note_suggestions.find((s: any) => s.id === second.body.id)!.created_at = "2026-01-02T00:00:00.000Z";
    const list = await call("/api/notes/note-1/suggestions");
    expect(list.status).toBe(200);
    const ids = (list.body as Array<{ id: string }>).map((row) => row.id);
    expect(ids.indexOf(second.body.id)).toBeLessThan(ids.indexOf(first.body.id));
  });

  it("速记：创建解析标签、列表倒序、tag 筛选、编辑重解析、软删后不可见", async () => {
    const created = await call("/api/memos", {
      method: "POST",
      body: JSON.stringify({ content: "测试一条 #测试 #速记。" }),
    });
    expect(created.status).toBe(201);
    expect(created.body.tags).toEqual(["测试", "速记"]);

    const list = await call("/api/memos");
    expect(list.status).toBe(200);
    expect(list.body[0].content).toBe("测试一条 #测试 #速记。");
    // 种子速记在列表里（倒序：新建的在前）
    expect(list.body.some((m: any) => m.id === "mock-memo-1")).toBe(true);

    const filtered = await call("/api/memos?tag=阅读方法");
    expect(filtered.body.every((m: any) => m.tags.includes("阅读方法"))).toBe(true);

    const limited = await call("/api/memos?limit=1");
    expect(limited.body.length).toBe(1);
    const badLimit = await call("/api/memos?limit=abc");
    expect(badLimit.body.length).toBeGreaterThan(1);

    const patched = await call(`/api/memos/${created.body.id}`, {
      method: "PATCH",
      body: JSON.stringify({ content: "改过的内容 #新标签" }),
    });
    expect(patched.status).toBe(200);
    expect(patched.body.tags).toEqual(["新标签"]);

    const removed = await call(`/api/memos/${created.body.id}`, { method: "DELETE" });
    expect(removed.body).toEqual({ success: true });
    const afterDelete = await call("/api/memos");
    expect(afterDelete.body.some((m: any) => m.id === created.body.id)).toBe(false);

    // 与真实 DELETE 一致：再删一次也返回 success
    const removedAgain = await call(`/api/memos/${created.body.id}`, { method: "DELETE" });
    expect(removedAgain.body).toEqual({ success: true });
  });

  it("速记：空内容返回 400", async () => {
    const { status, body } = await call("/api/memos", {
      method: "POST",
      body: JSON.stringify({ content: "   " }),
    });
    expect(status).toBe(400);
    expect(body.error).toContain("内容无效");
  });

  it("任务到期兜底：mock 返回空列表（时间推演不在 mock 语义内）", async () => {
    const { status, body } = await call("/api/tasks/due-soon");
    expect(status).toBe(200);
    expect(body).toEqual([]);
  });

  it("同步块：创建 → 带 expected_revision 更新 → 过期 409（形状与真实 route 一致）", async () => {
    const created = await call("/api/synced-blocks", {
      method: "POST",
      body: JSON.stringify({ content: [{ type: "paragraph" }] }),
    });
    expect(created.status).toBe(201);
    expect(created.body.revision).toBe(1);
    const blockId = created.body.id as string;
    expect(blockId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    const updated = await call(`/api/synced-blocks/${blockId}`, {
      method: "PATCH",
      body: JSON.stringify({
        content: [{ type: "paragraph", content: [{ type: "text", text: "v2" }] }],
        expected_revision: 1,
      }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ id: blockId, revision: 2 });

    // 过期 expected → 409 + current（revision/content），内容不被覆盖
    const conflict = await call(`/api/synced-blocks/${blockId}`, {
      method: "PATCH",
      body: JSON.stringify({
        content: [{ type: "paragraph", content: [{ type: "text", text: "stale" }] }],
        expected_revision: 1,
      }),
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.current.revision).toBe(2);
    expect(JSON.stringify(conflict.body.current.content)).toContain("v2");

    // GET?ids= 过滤并带 revision
    const listed = await call(`/api/synced-blocks?ids=${blockId}`);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].revision).toBe(2);

    const removed = await call(`/api/synced-blocks/${blockId}`, { method: "DELETE" });
    expect(removed.body).toEqual({ ok: true });
    const afterDelete = await call(`/api/synced-blocks?ids=${blockId}`);
    expect(afterDelete.body).toHaveLength(0);

    // 与真实 route 一致：再删一次（0 行）→ 404
    const removedAgain = await call(`/api/synced-blocks/${blockId}`, { method: "DELETE" });
    expect(removedAgain.status).toBe(404);
    expect(removedAgain.body.error).toBe("同步区块不存在或已删除");
  });

  it("同步块：POST 重复 id → 409 数据已存在（与真实 route serverError 23505 形状一致）", async () => {
    const first = await call("/api/synced-blocks", {
      method: "POST",
      body: JSON.stringify({ id: "sb-dup", content: [] }),
    });
    expect(first.status).toBe(201);

    const dup = await call("/api/synced-blocks", {
      method: "POST",
      body: JSON.stringify({ id: "sb-dup", content: [] }),
    });
    expect(dup.status).toBe(409);
    expect(dup.body).toMatchObject({ error: "数据已存在", code: "DUPLICATE" });
  });

  it("同步块：POST content 缺失/非数组、id 非法 → 400，不创建空区块", async () => {
    for (const payload of [{}, { content: "text" }, { content: null }, { content: { type: "doc" } }]) {
      const res = await call("/api/synced-blocks", { method: "POST", body: JSON.stringify(payload) });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("同步区块内容格式错误");
    }

    for (const payload of [{ content: [], id: 123 }, { content: [], id: "" }]) {
      const res = await call("/api/synced-blocks", { method: "POST", body: JSON.stringify(payload) });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("同步区块 id 格式错误");
    }

    const listed = await call("/api/synced-blocks");
    expect(listed.body).toHaveLength(0);
  });

  it("同步块：PATCH content 非数组 → 400，内容不被覆盖、revision 不递增", async () => {
    const created = await call("/api/synced-blocks", {
      method: "POST",
      body: JSON.stringify({ content: [{ type: "paragraph", content: [{ type: "text", text: "v1" }] }] }),
    });
    expect(created.status).toBe(201);
    const blockId = created.body.id as string;

    for (const payload of [{}, { content: "text" }]) {
      const res = await call(`/api/synced-blocks/${blockId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("同步区块内容格式错误");
    }

    const listed = await call(`/api/synced-blocks?ids=${blockId}`);
    expect(listed.body[0].revision).toBe(1);
    expect(JSON.stringify(listed.body[0].content)).toContain("v1");
  });

  it("未覆盖的 /api 接口返回 501，非 API 请求透传原始 fetch", async () => {
    const unmatched = await call("/api/ai/ask", { method: "POST", body: JSON.stringify({}) });
    expect(unmatched.status).toBe(501);
    expect(unmatched.body.error).toContain("mock 后端未实现");

    await (window as any).fetch("https://example.com/other");
    expect(originalFetchRef).toHaveBeenCalledWith("https://example.com/other", undefined);
  });
});

describe("mock api shim：/api/library/items 资料库统一查询", () => {
  it("view=all 返回双源统一形状（memo 行 title/url/status 为 null），按时间倒序", async () => {
    const { status, body } = await call("/api/library/items?view=all&limit=100");
    expect(status).toBe(200);
    const items = body.items as Array<Record<string, unknown>>;
    // 种子：7 篇 reading_items + 4 条活跃 memos（1 条已软删）
    expect(items).toHaveLength(11);
    expect(String(items[0].created_at) >= String(items[items.length - 1].created_at)).toBe(true);
    const memo = items.find((i) => i.source_type === "memo");
    expect(memo).toMatchObject({ title: null, url: null, reading_status: null, is_pinned: false, reading_progress: null, is_link_only: false });
    expect(Array.isArray(memo!.tags)).toBe(true);
    expect(typeof memo!.excerpt).toBe("string");
    const reading = items.find((i) => i.source_type === "reading");
    expect(reading).toMatchObject({ is_pinned: true });
    expect(typeof reading!.reading_status).toBe("string");
    expect(body.nextCursor).toBeNull();
    expect(Object.keys(reading!).sort()).toEqual(
      ["created_at", "excerpt", "id", "is_link_only", "is_pinned", "reading_progress", "reading_status", "source_type", "tags", "title", "url"]
    );
  });

  it("view=reading / memo / memos(别名) 视图过滤", async () => {
    const reading = await call("/api/library/items?view=reading&limit=100");
    expect(reading.body.items.every((i: any) => i.source_type === "reading")).toBe(true);
    const memo = await call("/api/library/items?view=memo&limit=100");
    expect(memo.body.items.every((i: any) => i.source_type === "memo")).toBe(true);
    const memos = await call("/api/library/items?view=memos&limit=100");
    expect(memos.body.items).toEqual(memo.body.items);
    expect(memo.body.items.find((i: any) => i.id === "mock-memo-deleted-1")).toBeUndefined();
  });

  it("q 命中两侧正文，tags 按名称命中两侧", async () => {
    const q = await call(`/api/library/items?q=${encodeURIComponent("速记的入口")}`);
    expect(q.status).toBe(200);
    expect(q.body.items).toHaveLength(1);
    expect(q.body.items[0]).toMatchObject({ source_type: "memo", id: "mock-memo-2" });

    const tags = await call(`/api/library/items?tags=${encodeURIComponent("阅读方法")}`);
    expect(tags.body.items.length).toBeGreaterThan(0);
    expect(tags.body.items.every((i: any) => i.tags.includes("阅读方法"))).toBe(true);
  });

  it("游标翻页：limit=2 连翻取全，无重复无遗漏", async () => {
    const first = await call("/api/library/items?view=all&limit=2");
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toBeTruthy();

    const seen = [...first.body.items.map((i: any) => i.id)];
    let cursor = first.body.nextCursor as string;
    let guard = 0;
    while (cursor && guard < 20) {
      const page = await call(`/api/library/items?view=all&limit=2&cursor=${encodeURIComponent(cursor)}`);
      seen.push(...page.body.items.map((i: any) => i.id));
      cursor = page.body.nextCursor;
      guard += 1;
    }
    expect(guard).toBeLessThan(20);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(11);
    // 与全量一致（集合相等）
    const full = await call("/api/library/items?view=all&limit=100");
    expect(new Set(seen)).toEqual(new Set(full.body.items.map((i: any) => i.id)));
  });

  it("坏 view / 坏 cursor 返回 400", async () => {
    const badView = await call("/api/library/items?view=notes");
    expect(badView.status).toBe(400);
    const badCursor = await call("/api/library/items?cursor=lib9.corrupt");
    expect(badCursor.status).toBe(400);
    expect(badCursor.body.error).toContain("cursor");
  });
});

describe("mock api shim：/api/plugins 开关写路径", () => {
  it("PATCH 已知 id 更新 enabled 并返回该行", async () => {
    const { status, body } = await call("/api/plugins/plugin-tag-suggest", {
      method: "PATCH",
      body: JSON.stringify({ enabled: true }),
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: "plugin-tag-suggest", enabled: true });
  });

  it("PATCH 未知 id 返回 404（与真实路由的 0 行语义对齐）", async () => {
    const { status, body } = await call("/api/plugins/plugin-404", {
      method: "PATCH",
      body: JSON.stringify({ enabled: true }),
    });
    expect(status).toBe(404);
    expect(body).toEqual({ error: "插件不存在或无权限" });
  });
});

describe("mock api shim：/api/canvases/[id] PATCH 诚实性", () => {
  const CANVAS_ID = "11111111-1111-4111-8111-111111111111";
  const EMPTY_DOC = { schemaVersion: 2, boards: [], freeItems: [] };

  const createCanvas = async () => {
    const created = await call("/api/canvases", {
      method: "POST",
      body: JSON.stringify({ id: CANVAS_ID, title: "原始标题", content: EMPTY_DOC }),
    });
    expect(created.status).toBe(201);
    expect(created.body.revision).toBe(1);
  };

  it("过期 expected_revision → 409 且 current.revision 为服务端当前值，内容不被覆盖", async () => {
    await createCanvas();
    const conflict = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ content: EMPTY_DOC, expected_revision: 999 }),
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({
      error: "画布已被其他标签页或设备修改",
      current: { revision: 1 },
    });
    const after = await call(`/api/canvases/${CANVAS_ID}`);
    expect(after.body.revision).toBe(1);
  });

  it("CAS 命中：revision 按 expected+1 递增，下一次旧 revision 即冲突", async () => {
    await createCanvas();
    const ok = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ content: EMPTY_DOC, expected_revision: 1 }),
    });
    expect(ok.status).toBe(200);
    expect(ok.body.revision).toBe(2);
    const stale = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ content: EMPTY_DOC, expected_revision: 1 }),
    });
    expect(stale.status).toBe(409);
    expect(stale.body.current.revision).toBe(2);
  });

  it("不带 title 的内容 PATCH：标题保留不清空（与真实路由一致）", async () => {
    await createCanvas();
    const patched = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ content: EMPTY_DOC, expected_revision: 1 }),
    });
    expect(patched.status).toBe(200);
    const after = await call(`/api/canvases/${CANVAS_ID}`);
    expect(after.body.title).toBe("原始标题");
    expect(after.body.revision).toBe(2);
  });

  it("空 PATCH（title/content 都缺）→ 400，不改数据", async () => {
    await createCanvas();
    const res = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ expected_revision: 1 }),
    });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "没有可更新的内容" });
    const after = await call(`/api/canvases/${CANVAS_ID}`);
    expect(after.body.revision).toBe(1);
  });

  it("非字符串 title / 非对象 body → 400，不调写", async () => {
    await createCanvas();
    const badTitle = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ title: 123 }),
    });
    expect(badTitle.status).toBe(400);
    expect(badTitle.body).toEqual({ error: "画布标题格式错误" });
    const nonObject = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify([1, 2]),
    });
    expect(nonObject.status).toBe(400);
    expect(nonObject.body).toEqual({ error: "请求格式错误" });
    const after = await call(`/api/canvases/${CANVAS_ID}`);
    expect(after.body.title).toBe("原始标题");
    expect(after.body.revision).toBe(1);
  });

  it("内容非法 → 400 带 errors；不存在的 id → 404", async () => {
    await createCanvas();
    const invalid = await call(`/api/canvases/${CANVAS_ID}`, {
      method: "PATCH",
      body: JSON.stringify({ content: { schemaVersion: 2 }, expected_revision: 1 }),
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe("画布内容校验失败");
    expect(Array.isArray(invalid.body.errors)).toBe(true);
    const missing = await call("/api/canvases/22222222-2222-4222-8222-222222222222", {
      method: "PATCH",
      body: JSON.stringify({ title: "t", expected_revision: 1 }),
    });
    expect(missing.status).toBe(404);
  });
});

describe("mock canvas list summary parity", () => {
  it("响应使用紧凑 DTO，排除其他用户/已删除记录，删除后可恢复", async () => {
    const { mockDb, MOCK_USER } = await import("@/lib/supabase/mock-data");
    const { emptyDoc } = await import("@/lib/canvas/model");
    const { canvasListDto } = await import("@/lib/canvas/list-summary");
    const row = { id: "55555555-5555-4555-8555-555555555555", title: "摘要测试", user_id: MOCK_USER.id, content: emptyDoc(), revision: 1, deleted_at: null, created_at: "2026-10-20", updated_at: "2026-10-20" };
    mockDb.canvas_documents = [row, { ...row, id: "other", user_id: "other" }, { ...row, id: "deleted", deleted_at: "2026-10-20" }];
    expect((await call("/api/canvases")).body).toEqual({ canvases: [canvasListDto(row)] });
    await call(`/api/canvases/${row.id}`, { method: "DELETE" });
    expect((await call("/api/canvases")).body).toEqual({ canvases: [] });
    const restored = await call("/api/trash", { method: "POST", body: JSON.stringify({ action: "restore", resource_type: "canvas_document", ids: [row.id] }) });
    expect(restored.body).toEqual({ success: true, affected: 1 });
    expect((await call("/api/canvases")).body.canvases[0]).toEqual(canvasListDto(row));
  });
});
