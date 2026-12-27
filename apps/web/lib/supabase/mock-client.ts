// 开发用「假后端」客户端：实现 supabase-js 查询链的最小子集，用内存数据驱动 UI。
// 仅当 NEXT_PUBLIC_MOCK_BACKEND=true 时由 client.ts 返回。接真实后端后删掉即可。
import { mockDb, MOCK_USER } from "./mock-data";

type Filter = { method: string; column: string; value: unknown };
type OrderBy = { column: string; ascending: boolean };

function genId(table: string) {
  return `${table}-${Math.random().toString(36).slice(2, 10)}`;
}

// 063/064 暴露给客户端的协作管理 RPC：mock 一律显式报错（不支持必须明确，不能假成功）
const COLLAB_MANAGEMENT_RPCS = new Set([
  "find_user_by_email",
  "ensure_personal_workspace",
  "workspace_role",
  "shares_workspace_with",
  "create_workspace",
  "add_workspace_member",
  "update_workspace_member_role",
  "transfer_workspace_ownership",
  "remove_workspace_member",
  "grant_resource",
  "revoke_resource",
  "transfer_resource_acl",
  "reclaim_resource",
  "transfer_note_ownership",
  "transfer_reading_item_ownership",
  "transfer_task_ownership",
  "save_note_with_tasks_v2",
]);

// 真实后端里软删除的行是被 RLS（023 起）挡在 SELECT 之外的，所以业务查询大多
// 不显式写 .is("deleted_at", null)。mock 没有 RLS，若不补这一层，垃圾箱里的行
// 会同时出现在正常列表里（表现为"删了还在"）。约定：这些表的 select 默认只回
// deleted_at 为空的行，除非调用方自己对 deleted_at 下了过滤器（垃圾箱视图那样）。
const SOFT_DELETE_TABLES = new Set([
  "notes",
  "reading_items",
  "tasks",
  "lessons",
  "memos",
  "countdown_days",
  "task_lists",
  "canvas_documents",
]);

// 链式查询构造器：支持 select/insert/update/delete + 常见过滤器，且可 await
type MockQueryResult = { data: any; count: number | null; error: null | { code: string; message: string } };

class MockQuery implements PromiseLike<MockQueryResult> {
  private table: string;
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private filters: Filter[] = [];
  private orderBy: OrderBy[] = [];
  private withNoteTags = false;
  private payload: any = null;
  private wantCount = false;
  private withReadingDefault = false;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private returnSingle = false;
  private selectAfterMutate = false;
  private upsertConflictColumns: string[] = [];

  constructor(table: string) {
    this.table = table;
  }

  private rows(): any[] {
    return mockDb[this.table] || (mockDb[this.table] = []);
  }

  // 保持核心等值与日期范围语义；NULL 不参与 SQL 范围比较。
  private applyFilters(rows: any[]): any[] {
    const hideSoftDeleted =
      this.op === "select" &&
      SOFT_DELETE_TABLES.has(this.table) &&
      !this.filters.some((f) => f.column === "deleted_at");
    const scoped = hideSoftDeleted
      ? rows.filter((row) => row.deleted_at == null)
      : rows;
    return scoped.filter((row) =>
      this.filters.every((f) => {
        if (f.method === "eq") return row[f.column] === f.value;
        if (f.method === "neq") return row[f.column] !== f.value;
        if (f.method === "ilike") {
          // SQL LIKE wildcards with backslash escaping, as used by the page-link picker.
          const pattern = String(f.value).match(/\\[\s\S]|[\s\S]/g)?.map((char) => {
            if (char === "%") return ".*";
            if (char === "_") return ".";
            const literal = char.startsWith("\\") ? char.slice(1) : char;
            return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          }).join("") ?? "";
          return row[f.column] != null && new RegExp(`^${pattern}$`, "isu").test(String(row[f.column]));
        }
        if (f.method === "in") return (f.value as unknown[]).includes(row[f.column]);
        if (f.method === "gte") return row[f.column] != null && row[f.column] >= (f.value as string | number);
        if (f.method === "lte") return row[f.column] != null && row[f.column] <= (f.value as string | number);
        if (f.method === "is") {
          return f.value === null
            ? row[f.column] == null
            : row[f.column] === f.value;
        }
        return true;
      })
    );
  }

