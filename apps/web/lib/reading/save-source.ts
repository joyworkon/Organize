import type { ReadingItem } from "@organize/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

type Source = Pick<ReadingItem, "url" | "content" | "cover_image"> & Partial<Pick<ReadingItem, "title" | "excerpt">>;
export type SourcePatch = Pick<ReadingItem, "content"> & Partial<Pick<ReadingItem, "title" | "excerpt" | "cover_image">>;
type Outcome = "saved" | "changed" | "inactive" | "read-error" | "write-unconfirmed";

/**
 * 阅读进度、置顶等也会推进 updated_at。条件写入明确未命中时，重新读回原文字段，
 * 确认没有被编辑后再试。每次都带版本、归属和软删除条件，不把长文放进请求 URL。
 * 写入响应丢失时无法判断是否已提交，不能自动重试或删除可能已被引用的配图。
 */
export async function saveReadingSource(
  client: SupabaseClient,
  { id, userId, original, patch, isActive }: {
    id: string;
    userId: string;
    original: Source;
    patch: SourcePatch;
    isActive?: () => boolean;
  },
): Promise<Outcome> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let writing = false;
    try {
      if (isActive && !isActive()) return "inactive";
      const { data: current, error } = await client.from("reading_items")
        .select("url, title, content, excerpt, cover_image, updated_at")
        .eq("user_id", userId).eq("id", id).is("deleted_at", null).maybeSingle();
      if (isActive && !isActive()) return "inactive";
      if (error) return "read-error";
      if (!current || current.url !== original.url || current.content !== original.content ||
        current.cover_image !== original.cover_image ||
        ("title" in original && current.title !== original.title) ||
        ("excerpt" in original && current.excerpt !== original.excerpt)) return "changed";

      const query = client.from("reading_items").update(patch)
        .eq("user_id", userId).eq("id", id).is("deleted_at", null);
      writing = true;
      const result = await (current.updated_at == null ? query.is("updated_at", null)
        : query.eq("updated_at", current.updated_at)).select("id").maybeSingle();
      if (result.error) return "write-unconfirmed";
      if (result.data) return "saved";
    } catch {
      return writing ? "write-unconfirmed" : "read-error";
    }
  }
  return "changed";
}
