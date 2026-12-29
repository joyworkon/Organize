import { describe, expect, it } from "vitest";
import { computeScene, sceneBounds, type CanvasMeasure } from "./layout";
import { buildOutlineNotes, planNotes, type NotesLayout } from "./outline-notes";
import { createBoardShape, emptyDoc } from "./model";
import { validateCanvasContent } from "./validation";
import { tidyFreeItems } from "./free-align";

const measure: CanvasMeasure = (block) => block.type === "text" ? Math.ceil(block.text.length / 12) * 25 : 32;
const center = { x: -200, y: 300 };
const text = "读书计划\n  书单\n    - 设计\n    - 写作\n  复盘\n    1. " + "一本书的收获".repeat(16);

function build(layout: NotesLayout) {
  const doc = emptyDoc();
  const result = buildOutlineNotes(doc, text, layout, center, measure);
  if (!result.ok) throw new Error(result.message);
  expect(doc.freeItems).toEqual([]);
  expect(validateCanvasContent(result.doc).errors).toEqual([]);
  return result;
}

describe("从大纲创建便签", () => {
  it("识别 Tab、空行、空格、项目符号；无缩进时首项为根", () => {
    expect(planNotes("根\r\n\t- 子\n\n\t\t1. 叶子\n\t另一个", "tree").entries).toEqual([
      { text: "根", depth: 0, parent: null }, { text: "子", depth: 1, parent: 0 },
      { text: "叶子", depth: 2, parent: 1 }, { text: "另一个", depth: 1, parent: 0 },
    ]);
    expect(planNotes("一\n二\n三", "tree").entries.map((entry) => entry.parent)).toEqual([null, 0, 0]);
    expect(planNotes("一\n    跳级", "tree").error).toContain("缩进");
    expect(planNotes("一\n    跳级", "grid").error).toBeUndefined();
  });

  it.each(["tree", "grid"] as const)("%s 按真实内容高度布局，完整居中且无重叠", (layout) => {
    const { doc, ids, edgeCount } = build(layout);
    expect(ids).toHaveLength(6);
    expect(edgeCount).toBe(layout === "tree" ? 5 : 0);
    const scene = computeScene(doc, measure);
    const bounds = sceneBounds(scene)!;
    expect(Math.abs(bounds.x + bounds.width / 2 - center.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(bounds.y + bounds.height / 2 - center.y)).toBeLessThanOrEqual(0.5);
    for (const a of scene.freeItems) for (const b of scene.freeItems) {
      if (a === b) continue;
      expect(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y).toBe(true);
    }
    if (layout === "tree") {
      expect(doc.connectors?.map((edge) => [ids.indexOf(edge.from), ids.indexOf(edge.to)]))
        .toEqual([[0, 1], [1, 2], [1, 3], [0, 4], [4, 5]]);
    }
  });

  it("已有内容避让，非法或超额输入整批拒绝且不污染原稿", () => {
    const { doc } = build("tree");
    doc.boards.push(createBoardShape({ x: -300, y: 100 }));
    const before = structuredClone(doc);
    const result = buildOutlineNotes(doc, "下一组", "grid", center, measure);
    if (!result.ok) throw new Error(result.message);
    const bounds = sceneBounds(computeScene(doc, measure))!;
    expect(result.doc.freeItems.at(-1)!.y).toBeGreaterThan(bounds.y + bounds.height);
    for (const invalid of [" \n ", "句\n".repeat(95), "句\n".repeat(101), "字".repeat(5001)]) {
      expect(buildOutlineNotes(doc, invalid, "tree", center, measure).ok).toBe(false);
    }
    expect(doc).toEqual(before);
  });

  it("重新整理选区时按实测最大宽高分列分行，不改动已经排好的位置", () => {
    const items = [
      { id: "b", x: 160, y: 0, width: 70, height: 80 },
      { id: "a", x: 20, y: 0, width: 110, height: 50 },
      { id: "c", x: 34, y: 30, width: 200, height: 70 },
    ];
    expect(tidyFreeItems(items)).toEqual([{ itemId: "b", x: 244, y: 0 }, { itemId: "c", x: 20, y: 104 }]);
    expect(tidyFreeItems(items.slice(0, 1))).toEqual([]);
  });
});
