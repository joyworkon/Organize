"use client";

/**
 * 画布左侧「资料」面板（阶段 E）：搜索资料库 → 三种插入：
 * - 引用卡片：整条资料以快照卡片插入（materialCard 块）；
 * - 插入摘录：预览中选区文字（无选区时为完整摘要）以正文块插入，
 *   带来源引用；
 * - 插入图片：reading 正文第一张图复制为画布自有资产后插入。
 * 全部经工作区回调走统一插入目标解析（不产生画布外孤立内容）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { LibraryItem } from "@organize/shared";
import { FileText, Image as ImageIcon, Quote, Loader2, StickyNote } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { sourceRefKey } from "@/lib/canvas/source-ref";
import { nextMaterialItemsAfterLoad } from "@/lib/canvas/material-search-load";

export type CanvasMaterialPanelProps = {
  compact?: false;
  /** 引用整条资料卡片。 */
  onInsertCard: (item: LibraryItem) => void;
  /** 插入文字摘录（text = 选区或完整摘要，由面板取得选区后传入）。 */
  onInsertExcerpt: (item: LibraryItem, text: string) => void;
  /** 插入 reading 正文第一张图（复制为画布资产）。 */
  onInsertNote?: (item: LibraryItem) => void;
  onInsertImage: (item: LibraryItem) => void;
} | {
  /** 手机只预览并添加整条资料的摘录。 */
  compact: true;
  onInsertCard: (item: LibraryItem) => void;
  onInsertImage?: never;
  onInsertNote?: never;
  onInsertExcerpt?: never;
};

const KIND_LABEL: Record<LibraryItem["source_type"], string> = {
  reading: "资料",
  memo: "速记",
};

