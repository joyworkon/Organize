import { describe, expect, it, vi } from "vitest";
import { createMockClient } from "@/lib/supabase/mock-client";
import { fetchTaskWorkspace, TaskReadError } from "./repository-load";

function fixture() {
  const rows: Record<string, Record<string, unknown>[]> = {
    tasks: [{ id: "a", title: "旧标题", category: "work" }],
    task_lists: [{ id: "l", name: "工作" }],
    tags: [{ id: "g", name: "选中的标签" }],
    task_tags: [{ task_id: "a", tag_id: "g" }],
    task_dependencies: [{ task_id: "a", depends_on_task_id: "b" }],
    list_trashed_tasks: [{ id: "x", title: "已删", deleted_at: "2026-12-01" }],
  };
  const failures: Record<string, "reject" | "error" | "malformed"> = {};
  const reply = async (table: string, from = 0, to = Infinity) => {
    if (failures[table] === "reject") throw new Error("network");
    if (failures[table] === "error") return { data: [], count: 0, error: { message: "forbidden" } };
    if (failures[table] === "malformed") return { data: null, count: null, error: null };
    return { data: rows[table].slice(from, to + 1), count: rows[table].length, error: null };
  };
  const user = { id: "u" };
  const client = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: reply,
    from(table: string) {
      const builder = {
        select: () => builder, is: () => builder, eq: () => builder, order: () => builder,
        range: (from: number, to: number) => reply(table, from, to),
      };
      return builder;
    },
  } as unknown as Parameters<typeof fetchTaskWorkspace>[0];
  return { client, user, rows, failures };
}

