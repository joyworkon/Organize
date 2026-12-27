import type { SupabaseClient } from "@supabase/supabase-js";
import type { SidebarNoteRow } from "@/lib/layout/sidebar-note-tree-load";

type RowKey<T> = keyof T | ((row: T) => string);

interface CountedQuery {
  range(from: number, to: number): PromiseLike<{
    count: number | null;
    data: unknown[] | null;
    error: { message: string; code?: string } | null;
  }>;
}

/**
 * 查询端须指定唯一末位排序及 exact 总数。中途数据变化、页被截断或读取失败时
 * 由调用方放弃整批，保留上次成功快照。按实际返回量推进，兼容更低的服务端行数上限。
 */
export async function* checkedPages<T>(
  query: CountedQuery, key: RowKey<T>, pageSize = 500
): AsyncGenerator<T[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) throw new RangeError("分页大小必须为正整数");
  const seen = new Set<string>();
  let total: number | undefined;
  do {
    const { data, count, error } = await query.range(seen.size, seen.size + pageSize - 1);
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    if (!data || count == null || !Number.isSafeInteger(count) || count < 0) {
      throw new Error("未能核对记录总数，请刷新重试");
    }
    total ??= count;
    if (count !== total || seen.size + data.length > total || (!data.length && seen.size < total)) {
      throw new Error("读取期间记录数量发生变化，请刷新重试");
    }
    for (const row of data as T[]) {
      const id = typeof key === "function" ? key(row) : row[key];
      if (typeof id !== "string" || !id || seen.has(id)) throw new Error("记录缺少标识或重复，请刷新重试");
      seen.add(id);
    }
    yield data as T[];
  } while (seen.size < total);
}

export async function collectNoteRows<T>(query: CountedQuery, key: RowKey<T>): Promise<T[]> {
  const rows: T[] = [];
  for await (const page of checkedPages<T>(query, key)) rows.push(...page);
  return rows;
}

export async function readNoteTree(supabase: SupabaseClient, userId: string) {
  try {
    const query = supabase.from("notes")
      .select("id, title, icon, parent_note_id, updated_at, is_pinned", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null)
      .order("updated_at", { ascending: false }).order("id", { ascending: false });
    return { data: await collectNoteRows<SidebarNoteRow>(query, "id"), error: null };
  } catch (error) {
    return { data: null, error };
  }
}