export function CanvasMaterialPanel({ onInsertCard, onInsertExcerpt, onInsertImage, onInsertNote, compact }: CanvasMaterialPanelProps) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<LibraryItem[]>([]);
  /** 上次成功快照：搜索失败时原样保留（effect 闭包读不到最新 state） */
  const itemsRef = useRef<LibraryItem[]>([]);
  /** 搜索失败：与「没有匹配的资料」区分，空结果 + 错误走错误态，非空结果 + 错误走旧列表 + 行内提示 */
  const [loadError, setLoadError] = useState<string | null>(null);
  /** 重试计数：自增让下方 effect 用当前 query 重新搜索 */
  const [reloadCount, setReloadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selection, setSelection] = useState("");
  const previewRef = useRef<HTMLDivElement | null>(null);

  // 搜索（防抖 250ms）；空查询也给最近资料（q 缺省 = 列表）
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setExpandedId(null);
    const timer = setTimeout(async () => {
      // 失败/成功统一走纯函数：失败保留上次成功快照 + 错误文案（不伪装成「没有匹配的资料」，
      // 也不把旧关键词结果冒充新关键词匹配），成功替换并清错；过期请求结果与失败一并丢弃
      const applyFailure = () => {
        const plan = nextMaterialItemsAfterLoad<LibraryItem>({ previous: itemsRef.current, ok: false });
        itemsRef.current = plan.items;
        setItems(plan.items);
        setLoadError(plan.loadError);
      };
      const applySuccess = (fresh: LibraryItem[]) => {
        const plan = nextMaterialItemsAfterLoad<LibraryItem>({ previous: itemsRef.current, ok: true, items: fresh });
        itemsRef.current = plan.items;
        setItems(plan.items);
        setLoadError(plan.loadError);
      };
      try {
        const params = new URLSearchParams({ view: "all", limit: "20" });
        const q = query.trim();
        if (q) params.set("q", q);
        const res = await fetch(`/api/library/items?${params}`, { cache: "no-store", signal });
        if (signal.aborted) return;
        if (!res.ok) {
          applyFailure();
          return;
        }
        const data = (await res.json()) as { items: LibraryItem[] };
        if (signal.aborted) return;
        if (!Array.isArray(data?.items) || data.items.some((item) =>
          !item || (item.source_type !== "reading" && item.source_type !== "memo") ||
          typeof item.id !== "string" || !item.id ||
          [item.title, item.excerpt, item.url].some((field) => field != null && typeof field !== "string")
        )) {
          applyFailure();
          return;
        }
        applySuccess(data.items);
      } catch {
        if (signal.aborted) return;
        applyFailure();
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, reloadCount]);

  /** 搜索失败后的重试：清错后用当前 query 重新搜索 */
  const retrySearch = () => {
    setLoadError(null);
    setReloadCount((count) => count + 1);
  };

  // 预览区选区跟踪（插入选中摘录用）；预览切换时清空
  const trackSelection = useCallback(() => {
    const sel = window.getSelection()?.toString() ?? "";
    setSelection(sel.trim());
  }, []);

  useEffect(() => {
    if (expandedId && compact) previewRef.current?.scrollIntoView({ block: "nearest" });
  }, [compact, expandedId]);

  const itemKey = (item: LibraryItem) => sourceRefKey(item.source_type, item.id);
  const itemTitle = (item: LibraryItem) =>
    item.title || item.excerpt?.split("\n", 1)[0]?.trim() || "未命名资料";

  return (
    <div className="canvas-material-panel" data-testid="canvas-material-panel">
      <input
        type="search"
        className="canvas-material-search"
        placeholder="搜索资料库…"
        aria-label="搜索资料"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className="canvas-add-note">
        {compact ? "点按预览，摘录会保留来源。可搜索更早的资料。" : "插入的是独立快照，画布修改不回写原资料。"}
      </p>
      {loading ? (
        <p className="canvas-material-empty" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> 搜索中…
        </p>
      ) : loadError && items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-3" role="alert">
          <span className="text-xs text-destructive">{loadError}</span>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={retrySearch}>
            重试
          </Button>
        </div>
      ) : (
        <>
          {loadError && items.length > 0 && (
            <p className="canvas-material-empty flex-wrap gap-2" role="alert">
              <span className="text-xs text-destructive">{loadError}，以下为上次结果</span>
              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={retrySearch}>
                重试
              </Button>
            </p>
          )}
          {items.length === 0 ? (
            <p className="canvas-material-empty">没有匹配的资料</p>
          ) : (
            <ul className="canvas-material-list" aria-label="资料搜索结果">
          {items.map((item) => (
            <li key={itemKey(item)} className="canvas-material-item">
              <button
                type="button"
                className="canvas-material-row"
                aria-expanded={expandedId === itemKey(item)}
                aria-label={`预览${KIND_LABEL[item.source_type]}：${itemTitle(item)}`}
                onClick={() => {
                  setExpandedId((v) => (v === itemKey(item) ? null : itemKey(item)));
                  setSelection("");
                }}
              >
                {item.source_type === "memo" ? (
                  <StickyNote className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 truncate text-left">
                  {itemTitle(item)}
                  <span className="ml-1.5 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                    {KIND_LABEL[item.source_type]}
                  </span>
                </span>
              </button>
              {expandedId === itemKey(item) && (
                <div className="canvas-material-preview" ref={previewRef}>
                  <div
                    className="canvas-material-preview-text"
                    onMouseUp={trackSelection}
                    onKeyUp={trackSelection}
                  >
                    {item.excerpt || "（无摘要）"}
                  </div>
                  <div className="canvas-material-actions">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      aria-label={compact ? "添加资料摘录" : "引用整条资料卡片"}
                      onClick={() => onInsertCard(item)}
                    >
                      <Quote className="mr-1 h-3 w-3" /> {compact ? "添加资料摘录" : "引用卡片"}
                    </Button>
                    {onInsertNote && <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs"
                      aria-label="添加资料便签" onClick={() => onInsertNote(item)}>
                      <StickyNote className="mr-1 h-3 w-3" />自由便签
                    </Button>}
                    {onInsertExcerpt && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        disabled={!item.excerpt}
                        aria-label="插入选中的文字摘录"
                        title={selection ? "插入预览中选中的文字" : "插入完整摘要（先在预览中选中文字可只插入选中部分）"}
                        onClick={() => onInsertExcerpt(item, selection || item.excerpt || "")}
                      >
                        插入摘录
                      </Button>
                    )}
                    {onInsertImage && item.source_type === "reading" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        aria-label="插入正文中的图片"
                        title="复制正文第一张图作为画布资产插入"
                        onClick={() => onInsertImage(item)}
                      >
                        <ImageIcon className="mr-1 h-3 w-3" /> 图片
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
          )}
        </>
      )}
    </div>
  );
}
