import { clipSnapshot, sourceRefFromLibraryItem, type SourceItem } from "@/lib/library/material-source";
import { createFreeSticky } from "./commands";
import { isMockBackend } from "./assets";
import { sceneBounds, type Scene } from "./layout";
import type { CanvasDoc, CanvasIdGenerator, CanvasSourceRef } from "./model";
import { CANVAS_LIMITS, isDocSavable, validateCanvasContent } from "./validation";

export type MobileCapture = { kind: "sticky"; text: string } | { kind: "source"; item: SourceItem };
export const MOBILE_STICKY_LIMIT = 500;

export function canvasSourceHref(ref: CanvasSourceRef) {
  const id = encodeURIComponent(ref.id);
  return ref.kind === "memo" ? `/library?view=memos&memo=${id}` : `/library/${id}`;
}

export function stickySnapshot(item: SourceItem) {
  const ref = sourceRefFromLibraryItem(item);
  const includesTitle = ref.excerpt?.startsWith(ref.title.replace(/…$/, ""));
  ref.excerpt = clipSnapshot(ref.excerpt ?? "", 280);
  const text = ref.excerpt && !includesTitle
    ? ref.title + "\n" + ref.excerpt
    : ref.excerpt || ref.title;
  return { text, ref };
}

/** 与桌面便签共用自由文本格式。整个新增只算一次修改，既有版面、连线和素材均保留。 */
export function appendMobileCapture(
  doc: CanvasDoc, scene: Scene, capture: MobileCapture,
  { newId, sideBySide = false }: { newId?: CanvasIdGenerator; sideBySide?: boolean } = {},
): { ok: true; doc: CanvasDoc; itemId: string } | { ok: false; message: string } {
  if (doc.freeItems.length >= CANVAS_LIMITS.maxFreeItems) {
    return { ok: false, message: "自由元素数量已达上限，请先在桌面端整理画布。" };
  }
  const source = capture.kind === "source" ? stickySnapshot(capture.item) : null;
  const text = capture.kind === "sticky" ? capture.text.trim() : source?.text;
  if (!text || (capture.kind === "sticky" && text.length > MOBILE_STICKY_LIMIT)) {
    return { ok: false, message: `请输入 1 至 ${MOBILE_STICKY_LIMIT} 字的便签。` };
  }
  const bounds = sceneBounds(scene);
  // 横屏低矮的视口并排放前两张，避免第二张一出现就把第一张挤出可见区域。
  const across = sideBySide && doc.boards.length === 0 && doc.freeItems.length === 1;
  const { doc: next } = createFreeSticky(doc, {
    x: bounds && across ? Math.ceil(bounds.x + bounds.width) + 48 : bounds?.x ?? 0,
    y: bounds && !across ? Math.ceil(bounds.y + bounds.height) + 48 : bounds?.y ?? 0,
    width: source ? 308 : 240, background: source ? "gray" : "yellow",
  }, newId);
  const item = next.freeItems[next.freeItems.length - 1];
  if (item.block.type !== "text") return { ok: false, message: "无法放置便签。" };
  item.block.text = text;
  if (source) {
    item.block.sourceRef = source.ref;
    item.block.style = { ...item.block.style, radius: 12, fontSize: "sm" };
  }
  if (!isDocSavable(validateCanvasContent(next, { allowMockImages: isMockBackend() }))) {
    return { ok: false, message: "这次添加超过画布限制或包含不支持的内容，已保留原画布。" };
  }
  return { ok: true, doc: next, itemId: item.id };
}

/** 首两张便签尽量同时呈现。后续插入只定位到新元素，避免整张大图缩得看不清。 */
export function captureViewport(scene: Scene, itemId: string, width: number, height: number, { focusOnly = false } = {}) {
  const item = scene.freeItems.find((entry) => entry.itemId === itemId);
  if (!item || width <= 0 || height <= 0) return null;
  const pair = !focusOnly && !scene.boards.length && scene.freeItems.length === 2 ? sceneBounds(scene) : null;
  const top = Math.min(68, height / 3);
  const available = Math.max(64, height - top - 76);
  const fit = (box: typeof item | NonNullable<typeof pair>) =>
    Math.min(1, (width - 32) / box.width, available / box.height);
  const box = pair && fit(pair) >= 0.5 ? pair : item;
  const zoom = focusOnly ? Math.max(0.2, Math.min(1, (width - 32) / box.width)) : Math.max(0.5, fit(box));
  return {
    x: (width - box.width * zoom) / 2 - box.x * zoom,
    y: top + Math.max(0, (available - box.height * zoom) / 2) - box.y * zoom,
    zoom,
  };
}
