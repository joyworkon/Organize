import { expect, it, vi } from "vitest";
import { emptyDoc } from "./model";
import { insertLibraryItem } from "./library-insert";
import { collectSourceRefs } from "./source-ref";
import { selectionForFocus } from "./focus-link";
import { updateMaterialSnapshot, detachSourceRef } from "./commands";
import { buildOutlineNotes } from "./outline-notes";
import { validateCanvasContent } from "./validation";

const source = { source_type: "reading" as const, id: "read-1", title: "建筑", excerpt: "设计", url: "https://example.org" };
const measure = () => 38;

it("已有本地图片的演示画布仍能加卡片、便签和大纲，真实模式继续拒绝本机图片标识", () => {
  const doc = emptyDoc();
  doc.freeItems.push({ id: "photo", x: 30, y: 20, width: 240, zIndex: 1,
    block: { id: "photo-block", type: "image", asset: { url: "mock-image:abc", naturalWidth: 128, naturalHeight: 64 }, fit: "contain" } });
  try {
    for (const flag of [true, false]) {
      vi.stubEnv("NEXT_PUBLIC_MOCK_BACKEND", String(flag));
      expect(insertLibraryItem(doc, source, { kind: "sticky" }, measure).ok).toBe(flag);
      expect(insertLibraryItem(doc, source, { kind: "card" }, measure).ok).toBe(flag);
      expect(buildOutlineNotes(doc, "清单", "grid", { x: 0, y: 0 }, measure).ok).toBe(flag);
      expect(validateCanvasContent(doc).ok).toBe(false);
    }
  } finally { vi.unstubAllEnvs(); }
});

it("空画布可以直接收便签，打开后按块 ID 定位，自由元素的来源可更新与移除", () => {
  const base = emptyDoc();
  const result = insertLibraryItem(base, source, { kind: "sticky" }, measure);
  if (!result.ok) throw new Error(result.message);
  expect(base.freeItems).toHaveLength(0);
  expect(result.doc.boards).toHaveLength(0);
  expect(result.doc.freeItems[0].block).toMatchObject({ text: "建筑\n设计", sourceRef: { id: source.id } });
  expect(selectionForFocus(result.doc, result.blockId)).toEqual({ kind: "free", itemId: result.doc.freeItems[0].id });
  const fresh = updateMaterialSnapshot(result.doc, { blockId: result.blockId, text: "新摘录", sourceRef: collectSourceRefs(result.doc)[0] }).doc;
  const detached = detachSourceRef(fresh, { blockId: result.blockId }).doc;
  expect(detached.freeItems[0].block).toMatchObject({ text: "新摘录" });
  expect(collectSourceRefs(detached)).toEqual([]);
  expect(collectSourceRefs(result.doc)).toHaveLength(1);
});

it("无页面时创建首个页面和引用卡，已有页面消失时拒绝错误投递", () => {
  const first = insertLibraryItem(emptyDoc(), source, { kind: "sticky" }, measure);
  if (!first.ok) throw new Error(first.message);
  const result = insertLibraryItem(first.doc, source, { kind: "card" }, measure);
  if (!result.ok) throw new Error(result.message);
  expect(result.doc.boards).toHaveLength(1);
  expect(result.doc.boards[0].x).toBeGreaterThan(first.doc.freeItems[0].width);
  expect(selectionForFocus(result.doc, result.blockId)).toEqual({ kind: "block", blockId: result.blockId });
  expect(insertLibraryItem(first.doc, source, { kind: "card", boardId: "removed" }, measure).ok).toBe(false);
  expect(insertLibraryItem(result.doc, source, { kind: "card", boardId: result.boardId, regionId: "removed" }, measure).ok).toBe(false);
});
