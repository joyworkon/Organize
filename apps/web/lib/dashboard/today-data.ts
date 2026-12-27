import type { NoteWithTags, ReadingItem, Tag, Task, TaskWithTags } from "@organize/shared";
import type { createClient } from "@/lib/supabase/client";
import { fetchAllRows } from "./paginated-query";

type Client = ReturnType<typeof createClient>;
type TagLink = { tags?: Tag | null };
type Article = Pick<ReadingItem, "id" | "url" | "title" | "excerpt" | "reading_status" | "reading_progress" | "tags">;
type RecentNote = Pick<NoteWithTags, "id" | "title" | "updated_at" | "tags">;

export async function readDashboardArticles(client: Client, owner: string): Promise<Article[]> {
  const query = async (status: "reading" | "unread") => {
    const { data, error } = await client.from("reading_items")
      .select("id, url, title, excerpt, reading_status, reading_progress, item_tags(tag_id, tags(id, name))")
      .eq("user_id", owner).eq("reading_status", status)
      .order("is_pinned", { ascending: false })
      .order(status === "reading" ? "updated_at" : "created_at", { ascending: false })
      .order("id").limit(5);
    if (error || !data) throw error ?? new Error("未能读取阅读列表");
    return (data as unknown as Array<Article & { item_tags?: TagLink[] }>).map((article) => ({
      ...article,
      tags: article.item_tags?.flatMap((link) => link.tags ?? []) ?? article.tags ?? [],
    }));
  };
  const [reading, unread] = await Promise.all([query("reading"), query("unread")]);
  // 两个请求之间阅读状态可能变化，先保留在读进度。
  const seen = new Set(reading.map((item) => item.id));
  return [...reading, ...unread.filter((item) => !seen.has(item.id))].slice(0, 5);
}

export async function readDashboardNotes(client: Client, owner: string): Promise<RecentNote[]> {
  const { data, error } = await client.from("notes")
    .select("id, title, updated_at, note_tags(tag_id, tags(id, name))")
    .eq("user_id", owner).order("updated_at", { ascending: false }).order("id").limit(5);
  if (error || !data) throw error ?? new Error("未能读取最近笔记");
  return (data as unknown as Array<RecentNote & { note_tags?: TagLink[] }>).map((note) => ({
    ...note,
    tags: note.note_tags?.flatMap((link) => link.tags ?? []) ?? note.tags ?? [],
  }));
}

export async function readDashboardTasks(client: Client, owner: string): Promise<TaskWithTags[]> {
  const [tasks, links, tags] = await Promise.all([
    fetchAllRows(client.from("tasks").select("*").eq("user_id", owner).order("id")),
    fetchAllRows(client.from("task_tags").select("task_id, tag_id").order("task_id").order("tag_id")),
    fetchAllRows(client.from("tags").select("id, name").eq("user_id", owner).order("id")),
  ]);
  const byId = new Map(tags.map((tag) => [tag.id, tag as Tag]));
  const byTask = new Map<string, Tag[]>();
  for (const link of links) {
    const tag = byId.get(link.tag_id);
    if (tag) {
      const existing = byTask.get(link.task_id) || [];
      existing.push(tag);
      byTask.set(link.task_id, existing);
    }
  }
  return (tasks as Task[]).map((task) => ({ ...task, tags: byTask.get(task.id) ?? [] }));
}

export async function readDashboardMemos(): Promise<Array<{ id: string; content: string; created_at: string }>> {
  const response = await fetch("/api/memos?limit=3", { cache: "no-store" });
  if (!response.ok) throw new Error("未能读取最近速记");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("速记数据无效");
  return rows.slice(0, 3);
}
