"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  List,
  ListChecks,
  Plus,
  Trash2,
} from "@/components/icons";
import type { TaskList, TaskWithTags } from "@organize/shared";
import { showPrompt } from "@/components/ui/prompt-dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { retryTaskReads } from "@/lib/tasks/workspace";
import { useTaskRepository } from "@/lib/tasks/repository";
import type { SidebarSelection } from "@/components/tasks/task-sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface TaskNavigationMenuProps {
  /** The control that opens the menu. It is kept outside the panel so callers
   * can use the same navigation on the dashboard and in the app sidebar. */
  trigger: ReactNode;
  /** Create a list from the same menu instead of navigating to a dead query. */
  onCreateList?: () => void | Promise<void>;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
}

function activeTaskCount(tasks: TaskWithTags[]): number {
  return tasks.filter(
    (task) => !task.deleted_at && task.status !== "done" && task.status !== "cancelled"
  ).length;
}

function listTaskCount(tasks: TaskWithTags[], listId: string): number {
  return tasks.filter(
    (task) =>
      !task.deleted_at &&
      task.status !== "done" &&
      task.status !== "cancelled" &&
      task.list_id === listId
  ).length;
}

function completedTaskCount(tasks: TaskWithTags[]): number {
  return tasks.filter((task) => !task.deleted_at && task.status === "done").length;
}

function taskUrl(selection: SidebarSelection): string {
  const params = new URLSearchParams();
  params.set("scope", selection.scope);
  if (selection.scope === "list" && selection.listId) params.set("list", selection.listId);
  return `/tasks?${params.toString()}`;
}

export function TaskNavigationMenu({
  trigger,
  onCreateList,
  align = "start",
  side = "bottom",
  className,
}: TaskNavigationMenuProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { tasks, lists, loading, loadError, refetch, createList } = useTaskRepository();
  const [open, setOpen] = useState(false);
  const allCount = useMemo(() => activeTaskCount(tasks), [tasks]);
  const completedCount = useMemo(() => completedTaskCount(tasks), [tasks]);

  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  const select = (selection: SidebarSelection) => {
    setOpen(false);
    router.push(taskUrl(selection));
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        side={side}
        sideOffset={8}
        className={cn(
          "w-[min(28rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border bg-card p-0 text-card-foreground shadow-xl",
          className
        )}
      >
        <div className="border-b px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-xl font-bold text-primary-foreground">
              C
            </span>
            <div className="min-w-0">
              <p className="text-xl font-semibold leading-none">待办</p>
              <p className="mt-1 text-xs text-muted-foreground">选择一个范围查看对应任务</p>
            </div>
          </div>
        </div>

        <div className="max-h-[min(60dvh,34rem)] overflow-y-auto px-2 py-3">
          <div className="space-y-1">
            <TaskMenuItem
              icon={ListChecks}
              label="全部"
              count={allCount}
              onClick={() => select({ scope: "all", listId: null })}
            />
            <TaskMenuItem
              icon={Calendar}
              label="今天"
              onClick={() => select({ scope: "today", listId: null })}
            />
            <TaskMenuItem
              icon={CalendarDays}
              label="最近7天"
              onClick={() => select({ scope: "upcoming", listId: null })}
            />
          </div>

          <div className="mt-4 flex items-center justify-between px-3 pb-1">
            <span className="text-sm font-semibold text-muted-foreground">清单</span>
            <button
              type="button"
              aria-label="新建清单"
              onClick={() => {
                setOpen(false);
                if (onCreateList) void onCreateList();
                else void (async () => {
                  const name = (await showPrompt({ title: "新建清单", placeholder: "清单名称" }))?.trim();
                  if (!name) return;
                  try {
                    const list = await createList(name);
                    if (list) select({ scope: "list", listId: list.id });
                  } catch { toast({ title: "创建清单失败", variant: "destructive" }); }
                })();
              }}
              className="grid h-11 w-11 place-items-center rounded-lg text-foreground transition-colors duration-100 motion-reduce:duration-0 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-[3px] md:h-8 md:w-8"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-1">
            {loadError ? (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-destructive">
                <span role="alert" className="min-w-0 flex-1">{loadError}</span>
                <button
                  type="button"
                  onClick={retryTaskReads}
                  className="shrink-0 transition-colors hover:text-foreground"
                >
                  重试
                </button>
              </div>
            ) : loading && lists.length === 0 ? (
              <div className="px-3 py-3 text-sm text-muted-foreground">正在加载清单…</div>
            ) : lists.length === 0 ? (
              <div className="px-3 py-3 text-sm text-muted-foreground">还没有清单</div>
            ) : null}
            {lists.map((list) => (
              <TaskListMenuItem
                key={list.id}
                list={list}
                count={listTaskCount(tasks, list.id)}
                active={searchParams.get("scope") === "list" && searchParams.get("list") === list.id}
                onClick={() => select({ scope: "list", listId: list.id })}
              />
            ))}
          </div>

          <div className="mt-4 border-t pt-2">
            <TaskMenuItem
              icon={CheckCircle2}
              label="已完成"
              count={completedCount}
              onClick={() => select({ scope: "completed", listId: null })}
            />
            <TaskMenuItem
              icon={Trash2}
              label="已删除任务"
              count={tasks.filter((task) => task.deleted_at && !task.parent_task_id).length}
              onClick={() => select({ scope: "trash", listId: null })}
            />
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TaskMenuItem({
  icon: Icon,
  label,
  count,
  onClick,
}: {
  icon: typeof List;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-base text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && count > 0 && (
        <span className="tabular-nums text-sm text-muted-foreground">{count}</span>
      )}
    </button>
  );
}

function TaskListMenuItem({
  list,
  count,
  active,
  onClick,
}: {
  list: TaskList;
  count: number;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="group flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-base text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
    >
      <List className="h-5 w-5 shrink-0" style={{ color: list.color || undefined }} />
      <span className="min-w-0 flex-1 truncate">{list.name}</span>
      {count > 0 && <span className="tabular-nums text-sm text-muted-foreground">{count}</span>}
    </button>
  );
}
