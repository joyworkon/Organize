"use client";

/**
 * 构思画布编辑器 store（zustand 工厂，每文档一个实例）。
 *
 * 职责：持有文档/选区/焦点/视口/历史/保存状态；apply() 是唯一的变更入口
 * （变更前 push 历史，命令纯函数产出新文档）。副作用（保存、上传、草稿）
 * 一律不在这里——工作区组件订阅 doc/title/localSeq 变化后执行（规格 §6.2）。
 */

import { create } from "zustand";
import {
  CANVAS_SCHEMA_VERSION,
  CanvasBlock,
  CanvasDoc,
  CanvasFocus,
  CanvasImageBlock,
  emptyDoc,
  findBlockLocation,
  findRegion,
} from "@/lib/canvas/model";
import { CanvasHistory } from "@/lib/canvas/history";
import type { LastActiveTarget } from "@/lib/canvas/insert-target";

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export type CanvasSelection =
  | { kind: "blocks"; blockIds: string[] }
  | { kind: "block"; blockId: string }
  | { kind: "free"; itemId: string }
  | { kind: "frees"; itemIds: string[] }
  | { kind: "connector"; connectorId: string }
  | { kind: "board"; boardId: string }
  | { kind: "region"; boardId: string; regionId: string }
  | null;

/** 保存状态：saving/idle(已保存)/local(仅本机)/error/conflict；unknown=加载中。 */
export type CanvasSaveStatus = "unknown" | "saving" | "saved" | "local" | "error" | "conflict";

export interface CanvasEditorState {
  doc: CanvasDoc;
  title: string;
  revision: number;
  localSeq: number;
  history: CanvasHistory;
  viewport: CanvasViewport;
  selection: CanvasSelection;
  /** 结构命令给出的焦点目标（新块应聚焦编辑）。 */
  focus: CanvasFocus;
  editingBlockId: string | null;
  /** IME 组合计数：每次 composition 结束 +1，用于拆分撤销事务。 */
  compositionSeq: number;
  tool: "select" | "pen";
  setTool: (tool: "select" | "pen") => void;
  previewMode: boolean;
  readOnly: boolean;
  saveStatus: CanvasSaveStatus;
  conflictCurrentRevision: number | null;
  recoveredFromDraft: boolean;
  draftWriteFailed: boolean;
  /** 场景重算签名（字体就绪等触发强制重测）。 */
  measureEpoch: number;
  /** 资产展示地址缓存（mock 本机图 / pending 预览的对象 URL）。 */
  assetUrls: Record<string, string>;
  /** 智能比例重算请求计数（图片插入/版面宽变/文本编辑结束触发）。 */
  smartRecomputeSeq: number;
  /**
   * 最近有效的插入落点（页面 + 区块）：无选中时添加入口的解析依据
   * （B2 统一插入规则 6）。由 select/apply/startEdit 自动维护，内存持久不落盘。
   */
  lastActiveTarget: LastActiveTarget | null;

  init: (payload: {
    doc: CanvasDoc;
    title: string;
    revision: number;
    readOnly?: boolean;
    recoveredFromDraft?: boolean;
    localSeq?: number;
    conflictRevision?: number;
  }) => void;
  apply: (
    label: string,
    command: (doc: CanvasDoc) => { doc: CanvasDoc; focus?: CanvasFocus },
    opts?: { coalesceKey?: string; skipHistory?: boolean },
  ) => void;
  /** 智能比例等布局性调整：改文档但不进历史（非内容事务）。 */
  applyLayoutOnly: (command: (doc: CanvasDoc) => { doc: CanvasDoc; focus?: CanvasFocus }) => void;
  undo: () => void;
  redo: () => void;
  setViewport: (viewport: Partial<CanvasViewport>) => void;
  select: (selection: CanvasSelection) => void;
  clearFocus: () => void;
  /** 进入编辑态：传版面模块 id 或自由容器 id（自由容器选区保持 {kind:"free"}）。 */
  startEdit: (id: string) => void;
  stopEdit: (id?: string) => void;
  bumpComposition: () => void;
  setTitle: (title: string) => void;
  togglePreview: () => void;
  setSaveStatus: (status: CanvasSaveStatus, conflictCurrentRevision?: number) => void;
  markSaved: (revision: number, savedSeq?: number) => void;
  bumpMeasureEpoch: () => void;
  setAssetUrl: (key: string, url: string) => void;
  requestSmartRecompute: () => void;
}

