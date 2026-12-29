import type { Tag, TagWithCount, Task, TaskDependency, TaskList, TaskWithTags } from "@organize/shared";
import type { createClient } from "@/lib/supabase/client";
import { collectRows } from "@/lib/supabase/checked-pages";

type Client = ReturnType<typeof createClient>;
type TaskTag = { task_id: string; tag_id: string };

export interface TaskWorkspaceData {
  ownerId: string | null;
  tasks: TaskWithTags[];
  lists: TaskList[];
  tags: TagWithCount[];
  tagsLoaded: boolean;
  dependencies: TaskDependency[];
  warnings: string[];
}

export const EMPTY_WORKSPACE: TaskWorkspaceData = {
  ownerId: null, tasks: [], lists: [], tags: [], tagsLoaded: false, dependencies: [], warnings: [],
};

export class TaskReadError extends Error {
  constructor(readonly ownerId: string | null, message: string) {
    super(message);
  }
}

async function readTrash(client: Client): Promise<TaskWithTags[]> {
  // 050 返回单个 jsonb 数组。PostgREST 的响应外层始终是 { data, error }。
  const { data, error } = await client.rpc("list_trashed_tasks");
  if (error) throw error;
  if (!Array.isArray(data) || data.some((row) => !row?.id || !row.deleted_at)) {
    throw new Error("已删除任务格式错误");
  }
  return data as TaskWithTags[];
}

// 侧栏和工作台同时挂载或收到同一个更新事件时，共用尚未完成的五项读取。
// 只共享原始结果，依赖查询和失败时的旧快照仍由各个视图独立处理。
export type TaskReadTrigger = "mount" | Event;

function readCommonTables(client: Client, userId: string) {
  return Promise.allSettled([
    collectRows<Task>(client.from("tasks").select("*", { count: "exact" }).eq("user_id", userId)
      .is("deleted_at", null).order("is_pinned", { ascending: false }).order("sort_order")
      .order("created_at", { ascending: false }).order("id", { ascending: false }), "id"),
    collectRows<TaskList>(client.from("task_lists").select("*", { count: "exact" }).eq("user_id", userId)
      .is("deleted_at", null).order("sort_order").order("id"), "id"),
    collectRows<TaskTag>(client.from("task_tags").select("task_id, tag_id", { count: "exact" })
      .order("task_id").order("tag_id"), (row) => row.task_id + ":" + row.tag_id),
    collectRows<Tag>(client.from("tags").select("id, name, color", { count: "exact" })
      .eq("user_id", userId).order("id"), "id"),
    readTrash(client),
  ]);
}

const pendingReads = new WeakMap<Client, {
  userId: string;
  trigger: TaskReadTrigger;
  promise: ReturnType<typeof readCommonTables>;
}>();

function readTaskTables(client: Client, userId: string, trigger?: TaskReadTrigger) {
  const pending = pendingReads.get(client);
  if (pending?.userId === userId && pending.trigger === trigger) return pending.promise;
  // 手动刷新和写入后的新事件不能被旧请求挡住。
  if (!trigger) {
    pendingReads.delete(client);
    return readCommonTables(client, userId);
  }
  const promise = readCommonTables(client, userId).finally(() => {
    if (pendingReads.get(client)?.promise === promise) pendingReads.delete(client);
  });
  pendingReads.set(client, { userId, trigger, promise });
  return promise;
}

/** 侧栏、列表、日历和搜索共用读取协议。主表失败整批保留，辅助表按域回退。 */
export async function fetchTaskWorkspace(
  client: Client, previous = EMPTY_WORKSPACE, includeDependencies = true, trigger?: TaskReadTrigger
): Promise<TaskWorkspaceData> {
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error) {
    // getUser 需要出网，临时断网时只沿用同一份本地会话已有的快照。
    const session = error && previous.ownerId ? (await client.auth.getSession()).data.session : null;
    throw new TaskReadError(session?.user.id ?? null, "无法确认登录状态，请重试");
  }
  const old = previous.ownerId === user.id ? previous : EMPTY_WORKSPACE;
  const [[active, listsResult, links, labels, trash], [dependenciesResult]] = await Promise.all([
    readTaskTables(client, user.id, trigger),
    Promise.allSettled([includeDependencies
      ? collectRows<TaskDependency>(client.from("task_dependencies").select("*", { count: "exact" })
          .eq("user_id", user.id).order("task_id").order("depends_on_task_id"),
          (row) => row.task_id + ":" + row.depends_on_task_id)
      : Promise.resolve([])]),
  ]);

  if (active.status === "rejected") throw new TaskReadError(user.id, "任务加载失败");
  const warnings: string[] = [];
  const fallback = <T,>(result: PromiseSettledResult<T>, label: string, saved: T): T => {
    if (result.status === "fulfilled") return result.value;
    warnings.push(label);
    return saved;
  };
  const lists = fallback(listsResult, "清单", old.lists);
  const dependencies = fallback(dependenciesResult, "任务依赖", old.dependencies);
  const trashed = fallback(trash, "已删除任务", old.tasks.filter((task) => task.deleted_at));
  const listByCategory = new Map<string, string>();
  for (const list of lists) {
    if (list.name === "工作") listByCategory.set("work", list.id);
    if (list.name === "学习") listByCategory.set("study", list.id);
    if (list.name === "生活") listByCategory.set("life", list.id);
  }

  // 标签和关联必须来自同一轮，避免单侧失败把用户选中的筛选误判为已删除。
  const tagsByTask = new Map<string, Tag[]>();
  const activeIds = new Set(active.value.map((row) => row.id));
  let tags: TagWithCount[];
  const tagsLoaded = links.status === "fulfilled" && labels.status === "fulfilled";
  if (tagsLoaded) {
    const tagMap = new Map(labels.value.map((tag) => [tag.id, tag]));
    const tagCounts = new Map<string, number>();
    for (const link of links.value) {
      const tag = tagMap.get(link.tag_id);
      if (!tag || !activeIds.has(link.task_id)) continue;
      const target = tagsByTask.get(link.task_id) ?? [];
      target.push(tag);
      tagsByTask.set(link.task_id, target);
      tagCounts.set(link.tag_id, (tagCounts.get(link.tag_id) || 0) + 1);
    }
    tags = labels.value.map((tag) => ({ ...tag, task_count: tagCounts.get(tag.id) || 0 }));
  } else {
    if (labels.status === "rejected") warnings.push("标签");
    if (links.status === "rejected") warnings.push("标签关联");
    tags = old.tags;
    for (const task of old.tasks) tagsByTask.set(task.id, task.tags || []);
  }
  const tasks: TaskWithTags[] = active.value.map((task) => ({
    ...task,
    list_id: task.list_id || listByCategory.get(task.category) || null,
    schedule_start_at: task.schedule_start_at || task.due_date,
    tags: tagsByTask.get(task.id) || [],
  }));
  // 恢复与读取并发，或恢复后 RPC 失败回退到旧快照时，不能重复显示同一个 id。
  tasks.push(...trashed.filter((row) => !activeIds.has(row.id)));
  return { ownerId: user.id, tasks, lists, tags, tagsLoaded, dependencies, warnings };
}
