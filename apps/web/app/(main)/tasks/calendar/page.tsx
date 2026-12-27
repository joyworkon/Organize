"use client";

import { Suspense, createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Inbox, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { mutateTrash } from "@/lib/trash/client";
import { CalendarQuickCreate, type CalendarCreateRange, type CalendarCreatePreview } from "@/components/tasks/calendar-quick-create";
import { TaskMonthView } from "@/components/tasks/task-month-view";
import { TaskInlineDetail } from "@/components/tasks/task-inline-detail";
import {
  CalendarUnscheduledSheet,
  CalendarUnscheduledTray,
  type UnscheduledQuickShortcut,
} from "@/components/tasks/calendar-unscheduled-tray";
import type { SidebarSelection } from "@/components/tasks/task-sidebar";
import { TaskLoadIssue } from "@/components/tasks/task-load-issue";
import { useTaskWorkspaceData, filterTasksByScope } from "@/lib/tasks/workspace";
import { computeDragReschedule } from "@/lib/tasks/reschedule";
import {
  calendarReschedulePatch,
  nextWeekStartLabel,
  rescheduleShortcutTarget,
  type CalendarRescheduleShortcut,
} from "@/lib/tasks/calendar-reschedule";
import {
  filterUnscheduledTasks,
  loadUnscheduledTrayOpen,
  saveUnscheduledTrayOpen,
  scheduleChangeLabel,
  scheduleUndoSnapshot,
  unscheduledDropLabel,
  unscheduledDropPatch,
  type CalendarUnscheduledDragState,
  type UnscheduledDropTarget,
} from "@/lib/tasks/calendar-unscheduled";
import { undoToastAction } from "@/lib/tasks/undo-toast";
import { useTaskMutations } from "@/lib/tasks/use-task-mutations";
import {
  DEFAULT_CALENDAR_VIEW_OPTIONS,
  filterCalendarTasks,
  loadCalendarViewOptions,
  saveCalendarViewOptions,
  type CalendarViewOptions,
} from "@/lib/tasks/calendar-view-options";
import {
  DEFAULT_CALENDAR_TASK_FILTER,
  applyCalendarTaskFilter,
  isCalendarFilterActive,
  loadCalendarTaskFilter,
  pruneCalendarTaskFilterTags,
  saveCalendarTaskFilter,
  type CalendarTaskFilter,
} from "@/lib/tasks/calendar-filters";
import { CalendarFilterButton, CalendarFilterChips } from "@/components/tasks/calendar-filter-bar";
import { getTaskDependencyView } from "@/lib/tasks/dependencies";
import { COUNTDOWN_LOAD_ERROR_MESSAGE, nextCountdownDaysAfterLoad, type CountdownFormValue } from "@/lib/tasks/countdown";
import { isOnline } from "@/lib/offline/network";
import { addTaskDeadLetterEntry } from "@/lib/offline/task-dead-letter";
import type { PendingTaskOp } from "@/lib/offline/task-queue";
import { hasOpenDialog, useHotkey } from "@/lib/hooks/use-hotkey";
import { calendarPanels } from "@/lib/tasks/calendar-panels";
import { TaskLinkNotice } from "@/components/tasks/task-link-notice";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { CountdownDay, Task, TaskWithTags } from "@organize/shared";
import type { TaskSchedule } from "@/components/tasks/task-date-picker";

function CalendarPageInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const clearTaskVersionsRef = useRef<() => void>(() => {});
  const { tasks, lists, tags, dependencies, loading, tagsLoaded, ownerId, loadIssue, error: taskError, refetch, setTasks, supabase } = useTaskWorkspaceData({
    onLoaded: () => clearTaskVersionsRef.current(),
  });
  const [countdowns, setCountdowns] = useState<CountdownDay[]>([]);
  const countdownsRef = useRef<CountdownDay[]>([]);
  const countdownLoadVersion = useRef(0);
  const pendingCountdowns = useRef(new Set<string>());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [addRange, setAddRange] = useState<CalendarCreateRange | null>(null);
  const [createPreview, setCreatePreview] = useState<CalendarCreatePreview | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  useEffect(() => {
    if (!createdId) return;
    const timer = setTimeout(() => setCreatedId(null), 2000);
    return () => clearTimeout(timer);
  }, [createdId]);
  const closeCreate = useCallback(() => { setAddRange(null); setCreatePreview(null); }, []);
  const [userId, setUserId] = useState<string | null>(null);
  const scope = (searchParams.get("scope") as SidebarSelection["scope"]) || "all";
  const selection = useMemo<SidebarSelection>(
    () => ({ scope, listId: scope === "list" ? searchParams.get("list") : null }),
    [scope, searchParams]
  );
  const visibleTasks = useMemo(
    () => filterTasksByScope(tasks, selection).filter((task) => !task.deleted_at),
    [selection, tasks]
  );
  const selectedTaskId = searchParams.get("task");
  const linkedTask = selectedTaskId ? tasks.find((task) => task.id === selectedTaskId) : null;
  const selectedTask = linkedTask && !linkedTask.deleted_at ? linkedTask : null;
  const selectedBlockingPrerequisites = useMemo(() => {
    if (!selectedTask) return [];
    return getTaskDependencyView(tasks, dependencies, selectedTask.id).blockingPrerequisites
      .map((task) => ({ id: task.id, title: task.title }));
  }, [dependencies, selectedTask, tasks]);

  const updateUrl = useCallback((patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(patch).forEach(([key, value]) => value === null ? params.delete(key) : params.set(key, value));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);
  const closeTask = useCallback(() => updateUrl({ task: null }), [updateUrl]);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) setUserId(session.user.id);
    });
  }, [supabase]);

  const pushDeadLetter = useCallback((op: PendingTaskOp, error: unknown) => {
    if (!userId) return false;
    return addTaskDeadLetterEntry(localStorage, userId, { op, error }).persisted;
  }, [userId]);

  const { updateTask, deleteTask, clearTaskVersions } = useTaskMutations({
    supabase,
    userId,
    tasks,
    setTasks,
    refreshTasks: refetch,
    onDeleted: closeTask,
    pushDeadLetter,
  });
  clearTaskVersionsRef.current = clearTaskVersions;

  // 显示选项：默认与历史行为一致；登录拿到 userId 后读 localStorage，改动即写回（按用户隔离）。
  const [viewOptions, setViewOptions] = useState<CalendarViewOptions>(DEFAULT_CALENDAR_VIEW_OPTIONS);
  useEffect(() => {
    setViewOptions(loadCalendarViewOptions(window.localStorage, userId));
  }, [userId]);
  const changeViewOptions = useCallback((next: CalendarViewOptions) => {
    setViewOptions(next);
    saveCalendarViewOptions(window.localStorage, userId, next);
  }, [userId]);

  // 日历筛选（标签/优先级/关键词）：默认不筛选；标签与优先级按用户持久化，关键词只留在本次会话。
  const [calendarFilter, setCalendarFilter] = useState<CalendarTaskFilter>(DEFAULT_CALENDAR_TASK_FILTER);
  const [filterOwner, setFilterOwner] = useState<string | null>(null);
  useEffect(() => {
    setFilterOwner(userId);
    setCalendarFilter(loadCalendarTaskFilter(window.localStorage, userId));
  }, [userId]);
  // 只有同一账号的一次完整读取能证实标签已被删除。先恢复该账号的筛选，再裁剪。
  useEffect(() => {
    if (loading || taskError || !tagsLoaded || !userId || filterOwner !== userId || ownerId !== userId) return;
    const next = pruneCalendarTaskFilterTags(calendarFilter, new Set(tags.map((tag) => tag.id)));
    if (next !== calendarFilter) {
      setCalendarFilter(next);
      saveCalendarTaskFilter(window.localStorage, userId, next);
    }
  }, [calendarFilter, filterOwner, loading, ownerId, tags, tagsLoaded, taskError, userId]);
  const changeCalendarFilter = useCallback((next: CalendarTaskFilter) => {
    setCalendarFilter(next);
    saveCalendarTaskFilter(window.localStorage, userId, next);
  }, [userId]);
  const clearCalendarFilter = useCallback(
    () => changeCalendarFilter({ ...DEFAULT_CALENDAR_TASK_FILTER }),
    [changeCalendarFilter]
  );

  // 工作区随侧栏、内容最大宽度与窗口变化。测外层，不让面板开关反过来影响测量。
  const screenRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const screen = screenRef.current;
    if (!screen) return;
    const measure = () => setWidth(screen.clientWidth);
    measure();
    // 窗口变化先更新面板状态，侧栏收放等元素变化再由观察器补齐。
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(screen);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);
  const [trayOpen, setTrayOpen] = useState(false);
  const [traySheetOpen, setTraySheetOpen] = useState(false);
  const [trayQuery, setTrayQuery] = useState("");
  const returnToSheet = useRef(false);
  const panels = calendarPanels(width, !!selectedTask, trayOpen);
  useEffect(() => {
    if (!panels.traySheet) setTraySheetOpen(false);
    if (!selectedTaskId && returnToSheet.current) {
      returnToSheet.current = false;
      if (panels.traySheet) setTraySheetOpen(true);
    }
  }, [panels.traySheet, selectedTaskId]);
  useEffect(() => {
    setTrayOpen(loadUnscheduledTrayOpen(window.localStorage, userId));
  }, [userId]);
  const [trayDrag, setTrayDrag] = useState<CalendarUnscheduledDragState | null>(null);
  const trayDropTargetRef = useRef<UnscheduledDropTarget | null>(null);
  // 未排期托盘与日历同一筛选口径：标题计数与列表都随之变化。
  const trayTasks = useMemo(() => applyCalendarTaskFilter(tasks, calendarFilter), [tasks, calendarFilter]);
  const unscheduledTasks = useMemo(() => filterUnscheduledTasks(trayTasks), [trayTasks]);

  // 拖入排期 / 快捷排期共用：乐观更新 + 撤销 toast；失败回滚与错误提示仍由 useTaskMutations 负责。
  const scheduleUnscheduledTask = useCallback(
    (task: TaskWithTags, target: UnscheduledDropTarget) => {
      const previous = scheduleUndoSnapshot(task);
      void updateTask(task.id, unscheduledDropPatch(target));
      const undoToast = toast({
        title: unscheduledDropLabel(target),
        action: undoToastAction(() => {
          undoToast.dismiss();
          void updateTask(task.id, previous);
        }),
      });
    },
    [updateTask]
  );

  const quickScheduleUnscheduledTask = useCallback(
    (task: TaskWithTags, shortcut: UnscheduledQuickShortcut) => {
      scheduleUnscheduledTask(task, { zone: "all-day", date: rescheduleShortcutTarget(shortcut, new Date()) });
    },
    [scheduleUnscheduledTask]
  );

  // 托盘条目持有 pointer capture，坐标上抛到这里再下发给日历视图算落点（预览在视图内渲染）。
  const handleTrayDragStart = useCallback((task: TaskWithTags, clientX: number, clientY: number) => {
    setTrayDrag({ task, clientX, clientY, moved: false });
  }, []);
  const handleTrayDragMove = useCallback((taskId: string, clientX: number, clientY: number, moved: boolean) => {
    setTrayDrag((current) =>
      current && current.task.id === taskId ? { ...current, clientX, clientY, moved } : current
    );
  }, []);
  const handleTrayDragTarget = useCallback((target: UnscheduledDropTarget | null) => {
    trayDropTargetRef.current = target;
  }, []);
  const cancelTrayDrag = useCallback(() => {
    setTrayDrag(null);
    trayDropTargetRef.current = null;
  }, []);
  const handleTrayDragEnd = useCallback(
    (task: TaskWithTags) => {
      const target = trayDropTargetRef.current;
      cancelTrayDrag();
      // 落在日历外 / 未越过阈值：静默取消，不改数据。
      if (!target) return;
      scheduleUnscheduledTask(task, target);
    },
    [cancelTrayDrag, scheduleUnscheduledTask]
  );

  // Esc 取消拖入排期；preventDefault 让「关闭详情面板」的 Esc 让位。
  useHotkey(trayDrag
    ? [{
        key: "escape",
        ctrlKey: false,
        metaKey: false,
        preventDefault: false,
        handler: (event) => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          cancelTrayDrag();
        },
      }]
    : []);

  useEffect(() => {
    if (!panels.showTray) cancelTrayDrag();
  }, [panels.showTray, cancelTrayDrag]);

  const trayToggleButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label="未排期任务"
      title="未排期任务"
      aria-pressed={panels.traySheet ? undefined : panels.showTray}
      aria-haspopup={panels.traySheet ? "dialog" : undefined}
      className="shrink-0"
      onClick={() => {
        if (panels.traySheet) {
          setTraySheetOpen(true);
          return;
        }
        if (selectedTask && !panels.roomForBoth) closeTask();
        const next = !panels.showTray;
        setTrayOpen(next);
        saveUnscheduledTrayOpen(window.localStorage, userId, next);
      }}
    >
      <Inbox className="h-4 w-4" />
      未排期
      {unscheduledTasks.length > 0 && (
        <span className="ml-0.5 rounded-full bg-muted px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-muted-foreground">
          {unscheduledTasks.length}
        </span>
      )}
    </Button>
  );

  // 工具栏插槽：未排期开关 + 日历筛选（「显示」菜单由视图自身渲染在最右）。
  const toolbarActions = (
    <>
      {trayToggleButton}
      <CalendarFilterButton filter={calendarFilter} tags={tags} onChange={changeCalendarFilter} />
    </>
  );

  // 显示选项过滤只作用于日历视图；详情面板与 URL 选择仍用全量 tasks。
  const calendarTasks = useMemo(
    () => applyCalendarTaskFilter(filterCalendarTasks(visibleTasks, viewOptions), calendarFilter),
    [visibleTasks, viewOptions, calendarFilter]
  );
  const calendarCountdowns = useMemo(
    () => (viewOptions.showCountdowns ? countdowns : []),
    [countdowns, viewOptions.showCountdowns]
  );

  // 日历内勾选完成：乐观更新走 useTaskMutations（失败自动回滚并提示），toast 提供撤销。
  const toggleTaskDone = useCallback((task: TaskWithTags) => {
    const done = task.status === "done";
    const patch: Partial<Task> = {
      status: done ? "todo" : "done",
      completed_at: done ? null : new Date().toISOString(),
    };
    void updateTask(task.id, patch);
    const undoToast = toast({
      title: done ? "任务已恢复为未完成" : "任务已完成",
      action: undoToastAction(() => {
        undoToast.dismiss();
        void updateTask(task.id, {
          status: done ? "done" : "todo",
          completed_at: done ? new Date().toISOString() : null,
        });
      }),
    });
  }, [updateTask]);

  const loadCountdowns = useCallback(async () => {
    const version = ++countdownLoadVersion.current;
    let data: readonly CountdownDay[] | null | undefined;
    let error: unknown = null;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const result = await supabase
        .from("countdown_days")
        .select("*")
        .eq("user_id", user.id)
        .is("deleted_at", null);
      data = result.data as CountdownDay[] | null;
      error = result.error;
    } catch (caughtError) {
      error = caughtError;
    }
    if (version !== countdownLoadVersion.current || pendingCountdowns.current.size) return;
    const plan = nextCountdownDaysAfterLoad({ previous: countdownsRef.current, data, error });
    countdownsRef.current = plan.days;
    setCountdowns(plan.days);
    setLoadError(plan.loadError);
    if (plan.loadError && isOnline()) {
      toast({ title: "倒数日加载失败", description: plan.loadError, variant: "destructive" });
    }
  }, [supabase]);

  useEffect(() => {
    void loadCountdowns();
    const reload = () => void loadCountdowns();
    window.addEventListener("organize:countdown-changed", reload);
    return () => window.removeEventListener("organize:countdown-changed", reload);
  }, [loadCountdowns]);

  const mutateCountdown = useCallback(async (id: string, patch?: CountdownFormValue, optimistic = false): Promise<boolean> => {
    if (pendingCountdowns.current.has(id)) return false;
    const previous = countdownsRef.current.find((item) => item.id === id);
    if (!previous) return false;
    pendingCountdowns.current.add(id);
    ++countdownLoadVersion.current;
    const apply = (next: CountdownDay[]) => { countdownsRef.current = next; setCountdowns(next); };
    // 拖拽即刻反映；表单编辑/删除等服务端确认后再卸载，失败仍保住锚点与输入。
    if (patch && optimistic) apply(countdownsRef.current.map((item) => item.id === id ? { ...item, ...patch } : item));
    try {
      if (patch || process.env.NEXT_PUBLIC_MOCK_BACKEND === "true") {
        const result = await supabase.from("countdown_days")
          .update(patch ?? { deleted_at: new Date().toISOString() }).eq("id", id);
        if (result.error) throw result.error;
      } else {
        const affected = await mutateTrash("countdown", [id], "soft_delete");
        if (!affected) throw new Error("倒数日未删除，请重试");
      }
      if (patch && !optimistic) apply(countdownsRef.current.map((item) => item.id === id ? { ...item, ...patch } : item));
      if (!patch) apply(countdownsRef.current.filter((item) => item.id !== id));
      toast({ title: patch ? "倒数日已更新" : "倒数日已移入垃圾箱" });
      return true;
    } catch (error) {
      if (patch && optimistic) apply(countdownsRef.current.map((item) => item.id === id ? previous : item));
      toast({ title: patch ? "保存失败" : "删除失败", description: (error as { message?: string })?.message, variant: "destructive" });
      return false;
    } finally {
      pendingCountdowns.current.delete(id);
      ++countdownLoadVersion.current;
      // 成功/回滚后统一重载；最后一个并发写入完成时查询包含全部最终结果。
      window.dispatchEvent(new CustomEvent("organize:countdown-changed"));
    }
  }, [supabase]);

  const rescheduleTask = useCallback(
    async (taskId: string, date: Date) => {
      const task = tasks.find((item) => item.id === taskId);
      // 整段平移：保留时长，避免 end < start 违反 tasks_schedule_order_check
      const patch = computeDragReschedule({
        schedule_start_at: task?.schedule_start_at ?? task?.due_date ?? null,
        schedule_end_at: task?.schedule_end_at ?? null,
        target: date,
      });
      if (!task) {
        await updateTask(taskId, patch);
        return;
      }
      // 与快捷改期一致：乐观更新 + 撤销 toast（失败回滚仍由 useTaskMutations 负责）。
      const previous = scheduleUndoSnapshot(task);
      const label = scheduleChangeLabel(task, {
        schedule_start_at: patch.schedule_start_at,
        schedule_end_at: patch.schedule_end_at,
        all_day: task.all_day,
      });
      void updateTask(taskId, patch);
      if (label) {
        const undoToast = toast({
          title: label,
          action: undoToastAction(() => {
            undoToast.dismiss();
            void updateTask(taskId, previous);
          }),
        });
      }
    },
    [tasks, updateTask]
  );

  const updateTaskSchedule = useCallback(
    async (taskId: string, schedule: TaskSchedule) => {
      const task = tasks.find((item) => item.id === taskId);
      const previous = task ? scheduleUndoSnapshot(task) : null;
      const label = task
        ? scheduleChangeLabel(task, {
            schedule_start_at: schedule.schedule_start_at,
            schedule_end_at: schedule.schedule_end_at,
            all_day: schedule.all_day,
          })
        : null;
      const mutation = updateTask(taskId, {
        schedule_start_at: schedule.schedule_start_at,
        schedule_end_at: schedule.schedule_end_at,
        all_day: schedule.all_day,
        timezone: schedule.timezone,
        recurrence_rule: schedule.recurrence_rule,
      });
      // 拖动改期 / 调时长 / 全天⇄定时互转 / 弹层改期统一给撤销（与快捷改期同样式）。
      if (previous && label) {
        const undoToast = toast({
          title: label,
          action: undoToastAction(() => {
            undoToast.dismiss();
            void updateTask(taskId, previous);
          }),
        });
      }
      await mutation;
    },
    [tasks, updateTask]
  );

  // 右键/长按菜单的改期快捷项：整日平移保留时刻与时长；清除日期从日历移除。两者都可撤销。
  const rescheduleTaskShortcut = useCallback(
    (task: TaskWithTags, shortcut: CalendarRescheduleShortcut) => {
      const weekStart = viewOptions.weekStart;
      const patch = calendarReschedulePatch(task, shortcut, new Date(), weekStart);
      if (!patch) return;
      const previous = {
        schedule_start_at: task.schedule_start_at ?? null,
        schedule_end_at: task.schedule_end_at ?? null,
        due_date: task.due_date ?? null,
      };
      void updateTask(task.id, patch);
      const title =
        shortcut === "clear" ? "已从日历移除"
        : shortcut === "today" ? "已改期到今天"
        : shortcut === "tomorrow" ? "已改期到明天"
        : `已改期到${nextWeekStartLabel(weekStart)}`;
      const undoToast = toast({
        title,
        action: undoToastAction(() => {
          undoToast.dismiss();
          void updateTask(task.id, previous);
        }),
      });
    },
    [updateTask, viewOptions]
  );

  // 菜单「复制一份」：与任务详情的创建副本同一 insert 路径（标题加「副本」，重复规则不带走）。
  const duplicateTask = useCallback(
    async (task: TaskWithTags) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({ title: "登录状态未知，无法创建副本", variant: "destructive" });
        return;
      }
      const result = await supabase
        .from("tasks")
        .insert({
          id: crypto.randomUUID(),
          user_id: user.id,
          title: `${task.title} 副本`,
          description: task.description,
          status: "todo",
          priority: task.priority,
          category: task.category,
          list_id: task.list_id || null,
          is_pinned: false,
          sort_order: 0,
          schedule_start_at: task.schedule_start_at || task.due_date || null,
          schedule_end_at: task.schedule_end_at || null,
          all_day: task.all_day || false,
          timezone: task.timezone || null,
          recurrence_rule: null,
          reading_item_id: task.reading_item_id,
          note_id: null,
        })
        .select("*")
        .single();
      if (result.error || !result.data) {
        toast({ title: "创建副本失败", description: result.error?.message, variant: "destructive" });
        return;
      }
      setTasks((current) => [...current.filter((item) => item.id !== result.data.id), { ...result.data, tags: [] } as TaskWithTags]);
      window.dispatchEvent(new CustomEvent("organize:tasks-changed"));
      toast({ title: "副本已创建" });
    },
    [setTasks, supabase]
  );

  useHotkey([
    {
      key: "escape",
      ctrlKey: false,
      metaKey: false,
      // 不默认 preventDefault：添加弹层、菜单和拖拽取消都要先收到 Esc。
      preventDefault: false,
      handler: (event) => {
        if (event.defaultPrevented || hasOpenDialog() || !selectedTaskId) return;
        event.preventDefault();
        closeTask();
      },
    },
  ]);

  return (
    <div ref={screenRef} className="organize-task-screen organize-calendar-screen relative flex min-h-0 w-full overflow-hidden bg-background text-foreground">
      <div className={cn("relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden", panels.detailOnly ? "hidden" : "flex")}>
        {selectedTaskId && !selectedTask && !loading && (
          <TaskLinkNotice issue={loadIssue} failed={!!taskError} stale={tasks.length > 0} deleted={!!linkedTask?.deleted_at} returnLabel="返回日历"
            onClose={closeTask} onRetry={() => void refetch()} />
        )}
        {loadIssue && !(selectedTaskId && !selectedTask && !loading) && (
          <TaskLoadIssue issue={loadIssue} loading={loading} stale={!!taskError && !!tasks.length} />
        )}
        {/* 刷新时用遮罩而非卸载视图：保住周/月/日视图的内部状态（如当前模式与拖拽） */}
        {loading && (
          <div className="absolute inset-0 z-20 grid place-items-center rounded-lg bg-background/60">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}
        {loadError && (
          <div className="mx-2 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2" role="alert">
            <p className="min-w-0 text-xs text-destructive">{COUNTDOWN_LOAD_ERROR_MESSAGE}</p>
            <Button size="sm" variant="outline" className="shrink-0" onClick={() => void loadCountdowns()}>
              重试
            </Button>
          </div>
        )}
        <TaskMonthView
          inactive={panels.detailOnly}
          tasks={calendarTasks}
          countdowns={calendarCountdowns}
          onUpdateCountdown={mutateCountdown}
          onDeleteCountdown={(id) => mutateCountdown(id)}
          onTaskClick={(task) => updateUrl({ task: task.id })}
          onToggleTaskDone={toggleTaskDone}
          onRescheduleTask={rescheduleTask}
          onUpdateTaskSchedule={updateTaskSchedule}
          onRescheduleTaskShortcut={rescheduleTaskShortcut}
          onDuplicateTask={(task) => void duplicateTask(task)}
          onDeleteTask={(taskId) => void deleteTask(taskId)}
          viewOptions={viewOptions}
          onViewOptionsChange={changeViewOptions}
          toolbarAction={toolbarActions}
          calendarFilterBar={
            <CalendarFilterChips
              filter={calendarFilter}
              tags={tags}
              onChange={changeCalendarFilter}
              onClear={clearCalendarFilter}
            />
          }
          calendarFilterActive={isCalendarFilterActive(calendarFilter)}
          onClearCalendarFilter={clearCalendarFilter}
          unscheduledDrag={trayDrag}
          onUnscheduledDragTarget={handleTrayDragTarget}
          createPreview={createPreview}
          createdId={createdId}
          onDateClick={(start, end, anchor, allDay) => {
            if (addRange) return; // An in-flight create keeps its original range and anchor.
            // 详情打开时，点日历空白只关闭面板，与 ✕ / Esc 一样回到当前视图。
            if (selectedTaskId) {
              closeTask();
              return;
            }
            setAddRange({ start, end, anchor, allDay });
          }}
        />
        {addRange && <CalendarQuickCreate
          range={addRange}
          onClose={closeCreate}
          onPreviewChange={setCreatePreview}
          onTaskCreated={(task: TaskWithTags, more) => {
            setTasks((current) => [...current.filter((item) => item.id !== task.id), task]);
            setCreatedId(task.id);
            // 新任务不满足当前筛选时不能"凭空消失"：提示并可一键清除筛选。
            if (isCalendarFilterActive(calendarFilter) && !applyCalendarTaskFilter([task], calendarFilter).length) {
              toast({
                title: "已创建，但被当前筛选隐藏",
                action: createElement(
                  "button",
                  {
                    type: "button",
                    className:
                      "rounded-md border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent",
                    onClick: clearCalendarFilter,
                  },
                  "清除筛选"
                ),
              });
            }
            // A chosen list/date may fall outside the current sidebar scope.
            // Reveal the saved event in its destination instead of silently hiding it.
            const patch: Record<string, string | null> = more ? { task: task.id } : {};
            if (!filterTasksByScope([task], selection).length) {
              patch.scope = task.list_id ? "list" : "all";
              patch.list = task.list_id ?? null;
            }
            if (Object.keys(patch).length) updateUrl(patch);
          }}
          onCountdownCreated={(day) => {
            const next = [...countdownsRef.current.filter((item) => item.id !== day.id), day];
            ++countdownLoadVersion.current;
            countdownsRef.current = next;
            setCountdowns(next);
            setCreatedId(day.id);
          }}
          supabase={supabase}
          lists={lists}
          defaultListId={selection.scope === "list" ? selection.listId : null}
        />}
      </div>
      {panels.showTray && (
        <CalendarUnscheduledTray
          query={trayQuery}
          onQueryChange={setTrayQuery}
          tasks={trayTasks}
          onOpenTask={(task) => updateUrl({ task: task.id })}
          onQuickSchedule={quickScheduleUnscheduledTask}
          dragCallbacks={{
            onDragStart: handleTrayDragStart,
            onDragMove: handleTrayDragMove,
            onDragEnd: handleTrayDragEnd,
            onDragCancel: cancelTrayDrag,
            dragTaskId: trayDrag?.task.id ?? null,
          }}
        />
      )}
      {selectedTask && (
        <TaskInlineDetail
          paneWidth={panels.detailWidth}
          task={selectedTask}
          lists={lists}
          onUpdate={updateTask}
          onDelete={deleteTask}
          onClose={closeTask}
          onOpenTask={(taskId) => updateUrl({ task: taskId })}
          onOpenFullPage={(taskId) => router.push(`/tasks/${taskId}`)}
          blockingPrerequisites={selectedBlockingPrerequisites}
        />
      )}
      <CalendarUnscheduledSheet
        open={traySheetOpen && panels.traySheet && !selectedTask}
        onOpenChange={setTraySheetOpen}
        query={trayQuery}
        onQueryChange={setTrayQuery}
        tasks={trayTasks}
        onOpenTask={(task) => {
          returnToSheet.current = true;
          setTraySheetOpen(false);
          updateUrl({ task: task.id });
        }}
        onQuickSchedule={quickScheduleUnscheduledTask}
      />
    </div>
  );
}

export default function CalendarPage() {
  return (
    <Suspense fallback={<div className="grid h-40 place-items-center text-muted-foreground"><CalendarDays className="mr-2 h-5 w-5 animate-pulse" />加载中…</div>}>
      <CalendarPageInner />
    </Suspense>
  );
}