  select(_cols?: string, opts?: { count?: string }) {
    if (this.op !== "insert" && this.op !== "upsert" && this.op !== "update" && this.op !== "delete") {
      this.op = "select";
    } else {
      this.selectAfterMutate = true;
    }
    this.withNoteTags = this.table === "note_tags" && !!_cols?.includes("note:notes!inner(");
    this.withReadingDefault = this.table === "notes" && !!_cols?.includes("reading_note_defaults(");
    if (opts?.count) this.wantCount = true;
    return this;
  }
  insert(payload: any) {
    this.op = "insert";
    this.payload = payload;
    return this;
  }
  upsert(payload: any, opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = payload;
    this.upsertConflictColumns = (opts?.onConflict || "id")
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean);
    return this;
  }
  update(payload: any) {
    this.op = "update";
    this.payload = payload;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ method: "eq", column, value });
    return this;
  }
  neq(column: string, value: unknown) {
    this.filters.push({ method: "neq", column, value });
    return this;
  }
  in(column: string, value: unknown[]) {
    this.filters.push({ method: "in", column, value });
    return this;
  }
  is(column: string, value: unknown) {
    this.filters.push({ method: "is", column, value });
    return this;
  }
  or() {
    return this;
  }
  ilike(column: string, value: string) {
    this.filters.push({ method: "ilike", column, value });
    return this;
  }
  like() {
    return this;
  }
  gte(column: string, value: unknown) {
    this.filters.push({ method: "gte", column, value });
    return this;
  }
  lte(column: string, value: unknown) {
    this.filters.push({ method: "lte", column, value });
    return this;
  }
  contains() {
    return this;
  }
  order(column: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ column, ascending: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    if (this.rangeFrom === null) {
      this.rangeFrom = 0;
      this.rangeTo = n - 1;
    }
    return this;
  }
  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  single() {
    this.returnSingle = true;
    return this;
  }
  maybeSingle() {
    this.returnSingle = true;
    return this;
  }

  private run(): MockQueryResult {
    const rows = this.rows();

    if (this.op === "insert" || this.op === "upsert") {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const now = new Date().toISOString();
      if (this.table === "note_group_members") {
        // 先验证整批，再修改内存表。与 094 的两个同用户复合外键一致。
        const invalid = items.some((it) => it.user_id !== MOCK_USER.id ||
          !mockDb.note_groups.some((g) => g.id === it.group_id && g.user_id === it.user_id) ||
          !mockDb.notes.some((n) => n.id === it.note_id && n.user_id === it.user_id));
        if (invalid) return { data: null, count: null, error: { code: "23503", message: "分组或笔记不存在" } };
      }
      const mutated = items.map((it) => {
        const existing = this.op === "upsert"
          ? rows.find((row) =>
              this.upsertConflictColumns.every((column) => row[column] === it[column])
            )
          : null;
        if (existing) {
          Object.assign(existing, it, { updated_at: now });
          return existing;
        }
        const inserted = {
          id: it.id || genId(this.table),
          created_at: now,
          updated_at: now,
          ...it,
        };
        rows.push(inserted);
        return inserted;
      });
      const data = this.returnSingle ? mutated[0] : mutated;
      return { data: this.selectAfterMutate || this.returnSingle ? data : null, count: null, error: null };
    }

    if (this.op === "update") {
      const targets = this.applyFilters(rows);
      targets.forEach((row) => Object.assign(row, this.payload, { updated_at: new Date().toISOString() }));
      if (this.table === "notes") {
        const changed = new Set(targets.filter((n) => n.deleted_at || !n.reading_item_id || n.user_id !== MOCK_USER.id).map((n) => n.id));
        mockDb.reading_note_defaults = (mockDb.reading_note_defaults || []).filter((d) => !changed.has(d.note_id)
          && !targets.some((n) => n.id === d.note_id && n.reading_item_id !== d.reading_item_id));
      }
      const data = this.returnSingle ? targets[0] ?? null : targets;
      return { data: this.selectAfterMutate || this.returnSingle ? data : null, count: null, error: null };
    }

    if (this.op === "delete") {
      const targets = new Set(this.applyFilters(rows));
      mockDb[this.table] = rows.filter((r) => !targets.has(r));
      if (this.table === "note_groups" || this.table === "notes") {
        const key = this.table === "notes" ? "note_id" : "group_id";
        const removed = new Set([...targets].map((r) => r.id));
        mockDb.note_group_members = (mockDb.note_group_members || []).filter((m) => !removed.has(m[key]));
      }
      if (this.table === "notes" || this.table === "reading_items") {
        const column = this.table === "notes" ? "note_id" : "reading_item_id";
        const removed = new Set([...targets].map((r) => r.id));
        mockDb.reading_note_defaults = (mockDb.reading_note_defaults || []).filter((d) => !removed.has(d[column]));
      }
      return { data: null, count: null, error: null };
    }

    // select
    let source = rows;
    if (this.withNoteTags) {
      const notes = new Map(mockDb.notes.map((note) => [note.id, note]));
      const tags = new Map(mockDb.tags.map((tag) => [tag.id, tag]));
      source = rows.flatMap((row) => {
        const note = notes.get(row.note_id);
        return note ? [{
          ...row, tag: tags.get(row.tag_id) ?? null,
          "note.user_id": note.user_id, "note.deleted_at": note.deleted_at ?? null,
        }] : [];
      });
    }
    let result = this.applyFilters(source);
    if (this.orderBy.length) {
      result = [...result].sort((a, b) => {
        for (const { column, ascending } of this.orderBy) {
          const aVal = a[column];
          const bVal = b[column];
          if (aVal < bVal) return ascending ? -1 : 1;
          if (aVal > bVal) return ascending ? 1 : -1;
        }
        return 0;
      });
    }
    const count = result.length;
    if (this.rangeFrom !== null && this.rangeTo !== null) {
      result = result.slice(this.rangeFrom, this.rangeTo + 1);
    }
    if (this.withReadingDefault) {
      const defaults = new Set((mockDb.reading_note_defaults || []).filter((d) => d.user_id === MOCK_USER.id).map((d) => d.note_id));
      result = result.map((row) => ({ ...row, reading_note_defaults: defaults.has(row.id) ? { note_id: row.id } : null }));
    }
    if (this.returnSingle) {
      return { data: result[0] ?? null, count: null, error: null };
    }
    return { data: result, count: this.wantCount ? count : null, error: null };
  }

  then<TResult1 = MockQueryResult, TResult2 = never>(
    onfulfilled?: ((value: MockQueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

const noSession = { data: { session: { user: MOCK_USER } }, error: null };

interface MockStorageObject {
  data: Blob;
  publicUrl: string | null;
}

const mockStorageObjects = new Map<string, MockStorageObject>();

function storageObjectKey(bucket: string, path: string) {
  return `${bucket}:${path}`;
}

function mockStorageBucket(bucket: string) {
  return {
    upload: async (
      path: string,
      body: Blob | ArrayBuffer | ArrayBufferView | string,
      options?: { contentType?: string; upsert?: boolean }
    ) => {
      const key = storageObjectKey(bucket, path);
      if (mockStorageObjects.has(key) && !options?.upsert) {
        return { data: null, error: { message: "对象已存在" } };
      }
      const source = body instanceof Blob ? body : new Blob([body as BlobPart]);
      const data = options?.contentType && !source.type
        ? new Blob([await source.arrayBuffer()], { type: options.contentType })
        : source;
      const previous = mockStorageObjects.get(key);
      if (previous?.publicUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(previous.publicUrl);
      }
      mockStorageObjects.set(key, { data, publicUrl: null });
      return { data: { path }, error: null };
    },
    download: async (path: string) => {
      const object = mockStorageObjects.get(storageObjectKey(bucket, path));
      if (!object) return { data: null, error: { message: "对象不存在" } };
      return { data: object.data, error: null };
    },
    remove: async (paths: string[]) => {
      for (const path of paths) {
        const key = storageObjectKey(bucket, path);
        const object = mockStorageObjects.get(key);
        if (object?.publicUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(object.publicUrl);
        }
        mockStorageObjects.delete(key);
      }
      return { data: paths.map((name) => ({ name })), error: null };
    },
    getPublicUrl: (path: string) => {
      const object = mockStorageObjects.get(storageObjectKey(bucket, path));
      if (object && !object.publicUrl) {
        object.publicUrl = typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(object.data)
          : `mock-storage://${encodeURIComponent(bucket)}/${encodeURIComponent(path)}`;
      }
      return {
        data: {
          publicUrl:
            object?.publicUrl
            || `https://picsum.photos/seed/${encodeURIComponent(path)}/400`,
        },
      };
    },
  };
}

function extractTaskRefs(content: unknown): Array<{ blockId: string; taskId: string }> {
  const refs: Array<{ blockId: string; taskId: string }> = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const value = node as {
      type?: string;
      attrs?: { id?: unknown; taskId?: unknown };
      content?: unknown[];
    };
    if (
      value.type === "taskItem"
      && typeof value.attrs?.id === "string"
      && typeof value.attrs?.taskId === "string"
    ) {
      refs.push({ blockId: value.attrs.id, taskId: value.attrs.taskId });
    }
    value.content?.forEach(visit);
  };
  visit(content);
  return refs;
}

// 059 任务原子变更协议的 mock 实现：与真实 RPC 同语义（幂等/版本校验/白名单字段）
function updateTaskAtomic(args: Record<string, any>) {
  const taskId = args.p_task_id as string;
  const patch = (args.p_patch ?? {}) as Record<string, unknown>;
  const expected = args.p_expected_sync_version ?? null;
  const mutationId = args.p_mutation_id ?? null;
  const mutations = (mockDb.task_mutations ??= []);
  if (mutationId && mutations.some((row) => row.user_id === MOCK_USER.id && row.mutation_id === mutationId)) {
    return { data: { status: "already_applied" }, error: null };
  }
  const task = (mockDb.tasks || []).find(
    (row) => row.id === taskId && row.user_id === MOCK_USER.id && row.deleted_at == null
  );
  if (!task) return { data: { status: "not_found" }, error: null };
  const currentVersion = Number(task.sync_version ?? 0);
  if (expected !== null && currentVersion !== Number(expected)) {
    return { data: { status: "conflict", current_sync_version: currentVersion }, error: null };
  }
  // 与迁移 059 相同的白名单字段（null 覆盖语义一致）
  const WHITELIST = [
    "title", "description", "status", "priority", "category", "due_date",
    "estimated_minutes", "actual_minutes", "reading_item_id", "note_id",
    "is_pinned", "completed_at", "sort_order", "list_id",
    "schedule_start_at", "schedule_end_at", "all_day", "timezone",
    "recurrence_rule", "series_id", "source_id", "reference_managed",
  ];
  for (const key of WHITELIST) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) task[key] = patch[key];
  }
  task.sync_version = currentVersion + 1;
  task.updated_at = new Date().toISOString();
  if (mutationId) {
    mutations.push({ user_id: MOCK_USER.id, mutation_id: mutationId, task_id: taskId, created_at: new Date().toISOString() });
  }
  return { data: { status: "applied", sync_version: task.sync_version }, error: null };
}

