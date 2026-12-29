"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Task, TaskList, TaskWithTags } from "@organize/shared";
import type { SidebarSelection } from "@/components/tasks/task-sidebar";
import { EMPTY_WORKSPACE, TaskReadError, fetchTaskWorkspace, type TaskReadTrigger, type TaskWorkspaceData } from "./repository-load";
export { fetchTaskWorkspace, type TaskWorkspaceData } from "./repository-load";

export function taskDate(task: Task): string | null {
  return task.schedule_start_at || task.due_date || null;
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/**
 * 任务级逾期（T03）：只看「截止」语义的 due_date，进行中跨天任务不因开始日已过而判逾期。
 * - 未完成/未取消才有逾期
 * - 带时刻的截止：时刻已过即逾期（含今天稍早已截止）
 * - 全天截止：当天 23:59:59.999 前不算逾期
 */
export function isTaskOverdue(task: Task, now = new Date()): boolean {
  if (!task.due_date || task.status === "done" || task.status === "cancelled") return false;
  const due = new Date(task.due_date);
  if (isNaN(due.getTime())) return false;
  const limit = task.all_day
    ? new Date(due.getFullYear(), due.getMonth(), due.getDate(), 23, 59, 59, 999)
    : due;
  return limit.getTime() < now.getTime();
}

export function isOverdue(value: string | null | undefined): boolean {
  if (!value) return false;
  const date = new Date(value);
  const now = new Date();
  return date < now && !isSameDay(date, now);
}

/**
 * 「最近7天」按自然日窗口：今天 00:00 起、第 7 天当天结束止。
 * 此前以"此刻 +7×24h"为界——今天早些时候截止的任务下午查看时 diff<0
 * 被排除，既不算逾期也不在今天 scope 里，从视图中凭空消失。
 */
export function isWithinNextSevenDays(
  value: string | null | undefined,
  now = new Date()
): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (isNaN(date.getTime())) return false;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7, 23, 59, 59, 999).getTime();
  return date.getTime() >= start && date.getTime() <= end;
}

/** 快速添加任务时，日期范围页需要给新任务一个可见的默认日期。 */
export function quickAddDueDate(
  scope: SidebarSelection["scope"],
  now = new Date()
): string | null {
  // 存当天 23:59 而非"现在"：用创建瞬间当截止会让任务一落库就过期，
  // fetchTasks 后的提醒调度立刻弹「任务已过期」——用户刚添加就收到过期通知
  if (scope === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
  }
  if (scope === "upcoming") {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return tomorrow.toISOString();
  }
  return null;
}

/**
 * 提醒/逾期汇总只吃可见集：
 * 已软删的不提醒；父任务被软删后子任务在任何 scope 都不可见（幽灵），
 * 但仍会留在全量 workspace.tasks 里——不过滤的话到期照样弹通知，用户找不到来源。
 */
export function schedulableReminderTasks(tasks: TaskWithTags[]): TaskWithTags[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const childrenOf = new Map<string, string[]>();
  for (const task of tasks) {
    if (task.parent_task_id) {
      childrenOf.set(task.parent_task_id, [...(childrenOf.get(task.parent_task_id) || []), task.id]);
    }
  }
  const blocked = new Set<string>();
  for (const root of tasks) {
    if (!root.deleted_at || blocked.has(root.id)) continue;
    blocked.add(root.id);
    const stack = [...(childrenOf.get(root.id) || [])];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (blocked.has(id)) continue;
      blocked.add(id);
      stack.push(...(childrenOf.get(id) || []));
    }
  }
  return tasks.filter((task) => !blocked.has(task.id));
}

/** 将任务列表范围应用到一份已经加载的任务数组。 */
export function filterTasksByScope(
  tasks: TaskWithTags[],
  selection: SidebarSelection
): TaskWithTags[] {
  return tasks.filter((task) => {
    if (task.parent_task_id != null) return false;
    if (selection.scope === "trash") return Boolean(task.deleted_at);
    if (task.deleted_at) return false;
    if (selection.scope === "completed" && task.status !== "done") return false;
    if (selection.scope === "list" && task.list_id !== selection.listId) return false;
    if (selection.scope === "today") {
      if (task.status === "done" || task.status === "cancelled") return false;
      const value = taskDate(task);
      if (!value) return false;
      if (!isSameDay(new Date(value), new Date()) && !isOverdue(value)) return false;
    }
    if (selection.scope === "upcoming") {
      if (task.status === "done" || task.status === "cancelled") return false;
      if (!isWithinNextSevenDays(taskDate(task))) return false;
    }
    return true;
  });
}