describe("任务工作台的读取与回退", () => {
  it("侧栏和主页面同轮只读一次公共表，依赖按需获取，下一轮重新读取", async () => {
    const { client } = fixture();
    const from = vi.spyOn(client, "from");
    const rpc = vi.spyOn(client, "rpc");
    const [sidebar, page] = await Promise.all([
      fetchTaskWorkspace(client, undefined, false, "mount"),
      fetchTaskWorkspace(client, undefined, true, "mount"),
    ]);
    expect(sidebar.tasks).toEqual(page.tasks);
    expect(sidebar.dependencies).toEqual([]);
    expect(page.dependencies).toHaveLength(1);
    expect(from.mock.calls.map(([table]) => table).sort()).toEqual(
      ["tags", "task_dependencies", "task_lists", "task_tags", "tasks"]
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    const change = new Event("organize:tasks-changed");
    await Promise.all([
      fetchTaskWorkspace(client, sidebar, false, change),
      fetchTaskWorkspace(client, page, true, change),
    ]);
    expect(rpc).toHaveBeenCalledTimes(2);
    await fetchTaskWorkspace(client, page, true, "mount");
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("不复用其他账号、写后事件、手动重试的读取，局部失败分别回退自己的快照", async () => {
    const { client, failures } = fixture();
    const first = await fetchTaskWorkspace(client);
    failures.task_lists = "error";
    const rpc = vi.spyOn(client, "rpc");
    const other = { data: { user: { id: "another" } }, error: null };
    vi.spyOn(client.auth, "getUser").mockResolvedValueOnce(other as Awaited<ReturnType<typeof client.auth.getUser>>);
    const [switched, sidebar, page] = await Promise.all([
      fetchTaskWorkspace(client, first, true, "mount"),
      fetchTaskWorkspace(client, undefined, false, "mount"),
      fetchTaskWorkspace(client, first, true, "mount"),
      fetchTaskWorkspace(client, first, false, new Event("organize:tasks-changed")),
      fetchTaskWorkspace(client, first, true, new Event("organize:tasks-changed")),
      fetchTaskWorkspace(client, first),
      fetchTaskWorkspace(client, first),
    ]);
    expect(rpc).toHaveBeenCalledTimes(6);
    expect(switched.ownerId).toBe("another");
    expect(switched.lists).toEqual([]);
    expect(sidebar.lists).toEqual([]);
    expect(page.lists).toBe(first.lists);
  });

  it("读 RPC 的 data、映射分类和标签，恢复与读取并发时每个任务只显示一次", async () => {
    const { client, rows, failures } = fixture();
    const first = await fetchTaskWorkspace(client);
    expect(first.warnings).toEqual([]);
    expect(first.tasks.map((t) => t.id)).toEqual(["a", "x"]);
    expect(first.tasks[0]).toMatchObject({ list_id: "l", tags: [{ id: "g" }] });
    rows.tasks.push({ id: "x", title: "新恢复" });
    for (const status of [undefined, "error"] as const) {
      if (status) failures.list_trashed_tasks = status;
      const next = await fetchTaskWorkspace(client, first);
      expect(next.tasks.map((t) => t.title)).toEqual(["旧标题", "新恢复"]);
    }
  });

  it.each(["error", "reject", "malformed"] as const)("主表 %s 交给调用方保留全部旧结果", async (mode) => {
    const { client, failures } = fixture();
    failures.tasks = mode;
    await expect(fetchTaskWorkspace(client)).rejects.toBeInstanceOf(TaskReadError);
  });

  it.each(["error", "reject", "malformed"] as const)("辅助查询 %s 保留旧标签、关联、清单、依赖和已删项，并能重试", async (mode) => {
    const { client, rows, failures } = fixture();
    const first = await fetchTaskWorkspace(client);
    rows.tasks[0].title = "新标题";
    for (const k of Object.keys(rows).filter((k) => k !== "tasks")) failures[k] = mode;
    const next = await fetchTaskWorkspace(client, first);
    expect(next.tasks[0]).toMatchObject({ title: "新标题", list_id: "l", tags: first.tasks[0].tags });
    expect(next.tagsLoaded).toBe(false);
    expect(next.tasks[1]).toEqual(first.tasks[1]);
    expect(next.tags).toBe(first.tags);
    expect(next.lists).toBe(first.lists);
    expect(next.dependencies).toBe(first.dependencies);
    expect(next.warnings.sort()).toEqual(["清单", "标签", "标签关联", "任务依赖", "已删除任务"].sort());
    for (const k in failures) delete failures[k];
    for (const k in rows) rows[k] = [];
    const empty = await fetchTaskWorkspace(client, next);
    expect(empty).toMatchObject({ warnings: [], tasks: [], tagsLoaded: true, lists: [] });
  });

  it.each(["tags", "task_tags"])("%s 单侧失败不清筛选，也不带入其他账号的快照", async (table) => {
    const { client, user, rows, failures } = fixture();
    const first = await fetchTaskWorkspace(client);
    failures[table] = "error";
    rows.tags = [];
    rows.task_tags = [];
    const next = await fetchTaskWorkspace(client, first);
    expect(next.tags).toBe(first.tags);
    expect(next.tasks[0].tags).toEqual(first.tasks[0].tags);
    user.id = "another";
    const other = await fetchTaskWorkspace(client, next);
    expect(other.tags).toHaveLength(0);
    expect(other.tasks[0].tags).toHaveLength(0);
  });

  it("多页任务与关联取齐，避免 1,000 行截断", async () => {
    const { client, rows } = fixture();
    rows.tasks = Array.from({ length: 1001 }, (_, i) => ({ id: "id-" + i }));
    rows.task_tags = rows.tasks.map((t) => ({ task_id: t.id, tag_id: "g" }));
    const result = await fetchTaskWorkspace(client);
    expect(result.tasks[1000].tags?.[0].id).toBe("g");
    expect(result.tags[0].task_count).toBe(1001);
  });

  it("mock 客户端和真实 RLS 一样，通过 RPC 读取已删除任务", async () => {
    const result = await fetchTaskWorkspace(createMockClient());
    expect(result.tasks.filter((t) => t.id === "task-deleted-1")).toHaveLength(1);
    expect(result.warnings).toEqual([]);
  });
});
