import {
  BACKUP_TABLES,
  type BackupData,
  type BackupRow,
  type BackupTable,
  type BackupV2,
} from "./schema";
import { remapAttachmentReferences, type AttachmentRestoreMapping } from "./attachment-restore";

export interface RestorePayload {
  restore_payload_version: 1 | 2;
  data: BackupData;
}

export interface RestorePayloadOptions {
  /**
   * B07-3：附件包恢复映射（restoreAttachmentPackage 的产物）。
   * 提供时对白名单内容字段里的 A 类 Storage URL 与 task_attachments.path
   * 做新账号重映射；不提供时行为与旧版完全一致。
   */
  attachments?: AttachmentRestoreMapping;
}

type UuidFactory = () => string;

// 有 id 列的表（按 prepareRestorePayload 的消费顺序导出，供演练脚本
// 复现「同序 uuid 队列」拿到完整 旧ID→新ID 映射）
export const ID_TABLES = [
  "reading_items",
  "notes",
  "tags",
  "tasks",
  "task_checklists",
  "lessons",
  "highlights",
  "favorites",
  "note_versions",
  "note_comment_threads",
  "note_comments",
  "note_suggestions",
  "synced_blocks",
  "db_databases",
  "db_rows",
  // 033 任务工作台
  "task_lists",
  "task_reminders",
  "task_attachments",
  "task_activities",
  "task_templates",
  "countdown_days",
  // 058（P0-04）收录
  "memos",
  "task_item_refs",
  "memo_notes",
  // 085（idea-canvas）
  "canvas_documents",
  // 091（备份 v7）
  "import_tasks",
  "import_files",
  // 092（备份 v8）
  "collections",
  "collection_items",
  // 093（备份 v9）
  "digest_sources",
  "note_groups",
] as const satisfies readonly BackupTable[];

type IdTable = (typeof ID_TABLES)[number];