export function createCanvasStore(initial?: {
  doc?: CanvasDoc;
  title?: string;
  revision?: number;
  readOnly?: boolean;
}) {
  return create<CanvasEditorState>((set, get) => ({
    doc: initial?.doc ?? { schemaVersion: CANVAS_SCHEMA_VERSION, boards: [], freeItems: [] },
    title: initial?.title ?? "",
    revision: initial?.revision ?? 1,
    localSeq: 0,
    history: new CanvasHistory(),
    viewport: { x: 40, y: 40, zoom: 1 },
    selection: null,
    focus: null,
    editingBlockId: null,
    compositionSeq: 0,
    tool: "select",
    setTool: (tool) => {
      const state = get();
      if (tool === "pen" && (state.readOnly || state.previewMode)) return;
      set({ tool, editingBlockId: null, focus: null, selection: null });
    },
    previewMode: false,
    readOnly: initial?.readOnly ?? false,
    saveStatus: "unknown",
    conflictCurrentRevision: null,
    recoveredFromDraft: false,
    draftWriteFailed: false,
    measureEpoch: 0,
    assetUrls: {},
    smartRecomputeSeq: 0,
    lastActiveTarget: null,

    init: ({ doc, title, revision, readOnly, recoveredFromDraft, localSeq, conflictRevision }) =>
      set({
        doc,
        title,
        revision,
        localSeq: localSeq ?? 0,
        tool: "select",
        readOnly: readOnly ?? false,
        recoveredFromDraft: recoveredFromDraft ?? false,
        draftWriteFailed: false,
        saveStatus: conflictRevision !== undefined ? "conflict" : recoveredFromDraft ? "local" : "saved",
        conflictCurrentRevision: conflictRevision ?? null,
        assetUrls: {},
        history: new CanvasHistory(),
        selection: null,
        focus: null,
        editingBlockId: null,
        lastActiveTarget: null,
      }),

    apply: (label, command, opts) => {
      const state = get();
      if (state.readOnly || state.previewMode) return;
      const preFocus = currentFocus(state);
      const result = command(state.doc);
      if (result.doc === state.doc && !result.focus) return;
      if (!opts?.skipHistory) {
        state.history.push(state.doc, label, {
          coalesceKey: opts?.coalesceKey,
          preFocus,
        });
      }
      const nextSelection =
        result.focus?.kind === "connector"
          ? { kind: "connector" as const, connectorId: result.focus.connectorId }
          : result.focus?.kind === "block"
          ? { kind: "block" as const, blockId: result.focus.blockId }
          : result.focus?.kind === "blocks"
            ? { kind: "blocks" as const, blockIds: result.focus.blockIds }
          : result.focus?.kind === "free"
            ? { kind: "free" as const, itemId: result.focus.itemId }
            : result.focus?.kind === "frees"
              ? { kind: "frees" as const, itemIds: result.focus.itemIds }
              : result.focus?.kind === "region"
                ? { kind: "region" as const, boardId: result.focus.boardId, regionId: result.focus.regionId }
                : result.focus?.kind === "board"
                  ? { kind: "board" as const, boardId: result.focus.boardId }
                  : state.selection;
      const validSelection = resolveSelection(result.doc, nextSelection);
      const activeTarget = activeTargetFromSelection(result.doc, validSelection);
      const nextEditing = result.focus
        ? result.focus.kind === "block" && result.focus.edit
          ? result.focus.blockId
          : result.focus.kind === "free" && result.focus.edit ? result.focus.itemId : null
        : state.editingBlockId;
      set({
        doc: result.doc,
        focus: result.focus ?? null,
        localSeq: state.localSeq + 1,
        selection: validSelection,
        editingBlockId: nextEditing && isTextTarget(result.doc, nextEditing) ? nextEditing : null,
        ...(activeTarget ? { lastActiveTarget: activeTarget } : {}),
        // 文本输入保留既有选区与编辑态
      });
    },

    applyLayoutOnly: (command) => {
      const state = get();
      if (state.readOnly || state.previewMode) return;
      const result = command(state.doc);
      if (result.doc === state.doc) return;
      set({ doc: result.doc, localSeq: state.localSeq + 1 });
    },

    undo: () => {
      const state = get();
      if (state.readOnly || state.previewMode) return;
      const entry = state.history.undo(state.doc, currentFocus(state));
      if (!entry) return;
      const restoredDoc = reconcilePendingUploads(entry.doc, state.doc);
      set({
        doc: restoredDoc,
        focus: entry.focus ?? null,
        localSeq: state.localSeq + 1,
        ...restoreFocus(restoredDoc, entry.focus ?? null),
      });
    },

    redo: () => {
      const state = get();
      if (state.readOnly || state.previewMode) return;
      const entry = state.history.redo(state.doc, currentFocus(state));
      if (!entry) return;
      const restoredDoc = reconcilePendingUploads(entry.doc, state.doc);
      set({
        doc: restoredDoc,
        focus: entry.focus ?? null,
        localSeq: state.localSeq + 1,
        ...restoreFocus(restoredDoc, entry.focus ?? null),
      });
    },

    setViewport: (viewport) =>
      set((state) => ({ viewport: { ...state.viewport, ...viewport } })),

    select: (selection) =>
      set((state) => {
        const next = selection?.kind === "free" || selection?.kind === "frees"
          ? resolveSelection(state.doc, selection)
          : selection;
        const activeTarget = activeTargetFromSelection(state.doc, next);
        return activeTarget ? { selection: next, lastActiveTarget: activeTarget } : { selection: next };
      }),

    clearFocus: () => set({ focus: null }),

    startEdit: (id) =>
      set((state) => {
        if (state.readOnly || state.previewMode) {
          return { editingBlockId: null };
        }
        if (!isTextTarget(state.doc, id)) return {};
        // 自由容器与版面模块共用本入口：自由容器保持 {kind:"free"} 选区，
        // 属性栏才能解析到自由容器（findBlockLocation 只遍历 boards）。
        if (state.doc.freeItems.some((f) => f.id === id)) {
          return { editingBlockId: id, selection: { kind: "free", itemId: id } };
        }
        const activeTarget = activeTargetFromSelection(state.doc, { kind: "block", blockId: id });
        return {
          editingBlockId: id,
          selection: { kind: "block", blockId: id },
          ...(activeTarget ? { lastActiveTarget: activeTarget } : {}),
        };
      }),

    // 旧 textarea 的迟到 blur 不能清除刚切入的新模块焦点。
    stopEdit: (id) => {
      if (id && get().editingBlockId !== id) return;
      set({ editingBlockId: null, focus: null });
    },

    bumpComposition: () => set((state) => ({ compositionSeq: state.compositionSeq + 1 })),

    setTitle: (title) =>
      set((state) =>
        state.readOnly || state.previewMode
          ? state
          : { title, localSeq: state.localSeq + 1 },
      ),

    togglePreview: () =>
      set((state) => ({
        previewMode: !state.previewMode,
        tool: "select",
        editingBlockId: null,
        selection: null,
      })),

    setSaveStatus: (status, conflictCurrentRevision) =>
      set({ saveStatus: status, conflictCurrentRevision: conflictCurrentRevision ?? null }),

    markSaved: (revision, savedSeq) => set((state) => ({
      revision,
      saveStatus: savedSeq === undefined || savedSeq === state.localSeq ? "saved" : "saving",
    })),

    bumpMeasureEpoch: () => set((state) => ({ measureEpoch: state.measureEpoch + 1 })),

    setAssetUrl: (key, url) =>
      set((state) => ({ assetUrls: { ...state.assetUrls, [key]: url } })),

    requestSmartRecompute: () =>
      set((state) => ({ smartRecomputeSeq: state.smartRecomputeSeq + 1 })),
  }));
}

