import type { Lesson, Memo, Note, ReadingItem, Tag, Task } from "@organize/shared";
import type { createClient } from "@/lib/supabase/client";
import { noteSearchText } from "@/lib/notes/search-match";
import type { CommandPaletteSearchCounts } from "./command-palette-search-load";
import { palettePattern } from "./content";

export const SEARCH_LIMIT = 8;
export const EMPTY_COUNTS: CommandPaletteSearchCounts = { reading: 0, note: 0, task: 0, lesson: 0, tag: 0, memo: 0 };

type Items = {
  reading: Pick<ReadingItem, "id" | "title" | "url" | "excerpt">;
  note: Pick<Note, "id" | "title" | "content">;
  task: Pick<Task, "id" | "title" | "description" | "status" | "due_date">;
  lesson: Pick<Lesson, "id" | "title" | "content" | "lesson_type">;
  tag: Pick<Tag, "id" | "name">;
  memo: Pick<Memo, "id" | "content">;
};

export type SearchResult = { [K in keyof Items]: { type: K; item: Items[K] } }[keyof Items];

type Rows<T> = { data: T[] | null; count: number | null; error: unknown };
type ResultSets = { [K in keyof Items]: Rows<Items[K]> };

function combine(sets: ResultSets) {
  const counts = { ...EMPTY_COUNTS };
  const results: SearchResult[] = [];
  for (const type of Object.keys(sets) as (keyof Items)[]) {
    const { data, count, error } = sets[type];
    if (error) throw error;
    counts[type] = count ?? data?.length ?? 0;
    for (const item of data ?? []) results.push({ type, item } as SearchResult);
  }
  return { results, counts };
}

async function searchMock(userId: string, query: string) {
  const { mockDb } = await import("@/lib/supabase/mock-data");
  const lower = query.toLowerCase();
  const hit = (value?: string | null) => !!value?.toLowerCase().includes(lower);
  function select<T extends { user_id: string; deleted_at?: string | null }>(
    source: T[], match: (row: T) => boolean,
  ) {
    const rows = source.filter((row) => row.user_id === userId && !row.deleted_at && match(row));
    return { data: rows.slice(0, SEARCH_LIMIT), count: rows.length, error: null };
  }
  return combine({
    reading: select<ReadingItem>(mockDb.reading_items, (item) => hit(item.title) || hit(item.excerpt)),
    note: select<Note>(mockDb.notes, (note) => hit(note.title) || hit(noteSearchText(note.content))),
    task: select<Task>(mockDb.tasks, (task) => hit(task.title) || hit(task.description)),
    lesson: select<Lesson>(mockDb.lessons, (lesson) => hit(lesson.title) || hit(noteSearchText(lesson.content))),
    tag: select<Tag>(mockDb.tags, (tag) => hit(tag.name)),
    memo: select<Memo>(mockDb.memos, (memo) => hit(memo.content)),
  });
}

export async function searchPalette(supabase: ReturnType<typeof createClient>, query: string, signal: AbortSignal) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || signal.aborted) throw new Error("无法查询当前用户");
  if (process.env.NEXT_PUBLIC_MOCK_BACKEND === "true") return searchMock(user.id, query);

  const response = await supabase.rpc("search_personal_content", { p_query: query }).abortSignal(signal);
  if (!response.error) {
    const counts = { ...EMPTY_COUNTS };
    const results: SearchResult[] = [];
    if (!Array.isArray(response.data)) throw new Error("搜索响应缺失");
    for (const row of response.data) {
      if (!row || !Object.prototype.hasOwnProperty.call(counts, row.kind)
        || typeof row.item?.id !== "string" || !Number.isSafeInteger(row.total) || row.total < 1) {
        throw new Error("搜索响应不完整");
      }
      counts[row.kind as keyof Items] = row.total;
      results.push({ type: row.kind, item: row.item });
    }
    return { results, counts };
  }
  // 旧库还没有 099 时保留原来的查询入口。网络或执行错误需要明确显示，不能变成无结果。
  if (response.error.code !== "PGRST202" || signal.aborted) throw response.error;
  return searchLegacy(supabase, user.id, query, signal);
}

async function searchLegacy(
  supabase: ReturnType<typeof createClient>, userId: string, query: string, signal: AbortSignal,
) {
  const { pattern, quoted } = palettePattern(query);
  const [reading, note, task, lesson, tag, memo] = await Promise.all([
    supabase.from("reading_items").select("id, url, title, excerpt", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null)
      .or(`title.ilike.${quoted},excerpt.ilike.${quoted}`)
      .order("updated_at", { ascending: false }).limit(SEARCH_LIMIT).abortSignal(signal),
    supabase.from("notes").select("id, title, content", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null)
      .or(`title.ilike.${quoted},search_text.ilike.${quoted}`)
      .order("updated_at", { ascending: false }).limit(SEARCH_LIMIT).abortSignal(signal),
    supabase.from("tasks").select("id, title, description, status, due_date", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null)
      .or(`title.ilike.${quoted},description.ilike.${quoted}`)
      .order("updated_at", { ascending: false }).limit(SEARCH_LIMIT).abortSignal(signal),
    supabase.from("lessons").select("id, title, content, lesson_type", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null).ilike("title", pattern)
      .order("updated_at", { ascending: false }).limit(SEARCH_LIMIT).abortSignal(signal),
    supabase.from("tags").select("id, name", { count: "exact" })
      .eq("user_id", userId).ilike("name", pattern)
      .order("name").limit(SEARCH_LIMIT).abortSignal(signal),
    supabase.from("memos").select("id, content", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null).ilike("content", pattern)
      .order("updated_at", { ascending: false }).limit(SEARCH_LIMIT).abortSignal(signal),
  ]);
  return combine({ reading, note, task, lesson, tag, memo });
}