export function prepareRestorePayload(
  backup: BackupV2,
  uuidFactory: UuidFactory = () => crypto.randomUUID(),
  options?: RestorePayloadOptions
): RestorePayload {
  const maps = {} as Record<IdTable, Map<string, string>>;
  const generatedIds = new Set<string>();

  for (const table of ID_TABLES) {
    const tableMap = new Map<string, string>();
    for (const row of backup.data[table]) {
      const oldId = String(row.id);
      const newId = uuidFactory();
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          newId
        ) ||
        generatedIds.has(newId)
      ) {
        throw new Error("UUID factory returned an invalid or duplicate ID");
      }
      generatedIds.add(newId);
      tableMap.set(oldId, newId);
    }
    maps[table] = tableMap;
  }

  const data = Object.fromEntries(
    BACKUP_TABLES.map((table) => [table, []])
  ) as unknown as BackupData;

  data.reading_items = backup.data.reading_items.map((row) =>
    withId(row, maps.reading_items)
  );
  data.notes = backup.data.notes.map((row) => ({
    ...withId(row, maps.notes),
    reading_item_id: remapOptional(row.reading_item_id, maps.reading_items),
    parent_note_id:
      row.parent_note_id == null
        ? null
        : remap(row.parent_note_id, maps.notes),
    icon: row.icon ?? null,
    cover_url: row.cover_url ?? null,
    cover_position: row.cover_position ?? 50,
    full_width: row.full_width === true,
    font_family:
      (["default", "serif", "mono"] as const).includes(
        row.font_family as "default" | "serif" | "mono"
      )
        ? (row.font_family as "default" | "serif" | "mono")
        : "default",
    small_font: row.small_font === true,
    page_template: row.page_template === "red-blue" ? "red-blue" : "default",
    // 066 归属列：restore 刻意不搬运（协作上下文状态，跨账号/跨时间恢复后无意义），
    // 置空而不是透传，防止悬空 uuid 流进恢复载荷；下次保存由 RPC 重新落值
    last_edit_by: null,
    content: rewriteInternalLinks(row.content, maps.notes, maps.reading_items, maps.synced_blocks, maps.db_databases, maps.tasks, maps.highlights),
  }));
  data.tags = backup.data.tags.map((row) => withId(row, maps.tags));
  data.item_tags = backup.data.item_tags.map((row) => ({
    item_id: remap(row.item_id, maps.reading_items),
    tag_id: remap(row.tag_id, maps.tags),
  }));
  data.note_tags = backup.data.note_tags.map((row) => ({
    note_id: remap(row.note_id, maps.notes),
    tag_id: remap(row.tag_id, maps.tags),
  }));
  data.tasks = backup.data.tasks.map((row) => ({
    ...withId(row, maps.tasks),
    reading_item_id: remapOptional(row.reading_item_id, maps.reading_items),
    note_id: remapOptional(row.note_id, maps.notes),
    parent_task_id: remapOptional(row.parent_task_id, maps.tasks),
    // 033 日程七列：旧备份无键时归一 null（DB 列可空），新备份原样跟走；
    // series/source 同表引用随 ID 重映射（悬空已被导出剪枝置空）
    schedule_start_at: row.schedule_start_at ?? null,
    schedule_end_at: row.schedule_end_at ?? null,
    all_day: row.all_day ?? null,
    timezone: row.timezone ?? null,
    recurrence_rule: row.recurrence_rule ?? null,
    series_id: remapOptional(row.series_id, maps.tasks),
    source_id: remapOptional(row.source_id, maps.tasks),
  }));
  data.task_dependencies = (backup.data.task_dependencies || []).map((row) => ({
    task_id: remap(row.task_id, maps.tasks),
    depends_on_task_id: remap(row.depends_on_task_id, maps.tasks),
    created_at: row.created_at,
  }));
  data.task_checklists = backup.data.task_checklists.map((row) => ({
    ...withId(row, maps.task_checklists),
    task_id: remap(row.task_id, maps.tasks),
  }));
  data.task_tags = backup.data.task_tags.map((row) => ({
    task_id: remap(row.task_id, maps.tasks),
    tag_id: remap(row.tag_id, maps.tags),
  }));
  data.lessons = backup.data.lessons.map((row) => ({
    ...withId(row, maps.lessons),
    task_id: remapOptional(row.task_id, maps.tasks),
    reading_item_id: remapOptional(row.reading_item_id, maps.reading_items),
    note_id: remapOptional(row.note_id, maps.notes),
    content: rewriteInternalLinks(row.content, maps.notes, maps.reading_items, maps.synced_blocks, maps.db_databases, maps.tasks, maps.highlights),
  }));
  data.lesson_tags = backup.data.lesson_tags.map((row) => ({
    lesson_id: remap(row.lesson_id, maps.lessons),
    tag_id: remap(row.tag_id, maps.tags),
  }));
  data.highlights = backup.data.highlights.map((row) => ({
    ...withId(row, maps.highlights),
    reading_item_id: remap(row.reading_item_id, maps.reading_items),
    note_id: remapOptional(row.note_id, maps.notes),
    task_id: remapOptional(row.task_id, maps.tasks),
  }));
  data.favorites = backup.data.favorites.map((row) => ({
    ...withId(row, maps.favorites),
    target_id:
      row.target_type === "reading"
        ? remap(row.target_id, maps.reading_items)
        : row.target_type === "note"
          ? remap(row.target_id, maps.notes)
          : remap(row.target_id, maps.tasks),
  }));
  data.note_versions = backup.data.note_versions.map((row) => ({
    ...withId(row, maps.note_versions),
    note_id: remap(row.note_id, maps.notes),
    content: rewriteInternalLinks(row.content, maps.notes, maps.reading_items, maps.synced_blocks, maps.db_databases, maps.tasks, maps.highlights),
  }));
  data.note_comment_threads = backup.data.note_comment_threads.map((row) => ({
    ...withId(row, maps.note_comment_threads),
    note_id: remap(row.note_id, maps.notes),
  }));
  data.note_comments = backup.data.note_comments.map((row) => ({
    ...withId(row, maps.note_comments),
    thread_id: remap(row.thread_id, maps.note_comment_threads),
  }));
  data.note_suggestions = backup.data.note_suggestions.map((row) => ({
    ...withId(row, maps.note_suggestions),
    note_id: remap(row.note_id, maps.notes),
    original_block: rewriteInternalLinks(
      row.original_block,
      maps.notes,
      maps.reading_items,
      maps.synced_blocks,
      maps.db_databases,
      maps.tasks,
      maps.highlights
    ),
    proposed_block: rewriteInternalLinks(
      row.proposed_block,
      maps.notes,
      maps.reading_items,
      maps.synced_blocks,
      maps.db_databases,
      maps.tasks,
      maps.highlights
    ),
  }));
  data.synced_blocks = backup.data.synced_blocks.map((row) => ({
    ...withId(row, maps.synced_blocks),
    content: rewriteInternalLinks(
      row.content,
      maps.notes,
      maps.reading_items,
      maps.synced_blocks,
      maps.db_databases,
      maps.tasks,
      maps.highlights
    ),
  }));
  data.db_databases = backup.data.db_databases.map((row) => ({
    ...withId(row, maps.db_databases),
    parent_note_id:
      row.parent_note_id == null ? null : remap(row.parent_note_id, maps.notes),
    // schema/views 是数据库结构定义，内部不含笔记/阅读 ID，不需要重写链接
    schema: row.schema,
    views: row.views,
  }));
  data.db_rows = backup.data.db_rows.map((row) => ({
    ...withId(row, maps.db_rows),
    database_id: remap(row.database_id, maps.db_databases),
    // values 里可能含富文本/链接（text 类属性的 href mark），递归重写内部链接
    values: rewriteInternalLinks(
      row.values,
      maps.notes,
      maps.reading_items,
      maps.synced_blocks,
      maps.db_databases,
      maps.tasks,
      maps.highlights
    ),
  }));

  // 033 任务工作台新表（v2 备份无这些 key，用 || [] 兜底）
  data.task_lists = (backup.data.task_lists || []).map((row) => withId(row, maps.task_lists));
  data.task_reminders = (backup.data.task_reminders || []).map((row) => ({
    ...withId(row, maps.task_reminders),
    task_id: remap(row.task_id, maps.tasks),
  }));
  data.task_attachments = (backup.data.task_attachments || []).map((row) => ({
    ...withId(row, maps.task_attachments),
    task_id: remap(row.task_id, maps.tasks),
  }));
  data.task_activities = (backup.data.task_activities || []).map((row) => ({
    ...withId(row, maps.task_activities),
    task_id: remap(row.task_id, maps.tasks),
  }));
  data.task_templates = (backup.data.task_templates || []).map((row) => withId(row, maps.task_templates));
  data.countdown_days = (backup.data.countdown_days || []).map((row) =>
    withId(row, maps.countdown_days)
  );
  // 058（P0-04）：速记与任务↔笔记双链（老备份缺表按空处理）
  data.memos = (backup.data.memos || []).map((row) => withId(row, maps.memos));
  data.task_item_refs = (backup.data.task_item_refs || []).map((row) => ({
    ...withId(row, maps.task_item_refs),
    task_id: remap(row.task_id, maps.tasks),
    note_id: remap(row.note_id, maps.notes),
  }));

  // R11：memo_notes 引用重映射（memo_id → 新 memos，note_id → 新 notes）
  data.memo_notes = (backup.data.memo_notes || []).map((row) => ({
    ...withId(row, maps.memo_notes),
    memo_id: remap(row.memo_id, maps.memos),
    note_id: remap(row.note_id, maps.notes),
  }));

  // 085（idea-canvas）：画布文档除自身 ID 外，content 内资料引用 sourceRef.id
  // 也按 kind 指向 reading_items / memos（materialCard 必有，text/image 资料摘录
  // 可带），随恢复重映射——否则换新 ID 后「打开来源 / 更新快照 / 来源状态」全失联
  data.canvas_documents = (backup.data.canvas_documents || []).map((row) => ({
    ...withId(row, maps.canvas_documents),
    content: rewriteCanvasSourceRefs(row.content, maps.reading_items, maps.memos),
  }));

  // 091（备份 v7）：导入任务与逐文件记录。
  // 文件行状态归一：备份只允许 saved/failed（导出侧已归一；防御旧/手改备份把
  // uploading/parsing 恢复出「永不完成的任务」），非终态一律 failed 可重试。
  data.import_tasks = (backup.data.import_tasks || []).map((row) => ({
    ...withId(row, maps.import_tasks),
    status: row.status === "processing" ? "failed" : row.status,
  }));
  data.import_files = (backup.data.import_files || []).map((row) => {
    const terminal = row.status === "saved" || row.status === "failed";
    return {
      ...withId(row, maps.import_files),
      task_id: remap(row.task_id, maps.import_tasks),
      reading_item_id: remapOptional(row.reading_item_id, maps.reading_items),
      status: terminal ? row.status : "failed",
      error: terminal ? (row.error ?? null) : (row.error ?? "备份时导入未完成，可重试"),
      storage_path: row.storage_path ?? null,
      asset_paths: Array.isArray(row.asset_paths) ? row.asset_paths : [],
    };
  });
  // 任务状态按文件现状收口（与 /api/imports 的 recomputeTaskStatus 同语义）：
  // 全 saved → saved；全 failed → failed；混合 → partial；无文件 → failed
  const importFileStatusByTask = new Map<string, { saved: number; failed: number }>();
  for (const file of data.import_files) {
    const bucket = importFileStatusByTask.get(String(file.task_id)) ?? { saved: 0, failed: 0 };
    if (file.status === "saved") bucket.saved += 1;
    else bucket.failed += 1;
    importFileStatusByTask.set(String(file.task_id), bucket);
  }
  data.import_tasks = data.import_tasks.map((task) => {
    const bucket = importFileStatusByTask.get(String(task.id));
    const status = !bucket
      ? "failed"
      : bucket.failed === 0
        ? "saved"
        : bucket.saved === 0
          ? "failed"
          : "partial";
    return { ...task, status };
  });

  // 092（备份 v8）：主题集合——集合自身仅重映射 ID；引用行重映射集合与来源坐标
  data.collections = (backup.data.collections || []).map((row) => withId(row, maps.collections));
  data.collection_items = (backup.data.collection_items || []).map((row) => {
    const next: Record<string, unknown> = { ...withId(row, maps.collection_items) };
    next.collection_id = remap(row.collection_id, maps.collections);
    next.reading_item_id =
      row.reading_item_id == null ? null : remap(row.reading_item_id, maps.reading_items);
    next.memo_id = row.memo_id == null ? null : remap(row.memo_id, maps.memos);
    next.import_file_id =
      row.import_file_id == null ? null : remap(row.import_file_id, maps.import_files);
    return next;
  });
  // 093（备份 v9）：整理稿溯源——整理稿与来源坐标全部重映射
  data.digest_sources = (backup.data.digest_sources || []).map((row) => ({
    ...withId(row, maps.digest_sources),
    digest_id: remap(row.digest_id, maps.reading_items),
    source_id:
      row.source_type === "reading"
        ? remap(row.source_id, maps.reading_items)
        : row.source_type === "memo"
          ? remap(row.source_id, maps.memos)
          : remap(row.source_id, maps.import_files),
  }));

  // tasks 新列的外键重映射（list_id → task_lists）
  data.tasks = data.tasks.map((row) => ({
    ...row,
    list_id: row.list_id ? remapOptional(row.list_id as string, maps.task_lists) : null,
  }));

  // B07-3：附件包重映射（内容 URL + task_attachments 坐标；missing 的 URL 原样保留）
  if (options?.attachments) {
    remapAttachmentReferences(data as unknown as Record<string, unknown>, options.attachments);
  }

  data.note_groups = backup.data.note_groups.map((row) => withId(row, maps.note_groups));
  data.note_group_members = backup.data.note_group_members.map((row) => ({
    note_id: remap(row.note_id, maps.notes),
    group_id: remap(row.group_id, maps.note_groups),
    created_at: row.created_at,
  }));

  // 带分组的写入必须由 101 处理。旧数据库会拒绝新版载荷并整体回滚，避免只恢复正文。
  return { restore_payload_version: data.note_groups.length > 0 ? 2 : 1, data };
}