export type CanvasStore = ReturnType<typeof createCanvasStore>;

function isTextTarget(doc: CanvasDoc, id: string): boolean {
  return findBlockLocation(doc, id)?.block.type === "text" ||
    doc.freeItems.some((item) => item.id === id && item.block.type === "text");
}

function selectionExists(doc: CanvasDoc, selection: CanvasSelection): boolean {
  if (!selection) return false;
  if (selection.kind === "connector") return (doc.connectors ?? []).some((edge) => edge.id === selection.connectorId);
  if (selection.kind === "blocks") return selection.blockIds.length > 0 && selection.blockIds.every((id) => !!findBlockLocation(doc, id));
  if (selection.kind === "block") return !!findBlockLocation(doc, selection.blockId);
  if (selection.kind === "free") return doc.freeItems.some((item) => item.id === selection.itemId);
  if (selection.kind === "frees") {
    return selection.itemIds.length > 1 && selection.itemIds.every((id) => doc.freeItems.some((item) => item.id === id));
  }
  if (selection.kind === "board") return doc.boards.some((board) => board.id === selection.boardId);
  return doc.boards.some((board) => board.id === selection.boardId && board.regions.some((region) => region.id === selection.regionId));
}

/** 丢掉已经不在文档里的自由元素 id。空选区清空，只剩一个时退回单个 free。 */
function resolveSelection(doc: CanvasDoc, selection: CanvasSelection): CanvasSelection {
  if (!selection) return null;
  if (selection.kind === "frees" || selection.kind === "free") {
    const source = selection.kind === "free" ? [selection.itemId] : selection.itemIds;
    const seen = new Set<string>();
    const live = new Set(doc.freeItems.map((item) => item.id));
    const itemIds: string[] = [];
    for (const id of source) {
      if (seen.has(id) || !live.has(id)) continue;
      seen.add(id);
      itemIds.push(id);
    }
    if (itemIds.length === 0) return null;
    if (itemIds.length === 1) return { kind: "free", itemId: itemIds[0] };
    if (selection.kind === "frees" && itemIds.length === selection.itemIds.length && itemIds.every((id, index) => id === selection.itemIds[index])) {
      return selection;
    }
    return { kind: "frees", itemIds };
  }
  return selectionExists(doc, selection) ? selection : null;
}