export function searchTasks(
  tasks: TaskWithTags[],
  query: string,
  lists: TaskList[]
): TaskWithTags[] {
  const normalized = query.trim().toLocaleLowerCase();
  // 空查询返回空结果：搜索页语义是"输入关键词开始搜索"，不应列出全部任务
  if (!normalized) return [];
  const listNames = new Map(lists.map((list) => [list.id, list.name]));
  return tasks.filter((task) => {
    if (task.deleted_at) return false;
    const fields = [
      task.title,
      task.description || "",
      listNames.get(task.list_id || "") || "",
      ...(task.tags || []).map((tag) => tag.name),
    ];
    return fields.some((field) => field.toLocaleLowerCase().includes(normalized));
  });
}

/** 点击一次重试即可让页面、侧栏、移动菜单同时核对数量。 */
export function retryTaskReads() {
  window.dispatchEvent(new Event("organize:tasks-retry"));
}

export function useTaskWorkspaceData(options?: {
  enabled?: boolean;
  includeDependencies?: boolean;
  onLoaded?: (workspace: TaskWorkspaceData) => void;
}) {
  const { enabled = true, includeDependencies = true } = options || {};
  const supabase = useMemo(() => createClient(), []);
  const onLoadedRef = useRef(options?.onLoaded);
  onLoadedRef.current = options?.onLoaded;
  const [data, setData] = useState(EMPTY_WORKSPACE);
  const saved = useRef(data);
  saved.current = data;
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef<symbol | null>(null);

  const refetch = useCallback(async (opts?: { silent?: boolean; trigger?: TaskReadTrigger }) => {
    if (!enabled) return false;
    const current = Symbol();
    sequence.current = current;
    if (!opts?.silent) setLoading(true);
    try {
      const next = await fetchTaskWorkspace(supabase, saved.current, includeDependencies, opts?.trigger);
      if (current !== sequence.current) return false;
      saved.current = next;
      setData(next);
      setError(null);
      onLoadedRef.current?.(next);
      return true;
    } catch (e) {
      if (current !== sequence.current) return false;
      if (e instanceof TaskReadError && e.ownerId !== saved.current.ownerId) {
        saved.current = EMPTY_WORKSPACE;
        setData(EMPTY_WORKSPACE);
      }
      setError(e instanceof TaskReadError ? e.message : "任务加载失败");
      return false;
    } finally {
      // 静默刷新也可能接替首屏请求，只有最后一轮能撤销加载态。
      if (current === sequence.current) setLoading(false);
    }
  }, [enabled, includeDependencies, supabase]);

  const setTasks = useCallback((updater: SetStateAction<TaskWithTags[]>) => {
    setData((current) => ({
      ...current,
      tasks: typeof updater === "function" ? updater(current.tasks) : updater,
    }));
  }, []);

  const setLists = useCallback((updater: SetStateAction<TaskList[]>) => {
    setData((current) => ({
      ...current,
      lists: typeof updater === "function" ? updater(current.lists) : updater,
    }));
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void refetch({ trigger: "mount" });
    const reload = (trigger: Event) => { void refetch({ silent: true, trigger }); };
    const retry = (trigger: Event) => { void refetch({ trigger }); };
    window.addEventListener("organize:tasks-changed", reload);
    window.addEventListener("organize:tasks-retry", retry);
    return () => {
      sequence.current = null;
      window.removeEventListener("organize:tasks-changed", reload);
      window.removeEventListener("organize:tasks-retry", retry);
    };
  }, [enabled, refetch]);

  const loadIssue = error || (data.warnings.length ? data.warnings.join("、") + "加载失败" : null);
  return { ...data, loading, error, loadIssue, refetch, setTasks, setLists, supabase };
}
