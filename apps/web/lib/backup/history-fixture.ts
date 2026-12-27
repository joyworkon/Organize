import type { BackupRow } from "./schema";

// 取自各次导出合同，故意不依赖当前表清单。只改新文件的版本号无法发现漏补的表。
const base = [
  "reading_items", "notes", "tags", "item_tags", "note_tags", "tasks", "task_checklists",
  "task_tags", "lessons", "lesson_tags", "highlights", "favorites", "note_versions",
  "note_comment_threads", "note_comments", "note_suggestions",
];
const sync = [...base, "synced_blocks"];
const v2 = [...sync, "db_databases", "db_rows"];
const lists = [...v2, "task_lists", "task_reminders", "task_attachments", "task_activities", "task_templates"];
const countdown = [...lists, "countdown_days"];
const v3 = [...countdown, "task_dependencies"];
const v4 = [...v3, "memos", "task_item_refs"];
const v5 = [...v4, "memo_notes"];
const v6 = [...v5, "canvas_documents"];
const v7 = [...v6, "import_tasks", "import_files"];
const v8 = [...v7, "collections", "collection_items"];
const v9 = [...v8, "digest_sources"];

export const historicalVersions = [
  { version: 2, tables: v2 }, { version: 3, tables: v3 }, { version: 4, tables: v4 },
  { version: 5, tables: v5 }, { version: 6, tables: v6 }, { version: 7, tables: v7 },
  { version: 8, tables: v8 }, { version: 9, tables: v9 },
];
export const earlyVersions = [
  { version: 2, tables: base }, { version: 2, tables: sync },
  { version: 3, tables: lists }, { version: 3, tables: countdown },
];

export function historyFile({ version, tables }: typeof historicalVersions[number], filled: boolean) {
  const exportedAt = "2026-07-29T12:00:00.000Z";
  const data: Record<string, BackupRow[]> = Object.fromEntries(tables.map((table) => [table, []]));
  if (filled) {
    const note = "20000000-0000-4000-8000-000000000001";
    const tag = "30000000-0000-4000-8000-000000000001";
    data.notes.push({
      id: note, title: "历史笔记", content: { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "夏天的日记" }] },
      ] },
      reading_item_id: null, is_pinned: false, created_at: exportedAt, updated_at: exportedAt,
    });
    data.tags.push({ id: tag, name: "旧标签", color: "blue", created_at: exportedAt });
    data.note_tags.push({ note_id: note, tag_id: tag });
  }
  const counts: Record<string, number> = Object.fromEntries(tables.map((table) => [table, data[table].length]));
  const excluded = ["auth", "plugins", "shares", "soft_deleted", "storage"];
  return { format: "organize-backup", version, exportedAt, manifest: { counts, excluded }, data };
}