/** 历史保存真实的对象类别、选中与编辑状态，不能把自由文本伪装成版面块。 */
function currentFocus(state: CanvasEditorState): CanvasFocus {
  const selection = resolveSelection(state.doc, state.selection);
  if (!selection) return null;
  if (selection.kind === "connector") return selection;
  if (selection.kind === "blocks") return { kind: "blocks", blockIds: [...selection.blockIds] };
  if (selection.kind === "frees") return { kind: "frees", itemIds: [...selection.itemIds] };
  if (selection.kind === "free") {
    return { kind: "free", itemId: selection.itemId, edit: state.editingBlockId === selection.itemId };
  }
  if (selection.kind !== "block") return selection;
  const loc = findBlockLocation(state.doc, selection.blockId)!;
  return {
    kind: "block", boardId: loc.board.id, regionId: loc.region.id,
    sectionId: loc.section.id, columnId: loc.column.id, blockId: loc.block.id,
    edit: state.editingBlockId === loc.block.id, caret: "end",
  };
}

function restoreFocus(doc: CanvasDoc, focus: CanvasFocus) {
  const raw: CanvasSelection = focus?.kind === "block"
    ? { kind: "block", blockId: focus.blockId }
    : focus?.kind === "free"
      ? { kind: "free", itemId: focus.itemId }
      : focus?.kind === "frees"
        ? { kind: "frees", itemIds: focus.itemIds }
        : focus;
  const selection = resolveSelection(doc, raw);
  const id = focus?.kind === "block" && focus.edit ? focus.blockId
    : focus?.kind === "free" && focus.edit ? focus.itemId : null;
  return {
    selection,
    editingBlockId: id && isTextTarget(doc, id) ? id : null,
    lastActiveTarget: activeTargetFromSelection(doc, raw),
  };
}

/** 按块查找的便捷只读选择器。 */
export function selectBlock(doc: CanvasDoc, blockId: string): CanvasBlock | null {
  for (const board of doc.boards) {
    for (const region of board.regions) {
      for (const section of region.sections) {
        for (const column of section.columns) {
          const block = column.blocks.find((b) => b.id === blockId);
          if (block) return block;
        }
      }
    }
  }
  return null;
}

export function makeEmptyDoc(): CanvasDoc {
  return emptyDoc();
}

/** 从选区解析最近有效落点（页面+区块）；自由容器/空选区返回 null（保留旧值由调用方决定）。 */
export function activeTargetFromSelection(
  doc: CanvasDoc,
  selection: CanvasSelection,
): LastActiveTarget | null {
  if (!selection) return null;
  if (selection.kind === "board") {
    const board = doc.boards.find((b) => b.id === selection.boardId);
    const region = board?.regions[board.regions.length - 1];
    return board ? { boardId: board.id, regionId: region?.id ?? "" } : null;
  }
  if (selection.kind === "region") {
    const found = findRegion(doc, selection.regionId);
    return found && found.board.id === selection.boardId
      ? { boardId: selection.boardId, regionId: selection.regionId }
      : null;
  }
  if (selection.kind === "block") {
    const loc = findBlockLocation(doc, selection.blockId);
    return loc ? { boardId: loc.board.id, regionId: loc.region.id } : null;
  }
  return null; // free：不改变页面/区块记忆
}


/** Upload completion is system state: undoing a move must not resurrect a dead upload placeholder. */
function reconcilePendingUploads(snapshot: CanvasDoc, current: CanvasDoc): CanvasDoc {
  const images = (doc: CanvasDoc) => [
    ...doc.boards.flatMap((b) => b.regions).flatMap((r) => r.sections).flatMap((s) => s.columns).flatMap((c) => c.blocks),
    ...doc.freeItems.map((item) => item.block),
  ].filter((block): block is CanvasImageBlock => block.type === "image");
  const completed = new Map(images(current).filter((b) => b.asset && b.asset.uploadStatus !== "pending").map((b) => [b.id, b.asset!]));
  const recoverable = (block: CanvasImageBlock) => block.asset?.uploadStatus === "pending" && !block.asset.localKey && completed.has(block.id);
  if (!images(snapshot).some(recoverable)) return snapshot;
  const doc = structuredClone(snapshot);
  for (const block of images(doc)) if (recoverable(block)) block.asset = structuredClone(completed.get(block.id)!);
  return doc;
}
