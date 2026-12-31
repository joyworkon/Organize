import { sourceRefFromLibraryItem, type SourceItem } from "@/lib/library/material-source";
import { appendMaterialCardToRegion } from "./commands";
import { isMockBackend } from "./assets";
import { computeScene, sceneBounds, type CanvasMeasure } from "./layout";
import { appendMobileCapture } from "./mobile-capture";
import { createBoardShape, type CanvasDoc } from "./model";
import { isDocSavable, validateCanvasContent } from "./validation";

export type LibraryDestination = { kind: "sticky" } | { kind: "card"; boardId?: string; regionId?: string };

type InsertResult = { ok: false; message: string } | {
  ok: true; doc: CanvasDoc; blockId: string; boardId?: string; regionId?: string;
};

/** 从资料库插入。新建画布时连同快照一次创建，现有画布只提交一次带版本条件的修改。 */
export function insertLibraryItem(
  doc: CanvasDoc, source: SourceItem, destination: LibraryDestination, measure: CanvasMeasure,
): InsertResult {
  if (destination.kind === "sticky") {
    const capture = appendMobileCapture(doc, computeScene(doc, measure), { kind: "source", item: source });
    if (!capture.ok) return capture;
    return { ok: true, doc: capture.doc, blockId: capture.doc.freeItems.find((item) => item.id === capture.itemId)!.block.id };
  }

  const { boardId, regionId } = destination;
  let board = doc.boards.find((b) => b.id === boardId);
  let base = doc;
  if (!boardId && !doc.boards.length) {
    const old = sceneBounds(computeScene(doc, measure));
    board = createBoardShape({ x: old ? old.x + old.width + 64 : 80, y: old?.y ?? 80 });
    // 首张资料卡就是新页面的内容。只移除刚创建的占位区块，不清理用户的空白块。
    board.regions = [];
    base = { ...doc, boards: [board] };
  }
  if (!board || (regionId && !board.regions.some((r) => r.id === regionId))) {
    return { ok: false, message: boardId ? "目标页面或区块已不存在，请重新选择" : "画布已有新页面，请重新选择" };
  }
  const sourceRef = sourceRefFromLibraryItem(source);
  const result = appendMaterialCardToRegion(base, {
    boardId: board.id, regionId, title: sourceRef.title, text: sourceRef.excerpt ?? "", sourceRef,
  });
  const validation = validateCanvasContent(result.doc, { allowMockImages: isMockBackend() });
  if (result.focus?.kind !== "block" || !isDocSavable(validation)) {
    return { ok: false, message: validation.errors[0] || "当前画布无法添加资料，请先检查画布内容" };
  }
  const focus = result.focus;
  return { ok: true, doc: result.doc, blockId: focus.blockId, boardId: focus.boardId, regionId: focus.regionId };
}
