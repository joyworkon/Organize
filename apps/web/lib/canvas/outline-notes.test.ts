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

describe("宽分支图", () => {
  function tree(input: string) {
    const result = buildOutlineNotes(emptyDoc(), input, "tree", center, measure);
    if (!result.ok) throw new Error(result.message);
    return result.doc;
  }

  it("整支分到左右两侧，保持顺序、方向与实测中心", () => {
    const groups = Array.from({ length: 4 }, (_, g) =>
      ["  主题" + g, ...Array.from({ length: 4 }, (_, n) => "    事项" + n)].join("\n"));
    const doc = tree(["漫游手册", ...groups].join("\n"));
    const scene = computeScene(doc, measure);
    const { freeItems: cards } = scene;
    const root = cards[0];
    expect(cards).toHaveLength(21);
    expect(doc.connectors).toHaveLength(20);
    const bounds = sceneBounds(scene)!;
    expect(bounds.height).toBeLessThan(700);
    expect(Math.abs(bounds.x + bounds.width / 2 - center.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(bounds.y + bounds.height / 2 - center.y)).toBeLessThanOrEqual(0.5);
    expect(cards[1].y).toBeLessThan(cards[6].y);
    expect(cards[11].y).toBeLessThan(cards[16].y);
    for (let i = 1; i < cards.length; i++) {
      const left = i <= 10;
      expect(cards[i].x < root.x).toBe(left);
      expect(doc.connectors![i - 1]).toMatchObject(left
        ? { fromSide: "left", toSide: "right", to: cards[i].itemId }
        : { fromSide: "right", toSide: "left", to: cards[i].itemId });
    }
    for (const a of cards) for (const b of cards) {
      if (a === b) continue;
      expect(a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y).toBe(true);
    }
  });

  it("短列表、多主题或单支过重时维持单向排布，扁平长清单可双向展开", () => {
    const leaves = "    细节\n".repeat(20);
    for (const input of ["中心\n" + "条目\n".repeat(7), "主题\n  甲\n" + leaves + "第二个主题\n  乙",
      "中心\n  甲\n" + leaves + "  乙"]) {
      expect(tree(input).connectors!.every((edge) => edge.fromSide === "right")).toBe(true);
    }
    const long = tree("中心\n" + "条目\n".repeat(99));
    expect(long.connectors!.filter((e) => e.fromSide === "left")).toHaveLength(49);
    expect(long.connectors!.filter((e) => e.fromSide === "right")).toHaveLength(50);
  });
});
