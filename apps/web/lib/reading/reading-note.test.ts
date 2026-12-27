import { describe, expect, it } from "vitest";
import { buildReadingNoteContent, readingNoteTitle, pendingExcerpts, readingExcerptBlocks } from "./reading-note";

describe("reading note", () => {
  it("标题使用文章标题，缺省回退 URL", () => {
    expect(readingNoteTitle({ title: "深度工作", url: "https://a.com" })).toBe("读《深度工作》的笔记");
    expect(readingNoteTitle({ title: " ", url: "https://a.com" })).toBe("读《https://a.com》的笔记");
  });
  it("初稿包含原文链接、摘录与「我的想法」", () => {
    const doc = buildReadingNoteContent(
      { id: "1", title: "t", url: "https://a.com", isInternal: false },
      [{ content: "一句话", note: "批注内容" }]
    );
    const json = JSON.stringify(doc);
    expect(json).toContain("https://a.com");
    expect(json).toContain("摘录");
    expect(json).toContain("一句话");
    expect(json).toContain("批注：批注内容");
    expect(json).toContain("我的想法");
  });
  it("没有高亮时不生成摘录小节", () => {
    const doc = buildReadingNoteContent({ id: "1", title: "t", url: "urn:x", isInternal: true }, []);
    expect(JSON.stringify(doc)).not.toContain("摘录");
    expect(JSON.stringify(doc)).toContain("/library/1");
  });
});

describe("pendingExcerpts", () => {
  const items = [
    { id: "a", content: "同一句话" },
    { id: "b", content: "同一句话", note: "自己写的批注" },
  ];
  it("按来源位置区分相同摘录，保留已编辑的段落", () => {
    const content = readingExcerptBlocks("source", [items[0]]);
    content[0].content![0].content![0].text = "我的改写";
    const doc = { type: "doc", content };
    expect(pendingExcerpts(doc, "source", "summary", [...items, items[1]])).toEqual([items[1]]);
    doc.content.push(...readingExcerptBlocks("source", [items[1]]));
    expect(pendingExcerpts(doc, "source", "summary", items)).toEqual([]);
    expect(JSON.stringify(doc)).toContain("我的改写");
    expect(JSON.stringify(doc)).toContain("自己写的批注");
  });
  it("历史无链接引用只消耗一条同文，手工指定的独立摘录不重复出现", () => {
    const doc = { type: "doc", content: readingExcerptBlocks("source", [{ content: "同一句话" }]) };
    expect(pendingExcerpts(doc, "source", "summary", items)).toEqual([items[1]]);
    expect(pendingExcerpts(null, "source", "standalone", [{ ...items[0], note_id: "standalone" }])).toEqual([]);
  });
  it("其他文章或旧笔记的来源关系不影响新汇总", () => {
    const doc = { type: "doc", content: readingExcerptBlocks("other", items) };
    const rows = items.map((row) => ({ ...row, note_id: "one-more-note" }));
    expect(pendingExcerpts(doc, "source", "summary", rows)).toEqual(rows);
  });
});

it("先识别当前独立笔记绑定的高亮，再匹配历史无链接引用，不能吞掉另一处同句", () => {
  const document = { type: "doc", content: readingExcerptBlocks("article", [{ content: "相同句子" }]) };
  const earlier = { id: "earlier", content: "相同句子" };
  const current = { id: "current", content: "相同句子", note_id: "note" };
  expect(pendingExcerpts(document, "article", "note", [earlier, current])).toEqual([earlier]);
  expect(pendingExcerpts(document, "article", "note", [current, earlier])).toEqual([earlier]);
});
