import { gridPositions } from "./free-align";
import { isMockBackend } from "./assets";
import { computeScene, freeItemHeight, sceneBounds, type CanvasMeasure } from "./layout";
import { createTextBlock, defaultIdGenerator, type CanvasConnector, type CanvasDoc, type CanvasFreeItem, type CanvasIdGenerator } from "./model";
import { CANVAS_LIMITS, isDocSavable, validateCanvasContent } from "./validation";

export type NotesLayout = "grid" | "tree";
type Entry = { text: string; depth: number; parent: number | null };
export type NotesPlan = { entries: Entry[]; edgeCount: number; error?: string };

export function planNotes(input: string, layout: NotesLayout): NotesPlan {
  const entries: Entry[] = [];
  const fail = (error: string) => ({ entries: [], edgeCount: 0, error });
  const levels: number[] = [];
  for (const line of input.split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    const text = line.trim().replace(/^(?:[-*+•]|\d+[.)、])\s+/, "");
    if (text.length > CANVAS_LIMITS.maxTextLength) return fail("单张便签超过 " + CANVAS_LIMITS.maxTextLength + " 字，请拆分这一行。");
    if (entries.length >= CANVAS_LIMITS.maxFreeItems) return fail("一次最多添加 " + CANVAS_LIMITS.maxFreeItems + " 张便签。");
    const spaces = line.slice(0, line.length - line.trimStart().length).replace(/[\t\u3000]/g, "  ").length;
    levels.push(layout === "tree" ? Math.floor(spaces / 2) : 0);
    entries.push({ text, depth: 0, parent: null });
  }
  if (layout !== "tree" || !entries.length) return { entries, edgeCount: 0 };
  const base = Math.min(...levels);
  const nested = levels.some((level) => level > base);
  const parents: number[] = [];
  let edgeCount = 0;
  for (const [index, entry] of entries.entries()) {
    const depth = nested ? levels[index] - base : index === 0 ? 0 : 1;
    if (depth > parents.length) return fail("第 " + (index + 1) + " 条缺少上一级，请检查缩进。");
    if (depth > 0) { entry.parent = parents[depth - 1]; edgeCount++; }
    entry.depth = depth;
    parents.length = depth;
    parents.push(index);
  }
  return { entries, edgeCount };
}

/** 先自下而上计算分支所需高度，再从左到右居中放置父节点。 */
function placeTree(entries: Entry[], items: CanvasFreeItem[], heights: number[]) {
  const children = entries.map(() => [] as number[]);
  const roots: number[] = [];
  entries.forEach(({ parent }, i) => (parent === null ? roots : children[parent]).push(i));
  const spans = [...heights];
  const gap = 36;
  const needed = (list: number[]) => list.reduce((sum, i) => sum + spans[i] + gap, -gap);
  for (let i = entries.length - 1; i >= 0; i--) spans[i] = Math.max(heights[i], needed(children[i]));
  function place(list: number[], top: number) {
    for (const i of list) {
      const center = top + spans[i] / 2;
      items[i].x = entries[i].depth * (items[i].width + 96);
      items[i].y = center - heights[i] / 2;
      if (children[i].length) place(children[i], center - needed(children[i]) / 2);
      top += spans[i] + gap;
    }
  }
  place(roots, 0);
}

/** The import preview uses the same hierarchy, placement, palette and node
 * widths. The real insertion measures the full text with the canvas font. */
export function layoutNotes(plan: NotesPlan, layout: NotesLayout, measure: CanvasMeasure, newId: CanvasIdGenerator, z = 0) {
  const palette = ["green", "yellow", "purple", "red", "gray"];
  const colors: string[] = [];
  let branch = 0;
  for (const entry of plan.entries) {
    const color = entry.parent === null ? "blue" : entry.depth === 1
      ? palette[branch++ % palette.length] : colors[entry.parent];
    colors.push(color);
  }
  const items: CanvasFreeItem[] = plan.entries.map(({ text, depth }, i) => ({
    id: newId(), x: 0, y: 0, width: layout === "tree" ? 188 : 212, zIndex: z + i + 1,
    block: { ...createTextBlock("body", text, newId), style: {
      ...(layout === "tree" ? {
        background: colors[i], radius: 12, align: "center",
        ...(depth === 0 ? { bold: true, color: "blue" } : {}),
      } : { background: "yellow", radius: 10 }),
    } },
  }));
  const heights = items.map((item) => freeItemHeight(item, measure));
  if (layout === "tree") placeTree(plan.entries, items, heights);
  else {
    const positions = gridPositions(items.map((item, i) => ({ ...item, height: heights[i] })), { x: 0, y: 0 });
    items.forEach((item, i) => { item.x = positions[i].x; item.y = positions[i].y; });
  }

  return { items, heights };
}

export function buildOutlineNotes(
  doc: CanvasDoc, text: string, layout: NotesLayout,
  center: { x: number; y: number }, measure: CanvasMeasure, newId: CanvasIdGenerator = defaultIdGenerator,
) {
  const plan = planNotes(text, layout);
  const fail = (message: string) => ({ ok: false as const, message });
  if (plan.error || !plan.entries.length) return fail(plan.error || "请先输入内容");
  if (doc.freeItems.length + plan.entries.length > CANVAS_LIMITS.maxFreeItems) {
    return fail("当前画布还可放置 " + (CANVAS_LIMITS.maxFreeItems - doc.freeItems.length) + " 张便签，请减少行数。");
  }
  if ((doc.connectors?.length ?? 0) + plan.edgeCount > CANVAS_LIMITS.maxConnectors) return fail("连接线数量超过上限，请减少分支。");

  const z = doc.freeItems.reduce((max, item) => Math.max(max, item.zIndex), 0);
  const { items, heights } = layoutNotes(plan, layout, measure, newId, z);
  const width = Math.max(...items.map((item) => item.x + item.width));
  const height = Math.max(...items.map((item, i) => item.y + heights[i]));
  const left = Math.round(center.x - width / 2);
  let top = Math.round(center.y - height / 2);
  const scene = computeScene(doc, measure);
  const bounds = sceneBounds(scene);
  if (bounds && [...scene.boards, ...scene.freeItems].some((box) =>
    left < box.x + box.width + 16 && left + width + 16 > box.x &&
    top < box.y + box.height + 16 && top + height + 16 > box.y)) top = Math.ceil(bounds.y + bounds.height + 48);
  const connectors: CanvasConnector[] = [...(doc.connectors ?? [])];
  items.forEach((item, i) => {
    item.x += left;
    item.y += top;
    const parent = plan.entries[i].parent;
    if (parent !== null) connectors.push({
      id: newId(), from: items[parent].id, to: item.id, fromSide: "right", toSide: "left",
      arrow: "end", line: "solid", color: "gray", label: "",
    });
  });
  const next = { ...doc, freeItems: [...doc.freeItems, ...items], connectors };
  if (!isDocSavable(validateCanvasContent(next, { allowMockImages: isMockBackend() }))) {
    return fail("本次添加超出画布限制或原内容有误，请检查后重试。");
  }
  return { ok: true as const, doc: next, ids: items.map((item) => item.id), edgeCount: plan.edgeCount };
}
