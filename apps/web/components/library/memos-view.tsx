"use client";

// 资料库「速记」视图（阶段 C）：原 /memos 页能力整体搬入——
// 按日分组时间流、#标签 筛选、
// 编辑/删除/转笔记、?memo= 深链定位、organize:memos-synced 事件契约。
// compose=1 / organize:memo-compose 由页级统一输入框接管（资料库统一入口语义）。
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { parseMemoTags } from "@/lib/memos/tags";
import { MEMO_TAG_COUNTS_FALLBACK_HINT } from "@/lib/memos/tag-counts";
import { AddToCanvasButton } from "./add-to-canvas-dialog";
import { AddToCollectionsButton } from "@/components/collections/add-to-collections-button";
import type { LibraryItem } from "@organize/shared";
import { normalizeSearchText } from "@/lib/search/page-search";
import { memoDisplay } from "@/lib/memos/display";
import { useMemoFeed } from "./use-memo-feed";
import { useMemoTarget } from "./use-memo-target";
import {
  MEMO_CONVERSIONS_ERROR_HINT,
  buildMemoConversions,
  type MemoConversion,
} from "@/lib/memos/conversions";
import { browserMemoStorage } from "@/lib/memos/draft";
import { readMemoCreates, type PendingMemoCreate } from "@/lib/offline/memo-queue";
import { isImeComposing } from "@/lib/input/submit-guard";
import { emitDataChanged } from "@/lib/desktop/notch";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { Memo } from "@organize/shared";
import { Feather, Loader2, Pencil, FileText, Trash2 } from "@/components/icons";

function dateLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(date)) / 86400000);
  if (diffDays === 0) return "今天";
  if (diffDays === 1) return "昨天";
  return date.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

// 按 #标签 高亮渲染内容，点标签即筛选
function renderContent(content: string, onTagClick: (tag: string) => void) {
  return content.split(/(#[^\s#]+)/g).map((part, index) => {
    if (!part.startsWith("#")) return <span key={index}>{part}</span>;
    const tag = parseMemoTags(part)[0];
    return (
      <button
        key={index}
        type="button"
        onClick={() => tag && onTagClick(tag)}
        className="text-primary hover:underline"
      >
        {part}
      </button>
    );
  });
}

/** 速记 → 资料库统一条目（「添加到画布」按统一条目取标题/摘要） */
function memoAsLibraryItem(memo: Memo): LibraryItem {
  return {
    id: memo.id,
    source_type: "memo",
    title: null,
    excerpt: memo.content.slice(0, 280),
    url: null,
    tags: memo.tags || [],
    reading_status: null,
    is_pinned: false,
    reading_progress: null,
    is_link_only: false,
    created_at: memo.created_at,
  };
}

export interface MemosViewProps {
  userId: string;
  /** 页头 PageSearch 的输入（已同步速记查全库，本机队列按相同规则过滤） */
  search: string;
}

