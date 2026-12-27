import type { SupabaseClient } from "@supabase/supabase-js";
import type { NoteWithTags, Tag } from "@organize/shared";
import { collectNoteRows } from "./checked-pages";
import { findNoteSearchMatch, noteSearchText, type NoteSearchMatch } from "./search-match";
import { searchTokens } from "@/lib/search/page-search";

type Summary = NoteWithTags & { preview?: string | null; search_text?: string | null };
type BodyHit = { id: string; matched: string[] };

async function readListTags(supabase: SupabaseClient, userId: string) {
  type Link = { note_id: string; tag_id: string; tag: Tag | null };
  const query = supabase.from("note_tags")
    .select("note_id,tag_id,tag:tags(id,name),note:notes!inner()", { count: "exact" })
    .eq("note.user_id", userId).is("note.deleted_at", null)
    .order("note_id").order("tag_id");
  const tags = new Map<string, Tag[]>();
  const rows = await collectNoteRows<Link>(query, (row) => row.note_id + "/" + row.tag_id);
  for (const { note_id, tag } of rows) {
    if (!tag) continue;
    const values = tags.get(note_id) ?? [];
    values.push(tag);
    tags.set(note_id, values);
  }
  return tags;
}

export async function readNoteSummaries(
  supabase: SupabaseClient,
  userId: string,
  sortBy: "updated_at" | "created_at" | "title",
  ascending: boolean,
) {
  const read = (body: string) => collectNoteRows<Summary>(
    supabase.from("notes").select(
      `id,user_id,title,reading_item_id,is_pinned,parent_note_id,icon,created_at,updated_at,${body},reading_item:reading_items(id,title,url)`,
      { count: "exact" }
    ).eq("user_id", userId).is("deleted_at", null)
      .order("is_pinned", { ascending: false }).order(sortBy, { ascending }).order("id", { ascending: false }),
    "id"
  );
  // 分页读取关联表，避免嵌入多对多关系时每篇笔记都需要扫描标签。
  const summaries = read("preview:note_list_excerpt").catch((error: unknown) => {
    // 仅在旧数据库尚无 102 的计算字段时退回已知语义，网络和权限错误不能伪装成空列表。
    if ((error as { code?: string }).code !== "42703" ||
        !(error instanceof Error && error.message.includes("note_list_excerpt"))) throw error;
    return read("content,search_text");
  });
  const [rows, tags] = await Promise.all([summaries, readListTags(supabase, userId)]);
  return rows.map((row) => ({ ...row, tags: tags.get(row.id) ?? [], content: row.content ?? null }));
}

export function matchesSelectedTags(note: NoteWithTags, ids: ReadonlySet<string>) {
  return !ids.size || !!note.tags?.some((tag) => ids.has(tag.id));
}

// 离线待同步、模拟后端和旧库直接使用内存正文。102 的摘要行才需要额外的检索请求。
export function hasListPreview(note: Summary) {
  return Object.hasOwn(note, "preview");
}

export async function readBodyHits(
  client: SupabaseClient, notes: Summary[], query: string, signal: AbortSignal
): Promise<Map<string, string[]>> {
  const terms = Array.from(new Set(searchTokens(query)));
  const hits = new Map<string, string[]>();
  if (notes.some(hasListPreview)) {
    const request = client.rpc("note_body_matches", { p_terms: terms }, { count: "exact" })
      .order("id").abortSignal(signal);
    for (const row of await collectNoteRows<BodyHit>(request, "id")) hits.set(row.id, row.matched);
  }
  for (const note of notes) {
    if (hasListPreview(note)) continue;
    const body = noteSearchText(note.content).toLowerCase();
    const matched = terms.filter((term) => body.includes(term));
    if (matched.length) hits.set(note.id, matched);
  }
  return hits;
}

export const NOTE_BATCH = 60;

export async function readMatchSnippets(
  client: SupabaseClient, notes: Summary[], query: string, signal: AbortSignal,
  previous?: ReadonlyMap<string, NoteSearchMatch | null>
) {
  const result = new Map<string, NoteSearchMatch | null>(previous);
  const terms = searchTokens(query);
  const add = ({ id, content }: Pick<Summary, "id" | "content">) => {
    const text = noteSearchText(content).toLowerCase();
    const hit = text.includes(query.toLowerCase()) ? query : terms.find((part) => text.includes(part));
    result.set(id, hit ? findNoteSearchMatch(content, hit) : null);
  };
  const ids: string[] = [];
  for (const note of notes) {
    if (result.has(note.id)) continue;
    if (hasListPreview(note)) ids.push(note.id);
    else add(note);
  }
  // 只为屏幕已展开的正文命中取块坐标。限定每次 ID 数量，避免长 URL。
  for (let offset = 0; offset < ids.length; offset += NOTE_BATCH) {
    const batch = ids.slice(offset, offset + NOTE_BATCH);
    const rows = await collectNoteRows<Pick<Summary, "id" | "content">>(
      client.from("notes").select("id,content", { count: "exact" })
        .eq("user_id", notes[0].user_id).is("deleted_at", null)
        .in("id", batch).order("id").abortSignal(signal), "id"
    );
    if (rows.length !== batch.length) throw new Error("检索期间笔记发生变化，请重试");
    for (const row of rows) add(row);
  }
  return result;
}

export async function readGroupSamples(client: SupabaseClient, notes: Summary[]) {
  const samples = new Map<string, string>();
  if (notes.some(hasListPreview)) {
    const query = client.from("notes").select("id,sample:note_group_excerpt", { count: "exact" })
      .eq("user_id", notes[0].user_id).is("deleted_at", null).order("id");
    for (const row of await collectNoteRows<{ id: string; sample: string }>(query, "id")) {
      samples.set(row.id, row.sample);
    }
  }
  return notes.map((note) => ({
    id: note.id,
    title: note.title,
    text: samples.get(note.id) ?? note.search_text ?? noteSearchText(note.content).slice(0, 2000),
    tags: (note.tags || []).map((tag) => tag.name),
  }));
}
