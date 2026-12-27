"use client";

// 资料库「稍后读」视图（阶段 C）：原 /library 列表能力原样保留——
// 状态 tab、标签筛选、智能排序、置顶、卡片、进度、多选批量。
// 快速添加条由页级统一输入框取代（能力覆盖：单链接 / 多链接逐条收集）；
// Esc 的多选退出经 registerEscape 上报给页面统一热键（保持旧 if/else 语义）。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { appEvents } from "@/lib/plugin/events";
import { ReadingCard } from "@/components/reading/reading-card";
import { VirtualList } from "@/components/ui/virtual-list";
import { Button } from "@/components/ui/button";
import { TagFilter } from "@/components/tags/tag-filter";
import { TagSelector } from "@/components/tags/tag-selector";
import { useAllTags } from "@/components/tags/use-tags";
import { BatchActionsBar } from "@/components/batch-actions-bar";
import { useSelection } from "@/hooks/use-selection";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { ReadingItem, ReadingStatus, Tag } from "@organize/shared";
import {
  BookOpen,
  Clock,
  CheckCircle2,
  Filter,
  ListChecks,
  Trash2,
  Pin,
  Sparkles,
} from "@/components/icons";
import Link from "next/link";
import { filterByPageSearch } from "@/lib/search/page-search";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { mutateTrash } from "@/lib/trash/client";
import { isOnline } from "@/lib/offline/network";
import {
  READING_LIST_LOAD_ERROR_MESSAGE,
  READING_TAG_FILTER_ERROR_MESSAGE,
  nextReadingItemsAfterLoad,
  nextReadingItemsAfterTagScope,
} from "@/lib/reading/list-load";
import { nextReadingStatsAfterLoad } from "@/lib/reading/stats-load";
import type { ReadingStats } from "@/lib/reading/stats-load";

type FilterStatus = "all" | ReadingStatus;
type SmartSortOption = "smart" | "newest" | "oldest" | "reading" | "progress";

const SORT_STORAGE_KEY = "organize:sort-reading";

const sortOptions: { value: SmartSortOption; label: string }[] = [
  { value: "smart", label: "智能推荐" },
  { value: "newest", label: "最新保存" },
  { value: "oldest", label: "最早保存" },
  { value: "reading", label: "阅读中优先" },
  { value: "progress", label: "进度低优先" },
];

const filterTabs: { value: FilterStatus; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "unread", label: "未读" },
  { value: "reading", label: "在读" },
  { value: "read", label: "已读" },
];

const PAGE_SIZE = 30;

function calculateSmartScore(item: ReadingItem, now: number): number {
  let score = 0;
  if (item.is_pinned) score += 1000;
  if (item.reading_status === "reading") score += 50;
  if (item.reading_status === "unread") score += 20;
  const ageMs = now - new Date(item.created_at).getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  if (ageDays < 1) score += 30;
  else if (ageDays < 3) score += 15;
  else if (ageDays < 7) score += 5;
  else if (ageDays < 30) score += 1;
  const progress = item.reading_progress || 0;
  if (progress > 0 && progress < 0.3) score += 25;
  else if (progress < 0.8) score += 10;
  if (item.reading_status === "read") score -= 500;
  return score;
}

