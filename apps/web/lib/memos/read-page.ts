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

  // 迁移尚未部署时仍支持旧客户和完整搜索。逐页核对总数与 ID，不把部分结果冒充全库。
  const fallback = memoPageCollector(query);
  const select = db.from("memos").select("*", { count: "exact" }).eq("user_id", userId).is("deleted_at", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false });
  for await (const rows of checkedPages<Memo>(select, "id")) fallback.accept(rows);
  return fallback.result();
}
