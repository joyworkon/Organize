"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Memo } from "@organize/shared";
import { subscribeDataChanged } from "@/lib/desktop/notch";
import { compareMemos, matchesMemo, memoListUrl, MEMO_PAGE_SIZE, type MemoFilters, type MemoPage } from "@/lib/memos/query";

type Snapshot = MemoPage & { key: string; owner: string };
type Phase = "loading" | "ready" | "more" | "failed" | "moreFailed";

async function readBatch(userId: string, filters: MemoFilters, signal: AbortSignal, cursor?: Memo, limit = MEMO_PAGE_SIZE) {
  const res = await fetch(memoListUrl(filters, cursor, limit), { cache: "no-store", signal });
  if (!res.ok) throw new Error("无法读取速记");
  const page: MemoPage = await res.json();
  if (!page || !Array.isArray(page.items) || typeof page.hasMore !== "boolean" ||
    !Number.isSafeInteger(page.total) || page.total < page.items.length ||
    (!cursor && (!Array.isArray(page.tags) || page.tags.some((row) =>
      !row || typeof row.tag !== "string" || !Number.isSafeInteger(row.count) || row.count < 0))) ||
    (page.hasMore && !page.items.length)) throw new Error("速记分页信息不完整");
  let previous = cursor;
  for (const row of page.items) {
    if (!row?.id || row.deleted_at || row.user_id !== userId || !Array.isArray(row.tags) ||
      typeof row.content !== "string" || !Number.isFinite(Date.parse(row.created_at)) ||
      (previous && compareMemos(previous, row) >= 0)) throw new Error("返回的速记范围已变化");
    previous = row;
  }
  return page;
}

async function fetchRange(
  userId: string, filters: MemoFilters, key: string, saved: Snapshot | null, more: boolean, signal: AbortSignal,
): Promise<Snapshot> {
  // 普通翻页只读下一批。若总数中途变化，从头重建已展开的范围，不能拼接不同版本的总数。
  const target = more && saved ? saved.items.length + MEMO_PAGE_SIZE : Math.max(MEMO_PAGE_SIZE, saved?.items.length ?? 0);
  let tags = more && saved ? saved.tags : null;
  let total = more && saved ? saved.total : null;
  let items = more && saved ? saved.items.slice() : [];
  let allowRestart = more;
  let page: MemoPage;
  for (;;) {
    const cursor = items.at(-1);
    page = await readBatch(userId, filters, signal, cursor, Math.min(target - items.length, 500));
    if (signal.aborted) throw new Error("查询已取消");
    if (total !== null && total !== page.total) {
      if (!allowRestart) throw new Error("记录数量再次变化");
      allowRestart = false;
      items = [];
      total = null;
      continue;
    }
    total = page.total;
    if (!cursor) tags = page.tags;
    items.push(...page.items);
    if (page.hasMore && items.length < target) continue;
    break;
  }
  if (!tags || new Set(items.map((row) => row.id)).size !== items.length ||
    (page.hasMore ? items.length >= total : items.length !== total)) {
    throw new Error("速记范围已变化，请刷新重试");
  }
  return { items, tags, total, hasMore: page.hasMore, key, owner: userId };
}

/** 任何筛选或刷新都会作废旧请求。只让已确认的云端行推进游标，深链和离线条目不参与翻页。 */
export function useMemoFeed(userId: string, filters: MemoFilters) {
  const key = JSON.stringify([userId, filters.q, filters.tag]);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const last = useRef<Snapshot | null>(null);
  const [state, setState] = useState<{ key: string; phase: Phase }>({ key, phase: "loading" });
  const request = useRef<AbortController | null>(null);
  const phase = state.key === key ? state.phase : "loading";
  const current = snapshot?.owner === userId ? snapshot : null;
  const same = current?.key === key;

  const fetchPage = useCallback(async (more: boolean) => {
    const saved = last.current?.key === key ? last.current : null;
    if (more && (!saved?.hasMore || request.current)) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setState({ key, phase: more ? "more" : "loading" });
    try {
      const next = await fetchRange(userId, filters, key, saved, more, signal);
      if (signal.aborted) return;
      last.current = next;
      setSnapshot(next);
      setState({ key, phase: "ready" });
    } catch {
      if (!signal.aborted) setState({ key, phase: more ? "moreFailed" : "failed" });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [filters, key, userId]);

  const refresh = useCallback(() => void fetchPage(false), [fetchPage]);

  useEffect(() => {
    setState({ key, phase: "loading" });
    const timer = window.setTimeout(refresh, filters.q ? 200 : 0);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [key, filters.q, refresh, revision]);

  useEffect(() => {
    window.addEventListener("organize:memos-synced", refresh);
    const subscription = subscribeDataChanged((payload) => {
      if (payload.origin === "notch-panel" && payload.topic === "memos") refresh();
    });
    return () => {
      window.removeEventListener("organize:memos-synced", refresh);
      void subscription.then((off) => off());
    };
  }, [refresh]);

  const items = useMemo(() => {
    if (!current) return [];
    if (same) return current.items;
    return phase === "failed" ? current.items.filter((memo) => matchesMemo(memo, filters)) : [];
  }, [current, filters, phase, same]);

  // 删除或编辑先替换本机快照，再用当前筛选的服务端计数校正。刷新失败也不把已删项带回来。
  function updateRow(id: string, replacement?: Memo) {
    const prev = last.current;
    if (prev?.key === key) {
      const items = prev.items.flatMap((row) => row.id !== id ? [row] :
        replacement && matchesMemo(replacement, filters) ? [replacement] : []);
      last.current = { ...prev, items, total: prev.total + items.length - prev.items.length, tags: null };
      setSnapshot(last.current);
    }
    request.current?.abort();
    setRevision((value) => value + 1);
  }

  return {
    items, phase, refresh, updateRow, loadMore: () => void fetchPage(true),
    fullCount: same && phase !== "failed" ? current.total : null,
    hasMore: same && current.hasMore && phase !== "failed",
    tags: same && phase !== "failed" ? current.tags : null,
  };
}
