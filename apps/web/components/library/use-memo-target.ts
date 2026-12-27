"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Memo } from "@organize/shared";
import { toast } from "@/hooks/use-toast";
import { matchesMemo, type MemoFilters } from "@/lib/memos/query";

// 分页外的深链目标只是临时补充。它不参与页尾定位，也不改变云端总数。
export function useMemoTarget(
  userId: string, target: string | null, rows: Memo[], filters: MemoFilters, loading: boolean, total: number | null,
) {
  const [extra, setExtra] = useState<Memo | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const loaded = rows.some((row) => row.id === target);
  const located = useRef<string | null>(null);
  const inScope = !filters.q && !!extra && extra.user_id === userId && extra.id === target && matchesMemo(extra, filters);
  const items = useMemo(() => !loaded && inScope && extra ? [extra, ...rows] : rows, [rows, extra, loaded, inScope]);

  useEffect(() => {
    if (!target || loaded) {
      setExtra(null);
      return;
    }
    // 续页可能发现另一端增删了记录。总数变化时，分页外的旧目标也要重新确认。
    if (loading || filters.q) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const res = await fetch(`/api/memos/${encodeURIComponent(target)}`, { cache: "no-store", signal });
        if (signal.aborted) return;
        if (res.status === 404) {
          setExtra(null);
          toast({ title: "该速记已删除或不存在", description: "可从列表继续浏览其他速记" });
          return;
        }
        if (!res.ok) throw new Error();
        const memo = (await res.json()) as Memo;
        if (signal.aborted) return;
        if (memo.id !== target || memo.user_id !== userId || memo.deleted_at || !Array.isArray(memo.tags)) throw new Error();
        setExtra(memo);
      } catch {
        if (!signal.aborted) toast({ title: "无法定位该速记", description: "加载失败，请稍后重试", variant: "destructive" });
      }
    })();
    return () => controller.abort();
  }, [userId, target, loaded, loading, filters.q, total]);

  const available = loaded || inScope;
  useEffect(() => {
    if (target !== located.current) {
      located.current = null;
      setHighlightId(null);
    }
    if (!target || !available || located.current === target) return;
    const frame = requestAnimationFrame(() => {
      located.current = target;
      setHighlightId(target);
      document.getElementById(`memo-${target}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, available]);
  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(null), 3000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  return { items, highlightId, setExtra };
}
