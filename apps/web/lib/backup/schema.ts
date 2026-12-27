export const BACKUP_FORMAT = "organize-backup";
export const BACKUP_VERSION = 10;
/** 备份版本兼容范围：v10 收录笔记分组及归属，v2–v9 仍可导入（新表按空处理） */
export const BACKUP_ACCEPTED_VERSIONS = [2, 3, 4, 5, 6, 7, 8, 9, BACKUP_VERSION] as const;
export const BACKUP_MAX_BYTES = 10 * 1024 * 1024;
export const BACKUP_MAX_ROWS_PER_TABLE = 10_000;
export const BACKUP_MAX_TOTAL_ROWS = 50_000;

type BackupVersion = (typeof BACKUP_ACCEPTED_VERSIONS)[number];

// 表名、首次收录版本和导出顺序共用一份清单。v2 / v3 内部增表的早期文件见下方兼容逻辑。
const TABLE_SINCE = {
  reading_items: 2,
  notes: 2,
  tags: 2,
  item_tags: 2,
  note_tags: 2,
  tasks: 2,
  task_dependencies: 3,
  task_checklists: 2,
  task_tags: 2,
  lessons: 2,
  lesson_tags: 2,
  highlights: 2,
  favorites: 2,
  note_versions: 2,
  note_comment_threads: 2,
  note_comments: 2,
  note_suggestions: 2,
  synced_blocks: 2,
  db_databases: 2,
  db_rows: 2,
  // 033 任务工作台新增
  task_lists: 3,
  task_reminders: 3,
  task_attachments: 3,
  task_activities: 3,
  task_templates: 3,
  countdown_days: 3,
  // 058（P0-04）收录：速记与任务↔笔记双链
  memos: 4,
  task_item_refs: 4,
  // 075（R11）：速记转笔记关联
  memo_notes: 5,
  // 085（idea-canvas）：构思画布文档（content 为结构 JSON）
  canvas_documents: 6,
  // 091（备份 v7）：文件导入任务与逐文件记录（原件本体走附件包 import-files 桶目录）
  import_tasks: 7,
  import_files: 7,
  // 092（备份 v8）：主题集合（引用容器，来源 id 随各来源表重映射）
  collections: 8,
  collection_items: 8,
  // 093（备份 v9）：整理稿溯源（digest 是 reading_item，来源 id 随来源表重映射）
  digest_sources: 9,
  note_groups: 10,
  note_group_members: 10,
} as const satisfies Record<string, BackupVersion>;

export type BackupTable = keyof typeof TABLE_SINCE;
export const BACKUP_TABLES = Object.keys(TABLE_SINCE) as readonly BackupTable[];
export type BackupRow = Record<string, unknown>;
export type BackupData = Record<BackupTable, BackupRow[]>;

/** 导入任务可恢复的状态（processing 不进备份——备份时刻未完成的任务由恢复侧归一为 failed） */
type ImportTaskStatus = "saved" | "partial" | "failed";

export interface BackupV2 {
  format: typeof BACKUP_FORMAT;
  /** 保留文件原版本，data 与 counts 在预检通过后均已补齐。 */
  version: BackupVersion;
  exportedAt: string;
  manifest: {
    counts: Record<BackupTable, number>;
    excluded: string[];
  };
  data: BackupData;
}

export interface BackupIssue {
  code:
    | "INVALID_JSON"
    | "INVALID_FORMAT"
    | "UNSUPPORTED_VERSION"
    | "INVALID_MANIFEST"
    | "INVALID_TABLE"
    | "INVALID_ROW"
    | "DUPLICATE_ID"
    | "BROKEN_REFERENCE"
    | "SENSITIVE_FIELD"
    | "LIMIT_EXCEEDED";
  path: string;
  message: string;
}

export type BackupInspection =
  | { ok: true; backup: BackupV2; issues: [] }
  | { ok: false; issues: BackupIssue[] };

type Validator = (value: unknown) => boolean;

interface RowSchema {
  fields: Record<string, Validator>;
  keyFields: string[];
}

const isUuid: Validator = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
const isString: Validator = (value) => typeof value === "string";
const isNullableString: Validator = (value) => value === null || isString(value);
const isBoolean: Validator = (value) => typeof value === "boolean";
const isNumber: Validator = (value) =>
  typeof value === "number" && Number.isFinite(value);