// 048 mutate_trash 的任务分支：软删级联整个子树，restore 把随父入桶的子孙一并恢复
// （比父任务更早独立删除的保持不动）。其余资源类型维持原有假成功兜底。
export function mutateTaskTrash(args: Record<string, any>) {
  const action = args.p_action as string;
  const ids = new Set<string>((args.p_ids ?? []) as string[]);
  const rows = mockDb.tasks ?? [];
  let affected = 0;
  if (action === "soft_delete") {
    const now = new Date().toISOString();
    const doomed = new Set<string>();
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of rows) {
        if (row.deleted_at != null || doomed.has(row.id)) continue;
        if (ids.has(row.id) || (row.parent_task_id != null && doomed.has(row.parent_task_id))) {
          doomed.add(row.id);
          grew = true;
        }
      }
    }
    for (const row of rows) {
      if (!doomed.has(row.id)) continue;
      row.deleted_at = now;
      affected += 1;
    }
  } else if (action === "restore") {
    const restored = new Set<string>();
    for (const row of rows) {
      if (ids.has(row.id) && row.deleted_at != null) restored.add(row.id);
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of rows) {
        if (row.deleted_at == null || restored.has(row.id) || row.parent_task_id == null) continue;
        const parent = rows.find((candidate) => candidate.id === row.parent_task_id);
        if (parent && restored.has(parent.id) && row.deleted_at >= parent.deleted_at) {
          restored.add(row.id);
          grew = true;
        }
      }
    }
    for (const row of rows) {
      if (!restored.has(row.id)) continue;
      row.deleted_at = null;
      affected += 1;
    }
  }
  return { data: affected, error: null };
}

