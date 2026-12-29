// 阅读状态
export type ReadingStatus = "unread" | "reading" | "read";

// 阅读条目
export interface ReadingItem {
  id: string;
  user_id: string;
  url: string;
  title: string | null;
  content: string | null;
  excerpt: string | null;
  cover_image: string | null;
  reading_status: ReadingStatus;
  reading_progress: number;
  started_reading_at: string | null;
  completed_reading_at: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  tags?: Tag[];
  is_pinned?: boolean;
  full_width?: boolean;
}

export type NoteTemplate = "default" | "red-blue";

// 笔记字体选项
export type NoteFont = "default" | "serif" | "mono";

// 笔记
/** 笔记分组（094）：用户手动建组或确认自动分组建议后写入；归属关系在 note_group_members */
export interface NoteGroup {
  id: string;
  user_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface NoteGroupMember {
  note_id: string;
  group_id: string;
  user_id: string;
  created_at: string;
}

export interface Note {
  id: string;
  user_id: string;
  title: string | null;
  content: Record<string, unknown> | null;
  reading_item_id: string | null;
  icon?: string | null;
  cover_url?: string | null;
  cover_position?: number;
  parent_note_id?: string | null;
  full_width?: boolean;
  font_family?: NoteFont;
  small_font?: boolean;
  page_template?: NoteTemplate;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  reading_item?: ReadingItem;
  is_pinned?: boolean;
}

// 笔记编辑器块上下文
export interface EditorBlockContext {
  noteId: string;
  blockId: string;
  nodeType: string;
  text: string;
  json: Record<string, unknown>;
  selection?: { from: number; to: number; text: string };
}

export interface BlockCommand {
  id: string;
  label: string;
  category: "suggested" | "basic" | "layout" | "media";
  keywords: string[];
  shortcut?: string;
}

export interface CommentThread {
  id: string;
  note_id: string;
  block_id: string;
  user_id: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  comments?: BlockComment[];
}

export interface BlockComment {
  id: string;
  thread_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface EditSuggestion {
  id: string;
  note_id: string;
  block_id: string;
  user_id: string;
  original_block: Record<string, unknown>;
  proposed_block: Record<string, unknown>;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  updated_at: string;
}

export interface AIBlockResult {
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  transcript?: string;
}

// 标签颜色类型
export type TagColor = 'gray' | 'red' | 'orange' | 'amber' | 'yellow' | 'green' | 'emerald' | 'teal' | 'cyan' | 'blue' | 'indigo' | 'violet' | 'purple' | 'fuchsia' | 'pink' | 'rose';

// 标签
export interface Tag {
  id: string;
  user_id: string;
  name: string;
  color?: TagColor;
}

// 插件记录
export interface PluginRecord {
  id: string;
  user_id: string;
  name: string;
  package_name: string;
  version: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  created_at: string;
}

// 抓取结果
export interface ScrapeResult {
  /** 仅能取得公开预览，可能缺少正文或配图。 */
  previewOnly?: boolean;
  url: string;
  title: string;
  content: string;
  excerpt: string;
  cover_image: string | null;
  site_name: string | null;
  author: string | null;
  published_time: string | null;
}

// 阅读状态配置
export const READING_STATUS_CONFIG: Record<
  ReadingStatus,
  { label: string; color: string }
> = {
  unread: { label: "未读", color: "bg-muted text-muted-foreground" },
  reading: { label: "在读", color: "bg-accent text-accent-foreground" },
  read: { label: "已读", color: "bg-primary/10 text-primary" },
};

// ---- 标签系统扩展（005 迁移后新增，012迁移扩展task/lesson）----
// 可被打标签的资源类型
export type TaggableResource = "note" | "reading_item" | "task" | "lesson";

// 带标签的笔记（扩展 Note，不修改原接口避免和其它分支冲突）
export interface NoteWithTags extends Note {
  tags?: Tag[];
}

// 带使用计数的标签（用于标签管理/筛选 UI）
export interface TagWithCount extends Tag {
  note_count?: number;
  reading_item_count?: number;
  task_count?: number;
  lesson_count?: number;
}

// 笔记-标签关联记录
export interface NoteTag {
  note_id: string;
  tag_id: string;
}

// ---- 待办任务（012 迁移新增）----
export type TaskStatus = "todo" | "in_progress" | "done" | "cancelled";
export type TaskPriority = "high" | "medium" | "low";
export type TaskCategory = "work" | "study" | "life";

/** 独立于任务截止日期的日期提醒（target_date 为 date-only 字符串） */
export interface CountdownDay {
  id: string;
  user_id: string;
  title: string;
  target_date: string;
  repeat_annually: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  /** 040 迁移新增；为空时是工作台根任务。 */
  parent_task_id?: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  due_date: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  reading_item_id: string | null;
  note_id: string | null;
  is_pinned: boolean;
  sort_order: number;
  completed_at: string | null;
  /** 030 乐观并发版本：update_task_atomic 原子协议使用（P1-03） */
  sync_version?: number;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  tags?: Tag[];
  reading_item?: ReadingItem;
  note?: Note;
  checklists?: TaskChecklist[];
  // 033 迁移新增
  list_id?: string | null;
  schedule_start_at?: string | null;
  schedule_end_at?: string | null;
  all_day?: boolean | null;
  timezone?: string | null;
  recurrence_rule?: TaskRecurrenceRule | null;
  series_id?: string | null;
  source_id?: string | null;
}

/** 重复规则（033 迁移） */
export interface TaskRecurrenceRule {
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval: 1; // 固定 1
}

/** 任务清单（033 迁移） */
export interface TaskList {
  id: string;
  user_id: string;
  name: string;
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_default: boolean;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** 任务提醒（033 迁移，每任务 ≤3） */
export interface TaskReminder {
  id: string;
  user_id: string;
  task_id: string;
  anchor: "start" | "end";
  offset_minutes: number;
  notified_at?: string | null;
  created_at: string;
  updated_at?: string;
}

/** 任务依赖（041 迁移）：task_id 是后置任务，depends_on_task_id 是前置任务。 */
export interface TaskDependency {
  task_id: string;
  depends_on_task_id: string;
  user_id: string;
  created_at: string;
}

/** 浏览器 Web Push 订阅（039 迁移） */
export interface WebPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  user_agent: string | null;
  disabled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** 任务附件元数据（033 迁移，二进制在 storage） */
export interface TaskAttachment {
  id: string;
  user_id: string;
  task_id: string;
  name: string;
  bucket: string;
  path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

/** 任务动态（033 迁移，DB 自动产生） */
export interface TaskActivity {
  id: string;
  user_id: string;
  task_id: string;
  action: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

/** 任务模板（033 迁移） */
export interface TaskTemplate {
  id: string;
  user_id: string;
  name: string;
  template: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface TaskChecklist {
  id: string;
  task_id: string;
  content: string;
  is_completed: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TaskWithTags extends Task {
  tags?: Tag[];
}

export const TASK_STATUS_CONFIG: Record<TaskStatus, { label: string; color: string }> = {
  todo: { label: "待办", color: "bg-muted text-muted-foreground" },
  in_progress: { label: "进行中", color: "bg-primary/10 text-primary" },
  done: { label: "已完成", color: "bg-green-500/10 text-green-600 dark:text-green-400" },
  cancelled: { label: "已取消", color: "bg-muted text-muted-foreground line-through" },
};

export const TASK_PRIORITY_CONFIG: Record<TaskPriority, { label: string; color: string; dot: string }> = {
  high: { label: "高", color: "text-red-600 dark:text-red-400", dot: "bg-red-500" },
  medium: { label: "中", color: "text-orange-500 dark:text-orange-400", dot: "bg-orange-500" },
  low: { label: "低", color: "text-muted-foreground", dot: "bg-muted-foreground/40" },
};

export const TASK_CATEGORY_CONFIG: Record<TaskCategory, { label: string; color: string; bg: string; icon: string }> = {
  work: { label: "工作", color: "text-primary", bg: "bg-primary/10", icon: "💼" },
  study: { label: "学习", color: "text-orange-600 dark:text-orange-400", bg: "bg-orange-500/10", icon: "📚" },
  life: { label: "生活", color: "text-accent-foreground", bg: "bg-accent", icon: "🏠" },
};

// ---- 经验总结（012 迁移新增）----
export type LessonType = "reflection" | "lesson" | "insight";

export interface Lesson {
  id: string;
  user_id: string;
  title: string | null;
  content: Record<string, unknown> | null;
  lesson_type: LessonType;
  task_id: string | null;
  reading_item_id: string | null;
  note_id: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  tags?: Tag[];
}

export interface LessonWithTags extends Lesson {
  tags?: Tag[];
}

export const LESSON_TYPE_CONFIG: Record<LessonType, { label: string; icon: string; color: string; description: string }> = {
  reflection: { label: "任务复盘", icon: "📝", color: "text-blue-500", description: "任务完成后的总结反思" },
  lesson: { label: "经验教训", icon: "💡", color: "text-amber-500", description: "学到的知识和技巧" },
  insight: { label: "灵感", icon: "✨", color: "text-purple-500", description: "突发的灵感和想法" },
};

// ---- 分享功能（006 迁移后新增）----
export type ShareResourceType = "note" | "reading_item";

export interface Share {
  id: string;
  owner_id: string;
  resource_type: ShareResourceType;
  resource_id: string;
  token: string;
  is_public: boolean;
  expires_at: string | null;
  created_at: string;
}

// ---- 文章高亮（划线）（014 迁移新增）----
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple';

export interface Highlight {
  id: string;
  user_id: string;
  reading_item_id: string;
  content: string;
  note?: string | null;
  color: HighlightColor;
  anchor_path?: string | null;
  anchor_offset?: number | null;
  note_id?: string | null;
  task_id?: string | null;
  created_at: string;
  updated_at: string;
}

// ---- 收藏夹（016 迁移新增）----
export type FavoriteTargetType = 'reading' | 'note' | 'task';

export interface Favorite {
  id: string;
  user_id: string;
  target_type: FavoriteTargetType;
  target_id: string;
  note?: string | null;
  created_at: string;
}

// ---- 数据库（M3+）----
// 属性（列）类型
export type DatabasePropertyType =
  | "text"
  | "number"
  | "select"
  | "multi_select"
  | "checkbox"
  | "date"
  | "file"
  | "url";

// 单个属性定义（schema 数组项）
export interface DatabaseProperty {
  id: string;
  name: string;
  type: DatabasePropertyType;
  options?: { id: string; name: string; color?: string }[]; // select / multi_select 选项
}

// 视图类型
export type DatabaseViewType =
  | "table"
  | "board"
  | "list"
  | "gallery"
  | "calendar"
  | "timeline"
  | "chart"
  | "dynamic"
  | "admin";

// 视图配置（M3 只用到 table 的 columnWidths；其他字段预留 M4/M5 用）
export interface DatabaseView {
  id: string;
  name?: string;
  type: DatabaseViewType;
  config: {
    columnWidths?: Record<string, number>;
    filters?: unknown[];
    sorts?: unknown[];
    groupBy?: string | null;
    hiddenProps?: string[];
    cardSize?: "small" | "medium" | "large";
    datePropertyId?: string | null;
    startPropertyId?: string | null;
    endPropertyId?: string | null;
    chartType?: "bar_h" | "bar_v" | "line" | "donut" | "pivot";
    /** 图表视图：聚合方式（count/sum/avg） */
    metric?: "count" | "sum" | "avg";
    /** 图表视图：分组属性 id */
    groupByPropId?: string;
    /** 图表视图：sum/avg 时聚合的数值属性 id */
    valuePropId?: string;
    [key: string]: unknown;
  };
}

// 数据库（一张逻辑表）
export interface Database {
  id: string;
  user_id: string;
  parent_note_id: string | null;
  title: string;
  icon?: string | null;
  schema: DatabaseProperty[];
  views: DatabaseView[];
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

// 数据库行（单条记录）
export interface DatabaseRow {
  id: string;
  user_id: string;
  database_id: string;
  sort: number;
  values: Record<string, unknown>; // propertyId -> value
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

// ---- 速记（flomo 式碎片捕捉，055 迁移）----
export interface Memo {
  id: string;
  user_id: string;
  content: string;
  tags: string[];
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

// ---- 资料库统一查询（089 library_items RPC；reading_items 与 memos 不并表，
// 统一的是入口与查询接口，两张表仍是各自内容真源）----
export type LibrarySourceType = "reading" | "memo";

export interface LibraryItem {
  id: string;
  source_type: LibrarySourceType;
  /** reading 取条目标题；memo 恒为 null（正文首行即标题，见 excerpt） */
  title: string | null;
  /** reading 取摘要（≤280 字）；memo 取正文前 280 字 */
  excerpt: string | null;
  /** memo 恒为 null；material URN 见 lib/reading/source.ts */
  url: string | null;
  /** 标签名数组（reading 来自 item_tags join tags；memo 为 memos.tags） */
  tags: string[];
  /** 仅 reading 有；memo 恒为 null */
  reading_status: ReadingStatus | null;
  is_pinned: boolean;
  /** 仅 reading 有；memo 恒为 null */
  reading_progress: number | null;
  /** 仅存链接（抓取失败降级的阅读条目）；memo 恒为 false */
  is_link_only: boolean;
  created_at: string;
}

// ---- 构思画布（085 canvas_documents；content 结构见 apps/web/lib/canvas/model.ts）----
export interface CanvasDocumentRow {
  id: string;
  user_id: string;
  title: string;
  /** 结构 JSON：Board → Section → Column → Block + freeItems（schemaVersion=1）。 */
  content: Record<string, unknown>;
  revision: number;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}