const isInteger: Validator = (value) => Number.isInteger(value);
const isNullableInteger: Validator = (value) => value === null || isInteger(value);
const isNullableBoolean: Validator = (value) => value === null || isBoolean(value);
const isTimestamp: Validator = (value) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));
const isNullableTimestamp: Validator = (value) =>
  value === null || isTimestamp(value);
const isNullableUuid: Validator = (value) => value === null || isUuid(value);
const isJsonObject: Validator = (value) => isRecord(value);
const isJsonArray: Validator = (value) => Array.isArray(value);
const isJsonStructure: Validator = (value) => isRecord(value) || Array.isArray(value);
const isNullableJsonObject: Validator = (
  value
) =>
  value === null || isJsonObject(value);
const optional =
  (validator: Validator): Validator =>
  (value) =>
    value === undefined || validator(value);
const isCoverPosition: Validator = (value) =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;
const oneOf =
  (...values: string[]): Validator =>
  (value) =>
    typeof value === "string" && values.includes(value);
// 与 033 的 tasks_recurrence_rule_check 同形：对象、frequency 四选一、
// interval 固定 1（缺省按 1）——不合形的行恢复会撞 DB check 整链回滚，
// 在校验层提前拒绝
const isRecurrenceRule: Validator = (value) =>
  value === null ||
  (isRecord(value) &&
    oneOf("daily", "weekly", "monthly", "yearly")(value.frequency) &&
    (value.interval === undefined || value.interval === null || value.interval === 1));

