import type { Memo } from "@organize/shared";
import type { PendingMemoCreate } from "@/lib/offline/memo-queue";
import { matchesMemo, type MemoFilters, type MemoTag } from "./query";
import { countMemoTagsLocally } from "./tag-counts";
import { parseMemoTags } from "./tags";

/** 队列不是已入库总数的一部分。已收到相同 ID 的服务端行时只展示云端记录。 */
export function memoDisplay(
  items: Memo[], pending: PendingMemoCreate[], filters: MemoFilters, counts: MemoTag[] | null,
) {
  const seen = new Set(items.map((row) => row.id));
  const queued = new Map<string, PendingMemoCreate>();
  for (const op of pending) {
    if (!op?.memo?.id || typeof op.memo.content !== "string" || seen.has(op.memo.id)) continue;
    queued.set(op.memo.id, op);
  }
  const local: PendingMemoCreate[] = [];
  const waitingTags = new Set<string>();
  for (const op of queued.values()) {
    const row = { content: op.memo.content, tags: parseMemoTags(op.memo.content) };
    if (!matchesMemo(row, { q: filters.q, tag: null })) continue;
    for (const tag of row.tags) waitingTags.add(tag);
    if (!filters.tag || row.tags.includes(filters.tag)) local.push(op);
  }
  const tags = counts ? [...counts] : countMemoTagsLocally(items).map(([tag, count]) => ({ tag, count }));
  const known = new Set(tags.map(({ tag }) => tag));
  for (const tag of waitingTags) {
    if (!known.has(tag)) tags.push({ tag, count: 0 });
  }
  if (filters.tag && !known.has(filters.tag) && !waitingTags.has(filters.tag)) {
    tags.unshift({ tag: filters.tag, count: 0 });
  }
  return { pending: local, tags, waitingTags };
}