function saveNoteWithTasks(args: Record<string, any>) {
  const note = (mockDb.notes || []).find(
    (row) => row.id === args.p_note_id && row.user_id === MOCK_USER.id
  );
  if (!note) return { data: { status: "not_found" }, error: null };

  const currentRevision = Number(note.content_revision ?? 0);
  if (currentRevision !== Number(args.p_expected_note_revision ?? 0)) {
    return {
      data: { status: "conflict_note", current_revision: currentRevision },
      error: null,
    };
  }

  const mutations = Array.isArray(args.p_task_mutations) ? args.p_task_mutations : [];
  for (const mutation of mutations) {
    const task = (mockDb.tasks || []).find(
      (row) => row.id === mutation.task_id && row.user_id === MOCK_USER.id
    );
    if (!task) {
      return {
        data: {
          status: "conflict_task",
          task_id: mutation.task_id,
          reason: "not_found_or_forbidden",
        },
        error: null,
      };
    }
  }

  const snapshot = args.p_note_snapshot || {};
  Object.assign(note, {
    content: args.p_content,
    title: args.p_title ?? note.title,
    ...snapshot,
    // 066 归属列：mock 单用户世界里调用者就是属主（对齐真实 v1 语义）
    last_edit_by: MOCK_USER.id,
    content_revision: currentRevision + 1,
    updated_at: new Date().toISOString(),
  });

  const taskRevisions: Record<string, number> = {};
  for (const mutation of mutations) {
    const task = mockDb.tasks.find((row) => row.id === mutation.task_id);
    if (!task) continue;
    task.title = mutation.title ?? task.title;
    task.status = mutation.status ?? task.status;
    task.sync_version = Number(task.sync_version ?? 0) + 1;
    task.updated_at = new Date().toISOString();
    taskRevisions[task.id] = task.sync_version;
  }

  mockDb.task_item_refs = (mockDb.task_item_refs || []).filter(
    (row) => row.note_id !== note.id
  );
  mockDb.task_item_refs.push(
    ...extractTaskRefs(args.p_content).map((ref) => ({
      id: genId("task_item_refs"),
      user_id: MOCK_USER.id,
      note_id: note.id,
      task_id: ref.taskId,
      block_id: ref.blockId,
    }))
  );

  return {
    data: {
      status: "ok",
      note_revision: currentRevision + 1,
      task_revisions: taskRevisions,
    },
    error: null,
  };
}

