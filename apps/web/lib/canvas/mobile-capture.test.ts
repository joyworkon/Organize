import { describe, expect, it } from "vitest";
import type { LibraryItem } from "@organize/shared";
import { computeScene } from "./layout";
import { emptyDoc, type CanvasDoc } from "./model";
import { appendMobileCapture, canvasSourceHref, captureViewport } from "./mobile-capture";
import { collectSourceRefs } from "./source-ref";
import { CANVAS_LIMITS, isDocSavable, validateCanvasContent } from "./validation";

const article: LibraryItem = {
  id: "article-1", source_type: "reading", title: "文章", excerpt: "值得再看", url: "https://example.org",
  is_pinned: false, reading_progress: 0, reading_status: "unread", is_link_only: false, tags: [], created_at: "",
};
const scene = (doc: CanvasDoc) => computeScene(doc, () => 64);
function append(doc: CanvasDoc, value: string | LibraryItem) {
  let id = doc.freeItems.length * 2;
  return appendMobileCapture(doc, scene(doc),
    typeof value === "string" ? { kind: "sticky", text: value } : { kind: "source", item: value },
    { newId: () => `mobile-${++id}` });
}

describe("手机画布添加", () => {
  it("来源和便签放在已有内容下方，既有文档原样保留", () => {
    const original = emptyDoc();
    const first = append(original, article);
    if (!first.ok) throw new Error(first.message);
    expect(original).toEqual(emptyDoc());
    const copy = structuredClone(first.doc);
    const second = append(first.doc, "  回顾思路  ");
    if (!second.ok) throw new Error(second.message);
    expect(first.doc).toEqual(copy);
    const [a, b] = second.doc.freeItems;
    expect(a.block).toMatchObject({ type: "text", text: "文章\n值得再看", sourceRef: { id: article.id, kind: "reading" } });
    expect(b.block).toMatchObject({ type: "text", text: "回顾思路" });
    expect(b.block).not.toHaveProperty("sourceRef");
    expect(b.y).toBeGreaterThanOrEqual(a.y + scene(first.doc).freeItems[0].height + 48);
    expect(isDocSavable(validateCanvasContent(second.doc))).toBe(true);
    expect(canvasSourceHref(collectSourceRefs(second.doc)[0])).toBe("/library/article-1");
    const layout = scene(second.doc);
    const vp = captureViewport(layout, b.id, 288, 500)!;
    for (const item of layout.freeItems) {
      expect(item.x * vp.zoom + vp.x).toBeGreaterThanOrEqual(16);
      expect((item.y + item.height) * vp.zoom + vp.y).toBeLessThan(440);
    }
    expect(captureViewport(layout, "gone", 288, 500)).toBeNull();
  });

  it("浏览长便签只按所选便签的宽度放大，从首行开始阅读", () => {
    const added = append(emptyDoc(), "长文".repeat(200));
    if (!added.ok) throw new Error(added.message);
    const layout = computeScene(added.doc, () => 1600);
    const note = layout.freeItems[0];
    const focused = captureViewport(layout, note.itemId, 358, 540, { focusOnly: true })!;
    expect(focused.zoom).toBe(1);
    expect(focused.x + note.x + note.width / 2).toBe(179);
    expect(focused.y + note.y).toBe(68);
    expect(captureViewport(layout, note.itemId, 358, 540)!.zoom).toBeLessThan(focused.zoom);
  });

  it("过长的速记首行只展示一遍，按种类回到来源，不截断成损坏的字符或链接", () => {
    const excerpt = "甲".repeat(198) + "🌱" + "乙".repeat(78) + "🌱丙";
    const first = append(emptyDoc(), { ...article, source_type: "memo", id: "memo/?", title: null, excerpt, url: null });
    if (!first.ok) throw new Error(first.message);
    const ref = collectSourceRefs(first.doc)[0];
    expect(ref.title).toBe("甲".repeat(198) + "…");
    expect(ref.excerpt).toBe(excerpt.slice(0, 278) + "…");
    expect(first.doc.freeItems[0].block).toMatchObject({ text: ref.excerpt });
    expect(canvasSourceHref(ref)).toBe("/library?view=memos&memo=memo%2F%3F");
    const second = append(first.doc, { ...article, url: "https://example.org/" + "x".repeat(2000), excerpt: null });
    if (!second.ok) throw new Error(second.message);
    expect(collectSourceRefs(second.doc)[1].url).toBeUndefined();
    expect(second.doc.freeItems[1].block).toMatchObject({ text: article.title });
  });

  it("空输入、超限、来源不合法均不改动文档", () => {
    const doc = emptyDoc();
    expect(append(doc, "  ")).toMatchObject({ ok: false });
    expect(append(doc, "a".repeat(501))).toMatchObject({ ok: false });
    expect(append(doc, { ...article, id: "" })).toMatchObject({ ok: false });
    expect(doc.freeItems).toHaveLength(0);
    const seed = append(doc, "a".repeat(500));
    if (!seed.ok) throw new Error(seed.message);
    const [item] = seed.doc.freeItems;
    const full = { ...doc, freeItems: Array.from({ length: CANVAS_LIMITS.maxFreeItems }, (_, i) => ({
      ...item, id: `item-${i}`, block: { ...item.block, id: `block-${i}` },
    })) };
    expect(append(full, "extra")).toMatchObject({ ok: false, message: expect.stringContaining("数量已达上限") });
    expect(full.freeItems).toHaveLength(CANVAS_LIMITS.maxFreeItems);
  });
});
