import type { Memo } from "@organize/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { searchTokens } from "@/lib/search/page-search";
import { checkedPages } from "@/lib/supabase/checked-pages";
import { memoPageCollector, type MemoPage, type MemoQuery } from "./query";

export async function readMemoPage(db: SupabaseClient, userId: string, query: MemoQuery): Promise<MemoPage> {
  const { data, error } = await db.rpc("memo_search_page", {
    p_terms: [...new Set(searchTokens(query.q))], p_tag: query.tag,
    p_before: query.before, p_before_id: query.beforeId, p_limit: query.limit, p_include_tags: query.includeTags,
  });
  if (!error) {
    if (!Array.isArray(data?.items) || !Number.isSafeInteger(data.total) || typeof data.hasMore !== "boolean" ||
      (query.includeTags && !Array.isArray(data.tags))) throw new Error("速记查询响应不完整");
    return data as MemoPage;
  }
  if (error.code !== "PGRST202" && error.code !== "42883") throw error;

  // 迁移尚未部署时，仍保留旧接口和全库搜索。
  const select = db.from("memos").select("*", { count: "exact" }).eq("user_id", userId).is("deleted_at", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false });
  // 工作台和刘海面板只读最近几条。沿用同一次查询的精确总数，避免为三条正文下载整个库。
  if (!query.includeTags && !query.q && !query.tag && !query.before && query.limit > 0) {
    const { data: items, count, error: recentError } = await select.range(0, query.limit - 1);
    if (recentError) throw recentError;
    if (items && count !== null && items.length === Math.min(count, query.limit)) {
      return { items, total: count, hasMore: count > items.length, tags: null };
    }
  }

  // 服务端有更小行数上限或需要全文匹配时，逐批核对总数和 ID。
  const fallback = memoPageCollector(query);
  for await (const rows of checkedPages<Memo>(select, "id")) fallback.accept(rows);
  return fallback.result();
}