function reachesTask(startId: string, targetId: string): boolean {
  const stack = [startId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === targetId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    for (const edge of mockDb.task_dependencies || []) {
      if (edge.task_id === currentId) stack.push(edge.depends_on_task_id);
    }
  }
  return false;
}

function addTaskDependency(args: Record<string, any>) {
  const taskId = String(args.p_task_id || "");
  const prerequisiteId = String(args.p_depends_on_task_id || "");
  const tasks = mockDb.tasks || [];
  const task = tasks.find((row) => row.id === taskId && row.user_id === MOCK_USER.id);
  const prerequisite = tasks.find(
    (row) => row.id === prerequisiteId && row.user_id === MOCK_USER.id
  );
  if (!task || !prerequisite) {
    return { data: null, error: { message: "依赖任务不存在或无权访问" } };
  }
  if (taskId === prerequisiteId) {
    return { data: null, error: { message: "任务不能依赖自身" } };
  }
  const edges = mockDb.task_dependencies || (mockDb.task_dependencies = []);
  if (
    edges.some(
      (edge) =>
        edge.task_id === taskId &&
        edge.depends_on_task_id === prerequisiteId
    )
  ) {
    return { data: null, error: { message: "该依赖已存在" } };
  }
  if (reachesTask(prerequisiteId, taskId)) {
    return { data: null, error: { message: "任务依赖不能形成循环" } };
  }

  edges.push({
    task_id: taskId,
    depends_on_task_id: prerequisiteId,
    user_id: MOCK_USER.id,
    created_at: new Date().toISOString(),
  });
  return {
    data: {
      status: "created",
      task_id: taskId,
      depends_on_task_id: prerequisiteId,
    },
    error: null,
  };
}

function removeTaskDependency(args: Record<string, any>) {
  const taskId = String(args.p_task_id || "");
  const prerequisiteId = String(args.p_depends_on_task_id || "");
  const before = (mockDb.task_dependencies || []).length;
  mockDb.task_dependencies = (mockDb.task_dependencies || []).filter(
    (edge) =>
      edge.user_id !== MOCK_USER.id ||
      edge.task_id !== taskId ||
      edge.depends_on_task_id !== prerequisiteId
  );
  return {
    data: {
      status:
        mockDb.task_dependencies.length === before ? "not_found" : "removed",
    },
    error: null,
  };
}