function withId(row: BackupRow, map: Map<string, string>): BackupRow {
  return { ...row, id: remap(row.id, map) };
}

function remap(value: unknown, map: Map<string, string>): string {
  const mapped = typeof value === "string" ? map.get(value) : undefined;
  if (!mapped) throw new Error(`Missing restore mapping for ${String(value)}`);
  return mapped;
}

function remapOptional(
  value: unknown,
  map: Map<string, string>
): string | null {
  return value == null ? null : remap(value, map);
}

function rewriteInternalLinks(
  value: unknown,
  noteIds: Map<string, string>,
  readingIds: Map<string, string>,
  syncedBlockIds?: Map<string, string>,
  databaseIds?: Map<string, string>,
  taskIds?: Map<string, string>,
  highlightIds?: Map<string, string>
): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => rewriteInternalLinks(entry, noteIds, readingIds, syncedBlockIds, databaseIds, taskIds, highlightIds));
  }
  if (!isRecord(value)) return value;

  const rewritten: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "href" && typeof entry === "string") {
      // 读书笔记的摘录链接同时引用文章与高亮，恢复时两端一起重映射。
      const link = highlightIds && /^\/library\/[0-9a-f-]{36}\?/i.test(entry)
        ? entry.replace(/([?&]hl=)([0-9a-f-]{36})(?=[&#]|$)/gi, (match, prefix, id) =>
            highlightIds.has(id) ? prefix + highlightIds.get(id) : match)
        : entry;
      rewritten[key] = link.replace(
        /\/(notes|library)\/([0-9a-f-]{36})(?=[/?#]|$)/gi,
        (match, kind: "notes" | "library", oldId: string) => {
          const mapped =
            kind === "notes" ? noteIds.get(oldId) : readingIds.get(oldId);
          // 悬空内链是合法产品态（目标在回收站/已删除，043 以「链接失效」装饰
          // 呈现）——原样保留，不阻断恢复
          return mapped ? `/${kind}/${mapped}` : match;
        }
      );
    } else if (key === "syncedId" && typeof entry === "string" && entry.length > 0 && syncedBlockIds) {
      // 同步区块引用：syncedId 直接引用 synced_blocks 表的主键；空字符串
      // （未绑定的占位块）原样保留；目标不在映射中（源块已删）同样原样保留
      const mapped = syncedBlockIds.get(entry);
      rewritten[key] = mapped ?? entry;
    } else if (key === "databaseId" && typeof entry === "string" && entry.length > 0 && databaseIds) {
      // 数据库块引用：attrs.databaseId 指向 db_databases.id；空字符串与悬空
      // 引用原样保留
      const mapped = databaseIds.get(entry);
      rewritten[key] = mapped ?? entry;
    } else if (key === "taskId" && taskIds) {
      // 任务绑定块（P0-04）：taskItem.attrs.taskId 指向 tasks.id；
      // null/空字符串（未绑定的清单项）与悬空引用原样保留
      if (entry == null || entry === "") {
        rewritten[key] = entry;
      } else if (typeof entry === "string") {
        const mapped = taskIds.get(entry);
        rewritten[key] = mapped ?? entry;
      } else {
        rewritten[key] = rewriteInternalLinks(entry, noteIds, readingIds, syncedBlockIds, databaseIds, taskIds, highlightIds);
      }
    } else {
      rewritten[key] = rewriteInternalLinks(entry, noteIds, readingIds, syncedBlockIds, databaseIds, taskIds, highlightIds);
    }
  }
  return rewritten;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 画布 content（CanvasDoc JSON）内 sourceRef.id 重映射：kind=reading →
 * reading_items、kind=memo → memos（kind 集合即 lib/canvas/model.ts 的
 * CanvasSourceRef）。其余字段（块 ID、快照 title/text、外链 url 等）不含跨表
 * 引用，原样保留；缺映射（来源不在本次备份）同 rewriteInternalLinks 的悬空
 * 内链语义原样保留——来源探测对查不到的 id 按不可达展示，快照不依赖来源存活。
 */
function rewriteCanvasSourceRefs(
  value: unknown,
  readingIds: Map<string, string>,
  memoIds: Map<string, string>
): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => rewriteCanvasSourceRefs(entry, readingIds, memoIds));
  }
  if (!isRecord(value)) return value;

  const rewritten: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "sourceRef" && isRecord(entry)) {
      const map =
        entry.kind === "reading"
          ? readingIds
          : entry.kind === "memo"
            ? memoIds
            : undefined;
      const id = entry.id;
      rewritten[key] =
        typeof id === "string" && map
          ? { ...entry, id: map.get(id) ?? id }
          : entry;
    } else {
      rewritten[key] = rewriteCanvasSourceRefs(entry, readingIds, memoIds);
    }
  }
  return rewritten;
}
