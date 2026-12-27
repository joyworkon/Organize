"use client";

import { createPortal } from "react-dom";
import { captureHighlight, type HighlightSelection } from "@/lib/reading/highlight-anchor";
import { useEffect, useLayoutEffect, useState, useRef, useCallback } from "react";
import { Copy, ListTodo, StickyNote } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import type { HighlightColor } from "@organize/shared";

const HIGHLIGHT_COLORS: { color: HighlightColor; bg: string }[] = [
  { color: "yellow", bg: "bg-yellow-300" },
  { color: "green", bg: "bg-green-300" },
  { color: "blue", bg: "bg-blue-300" },
  { color: "pink", bg: "bg-pink-300" },
  { color: "purple", bg: "bg-purple-300" },
];

interface HighlightMenuProps {
  children: React.ReactNode;
  allowHighlight: boolean;
  onCreateHighlight: (
    selection: HighlightSelection,
    color: HighlightColor,
    targetType?: "note" | "task" | "summary"
  ) => Promise<void>;
  onReanchor?: (selection: HighlightSelection) => Promise<void>;
}

export function HighlightMenu({ children, allowHighlight, onCreateHighlight, onReanchor }: HighlightMenuProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [snapshot, setSnapshot] = useState<{ text: string; range: Range } | null>(null);

  const updateMenuPosition = useCallback(() => {
    const root = containerRef.current?.querySelector<HTMLElement>(".reader-content");
    const selection = window.getSelection();
    if (!root || !selection?.rangeCount || selection.isCollapsed) return setSnapshot(null);
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return setSnapshot(null);
    const rect = range.getBoundingClientRect();
    const text = selection.toString().trim();
    if (!text || (!rect.width && !rect.height) || rect.bottom < 0 || rect.top > window.innerHeight) {
      return setSnapshot(null);
    }
    setSnapshot({ text, range: range.cloneRange() });
  }, []);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || !snapshot) return;
    // 字体、图片和侧栏动画会使已有选区换行，即使用户没有滚动也要重新测量。
    const place = () => {
      const rect = snapshot.range.getBoundingClientRect();
      const { width, height } = menu.getBoundingClientRect();
      const x = rect.left + (rect.width - width) / 2;
      const y = rect.top >= height + 20 ? rect.top - height - 12 : rect.bottom + 12;
      menu.style.left = Math.max(8, Math.min(x, window.innerWidth - width - 8)) + "px";
      menu.style.top = Math.max(8, Math.min(y, window.innerHeight - height - 8)) + "px";
    };
    place();
    const observer = new ResizeObserver(place);
    if (containerRef.current) observer.observe(containerRef.current);
    observer.observe(menu);
    // 祖先容器只改变位置（例如路由切换）不一定触发正文尺寸变化。
    document.addEventListener("transitionend", place, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("transitionend", place, true);
    };
  }, [snapshot, onReanchor]);

  useEffect(() => {
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(updateMenuPosition, 90);
    };
    const handleMouseUp = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      window.clearTimeout(timer);
      updateMenuPosition();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuRef.current) {
        setSnapshot(null);
        window.getSelection()?.removeAllRanges();
      }
    };
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
    };
  }, [updateMenuPosition]);

  const applyHighlight = (color: HighlightColor, targetType?: "note" | "task" | "summary") => {
    if (!snapshot) return;
    const root = containerRef.current?.querySelector<HTMLElement>(".reader-content");
    const selection = root && captureHighlight(root, snapshot.range, snapshot.text);
    window.getSelection()?.removeAllRanges();
    setSnapshot(null);
    if (!selection) {
      toast({ title: "选区已变化，请重新选择" });
      return;
    }
    if (onReanchor) void onReanchor(selection);
    else void onCreateHighlight(selection, color, targetType);
  };

  const handleCopy = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.text);
      toast({ title: "已复制到剪贴板" });
    } catch {
      toast({ title: "复制失败", variant: "destructive" });
    }
    window.getSelection()?.removeAllRanges();
    setSnapshot(null);
  };

  const button = "inline-flex size-11 items-center justify-center rounded-md hover:bg-accent sm:size-8";
  return (
    <div ref={containerRef}>
      {children}
      {snapshot && createPortal(
        <div
          ref={menuRef}
          onMouseDown={(e) => e.preventDefault()}
          className="fixed z-[60] flex flex-col items-center rounded-xl border bg-popover p-1 shadow-lg sm:flex-row"
        >
          {!allowHighlight ? (
            <button type="button" className="min-h-11 px-3 text-sm" onClick={handleCopy}>复制</button>
          ) : onReanchor ? (
            <button type="button" className="min-h-11 px-3 text-sm hover:bg-accent" onClick={() => applyHighlight("yellow")}>
              确认新位置
            </button>
          ) : (
            <>
              <div className="flex">
                {HIGHLIGHT_COLORS.map(({ color, bg }) => (
                  <button type="button" key={color} onClick={() => applyHighlight(color)} className={button} title={color + "高亮"}>
                    <span className={cn("size-6 rounded-full border border-border", bg)} />
                  </button>
                ))}
              </div>
              <div className="flex border-t sm:border-l sm:border-t-0">
                <button
                  type="button"
                  onClick={() => applyHighlight("yellow", "summary")}
                  className="min-h-11 rounded-md px-2 text-sm hover:bg-accent sm:min-h-8"
                  title="加入读书笔记"
                >
                  读书笔记
                </button>
                <button type="button" onClick={() => applyHighlight("yellow", "note")} className={button} title="另建独立笔记">
                  <StickyNote className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => applyHighlight("yellow", "task")} className={button} title="转为任务">
                  <ListTodo className="h-4 w-4" />
                </button>
                <button type="button" onClick={handleCopy} className={button} title="复制">
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