/** R11：速记转笔记（与 075 RPC 同语义：幂等 exists、标题首行、标签映射、软删 not_found） */
function convertMemoToNote(args: Record<string, any>) {
  const memo = (mockDb.memos || []).find(
    (row) => row.id === args.p_memo_id && row.user_id === MOCK_USER.id
  );
  if (!memo || memo.deleted_at) {
    return { data: { status: "not_found" }, error: null };
  }
  const existing = (mockDb.memo_notes || []).find(
    (row) => row.memo_id === memo.id && row.user_id === MOCK_USER.id
  );
  if (existing) {
    return { data: { status: "exists", note_id: existing.note_id }, error: null };
  }

  const firstLine =
    (memo.content || "")
      .split("\n")
      .map((line: string) => line.trim())
      .find((line: string) => line !== "") || "";
  const title = firstLine.slice(0, 50);
  const paragraphs = (memo.content || "")
    .split(/\n+/)
    .filter((line: string) => line.trim() !== "")
    .map((line: string) => ({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    }));
  const noteId = `note-${Math.random().toString(36).slice(2, 10)}`;
  mockDb.notes.push({
    id: noteId,
    user_id: MOCK_USER.id,
    title,
    content: { type: "doc", content: paragraphs.length ? paragraphs : [{ type: "paragraph" }] },
    icon: null,
    cover_url: null,
    cover_position: 50,
    parent_note_id: null,
    full_width: false,
    font_family: "default",
    small_font: false,
    is_pinned: false,
    deleted_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  mockDb.memo_notes.push({
    id: `memo-note-${Math.random().toString(36).slice(2, 10)}`,
    user_id: MOCK_USER.id,
    memo_id: memo.id,
    note_id: noteId,
    created_at: new Date().toISOString(),
  });
  // #标签 → note tags（trim 精确匹配 upsert，与真实 RPC 一致）
  for (const tag of memo.tags || []) {
    if (!String(tag).trim()) continue;
    const name = String(tag).trim();
    let tagRow = (mockDb.tags || []).find((t) => t.user_id === MOCK_USER.id && t.name === name);
    if (!tagRow) {
      tagRow = {
        id: `tag-${Math.random().toString(36).slice(2, 10)}`,
        user_id: MOCK_USER.id,
        name,
        created_at: new Date().toISOString(),
      };
      mockDb.tags.push(tagRow);
    }
    mockDb.note_tags.push({
      note_id: noteId,
      tag_id: tagRow.id,
      user_id: MOCK_USER.id,
    });
  }
  return { data: { status: "created", note_id: noteId }, error: null };
}

function chooseReadingNote(args: Record<string, any>) {
  const me = MOCK_USER.id;
  const article = args.p_reading_item_id;
  const fail = (message: string) => ({ data: null, error: { message } });
  if (!mockDb.reading_items.some((row) => row.id === article && row.user_id === me && !row.deleted_at)) {
    return fail("文章已删除或不可访问");
  }
  const defaults = mockDb.reading_note_defaults ??= [];
  const existing = defaults.find((d) => d.user_id === me && d.reading_item_id === article);
  const current = existing?.note_id ?? null;
  let target = args.p_note_id;
  if (current && (!target || current === target)) return { data: current, error: null };
  if (current !== (args.p_previous_note_id ?? null)) return fail("默认笔记已变化，请重新选择");
  if (target) {
    if (!mockDb.notes.some((n) => n.id === target && n.user_id === me && n.reading_item_id === article && !n.deleted_at)) {
      return fail("请选择自己在本文下的有效笔记");
    }
  } else {
    if (!args.p_title?.trim() || args.p_content?.type !== "doc" || !Array.isArray(args.p_content.content)) {
      return fail("缺少读书笔记初稿");
    }
    target = genId("notes");
    const now = new Date().toISOString();
    mockDb.notes.push({
      id: target, reading_item_id: article, title: args.p_title, user_id: me, content: args.p_content,
      created_at: now, updated_at: now, content_revision: 0, deleted_at: null,
    });
  }
  if (existing) existing.note_id = target;
  else defaults.push({ user_id: me, reading_item_id: article, note_id: target });
  return { data: target, error: null };
}

function convertHighlightReference(args: Record<string, any>) {
  const highlight = (mockDb.highlights || []).find(
    (row) => row.id === args.p_highlight_id && row.user_id === MOCK_USER.id
  );
  const targetType = args.p_target_type;
  if (!highlight) {
    return { data: null, error: { message: "高亮不存在或无权访问" } };
  }
  if (targetType !== "note" && targetType !== "task") {
    return { data: null, error: { message: "目标类型必须是 note 或 task" } };
  }
  const reading = (mockDb.reading_items || []).find(
    (row) =>
      row.id === highlight.reading_item_id &&
      row.user_id === MOCK_USER.id &&
      row.deleted_at == null
  );
  if (!reading) {
    return { data: null, error: { message: "来源阅读不存在或已删除" } };
  }

  const field = targetType === "note" ? "note_id" : "task_id";
  if (highlight[field]) {
    return {
      data: {
        status: "existing",
        target_type: targetType,
        target_id: highlight[field],
      },
      error: null,
    };
  }

  const now = new Date().toISOString();
  const targetId = genId(targetType === "note" ? "notes" : "tasks");
  if (targetType === "note") {
    mockDb.notes.push({
      id: targetId,
      user_id: MOCK_USER.id,
      title: reading.title || highlight.content.slice(0, 120) || "阅读高亮",
      content: {
        type: "doc",
        content: [
          {
            type: "blockquote",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: highlight.content }],
              },
            ],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: `来源：${reading.url}` }],
          },
        ],
      },
      reading_item_id: reading.id,
      content_revision: 0,
      is_pinned: false,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    });
    highlight.note_id = targetId;
    const linkedTask = mockDb.tasks.find(
      (row) =>
        row.id === highlight.task_id &&
        row.user_id === MOCK_USER.id &&
        row.deleted_at == null &&
        row.note_id == null
    );
    if (linkedTask) linkedTask.note_id = targetId;
  } else {
    mockDb.tasks.push({
      id: targetId,
      user_id: MOCK_USER.id,
      parent_task_id: null,
      title: highlight.content.slice(0, 120),
      description: `${highlight.content}\n\n来源：《${reading.title || "无标题文章"}》`,
      status: "todo",
      priority: "medium",
      category: "study",
      due_date: null,
      estimated_minutes: null,
      actual_minutes: null,
      reading_item_id: reading.id,
      note_id: highlight.note_id || null,
      is_pinned: false,
      sort_order: 0,
      completed_at: null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    });
    highlight.task_id = targetId;
  }
  highlight.updated_at = now;

  return {
    data: { status: "created", target_type: targetType, target_id: targetId },
    error: null,
  };
}

