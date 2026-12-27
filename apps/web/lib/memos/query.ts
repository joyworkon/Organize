import type { Memo } from "@organize/shared";
import { matchesPageSearch, normalizeSearchText } from "@/lib/search/page-search";

export type MemoFilters = { q: string; tag: string | null };
export type MemoCursor = Pick<Memo, "created_at" | "id">;
export type MemoQuery = MemoFilters & {
  before: string | null;
  beforeId: string | null;
  limit: number;
  includeTags: boolean;
};
export type MemoTag = { tag: string; count: number };
export type MemoPage = { items: Memo[]; total: number; hasMore: boolean; tags: MemoTag[] | null };
export const MEMO_PAGE_SIZE = 50;
export const MEMO_UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:?\d\d)$/i;

export function parseMemoQuery(params: URLSearchParams, mock = false): MemoQuery | null {
  const before = params.get("before");
  const beforeId = params.get("before_id");
  if (before !== null && (!TIMESTAMP.test(before) || !Number.isFinite(Date.parse(before)))) return null;
  if (beforeId !== null && (!before || !(mock ? /^[\w-]{1,64}$/.test(beforeId) : MEMO_UUID.test(beforeId)))) return null;
  const limit = Number(params.get("limit"));
  return {
    q: normalizeSearchText(params.get("q") ?? ""), tag: params.get("tag") || null,
    before, beforeId, limit: Number.isInteger(limit) && limit >= 1 ? Math.min(limit, 500) : 500,
    includeTags: !before && params.get("format") === "page",
  };
}

export function memoListUrl(filters: MemoFilters, cursor?: MemoCursor, limit = MEMO_PAGE_SIZE) {
  const params = new URLSearchParams({ format: "page", limit: String(limit) });
  if (filters.q) params.set("q", filters.q);
  if (filters.tag) params.set("tag", filters.tag);
  if (cursor) {
    params.set("before", cursor.created_at);
    params.set("before_id", cursor.id);
  }
  return `/api/memos?${params}`;
}

export function matchesMemo(memo: Pick<Memo, "content" | "tags">, filters: MemoFilters) {
  return (!filters.tag || memo.tags.includes(filters.tag)) &&
    matchesPageSearch(filters.q, { title: memo.content, tags: memo.tags });
}

// Date 会截到毫秒。保留其余三位，比较旧库和模拟数据时也按数据库的顺序。
function micros(iso: string) {
  const fraction = iso.match(/\.(\d+)/)?.[1] ?? "";
  return Date.parse(iso) * 1000 + Number(fraction.padEnd(6, "0").slice(3, 6));
}

export function compareMemos(a: MemoCursor, b: MemoCursor) {
  return micros(b.created_at) - micros(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/** 模拟后端与迁移前的兼容读法共用。输入按创建时间、ID 倒序，只保留当前页的正文。 */
export function memoPageCollector(query: MemoQuery) {
  const counts = new Map<string, number>();
  const items: Memo[] = [];
  let total = 0;
  let hasMore = false;
  const before = query.before ? micros(query.before) : null;
  return {
    accept(rows: Memo[]) {
      for (const memo of rows) {
        if (memo.deleted_at || !matchesPageSearch(query.q, { title: memo.content, tags: memo.tags })) continue;
        if (query.includeTags) {
          for (const tag of new Set(memo.tags)) {
            if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
          }
        }
        if (query.tag && !memo.tags.includes(query.tag)) continue;
        total++;
        if (before !== null) {
          const time = micros(memo.created_at);
          if (time > before || (time === before && (!query.beforeId || memo.id >= query.beforeId))) continue;
        }
        if (items.length < query.limit) items.push(memo);
        else hasMore = true;
      }
    },
    result(): MemoPage {
      const tags = query.includeTags ? Array.from(counts, ([tag, count]) => ({ tag, count })) : null;
      return { items, total, hasMore, tags };
    },
  };
}

export function memoResponse(page: MemoPage, format: string | null) {
  page.tags?.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return {
    body: format === "page" ? page : page.items,
    headers: { "X-Total-Count": String(page.total), "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  };
}