export function MemosView({ search, userId }: MemosViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const filterTag = searchParams.get("tag") || null;
  const memoParam = searchParams.get("memo");
  const filters = useMemo(() => ({ q: normalizeSearchText(search), tag: filterTag }), [search, filterTag]);
  const feed = useMemoFeed(userId, filters);
  const loading = feed.phase === "loading";
  const loadError = feed.phase === "failed";
  const { items: visible, highlightId, setExtra } = useMemoTarget(
    userId, memoParam, feed.items, filters, loading, feed.fullCount,
  );

  function setFilterTag(tag: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("memo");
    if (tag) params.set("tag", tag);
    else params.delete("tag");
    router.replace(`/library?${params}`, { scroll: false });
  }

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  // 离线入队后立即显示，直到服务端确认。不要对尚未入库的记录执行编辑或删除。
  const [queue, setPending] = useState<PendingMemoCreate[]>([]);
  useEffect(() => {
    const refresh = () => setPending(readMemoCreates(browserMemoStorage, userId));
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("organize:memo-queued", refresh);
    window.addEventListener("organize:memos-synced", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("organize:memo-queued", refresh);
      window.removeEventListener("organize:memos-synced", refresh);
    };
  }, [userId]);

  // 只查询当前速记对应的笔记。限定每批 ID 数，避免单次行数截断与过长 URL。
  const [conversions, setConversions] = useState<Map<string, MemoConversion>>(new Map());
  const [conversionsError, setConversionsError] = useState(false);
  const [conversionTick, setConversionTick] = useState(0);
  const loadConversions = () => setConversionTick((value) => value + 1);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = new Map<string, MemoConversion>();
      try {
        for (let i = 0; i < visible.length; i += 50) {
          const ids = visible.slice(i, i + 50).map((memo) => memo.id);
          const { data: links, error } = await supabase.from("memo_notes")
            .select("memo_id, note_id").eq("user_id", userId).in("memo_id", ids);
          if (cancelled) return;
          if (error) throw error;
          if (!links?.length) continue;
          const { data: notes, error: notesError } = await supabase.from("notes")
            .select("id, title, deleted_at").in("id", links.map((link) => link.note_id));
          if (cancelled) return;
          if (notesError) throw notesError;
          for (const [id, link] of buildMemoConversions(links, notes || [])) result.set(id, link);
        }
        setConversions(result);
        setConversionsError(false);
      } catch {
        if (!cancelled) setConversionsError(true);
      }
    })();
    return () => { cancelled = true; };
  }, [supabase, userId, visible, conversionTick]);

  const { pending, tags: tagCounts, waitingTags } = useMemo(
    () => memoDisplay(visible, queue, filters, feed.tags), [visible, queue, filters, feed.tags],
  );

  const grouped = useMemo(() => {
    const groups: { label: string; items: Memo[] }[] = [];
    for (const memo of visible) {
      const label = dateLabel(memo.created_at);
      const last = groups[groups.length - 1];
      if (last?.label === label) last.items.push(memo);
      else groups.push({ label, items: [memo] });
    }
    return groups;
  }, [visible]);

  const handleEditSave = async (id: string) => {
    const content = editContent.trim();
    if (!content || editSaving) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/memos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const updated = (await res.json()) as Memo;
        feed.updateRow(id, updated);
        if (memoParam === id) setExtra(updated);
        setEditingId(null);
        void emitDataChanged({ topic: "memos", origin: "main" });
      } else {
        const data = await res.json().catch(() => null);
        toast({
          title: "编辑失败",
          description: data?.error || "请稍后重试，输入已保留",
          variant: "destructive",
        });
      }
    } catch {
      toast({ title: "编辑失败", description: "网络异常，输入已保留", variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("删除这条速记？")) return;
    try {
      const res = await fetch(`/api/memos/${id}`, { method: "DELETE" });
      if (res.ok) {
        feed.updateRow(id);
        if (memoParam === id) { setExtra(null); setFilterTag(filterTag); }
        void emitDataChanged({ topic: "memos", origin: "main" });
        toast({ title: "已删除" });
      } else {
        toast({ title: "删除失败", variant: "destructive" });
      }
    } catch {
      toast({ title: "删除失败", description: "网络异常，请稍后重试", variant: "destructive" });
    }
  };

  // R11 转为笔记：服务端单事务（笔记+关联+标签映射），幂等——已转换过=打开既有笔记
  const handleConvert = async (memo: Memo) => {
    if (convertingId) return;
    setConvertingId(memo.id);
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc("convert_memo_to_note", {
        p_memo_id: memo.id,
      });
      if (rpcError) throw rpcError;
      const result = rpcData as { status?: string; note_id?: string } | null;
      if (result?.status === "not_found") {
        toast({ title: "速记不存在或已删除", variant: "destructive" });
        return;
      }
      if (!result?.note_id) {
        toast({ title: "转为笔记失败", variant: "destructive" });
        return;
      }
      window.dispatchEvent(new CustomEvent("organize:notes-changed"));
      toast({
        title: result.status === "exists" ? "已打开关联笔记" : "已转为笔记，速记保留原处",
      });
      void loadConversions();
      router.push(`/notes/${result.note_id}`);
    } catch (error) {
      toast({
        title: "转为笔记失败",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="w-full space-y-5">
      {pending.length > 0 && (
        <section aria-label="待同步速记" className="space-y-2">
          <h2 className="text-xs font-medium text-muted-foreground">已存本机 · 待同步</h2>
          {pending.map(({ memo, error }) => (
            <div key={memo.id} data-library-card="memo" className="rounded-lg border border-dashed p-3 text-sm">
              <p className="whitespace-pre-wrap break-words">{memo.content}</p>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          ))}
        </section>
      )}

      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
          <span className="text-xs text-destructive">
            {visible.length ? `全库查询失败。${MEMO_TAG_COUNTS_FALLBACK_HINT}` : "速记加载失败，暂时无法确认全库结果。"}
          </span>
          <Button size="sm" variant="ghost" onClick={feed.refresh}>重试</Button>
        </div>
      )}
      {tagCounts.length > 0 && (
        <div className="mobile-filter-strip flex flex-nowrap items-center gap-1.5 md:max-h-20 md:flex-wrap md:overflow-y-auto" role="group" aria-label="按速记标签筛选">
          <button
            type="button"
            onClick={() => setFilterTag(null)}
            aria-pressed={!filterTag}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-3 text-xs transition-colors md:min-h-8",
              !filterTag ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            全部
          </button>
          {tagCounts.map(({ tag, count }) => (
            <button
              key={tag}
              type="button"
              title={`#${tag}`}
              aria-pressed={filterTag === tag}
              onClick={() => setFilterTag(filterTag === tag ? null : tag)}
              className={cn(
                "inline-flex min-h-11 max-w-full shrink-0 items-center rounded-full px-3 text-xs transition-colors md:min-h-8",
                filterTag === tag ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              <span className="truncate">#{tag}</span>
              <span className="ml-1 shrink-0 tabular-nums">{count || (waitingTags.has(tag) ? "待同步" : 0)}</span>
            </button>
          ))}
        </div>
      )}
      {feed.fullCount !== null && !loading && (filters.q || filterTag || feed.hasMore || pending.length > 0) && (
        <p role="status" className="text-xs text-muted-foreground">
          已同步 {feed.fullCount} 条{feed.hasMore && `，已显示 ${visible.length} 条`}{pending.length > 0 && `，另有 ${pending.length} 条待同步`}
        </p>
      )}

      {conversionsError && visible.length > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
          <span className="text-xs text-destructive">{MEMO_CONVERSIONS_ERROR_HINT}</span>
          <Button size="sm" variant="ghost" onClick={() => void loadConversions()}>重试</Button>
        </div>
      )}
      {loading && visible.length === 0 && pending.length === 0 ? (
        <div className="space-y-2" aria-busy="true" aria-label="速记加载中">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-16 animate-pulse rounded-lg bg-muted/60" />
          ))}
        </div>
      ) : !visible.length && (pending.length > 0 || loadError) ? null : visible.length === 0 ? (
        <EmptyState
          icon={Feather}
          title={
            search.trim()
              ? "没有匹配的速记"
              : filterTag
                ? `没有带 #${filterTag} 的速记`
                : "还没有速记"
          }
          description={search.trim() ? "换个关键词或标签试试" : "想到什么就记下来，别让灵感溜走"}
          action={
            search.trim() ? (
              <button type="button" className={cn(buttonVariants({ variant: "outline" }))} onClick={() => window.dispatchEvent(new CustomEvent("organize:page-search-clear"))}>
                清空搜索
              </button>
            ) : filterTag ? (
              <button type="button" className={cn(buttonVariants({ variant: "outline" }))} onClick={() => setFilterTag(null)}>
                查看全部
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => (
            <div key={group.items[0].id}>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">{group.label}</div>
              <div className="space-y-2">
                {group.items.map((memo) => (
                  <div
                    key={memo.id}
                    id={`memo-${memo.id}`}
                    data-library-card="memo"
                    className={cn(
                      "group rounded-lg border bg-card p-3 shadow-sm transition-shadow",
                      highlightId === memo.id && "ring-2 ring-primary border-primary"
                    )}
                  >
                    {editingId === memo.id ? (
                      <div>
                        <textarea
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          onKeyDown={(e) => {
                            // F01：组合态 Enter 不提交
                            if (isImeComposing(e)) return;
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleEditSave(memo.id);
                            }
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          rows={3}
                          className="w-full resize-none bg-transparent text-sm outline-none"
                        />
                        <div className="mt-1 flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                            取消
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void handleEditSave(memo.id)}
                            disabled={editSaving}
                          >
                            {editSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "保存"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {renderContent(memo.content, setFilterTag)}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {new Date(memo.created_at).toLocaleTimeString("zh-CN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <div className="memo-actions organize-touch-visible ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            {(() => {
                              const conversion = conversions.get(memo.id);
                              // R11：已关联笔记软删除 → 显示状态（恢复走垃圾箱；不默默当没转换过）
                              if (conversion?.noteDeleted) {
                                return (
                                  <span
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed px-2 text-xs text-muted-foreground"
                                    title="关联笔记已移入垃圾箱，可在垃圾箱恢复"
                                  >
                                    <FileText className="h-3 w-3" />
                                    关联笔记已删除
                                  </span>
                                );
                              }
                              if (conversion) {
                                return (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-1 text-xs md:px-2"
                                    onClick={() => router.push(`/notes/${conversion.noteId}`)}
                                    title="打开关联笔记"
                                  >
                                    <FileText className="h-3 w-3" />
                                    打开笔记
                                  </Button>
                                );
                              }
                              return (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 gap-1 px-1 text-xs md:px-2"
                                  onClick={() => void handleConvert(memo)}
                                  disabled={convertingId === memo.id}
                                  title="转为笔记"
                                >
                                  {convertingId === memo.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <FileText className="h-3 w-3" />
                                  )}
                                  转为笔记
                                </Button>
                              );
                            })()}
                            {/* 「全部」主列表不再混排速记后，加入集合 / 添加到画布在速记卡片上直接提供 */}
                            <AddToCollectionsButton
                              sourceType="memo"
                              id={memo.id}
                              hintTitle={memo.content.split("\n")[0]}
                              hintTags={memo.tags || []}
                            />
                            <AddToCanvasButton item={memoAsLibraryItem(memo)} />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => {
                                setEditingId(memo.id);
                                setEditContent(memo.content);
                              }}
                              title="编辑"
                              aria-label="编辑这条速记"
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => void handleDelete(memo.id)}
                              title="删除"
                              aria-label="删除这条速记"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {feed.hasMore && !loading && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {feed.phase === "moreFailed" && <span className="text-xs text-destructive" role="alert">加载更早的速记失败，已保留当前列表。</span>}
          <Button variant="outline" size="sm" onClick={feed.loadMore} disabled={feed.phase === "more"}>
            {feed.phase === "more" ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" />正在加载</> :
              feed.phase === "moreFailed" ? "重试加载" : "加载更早的速记"}
          </Button>
        </div>
      )}
    </div>
  );
}