function getHighlightReferenceStates(args: Record<string, any>) {
  const rows = (mockDb.highlights || [])
    .filter(
      (highlight) =>
        highlight.user_id === MOCK_USER.id &&
        (!args.p_reading_item_id || highlight.reading_item_id === args.p_reading_item_id) &&
        (!args.p_note_id || highlight.note_id === args.p_note_id) &&
        (!args.p_task_id || highlight.task_id === args.p_task_id)
    )
    .map((highlight) => {
      const reading = mockDb.reading_items.find(
        (row) => row.id === highlight.reading_item_id && row.user_id === MOCK_USER.id
      );
      const note = highlight.note_id
        ? mockDb.notes.find((row) => row.id === highlight.note_id && row.user_id === MOCK_USER.id)
        : null;
      const task = highlight.task_id
        ? mockDb.tasks.find((row) => row.id === highlight.task_id && row.user_id === MOCK_USER.id)
        : null;
      const state = (id: unknown, row: any) =>
        !id ? null : !row ? "missing" : row.deleted_at ? "deleted" : "active";
      return {
        highlight_id: highlight.id,
        reading_item_id: highlight.reading_item_id,
        reading_title: reading?.title ?? null,
        reading_state: state(highlight.reading_item_id, reading),
        note_id: highlight.note_id ?? null,
        note_title: note?.title ?? null,
        note_state: state(highlight.note_id, note),
        task_id: highlight.task_id ?? null,
        task_title: task?.title ?? null,
        task_state: state(highlight.task_id, task),
      };
    });
  return { data: rows, error: null };
}

function getLinkedContentStates(args: Record<string, any>) {
  const reading = args.p_reading_item_id
    ? mockDb.reading_items.find(
        (row) => row.id === args.p_reading_item_id && row.user_id === MOCK_USER.id
      )
    : null;
  const note = args.p_note_id
    ? mockDb.notes.find((row) => row.id === args.p_note_id && row.user_id === MOCK_USER.id)
    : null;
  const task = args.p_task_id
    ? mockDb.tasks.find((row) => row.id === args.p_task_id && row.user_id === MOCK_USER.id)
    : null;
  const state = (id: unknown, row: any) =>
    !id ? null : !row ? "missing" : row.deleted_at ? "deleted" : "active";
  return {
    data: [
      {
        reading_item_id: args.p_reading_item_id || null,
        reading_title: reading?.title ?? null,
        reading_state: state(args.p_reading_item_id, reading),
        note_id: args.p_note_id || null,
        note_title: note?.title ?? null,
        note_state: state(args.p_note_id, note),
        task_id: args.p_task_id || null,
        task_title: task?.title ?? null,
        task_state: state(args.p_task_id, task),
      },
    ],
    error: null,
  };
}

