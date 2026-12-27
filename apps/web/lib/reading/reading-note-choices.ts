import type { SupabaseClient } from "@supabase/supabase-js";
import type { Highlight } from "@organize/shared";

export interface ReadingChoice {
  id: string;
  title: string | null;
  created_at: string;
  isDefault: boolean;
}

export async function fetchReadingChoices(client: SupabaseClient, source: string) {
  const { data: { session } } = await client.auth.getSession();
  if (!session?.user) throw new Error("请登录后查看关联笔记");
  const rows: ReadingChoice[] = [];
  for (let offset = 0; ; offset += 250) {
    const { data, error } = await client.from("notes")
      .select("id,title,created_at,reading_note_defaults(note_id)")
      .eq("reading_item_id", source).eq("user_id", session.user.id)
      .is("deleted_at", null).order("id").range(offset, offset + 249);
    if (error || !Array.isArray(data)) throw new Error("关联笔记加载失败");
    for (const { id, title, created_at, reading_note_defaults: relation } of data) {
      const selected = Array.isArray(relation) ? relation[0] : relation;
      rows.push({ id, title, created_at, isDefault: selected?.note_id === id });
    }
    if (data.length < 250) break;
  }
  if (rows.filter((row) => row.isDefault).length > 1) throw new Error("默认笔记刚刚发生变化，请重试");
  return rows.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.created_at.localeCompare(a.created_at));
}

/** 按主键分页取完整列表后再按时间排序，避免备份或大文章超过单次响应行数时漏掉前面的摘录。 */
export async function fetchArticleHighlights(client: SupabaseClient, source: string) {
  const rows: Highlight[] = [];
  for (let offset = 0; ; offset += 250) {
    const { data, error } = await client.from("highlights").select("*")
      .eq("reading_item_id", source).order("id").range(offset, offset + 249);
    if (error || !Array.isArray(data)) throw new Error("高亮加载失败");
    rows.push(...data as Highlight[]);
    if (data.length < 250) break;
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}