function sortItems(items: ReadingItem[], sortOption: SmartSortOption): ReadingItem[] {
  const now = Date.now();
  return [...items].sort((a, b) => {
    if (sortOption === "smart") {
      const scoreA = calculateSmartScore(a, now);
      const scoreB = calculateSmartScore(b, now);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortOption === "newest") {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortOption === "oldest") {
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    }
    if (sortOption === "reading") {
      const statusOrder: Record<ReadingStatus, number> = { reading: 0, unread: 1, read: 2 };
      const orderA = statusOrder[a.reading_status];
      const orderB = statusOrder[b.reading_status];
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    if (sortOption === "progress") {
      const statusOrder: Record<ReadingStatus, number> = { unread: 0, reading: 1, read: 2 };
      const orderA = statusOrder[a.reading_status];
      const orderB = statusOrder[b.reading_status];
      if (orderA !== orderB) return orderA - orderB;
      const progressA = a.reading_progress || 0;
      const progressB = b.reading_progress || 0;
      if (progressA !== progressB) return progressA - progressB;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    return 0;
  });
}

export interface ReadingViewProps {
  /** 页头 PageSearch 的输入 */
  search: string;
  /** 统一输入框/物料导入入库后递增，触发刷新 */
  refreshTick: number;
  /** 页面统一注册 Esc：返回 true 表示已消费（退出多选） */
  registerEscape: (handler: (() => boolean) | null) => void;
}

export function ReadingView({ search, refreshTick, registerEscape }: ReadingViewProps) {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<ReadingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  /** 列表加载失败（在线时）：无已加载内容显示错误 + 重试，而不是「还没有保存的内容」 */
  const [loadError, setLoadError] = useState<string | null>(null);

  const searchParams = useSearchParams();
  const requestedStatus = searchParams.get("status");
  const filter: FilterStatus = requestedStatus === "unread" || requestedStatus === "reading" || requestedStatus === "read" ? requestedStatus : "all";
  const [toolsOpen, setToolsOpen] = useState(false);
  const [smartSort, setSmartSort] = useState<SmartSortOption>("smart");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);

  // 标签筛选与 ?tags= 双向同步：URL 是入口（侧边栏标签快捷列表带参进入），
  // 手动改筛选 chip 时也回写 URL（router.replace 不产生历史记录），
  // 保证侧边栏高亮与地址栏分享出去的筛选状态始终一致
  const router = useRouter();
  const pathname = usePathname();
  const setFilter = (next: FilterStatus) => {
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("status"); else params.set("status", next);
    router.replace(`${pathname}${params.size ? `?${params}` : ""}`, { scroll: false });
  };
  const urlTagIds = searchParams.get("tags");
  useEffect(() => {
    setSelectedTagIds(urlTagIds ? urlTagIds.split(",").filter(Boolean) : []);
  }, [urlTagIds]);

  const changeTagFilter = useCallback(
    (ids: string[]) => {
      setSelectedTagIds(ids);
      const params = new URLSearchParams(searchParams.toString());
      if (ids.length > 0) params.set("tags", ids.join(","));
      else params.delete("tags");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SORT_STORAGE_KEY);
      if (saved && ["smart", "newest", "oldest", "reading", "progress"].includes(saved)) {
        setSmartSort(saved as SmartSortOption);
      }
    } catch {}
  }, []);

  // null = 从未成功加载过（分段计数显示「—」而不是假 0）；曾成功后失败保留上次数字
  const [stats, setStats] = useState<ReadingStats | null>(null);
  /** 计数查询失败：非空时计数不可信，给 title + 一行小字提示 */
  const [statsError, setStatsError] = useState<string | null>(null);

  const selection = useSelection<ReadingItem>();
  const { selectedIds, isSelectMode, toggle, selectAll, clear, isSelected } = selection;

  const { tags: allTags, refresh: refreshTags } = useAllTags();

  const itemsLenRef = useRef(0);
  itemsLenRef.current = items.length;
  /** 上次成功快照的引用读取：fetchItems 闭包里取 previous，避免把 items 加进 deps 造成重载循环 */
  const itemsRef = useRef<ReadingItem[]>([]);
  itemsRef.current = items;
  /** 同上：fetchStats 闭包里取 previous 计数，避免把 stats 加进 deps 造成重复拉取 */
  const statsRef = useRef<ReadingStats | null>(null);
  statsRef.current = stats;

  const reqIdRef = useRef(0);

  const showCheckbox = selectionMode || isSelectMode;

  const fetchItems = useCallback(
    async (append: boolean) => {
      const myReqId = ++reqIdRef.current;
      if (!append) setLoading(true);
      else setLoadingMore(true);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      let scopedIds: string[] | null = null;
      if (selectedTagIds.length > 0) {
        const { data: tagRows, error: tagError } = await supabase
          .from("item_tags")
          .select("item_id")
          .in("tag_id", selectedTagIds);
        if (reqIdRef.current !== myReqId) return;
        // 筛选前置查询失败：保留上次列表并报错，不得伪装成「没有找到匹配的内容」
        const scope = nextReadingItemsAfterTagScope({
          previous: itemsRef.current,
          tagRows,
          tagError,
        });
        if (scope.status === "error") {
          setLoadError(scope.loadError);
          setLoading(false);
          setLoadingMore(false);
          // 离线时的失败是预期行为，由顶栏离线角标表达，不另弹 toast
          if (isOnline()) {
            toast({ title: READING_TAG_FILTER_ERROR_MESSAGE, variant: "destructive" });
          }
          return;
        }
        if (scope.status === "empty") {
          setItems([]);
          setTotal(0);
          setHasMore(false);
          setLoadError(null);
          setLoading(false);
          setLoadingMore(false);
          return;
        }
        scopedIds = scope.scopedIds;
      }

      let query = supabase
        .from("reading_items")
        .select("*, tags:tags!item_tags(*)", { count: "exact" })
        .eq("user_id", user.id);

      if (filter !== "all") query = query.eq("reading_status", filter);
      const q = search.trim();
      if (q) {
        const safeQ = q.replace(/[,()\\]/g, " ");
        query = query.or(
          `title.ilike.%${safeQ}%,excerpt.ilike.%${safeQ}%,content.ilike.%${safeQ}%`
        );
      }
      if (scopedIds) query = query.in("id", scopedIds);

      query = query
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false });

      const offset = append ? itemsLenRef.current : 0;
      query = query.range(offset, offset + PAGE_SIZE - 1);

      const { data, count, error } = await query;
      if (reqIdRef.current !== myReqId) return;
      if (error || data === null) {
        if (append) {
          // 追加失败：已有列表原样保留，仅提示本页失败（对齐 memos），不静默
          if (isOnline()) toast({ title: "加载更多失败", variant: "destructive" });
        } else {
          // 整页失败：保留上次成功快照 + 错误态与重试，不伪装成「还没有保存的内容」
          const plan = nextReadingItemsAfterLoad({
            previous: itemsRef.current,
            data: null,
            error,
          });
          setItems(plan.items);
          setLoadError(plan.loadError);
          if (isOnline()) {
            toast({ title: READING_LIST_LOAD_ERROR_MESSAGE, variant: "destructive" });
          }
        }
        setLoading(false);
        setLoadingMore(false);
        return;
      }
      const next = (data || []) as unknown as ReadingItem[];
      if (append) {
        setItems((prev) => [...prev, ...next]);
      } else {
        setItems(next);
        setLoadError(null);
      }
      setTotal(count ?? 0);
      setHasMore(next.length === PAGE_SIZE);
      setLoading(false);
      setLoadingMore(false);
    },
    [supabase, filter, search, selectedTagIds]
  );

  const fetchStats = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase
      .from("reading_items")
      .select("reading_status")
      .eq("user_id", user.id);
    // 查询失败不得把计数伪装成全 0：从未成功显示「—」，曾成功保留上次数字
    const plan = nextReadingStatsAfterLoad({
      previous: statsRef.current,
      data,
      error,
    });
    setStats(plan.stats);
    setStatsError(plan.statsError);
  }, [supabase]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchItems(false);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search, selectedTagIds, refreshTick]);

  const sortedItems = useMemo(() => {
    // 页内搜索最终口径在客户端收口：服务端只能按标题/摘要/正文 ilike，
    // 标签命中与 mock 后端（不实现 ilike）都靠这一层补齐
    const searched = filterByPageSearch(items, search, (item) => ({
      title: item.title,
      tags: item.tags,
      extra: [item.excerpt, item.url],
    }));
    return sortItems(searched, smartSort);
  }, [items, search, smartSort]);

  const handleSortChange = (value: SmartSortOption) => {
    setSmartSort(value);
    try {
      localStorage.setItem(SORT_STORAGE_KEY, value);
    } catch {}
  };

  useEffect(() => {
    fetchStats();
  }, [fetchStats, refreshTick]);

  const loadMore = () => fetchItems(true);

  /** 加载失败后的重试：清错后重新拉取（清掉后会短暂回到骨架屏） */
  const retry = useCallback(() => {
    setLoadError(null);
    void fetchItems(false);
  }, [fetchItems]);

  const exitSelection = useCallback(() => {
    clear();
    setSelectionMode(false);
  }, [clear]);

  // Esc 的多选退出上报给页面统一热键（保持「先退出多选、再清空搜索」的旧 if/else 语义）
  useEffect(() => {
    registerEscape(() => {
      if (!showCheckbox) return false;
      exitSelection();
      return true;
    });
    return () => registerEscape(null);
  }, [registerEscape, showCheckbox, exitSelection]);

  const updateStatus = async (id: string, status: ReadingStatus) => {
    const { error } = await supabase
      .from("reading_items")
      .update({ reading_status: status })
      .eq("id", id);
    if (!error) {
      const previous = items.find((it) => it.id === id)?.reading_status;
      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, reading_status: status } : it))
      );
      // 事件发射是副作用，放在 setState 更新器外面（项目约定）
      if (previous && previous !== status) {
        appEvents.emit("reading:status-changed", { itemId: id, from: previous, to: status });
      }
      fetchStats();
    } else if (isOnline()) {
      toast({
        title: "更新阅读状态失败",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const deleteItem = async (id: string) => {
    const removedItem = items.find((it) => it.id === id);
    try {
      await mutateTrash("reading_item", [id], "soft_delete");
      setItems((prev) => prev.filter((it) => it.id !== id));
      fetchStats();
      const createdToast = toast({
        title: "文章已移入垃圾箱",
        action: (
          <button
            type="button"
            className="rounded-md border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            onClick={async () => {
              createdToast.dismiss();
              try {
                await mutateTrash("reading_item", [id], "restore");
                if (removedItem) {
                  setItems((prev) => (prev.some((it) => it.id === id) ? prev : [removedItem, ...prev]));
                } else {
                  void fetchItems(false);
                }
                fetchStats();
                toast({ title: "已恢复文章" });
              } catch {
                toast({ title: "恢复失败，请在垃圾箱中重试", variant: "destructive" });
              }
            }}
          >
            撤销
          </button>
        ),
      });
    } catch (error) {
      toast({
        title: "删除失败",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  const togglePin = async (id: string, pinned: boolean) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, is_pinned: pinned } : it))
    );
    const { error } = await supabase
      .from("reading_items")
      .update({ is_pinned: pinned })
      .eq("id", id);
    if (error) {
      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, is_pinned: !pinned } : it))
      );
      if (isOnline()) {
        toast({
          title: pinned ? "置顶失败" : "取消置顶失败",
          description: error.message,
          variant: "destructive",
        });
      }
    }
  };

  const handleTagsApplied = (id: string, tagNames: string[]) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const existingNames = new Set((it.tags || []).map((t) => t.name));
        const newTags = [
          ...(it.tags || []),
          ...tagNames
            .filter((n) => !existingNames.has(n))
            .map((n) => ({ id: `temp:${n}`, user_id: it.user_id, name: n })),
        ];
        return { ...it, tags: newTags };
      })
    );
    refreshTags();
  };

  const handleToggleSelect = useCallback(
    (id: string, checked: boolean) => {
      if (checked) {
        selection.select(id);
      } else {
        selection.deselect(id);
      }
    },
    [selection]
  );

  const handleCardClick = useCallback(
    (e: React.MouseEvent, id: string) => {
      if (showCheckbox) {
        e.preventDefault();
        e.stopPropagation();
        toggle(id);
      }
    },
    [showCheckbox, toggle]
  );

  const batchUpdateStatus = async (status: ReadingStatus, label: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const count = ids.length;
    try {
      const res = await fetch("/api/reading-items/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action: "status", reading_status: status }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((it) => (selectedIds.has(it.id) ? { ...it, reading_status: status } : it))
        );
        exitSelection();
        fetchStats();
        toast({ title: `已标记 ${count} 篇为${label}` });
      } else if (isOnline()) {
        toast({ title: "批量更新状态失败", variant: "destructive" });
      }
    } catch (error) {
      if (isOnline()) {
        toast({
          title: "批量更新状态失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "destructive",
        });
      }
    }
  };

  const batchTogglePin = async (pinned: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const count = ids.length;
    const { error } = await supabase
      .from("reading_items")
      .update({ is_pinned: pinned })
      .in("id", ids);
    if (!error) {
      setItems((prev) =>
        prev.map((it) => (selectedIds.has(it.id) ? { ...it, is_pinned: pinned } : it))
      );
      exitSelection();
      toast({ title: `已${pinned ? "置顶" : "取消置顶"} ${count} 篇文章` });
    } else if (isOnline()) {
      toast({
        title: "批量置顶失败",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const batchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!confirm(`将选中的 ${ids.length} 篇文章移入垃圾箱？`)) return;
    const count = ids.length;
    try {
      await mutateTrash("reading_item", ids, "soft_delete");
      setItems((prev) => prev.filter((it) => !selectedIds.has(it.id)));
      exitSelection();
      fetchStats();
      toast({ title: `${count} 篇文章已移入垃圾箱` });
    } catch (error) {
      toast({
        title: "批量删除失败",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  const batchAddTag = async (tag: Pick<Tag, "id" | "name">) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      let tagId = tag.id;
      if (tagId?.startsWith("new:")) {
        const createRes = await fetch("/api/tags", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: tag.name }),
        });
        if (!createRes.ok) {
          if (isOnline()) toast({ title: "创建标签失败", variant: "destructive" });
          return;
        }
        const created = await createRes.json();
        tagId = created.id as string;
      }
      if (!tagId) return;

      const count = ids.length;
      const res = await fetch("/api/reading-items/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, tag_id: tagId }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((it) =>
            selectedIds.has(it.id)
              ? {
                  ...it,
                  tags:
                    it.tags?.some((t) => t.id === tagId)
                      ? it.tags
                      : [...(it.tags || []), { id: tagId!, name: tag.name } as Tag],
                }
              : it
          )
        );
        exitSelection();
        refreshTags();
        toast({ title: `已为 ${count} 篇文章添加标签` });
      } else if (isOnline()) {
        toast({ title: "批量添加标签失败", variant: "destructive" });
      }
    } catch (error) {
      if (isOnline()) {
        toast({
          title: "批量添加标签失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "destructive",
        });
      }
    }
  };

  const cardProps = (item: ReadingItem) => ({
    item,
    onStatusChange: updateStatus,
    onDelete: deleteItem,
    selected: isSelected(item.id),
    onSelectChange: showCheckbox ? handleToggleSelect : undefined,
    selectionMode: selectionMode || isSelectMode,
    onTogglePin: togglePin,
    onTagsApplied: handleTagsApplied,
  });

  return (
    <div className="space-y-2 md:space-y-4">
      <div className="mobile-toolbar flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 md:flex-none">
          <div role="group" aria-label="阅读状态" className="flex min-w-0 flex-1 items-center overflow-x-auto rounded-lg bg-muted p-0.5 md:flex-none md:gap-1 md:p-1">
            {filterTabs.map((tab) => {
              const count = stats === null ? "—" : tab.value === "all" ? stats.total : stats[tab.value];
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setFilter(tab.value)}
                  aria-pressed={filter === tab.value}
                  className={cn(
                    "inline-flex min-h-11 min-w-11 flex-1 flex-wrap items-center justify-center gap-x-1 whitespace-nowrap rounded-md px-1 text-sm font-medium transition-colors md:min-h-8 md:flex-none md:flex-nowrap md:px-3",
                    filter === tab.value
                      ? "bg-background shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                  <span className="text-xs tabular-nums text-muted-foreground" title={statsError ?? undefined}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label={`筛选、排序与多选${selectedTagIds.length ? `，已选 ${selectedTagIds.length} 个标签` : ""}`}
            aria-expanded={toolsOpen}
            aria-controls="library-reading-tools"
            onClick={() => setToolsOpen((open) => !open)}
            className={cn("relative grid h-11 w-11 shrink-0 place-items-center rounded-lg md:hidden",
              toolsOpen || showCheckbox || selectedTagIds.length > 0 ? "bg-muted text-foreground" : "text-muted-foreground")}
          >
            <Filter className="h-4 w-4" />
            {(selectedTagIds.length > 0 || smartSort !== "smart") && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-foreground" />
            )}
          </button>
        </div>
        <div id="library-reading-tools" className={cn(
          "mobile-toolbar-actions w-full flex-wrap items-center justify-between gap-2 md:flex md:w-auto",
          toolsOpen ? "flex" : "hidden",
        )}>
          {allTags.length > 0 && (
            <TagFilter
              options={allTags}
              selectedIds={selectedTagIds}
              onChange={changeTagFilter}
            />
          )}
          <Select value={smartSort} onValueChange={handleSortChange}>
            <SelectTrigger aria-label="排序方式" className="w-auto sm:w-[140px] h-9 gap-1.5 sm:gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant={showCheckbox ? "default" : "ghost"}
            size="sm"
            className="gap-1.5"
            onClick={() => {
              if (showCheckbox) {
                exitSelection();
              } else {
                setSelectionMode(true);
              }
            }}
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>{showCheckbox ? "退出多选" : "多选"}</span>
          </Button>
        </div>
      </div>

      {/* 计数查询失败：不伪装成 0，一行小字说明（其它操作触发的 fetchStats 会自然重试） */}
      {statsError && (
        <p className="text-xs text-muted-foreground" role="status">
          {statsError}
        </p>
      )}

      {isSelectMode && (
        <BatchActionsBar
          selectedCount={selectedIds.size}
          totalCount={sortedItems.length}
          onClear={exitSelection}
          onSelectAll={() => selectAll(sortedItems.map((i) => i.id))}
          typeLabel="篇文章"
          actions={
            <>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => batchUpdateStatus("read", "已读")} title="标为已读">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">标为已读</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => batchUpdateStatus("unread", "未读")} title="标为未读">
                <Clock className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">标为未读</span>
              </Button>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => batchTogglePin(true)} title="置顶">
                <Pin className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">置顶</span>
              </Button>
              <TagSelector
                selected={[]}
                options={allTags}
                onChange={(next) => {
                  const last = next[next.length - 1];
                  if (last) batchAddTag(last);
                }}
                triggerLabel="标签"
              />
              <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={batchDelete} title="删除">
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">删除</span>
              </Button>
            </>
          }
        />
      )}

      {/* 刷新失败但已有列表：保留列表 + 持久行内提示 + 就地重试（toast 会消失） */}
      {loadError && items.length > 0 && (
        <div
          className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2"
          role="alert"
        >
          <span className="text-xs text-destructive">{loadError}</span>
          <Button size="sm" variant="outline" onClick={retry}>
            重试
          </Button>
        </div>
      )}

      {/* 加载失败不得伪装成「还没有保存的内容」/「没有找到匹配的内容」：
          无快照给错误空态 + 重试；正在加载且无内容才显示骨架屏（刷新时保留旧列表不闪烁） */}
      {loading && items.length === 0 ? (
        <div className="grid gap-0" aria-busy="true" aria-label="文章加载中">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-[96px] animate-pulse rounded-lg bg-muted/60" />
          ))}
        </div>
      ) : loadError && items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={loadError}
          description="网络或服务暂时不可用，请重试"
          action={
            <Button variant="outline" onClick={retry}>
              重试
            </Button>
          }
        />
      ) : sortedItems.length === 0 ? (
        (() => {
          const hasFilter = search.trim() !== "" || selectedTagIds.length > 0 || filter !== "all";
          return (
            <EmptyState
              icon={BookOpen}
              title={hasFilter ? "没有找到匹配的内容" : "还没有保存的内容"}
              description={hasFilter ? "试试调整筛选条件" : "在上方输入框粘贴链接，或直接拖入文件"}
              action={!hasFilter ? <Button className="md:hidden" onClick={() => window.dispatchEvent(new CustomEvent("organize:quick-add", { detail: { mode: "url" } }))}>保存第一篇文章</Button> : undefined}
            />
          );
        })()
      ) : sortedItems.length > 50 ? (
        <VirtualList
          items={sortedItems}
          itemHeight={140}
          overscan={5}
          className="overflow-y-auto h-[calc(100vh-420px)]"
          renderItem={(item) => {
            const Wrapper = showCheckbox ? "div" : Link;
            const wrapperProps = showCheckbox
              ? {
                  className: "block px-0.5 py-0.5 sm:px-1 sm:py-1 cursor-pointer",
                  onClick: (e: React.MouseEvent) => handleCardClick(e, item.id),
                }
              : {
                  href: `/library/${item.id}`,
                  className: "block px-0.5 py-0.5 sm:px-1 sm:py-1",
                };
            return (
              <Wrapper key={item.id} {...wrapperProps as any}>
                <ReadingCard {...cardProps(item)} />
              </Wrapper>
            );
          }}
        />
      ) : (
        <div className="grid gap-0">
          {sortedItems.map((item) => {
            const Wrapper = showCheckbox ? "div" : Link;
            const wrapperProps = showCheckbox
              ? {
                  className: "cursor-pointer",
                  onClick: (e: React.MouseEvent) => handleCardClick(e, item.id),
                }
              : {
                  href: `/library/${item.id}`,
                };
            return (
              <Wrapper key={item.id} {...wrapperProps as any}>
                <ReadingCard {...cardProps(item)} />
              </Wrapper>
            );
          })}
        </div>
      )}

      {hasMore && !loading && (
        <div className="text-center py-4">
          <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "加载中..." : `加载更多（已显示 ${items.length} / ${total}）`}
          </Button>
        </div>
      )}
    </div>
  );
}