function getNoteContentLinkStates(args: Record<string, any>) {
  const rows = [
    ...(args.p_note_ids || []).map((id: string) => {
      const note = mockDb.notes.find((row) => row.id === id && row.user_id === MOCK_USER.id);
      return {
        resource_type: "note",
        resource_id: id,
        title: note?.title ?? null,
        state: !note ? "missing" : note.deleted_at ? "deleted" : "active",
      };
    }),
    ...(args.p_reading_item_ids || []).map((id: string) => {
      const reading = mockDb.reading_items.find(
        (row) => row.id === id && row.user_id === MOCK_USER.id
      );
      return {
        resource_type: "reading",
        resource_id: id,
        title: reading?.title ?? null,
        state: !reading ? "missing" : reading.deleted_at ? "deleted" : "active",
      };
    }),
  ];
  return { data: rows, error: null };
}

export function createMockClient(): any {
  return {
    auth: {
      getUser: async () => ({ data: { user: MOCK_USER }, error: null }),
      getSession: async () => noSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ data: { user: MOCK_USER }, error: null }),
      signUp: async () => ({ data: { user: MOCK_USER }, error: null }),
      signOut: async () => ({ error: null }),
      exchangeCodeForSession: async () => noSession,
    },
    from: (table: string) => new MockQuery(table),
    storage: {
      from: (bucket: string) => mockStorageBucket(bucket),
    },
    rpc: async (name: string, args: Record<string, any> = {}) => {
      if (name === "list_trashed_tasks") {
        const tags = new Map(mockDb.tags.filter((tag) => tag.user_id === MOCK_USER.id).map((tag) => [tag.id, tag]));
        const data = mockDb.tasks.filter((row) => row.user_id === MOCK_USER.id && row.deleted_at)
          .map((row) => ({
            ...row,
            tags: mockDb.task_tags.filter((link) => link.task_id === row.id)
              .map((link) => tags.get(link.tag_id)).filter(Boolean),
          }));
        return { data, error: null };
      }
      if (name === "save_note_with_tasks") return saveNoteWithTasks(args);
      if (name === "update_task_atomic") return updateTaskAtomic(args);
      if (name === "mutate_trash" && args?.p_resource_type === "task") return mutateTaskTrash(args);
      if (name === "add_task_dependency") return addTaskDependency(args);
      if (name === "remove_task_dependency") return removeTaskDependency(args);
      if (name === "choose_reading_note") return chooseReadingNote(args);
      if (name === "convert_highlight_reference") return convertHighlightReference(args);
      if (name === "convert_memo_to_note") return convertMemoToNote(args);
      if (name === "get_highlight_reference_states") return getHighlightReferenceStates(args);
      if (name === "get_linked_content_states") return getLinkedContentStates(args);
      if (name === "get_note_content_link_states") return getNoteContentLinkStates(args);
      // P5-02 卡 4：mock 单用户世界里调用者确实拥有一切，resource_role 如实返回 owner，
      // 保存管线因此永远走 v1 主链，单用户行为不变。
      // 例外：属主不是 MOCK_USER 的资源（他人共享进来的笔记）按 resource_acl 如实返回
      // 授权角色，让「只读查看者」路径在 mock 下也可验证（如 note-shared-viewer）。
      if (name === "resource_role") {
        if (args?.p_resource_type === "note") {
          const note = (mockDb.notes as any[]).find((row) => row.id === args.p_resource_id);
          if (note && note.user_id !== MOCK_USER.id) {
            const acl = (mockDb.resource_acl as any[]).find(
              (row) => row.resource_type === "note" && row.resource_id === note.id
            );
            return { data: acl?.access_role ?? null, error: null };
          }
          return { data: "owner", error: null };
        }
        return { data: null, error: null };
      }
      // 协作管理面（空间 / 授权 / 查人）mock 一概不支持：显式报错而不是静默假成功，
      // 分享面板负责把这个错误如实展示给用户。
      if (COLLAB_MANAGEMENT_RPCS.has(name)) {
        return {
          data: null,
          error: { message: "mock 后端不支持协作成员管理，请在连接真实后端后使用", code: "P5-02-MOCK" },
        };
      }
      return { data: null, error: null };
    },
  };
}
