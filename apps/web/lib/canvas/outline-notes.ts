import { gridPositions } from "./free-align";
import { isMockBackend } from "./assets";
import { BLOCK_CHROME, computeScene, freeItemHeight, sceneBounds, type CanvasMeasure } from "./layout";
import { createTextBlock, defaultIdGenerator, MIN_TEXT_CONTENT_HEIGHT, type CanvasConnector, type CanvasDoc, type CanvasFreeItem, type CanvasIdGenerator } from "./model";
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

const TREE_WIDTH = 188;
const LEVEL_STEP = TREE_WIDTH + 96;
const ROW_GAP = 36;

/** 仅当单侧排列比双侧布局的宽度还高时，按输入顺序把完整分支分到左右。
 * 依据结构和单行最小高度决策，预览与实测字体的差异不会改变分支朝向。 */
function splitBranches(entries: Entry[], children: number[][]) {
  if (children[0].length < 2) return 0;
  const leaves = entries.map(() => 0);
  for (let i = entries.length - 1; i >= 0; i--) {
    leaves[i] = children[i].reduce((sum, child) => sum + leaves[child], 0) || 1;
  }
  const height = leaves[0] * (MIN_TEXT_CONTENT_HEIGHT + BLOCK_CHROME + ROW_GAP) - ROW_GAP;
  const width = TREE_WIDTH + 2 * LEVEL_STEP * Math.max(...entries.map((entry) => entry.depth));
  if (height <= width) return 0;
  let split = 0, left = 0, best = leaves[0];
  for (let i = 0; i < children[0].length - 1; i++) {
    left += leaves[children[0][i]];
    const larger = Math.max(left, leaves[0] - left);
    if (larger < best) { best = larger; split = i + 1; }
  }
  // 一侧过重时保持原布局，避免少数便签占据整列。
  return best <= leaves[0] * 0.75 ? split : 0;
}

export function branchSides(parent: { x: number }, child: { x: number }) {
  return child.x < parent.x
    ? { fromSide: "left", toSide: "right" } as const
    : { fromSide: "right", toSide: "left" } as const;
}

/** 先自下而上计算分支所需高度，再居中放置父节点。 */
function placeTree(entries: Entry[], items: CanvasFreeItem[], heights: number[]) {
  const children = entries.map(() => [] as number[]);
  const roots: number[] = [];
  entries.forEach(({ parent }, i) => (parent === null ? roots : children[parent]).push(i));
  const spans = [...heights];
  const needed = (list: number[]) => list.reduce((sum, i) => sum + spans[i] + ROW_GAP, -ROW_GAP);
  for (let i = entries.length - 1; i >= 0; i--) spans[i] = Math.max(heights[i], needed(children[i]));
  function place(list: number[], top: number, direction = 1) {
    for (const i of list) {
      const center = top + spans[i] / 2;
      items[i].x = direction * entries[i].depth * LEVEL_STEP;
      items[i].y = center - heights[i] / 2;
      if (children[i].length) place(children[i], center - needed(children[i]) / 2, direction);
      top += spans[i] + ROW_GAP;
    }
  }
  const split = roots.length === 1 ? splitBranches(entries, children) : 0;
  if (!split) return place(roots, 0);
  const left = children[0].slice(0, split), right = children[0].slice(split);
  const height = Math.max(heights[0], needed(left), needed(right));
  items[0].y = (height - heights[0]) / 2;
  place(left, (height - needed(left)) / 2, -1);
  place(right, (height - needed(right)) / 2);
  const start = Math.min(...items.map((item) => item.x));
  for (const item of items) item.x -= start;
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
    id: newId(), x: 0, y: 0, width: layout === "tree" ? TREE_WIDTH : 212, zIndex: z + i + 1,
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
      id: newId(), from: items[parent].id, to: item.id, ...branchSides(items[parent], item),
      arrow: "end", line: "solid", color: "gray", label: "",
    });
  });
  const next = { ...doc, freeItems: [...doc.freeItems, ...items], connectors };
  if (!isDocSavable(validateCanvasContent(next, { allowMockImages: isMockBackend() }))) {
    return fail("本次添加超出画布限制或原内容有误，请检查后重试。");
  }
  return { ok: true as const, doc: next, ids: items.map((item) => item.id), edgeCount: plan.edgeCount };
}