const rowSchemas: Record<BackupTable, RowSchema> = {
  reading_items: {
    fields: {
      id: isUuid,
      url: isString,
      title: isNullableString,
      content: isNullableString,
      excerpt: isNullableString,
      cover_image: isNullableString,
      reading_status: oneOf("unread", "reading", "read"),
      reading_progress: isNumber,
      is_pinned: isBoolean,
      full_width: optional(isBoolean),
      started_reading_at: isNullableTimestamp,
      completed_reading_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  notes: {
    fields: {
      id: isUuid,
      title: isNullableString,
      content: isNullableJsonObject,
      reading_item_id: isNullableUuid,
      icon: optional(isNullableString),
      cover_url: optional(isNullableString),
      cover_position: optional(isCoverPosition),
      parent_note_id: optional(isNullableUuid),
      full_width: optional(isBoolean),
      font_family: optional(oneOf("default", "serif", "mono")),
      small_font: optional(isBoolean),
      page_template: optional(oneOf("default", "red-blue")),
      is_reading_default: optional(isBoolean),
      is_pinned: isBoolean,
      // 066 归属列：只导出供检视，restore 刻意不搬运（协作上下文状态，跨账号无意义）；
      // optional 保证旧备份（无此字段）继续通过校验
      last_edit_by: optional(isNullableUuid),
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  tags: {
    fields: {
      id: isUuid,
      name: isString,
      color: oneOf(
        "gray",
        "red",
        "orange",
        "amber",
        "yellow",
        "green",
        "emerald",
        "teal",
        "cyan",
        "blue",
        "indigo",
        "violet",
        "purple",
        "fuchsia",
        "pink",
        "rose"
      ),
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  item_tags: relationSchema("item_id", "tag_id"),
  note_tags: relationSchema("note_id", "tag_id"),
  tasks: {
    fields: {
      id: isUuid,
      title: isString,
      description: isNullableString,
      status: oneOf("todo", "in_progress", "done", "cancelled"),
      priority: oneOf("high", "medium", "low"),
      category: oneOf("work", "study", "life"),
      due_date: isNullableTimestamp,
      estimated_minutes: isNullableInteger,
      actual_minutes: isNullableInteger,
      reading_item_id: isNullableUuid,
      note_id: isNullableUuid,
      parent_task_id: optional(isNullableUuid),
      // 033 任务工作台：任务所属列表（v4 及更早备份无此字段，optional 兼容）
      list_id: optional(isNullableUuid),
      // 033 日程七列：此前从未进备份（导出不选列、恢复不落库）。旧备份文件
      // 没有这些键，optional 兼容；series/source 为同表引用，关系校验见
      // validateRelationships，悬空由导出剪枝置空
      schedule_start_at: optional(isNullableTimestamp),
      schedule_end_at: optional(isNullableTimestamp),
      all_day: optional(isNullableBoolean),
      timezone: optional(isNullableString),
      recurrence_rule: optional(isRecurrenceRule),
      series_id: optional(isNullableUuid),
      source_id: optional(isNullableUuid),
      is_pinned: isBoolean,
      sort_order: isInteger,
      completed_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_dependencies: {
    fields: {
      task_id: isUuid,
      depends_on_task_id: isUuid,
      created_at: isTimestamp,
    },
    keyFields: ["task_id", "depends_on_task_id"],
  },
  task_checklists: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      content: isString,
      is_completed: isBoolean,
      sort_order: isInteger,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_tags: relationSchema("task_id", "tag_id"),
  lessons: {
    fields: {
      id: isUuid,
      title: isNullableString,
      content: isNullableJsonObject,
      lesson_type: oneOf("reflection", "lesson", "insight"),
      task_id: isNullableUuid,
      reading_item_id: isNullableUuid,
      note_id: isNullableUuid,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  lesson_tags: relationSchema("lesson_id", "tag_id"),
  highlights: {
    fields: {
      id: isUuid,
      reading_item_id: isUuid,
      content: isString,
      note: isNullableString,
      color: oneOf("yellow", "green", "blue", "pink", "purple"),
      anchor_path: isNullableString,
      anchor_offset: isNullableInteger,
      note_id: optional(isNullableUuid),
      task_id: optional(isNullableUuid),
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  favorites: {
    fields: {
      id: isUuid,
      target_type: oneOf("reading", "note", "task"),
      target_id: isUuid,
      note: isNullableString,
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_versions: {
    fields: {
      id: isUuid,
      note_id: isUuid,
      content: isJsonObject,
      title: isNullableString,
      message: isNullableString,
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_comment_threads: {
    fields: {
      id: isUuid,
      note_id: isUuid,
      block_id: isString,
      resolved_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_comments: {
    fields: {
      id: isUuid,
      thread_id: isUuid,
      body: isString,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_suggestions: {
    fields: {
      id: isUuid,
      note_id: isUuid,
      block_id: isString,
      original_block: isJsonObject,
      proposed_block: isJsonObject,
      status: oneOf("pending", "accepted", "rejected"),
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  synced_blocks: {
    fields: {
      id: isUuid,
      content: isJsonArray,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  db_databases: {
    fields: {
      id: isUuid,
      parent_note_id: isNullableUuid,
      title: isString,
      icon: optional(isNullableString),
      schema: isJsonArray,
      views: isJsonArray,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  db_rows: {
    fields: {
      id: isUuid,
      database_id: isUuid,
      sort: isInteger,
      values: isJsonObject,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  // 033 任务工作台新增
  task_lists: {
    fields: {
      id: isUuid,
      name: isString,
      icon: (v) => v === null || typeof v === "string",
      color: (v) => v === null || typeof v === "string",
      sort_order: isInteger,
      is_default: (v) => v === true || v === false,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_reminders: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      anchor: (v) => v === "start" || v === "end",
      offset_minutes: isInteger,
      notified_at: (v) => v === null || typeof v === "string",
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_attachments: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      name: isString,
      bucket: isString,
      path: isString,
      mime_type: (v) => v === null || typeof v === "string",
      size_bytes: (v) => v === null || typeof v === "number",
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_activities: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      action: isString,
      detail: (v) => v === null || (typeof v === "object" && v !== null),
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_templates: {
    fields: {
      id: isUuid,
      name: isString,
      template: isJsonObject,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  countdown_days: {
    fields: {
      id: isUuid,
      title: isString,
      target_date: (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
      repeat_annually: isBoolean,
      deleted_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  memos: {
    fields: {
      id: isUuid,
      content: isString,
      tags: (value) =>
        Array.isArray(value) && value.every((entry) => typeof entry === "string"),
      deleted_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  task_item_refs: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      note_id: isUuid,
      block_id: isString,
      created_at: isTimestamp,
    },
    keyFields: ["id", "note_id", "block_id"],
  },
  memo_notes: {
    fields: {
      id: isUuid,
      memo_id: isUuid,
      note_id: isUuid,
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  canvas_documents: {
    fields: {
      id: isUuid,
      title: isString,
      // 结构 JSON（schemaVersion 校验在应用层 lib/canvas/validation.ts，备份只保证是对象）
      content: (value) => typeof value === "object" && value !== null && !Array.isArray(value),
      deleted_at: isNullableTimestamp,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  import_tasks: {
    fields: {
      id: isUuid,
      status: oneOf("saved", "partial", "failed"),
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  import_files: {
    fields: {
      id: isUuid,
      task_id: isUuid,
      file_name: isString,
      mime: isString,
      size: isNumber,
      kind: isString,
      storage_path: isNullableString,
      status: oneOf("saved", "failed"),
      error: isNullableString,
      reading_item_id: isNullableUuid,
      page_count: isNullableInteger,
      asset_paths: (value) =>
        Array.isArray(value) && value.every((entry) => typeof entry === "string"),
      retry_key: isString,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  collections: {
    fields: {
      id: isUuid,
      name: isString,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  collection_items: {
    fields: {
      id: isUuid,
      collection_id: isUuid,
      // 三选一（092 check 锁定）；三列都是必填 uuid 语义由导出侧保证——
      // 备份层只校验「是合法 uuid 或 null」，三选一/悬空在导出剪枝与恢复重映射处理
      reading_item_id: isNullableUuid,
      memo_id: isNullableUuid,
      import_file_id: isNullableUuid,
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_groups: {
    fields: {
      id: isUuid,
      // 与 094 的 btrim + char_length 对齐，避免按 UTF-16 码元截断 emoji。
      name: (value) => {
        if (typeof value !== "string" || value.includes("\0")) return false;
        let start = 0;
        let end = value.length;
        while (start < end && value[start] === " ") start++;
        while (end > start && value[end - 1] === " ") end--;
        return start < end && end - start <= 80 && Array.from(value.slice(start, end)).length <= 40;
      },
      sort_order: (value) => isInteger(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647,
      created_at: isTimestamp,
      updated_at: isTimestamp,
    },
    keyFields: ["id"],
  },
  note_group_members: {
    fields: { note_id: isUuid, group_id: isUuid, created_at: isTimestamp },
    keyFields: ["note_id"],
  },
  digest_sources: {
    fields: {
      id: isUuid,
      digest_id: isUuid,
      source_type: oneOf("reading", "memo", "file"),
      source_id: isUuid,
      content_hash: (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value),
      created_at: isTimestamp,
    },
    keyFields: ["id"],
  },
};

// 校验侧的底线：任何备份的 manifest 必须声明这五类排除（v4 起强制）。
// 只加不减——新增排除类别不能进这个数组，否则旧备份会突然校验失败。
const REQUIRED_EXCLUSIONS = [
  "auth",
  "plugins",
  "shares",
  "soft_deleted",
  "storage",
];

// 导出侧的完整清单 = 底线 + P5 协作表（ADR 0002「不在本原型范围内」第 2 条）
//   + 协作 CRDT blob（ADR 0003 / 067）：
//   collaboration_acl = workspaces / workspace_members / resource_acl——授权目标是空间，
//     而空间本身不在白名单，remap 语义未定义前不收录；恢复后授权丢失是已知且刻意。
//   user_profiles = 可再生镜像（auth.users 触发器 + backfill 自动重建），且跨账号恢复
//     等于把别人的昵称/头像塞进新账号。
//   note_ydocs = 协作 CRDT 状态的派生缓存（collab-server 回放用），notes.content 才是
//     可读事实源；blob 不进备份，恢复出的笔记由协作会话从 content 重新播种。
// 旧备份（只声明五类）继续通过校验：validateManifest 对多余字符串项不敏感。
const EXPORT_EXCLUSIONS = [
  ...REQUIRED_EXCLUSIONS,
  "collaboration_acl",
  "user_profiles",
  "note_ydocs",
];

/** 仅在副本中为当时不存在的表补空。已提供的数据和计数仍交给完整校验。 */
function normalizeLegacyTables(
  version: BackupVersion | undefined,
  rows: Record<string, unknown>,
  manifest: unknown,
) {
  if (!version || version === BACKUP_VERSION || !isRecord(manifest) || !isRecord(manifest.counts)) {
    return { data: rows, manifest };
  }
  const data = { ...rows };
  const counts = { ...manifest.counts };
  const has = (table: BackupTable) => Object.hasOwn(data, table) || Object.hasOwn(counts, table);
  const allowed = new Set(BACKUP_TABLES.filter((table) => TABLE_SINCE[table] > version));

  // 同一版本内的增表顺序也有约束。后一步的表出现时，前一步的表不再可缺省。
  if (version === 2 && !has("db_databases") && !has("db_rows")) {
    allowed.add("db_databases");
    allowed.add("db_rows");
    if (!has("synced_blocks")) allowed.add("synced_blocks");
  }
  if (version === 3 && !has("task_dependencies")) {
    allowed.add("task_dependencies");
    if (!has("countdown_days")) allowed.add("countdown_days");
  }

  for (const table of allowed) {
    if (!Object.hasOwn(data, table)) data[table] = [];
    if (!Object.hasOwn(counts, table)) counts[table] = 0;
  }
  return { data, manifest: { ...manifest, counts } };
}

export function inspectBackupV2(input: unknown): BackupInspection {
  const issues: BackupIssue[] = [];
  let value = input;

  if (typeof input === "string") {
    if (utf8Length(input) > BACKUP_MAX_BYTES) {
      return failure("LIMIT_EXCEEDED", "$", "备份文件超过 10 MiB");
    }
    try {
      value = JSON.parse(input);
    } catch {
      return failure("INVALID_JSON", "$", "文件不是有效 JSON");
    }
  }

  if (!isRecord(value)) {
    return failure("INVALID_FORMAT", "$", "备份顶层必须是对象");
  }
  try {
    if (utf8Length(JSON.stringify(value)) > BACKUP_MAX_BYTES) {
      return failure("LIMIT_EXCEEDED", "$", "备份文件超过 10 MiB");
    }
  } catch {
    return failure("INVALID_FORMAT", "$", "备份内容无法序列化");
  }
  if (value.format !== BACKUP_FORMAT) {
    issues.push(issue("INVALID_FORMAT", "$.format", "备份格式标识不匹配"));
  }
  const version = BACKUP_ACCEPTED_VERSIONS.find((candidate) => candidate === value.version);
  if (!version) {
    issues.push(
      issue("UNSUPPORTED_VERSION", "$.version", `仅支持 organize-backup v2–v${BACKUP_VERSION}`)
    );
  }
  if (!isTimestamp(value.exportedAt)) {
    issues.push(issue("INVALID_FORMAT", "$.exportedAt", "导出时间无效"));
  }
  rejectUnknownKeys(
    value,
    ["format", "version", "exportedAt", "manifest", "data"],
    "$",
    issues
  );

  if (!isRecord(value.data)) {
    issues.push(issue("INVALID_TABLE", "$.data", "缺少数据表对象"));
    return { ok: false, issues };
  }
  const { data, manifest } = normalizeLegacyTables(version, value.data, value.manifest);
  rejectUnknownKeys(data, [...BACKUP_TABLES], "$.data", issues);

  let totalRows = 0;
  const normalizedData = {} as BackupData;
  for (const table of BACKUP_TABLES) {
    const rows = data[table];
    if (!Array.isArray(rows)) {
      issues.push(issue("INVALID_TABLE", `$.data.${table}`, "数据表必须是数组"));
      normalizedData[table] = [];
      continue;
    }
    if (rows.length > BACKUP_MAX_ROWS_PER_TABLE) {
      issues.push(
        issue(
          "LIMIT_EXCEEDED",
          `$.data.${table}`,
          `单表不能超过 ${BACKUP_MAX_ROWS_PER_TABLE} 行`
        )
      );
    }
    totalRows += rows.length;
    normalizedData[table] = rows.filter(isRecord);
    validateRows(table, rows, issues);
  }
  if (totalRows > BACKUP_MAX_TOTAL_ROWS) {
    issues.push(
      issue(
        "LIMIT_EXCEEDED",
        "$.data",
        `总记录数不能超过 ${BACKUP_MAX_TOTAL_ROWS}`
      )
    );
  }

  const validManifest = validateManifest(manifest, normalizedData, issues);
  validateRelationships(normalizedData, issues);

  if (issues.length || !version || !validManifest || typeof value.exportedAt !== "string") {
    return { ok: false, issues };
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT, version, exportedAt: value.exportedAt,
      data: normalizedData, manifest: validManifest,
    },
    issues: [],
  };
}

export function createBackupV2(
  data: BackupData,
  exportedAt = new Date().toISOString()
): BackupV2 {
  const counts = Object.fromEntries(
    BACKUP_TABLES.map((table) => [table, data[table].length])
  ) as Record<BackupTable, number>;
  const backup: BackupV2 = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    manifest: {
      counts,
      excluded: [...EXPORT_EXCLUSIONS],
    },
    data,
  };

  const inspection = inspectBackupV2(backup);
  if (!inspection.ok) {
    throw new Error(
      `Backup V2 validation failed: ${inspection.issues
        .map((entry) => `${entry.path}: ${entry.message}`)
        .join("; ")}`
    );
  }
  return backup;
}

function relationSchema(...fields: string[]): RowSchema {
  return {
    fields: Object.fromEntries(fields.map((field) => [field, isUuid])),
    keyFields: fields,
  };
}

function validateRows(
  table: BackupTable,
  rows: unknown[],
  issues: BackupIssue[]
) {
  const schema = rowSchemas[table];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const path = `$.data.${table}[${index}]`;
    if (!isRecord(row)) {
      issues.push(issue("INVALID_ROW", path, "记录必须是对象"));
      return;
    }

    rejectUnknownKeys(row, Object.keys(schema.fields), path, issues);
    for (const [field, validator] of Object.entries(schema.fields)) {
      if (!validator(row[field])) {
        issues.push(
          issue("INVALID_ROW", `${path}.${field}`, "字段缺失或类型不合法")
        );
      }
    }

    for (const sensitive of ["user_id", "owner_id", "token", "config"]) {
      if (sensitive in row) {
        issues.push(
          issue(
            "SENSITIVE_FIELD",
            `${path}.${sensitive}`,
            "备份不得包含账户或密钥字段"
          )
        );
      }
    }

    const key = schema.keyFields.map((field) => String(row[field])).join(":");
    if (seen.has(key)) {
      issues.push(issue("DUPLICATE_ID", path, "记录主键重复"));
    }
    seen.add(key);
  });
}

function validateManifest(
  value: unknown,
  data: BackupData,
  issues: BackupIssue[]
): BackupV2["manifest"] | null {
  if (!isRecord(value) || !isRecord(value.counts) || !Array.isArray(value.excluded)) {
    issues.push(issue("INVALID_MANIFEST", "$.manifest", "manifest 结构无效"));
    return null;
  }
  rejectUnknownKeys(value, ["counts", "excluded"], "$.manifest", issues);
  rejectUnknownKeys(value.counts, [...BACKUP_TABLES], "$.manifest.counts", issues);

  const counts = {} as Record<BackupTable, number>;
  for (const table of BACKUP_TABLES) {
    counts[table] = data[table].length;
    if (value.counts[table] !== counts[table]) {
      issues.push(
        issue(
          "INVALID_MANIFEST",
          `$.manifest.counts.${table}`,
          "记录数与数据不一致"
        )
      );
    }
  }

  const exclusions = value.excluded.filter(
    (entry): entry is string => typeof entry === "string"
  );
  if (
    exclusions.length !== value.excluded.length ||
    REQUIRED_EXCLUSIONS.some((entry) => !exclusions.includes(entry))
  ) {
    issues.push(
      issue(
        "INVALID_MANIFEST",
        "$.manifest.excluded",
        "必须明确排除 auth/plugins/shares/storage/soft_deleted"
      )
    );
  }
  return issues.length ? null : { counts, excluded: exclusions };
}

function validateRelationships(data: BackupData, issues: BackupIssue[]) {
  const ids = {
    reading: idSet(data.reading_items),
    notes: idSet(data.notes),
    tags: idSet(data.tags),
    tasks: idSet(data.tasks),
    lessons: idSet(data.lessons),
    threads: idSet(data.note_comment_threads),
    databases: idSet(data.db_databases),
    importTasks: idSet(data.import_tasks),
    collections: idSet(data.collections),
    memos: idSet(data.memos),
    importFiles: idSet(data.import_files),
    digests: idSet(data.reading_items),
  };

  checkRefs(data.note_group_members, "note_id", ids.notes, "note_group_members", issues);
  checkRefs(data.note_group_members, "group_id", idSet(data.note_groups), "note_group_members", issues);

  const chosen = new Set<string>();
  data.notes.forEach((note, index) => {
    if (note.is_reading_default !== true) return;
    if (typeof note.reading_item_id !== "string" || chosen.has(note.reading_item_id)) {
      issues.push(issue("INVALID_ROW", `$.data.notes[${index}].is_reading_default`, "默认笔记必须有来源，且每篇文章只能指定一篇"));
    } else {
      chosen.add(note.reading_item_id);
    }
  });
  checkOptionalRefs(data.notes, "reading_item_id", ids.reading, "notes", issues);
  checkOptionalRefs(data.notes, "parent_note_id", ids.notes, "notes", issues);
  checkRefs(data.item_tags, "item_id", ids.reading, "item_tags", issues);
  checkRefs(data.item_tags, "tag_id", ids.tags, "item_tags", issues);
  checkRefs(data.note_tags, "note_id", ids.notes, "note_tags", issues);
  checkRefs(data.note_tags, "tag_id", ids.tags, "note_tags", issues);
  checkOptionalRefs(data.tasks, "reading_item_id", ids.reading, "tasks", issues);
  checkOptionalRefs(data.tasks, "note_id", ids.notes, "tasks", issues);
  checkOptionalRefs(data.tasks, "parent_task_id", ids.tasks, "tasks", issues);
  // 033 系列/来源同为 tasks 同表引用，悬空同样会撞恢复重映射
  checkOptionalRefs(data.tasks, "series_id", ids.tasks, "tasks", issues);
  checkOptionalRefs(data.tasks, "source_id", ids.tasks, "tasks", issues);
  validateTaskHierarchy(data.tasks, issues);
  checkRefs(data.task_dependencies, "task_id", ids.tasks, "task_dependencies", issues);
  checkRefs(
    data.task_dependencies,
    "depends_on_task_id",
    ids.tasks,
    "task_dependencies",
    issues
  );
  validateTaskDependencies(data.task_dependencies, issues);
  checkRefs(data.task_checklists, "task_id", ids.tasks, "task_checklists", issues);
  checkRefs(data.task_tags, "task_id", ids.tasks, "task_tags", issues);
  checkRefs(data.task_tags, "tag_id", ids.tags, "task_tags", issues);
  checkRefs(data.task_item_refs, "task_id", ids.tasks, "task_item_refs", issues);
  checkRefs(data.task_item_refs, "note_id", ids.notes, "task_item_refs", issues);
  checkOptionalRefs(data.lessons, "task_id", ids.tasks, "lessons", issues);
  checkOptionalRefs(data.lessons, "reading_item_id", ids.reading, "lessons", issues);
  checkOptionalRefs(data.lessons, "note_id", ids.notes, "lessons", issues);
  checkRefs(data.lesson_tags, "lesson_id", ids.lessons, "lesson_tags", issues);
  checkRefs(data.lesson_tags, "tag_id", ids.tags, "lesson_tags", issues);
  checkRefs(data.highlights, "reading_item_id", ids.reading, "highlights", issues);
  checkOptionalRefs(data.highlights, "note_id", ids.notes, "highlights", issues);
  checkOptionalRefs(data.highlights, "task_id", ids.tasks, "highlights", issues);
  checkRefs(data.note_versions, "note_id", ids.notes, "note_versions", issues);
  checkRefs(
    data.note_comment_threads,
    "note_id",
    ids.notes,
    "note_comment_threads",
    issues
  );
  checkRefs(data.note_comments, "thread_id", ids.threads, "note_comments", issues);
  checkRefs(data.note_suggestions, "note_id", ids.notes, "note_suggestions", issues);
  checkOptionalRefs(
    data.db_databases,
    "parent_note_id",
    ids.notes,
    "db_databases",
    issues
  );
  checkRefs(data.db_rows, "database_id", ids.databases, "db_rows", issues);
  // 091（v7）：导入文件行的任务引用必填；阅读条目引用可选（091 起同用户复合外键，
  // 备份内引用必须可解析，恢复才不因外键失败整链回滚）
  checkRefs(data.import_files, "task_id", ids.importTasks, "import_files", issues);
  checkOptionalRefs(data.import_files, "reading_item_id", ids.reading, "import_files", issues);
  // 092（v8）：集合引用行——集合必填；三源恰好一个非空且必须可解析
  checkRefs(data.collection_items, "collection_id", ids.collections, "collection_items", issues);
  data.collection_items.forEach((row, index) => {
    const sources = [
      ["reading_item_id", ids.reading],
      ["memo_id", ids.memos],
      ["import_file_id", ids.importFiles],
    ] as const;
    const nonNull = sources.filter(([field]) => row[field] != null);
    if (nonNull.length !== 1) {
      issues.push(
        issue(
          "INVALID_ROW",
          `$.data.collection_items[${index}]`,
          "引用行必须恰好挂一个来源"
        )
      );
      return;
    }
    const [field, set] = nonNull[0];
    checkReference(row[field], set, `$.data.collection_items[${index}].${field}`, issues);
  });
  // 093（v9）：整理稿溯源——整理稿（reading_item）必填；source_id 属多态列，
  // 按来源类型校验落在对应表集合内（防恢复后悬空不可追溯）
  checkRefs(data.digest_sources, "digest_id", ids.digests, "digest_sources", issues);
  data.digest_sources.forEach((row, index) => {
    const type = row.source_type;
    const targets =
      type === "reading" ? ids.reading : type === "memo" ? ids.memos : ids.importFiles;
    checkReference(row.source_id, targets, `$.data.digest_sources[${index}].source_id`, issues);
  });

  data.favorites.forEach((favorite, index) => {
    const targetSet =
      favorite.target_type === "reading"
        ? ids.reading
        : favorite.target_type === "note"
          ? ids.notes
          : ids.tasks;
    checkReference(
      favorite.target_id,
      targetSet,
      `$.data.favorites[${index}].target_id`,
      issues
    );
  });

  // 内容级内部引用（href 指向 notes/library、syncedId、databaseId、taskItem 的
  // taskId）刻意不校验：悬空是合法产品态——回收站/删除使目标缺席，产品以
  // 「链接失效」装饰与占位块呈现（043）。表级行引用仍严格校验（上方各 checkRefs）。
}

function idSet(rows: BackupRow[]): Set<string> {
  return new Set(rows.map((row) => String(row.id)));
}

function checkRefs(
  rows: BackupRow[],
  field: string,
  targets: Set<string>,
  table: string,
  issues: BackupIssue[]
) {
  rows.forEach((row, index) =>
    checkReference(row[field], targets, `$.data.${table}[${index}].${field}`, issues)
  );
}

function checkOptionalRefs(
  rows: BackupRow[],
  field: string,
  targets: Set<string>,
  table: string,
  issues: BackupIssue[]
) {
  rows.forEach((row, index) => {
    if (row[field] !== null) {
      checkReference(
        row[field],
        targets,
        `$.data.${table}[${index}].${field}`,
        issues
      );
    }
  });
}

function checkReference(
  value: unknown,
  targets: Set<string>,
  path: string,
  issues: BackupIssue[]
) {
  if (typeof value === "string" && !targets.has(value)) {
    issues.push(issue("BROKEN_REFERENCE", path, "引用的记录不在备份中"));
  }
}

function validateTaskHierarchy(rows: BackupRow[], issues: BackupIssue[]) {
  const parents = new Map(
    rows.map((row) => [
      String(row.id),
      typeof row.parent_task_id === "string" ? row.parent_task_id : null,
    ])
  );

  rows.forEach((row, index) => {
    const id = String(row.id);
    let current = parents.get(id) || null;
    const visited = new Set([id]);
    while (current && parents.has(current)) {
      if (visited.has(current)) {
        issues.push(
          issue(
            "INVALID_ROW",
            `$.data.tasks[${index}].parent_task_id`,
            "任务层级不能形成循环"
          )
        );
        return;
      }
      visited.add(current);
      current = parents.get(current) || null;
    }
  });
}

function validateTaskDependencies(rows: BackupRow[], issues: BackupIssue[]) {
  const graph = new Map<string, string[]>();
  rows.forEach((row, index) => {
    const taskId = String(row.task_id);
    const prerequisiteId = String(row.depends_on_task_id);
    if (taskId === prerequisiteId) {
      issues.push(
        issue(
          "INVALID_ROW",
          `$.data.task_dependencies[${index}].depends_on_task_id`,
          "任务不能依赖自身"
        )
      );
      return;
    }
    graph.set(taskId, [...(graph.get(taskId) || []), prerequisiteId]);
  });

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const hasCycle = (taskId: string): boolean => {
    if (visiting.has(taskId)) return true;
    if (visited.has(taskId)) return false;
    visiting.add(taskId);
    for (const prerequisiteId of graph.get(taskId) || []) {
      if (hasCycle(prerequisiteId)) return true;
    }
    visiting.delete(taskId);
    visited.add(taskId);
    return false;
  };

  for (const taskId of Array.from(graph.keys())) {
    if (hasCycle(taskId)) {
      issues.push(
        issue(
          "INVALID_ROW",
          "$.data.task_dependencies",
          "任务依赖不能形成循环"
        )
      );
      return;
    }
  }
}

function rejectUnknownKeys(
  value: Record<string, unknown>,
  allowed: string[],
  path: string,
  issues: BackupIssue[]
) {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!allowedSet.has(key)) {
      issues.push(issue("INVALID_ROW", `${path}.${key}`, "包含未授权字段"));
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function utf8Length(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function issue(
  code: BackupIssue["code"],
  path: string,
  message: string
): BackupIssue {
  return { code, path, message };
}

function failure(
  code: BackupIssue["code"],
  path: string,
  message: string
): BackupInspection {
  return { ok: false, issues: [issue(code, path, message)] };
}
