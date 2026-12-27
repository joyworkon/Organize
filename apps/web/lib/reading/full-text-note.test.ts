// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { htmlToTextParagraphs } from "@/lib/tiptap-utils";
import { fullTextRows, planFullText, saveFullText } from "./full-text-note";

const source = { id: "book", url: "https://example.org/a", title: "一篇文章" };

describe("导入全文", () => {
  it("按正文顺序只遍历一次，保留散文、内联、换行与表格", () => {
    expect(htmlToTextParagraphs(
      "<div>开头&amp;引言<section><p>第一<strong>句</strong>。<br>第二句。</p>"
      + "<blockquote><div><p>中间</p></div></blockquote></section>尾声"
      + "<table><tr><td>甲</td><td>乙</td></tr></table></div>"
      + "<script>ignore()</script><style>p{}</style>结束"
    )).toEqual(["开头&引言", "第一句。", "第二句。", "中间", "尾声", "甲", "乙", "结束"]);
    expect(htmlToTextParagraphs("段一\n\n段二")).toEqual(["段一", "段二"]);
    expect(planFullText("a", htmlToTextParagraphs("<div><p>&nbsp;</p><img></div>"),
      [{ content: "只有高亮" }])).toEqual([]);
  });

  it("空白占位不建笔记", () => {
    expect(htmlToTextParagraphs("<p>&nbsp;\u200b<br>\u2060</p>")).toEqual([]);
  });

  it("预格式化文本保留缩进、空行和代码内空格", () => {
    const code = "if x:\n    run()\n\n    finish()";
    expect(htmlToTextParagraphs("<section>导言<pre><code>" + code + "</code></pre>结尾</section>"))
      .toEqual(["导言", code, "结尾"]);
  });

  it.each([60, 1000, 2001])("写入所有 %i 段，保留顺序与来源", (length) => {
    const text = Array.from({ length }, (_, i) => "段落 " + (i + 1));
    const plan = planFullText("book", text, []);
    expect(plan.length).toBe(Math.ceil(length / 1000));
    expect(plan.flat().map((block) => block.content?.[0]?.text)).toEqual(text);
    const rows = fullTextRows(source, plan, "u");
    for (const row of rows) {
      expect(row).toMatchObject({ user_id: "u", reading_item_id: "book" });
      expect(JSON.stringify(row.content.content[0])).toContain("/library/book");
      expect(JSON.stringify(row.content.content[0])).toContain(source.url);
    }
    if (rows.length > 1) {
      expect(JSON.stringify(rows[1].content.content[0])).toContain("/notes/" + rows[0].id);
      expect(JSON.stringify(rows[0].content.content[0])).toContain("/notes/" + rows[1].id);
    }
  });

  it("超过字节预算的单段也完整分篇，表情保持完整", () => {
    const text = "🌙".repeat(200001);
    const plan = planFullText("book", [text], []);
    expect(plan).toHaveLength(2);
    const strings = plan.flat().map((block) => block.content![0].text!);
    expect(strings.join("")).toBe(text);
    expect(strings.every((chunk) => new TextDecoder().decode(new TextEncoder().encode(chunk)) === chunk)).toBe(true);
  });

  it("内部来源不暴露 URN，选择附带高亮后保留定位和批注", () => {
    const plan = planFullText("book", ["原文"], [{ id: "q1", content: "短句", note: "想法" }]);
    const [row] = fullTextRows({ ...source, url: "urn:organize:material:source", title: null }, plan, "u");
    expect(JSON.stringify(row)).not.toContain("urn:");
    expect(JSON.stringify(row)).toContain("/library/book?hl=q1");
    expect(JSON.stringify(row)).toContain("批注：想法");
  });

  it.each([998, 999, 1000])("第 %i 段后保留高亮标题、引文和批注在同一篇", (n) => {
    const plan = planFullText("book", Array(n).fill("正文"), [{ id: "q", content: "原句", note: "想法" }]);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toHaveLength(n);
    expect(plan[1].map((block) => block.type)).toEqual(["heading", "blockquote", "paragraph"]);
    expect(JSON.stringify(plan[1])).toContain("批注：想法");
  });

  it("超长批注如实报错，取消附带后仍能导入原文", () => {
    const entry = { content: "摘录", note: "字".repeat(180000) };
    expect(() => planFullText("book", ["正文"], [entry])).toThrow("取消附带高亮");
    expect(planFullText("book", ["正文"], [])).toHaveLength(1);
  });

  it("核对全部分篇 ID 后才算成功，不重试写入缺片", async () => {
    const rows = fullTextRows(source, [[{ type: "paragraph" }], [{ type: "paragraph" }]], "u");
    const insert = vi.fn().mockReturnValue({ select: async () => ({ data: [rows[0]] }) });
    const read = vi.fn().mockResolvedValueOnce({ data: [rows[1]] }).mockResolvedValueOnce({ data: [...rows].reverse() });
    const query = { insert, select: () => query, eq: () => query, is: () => query, in: read };
    const client = { from: () => query } as unknown as SupabaseClient;
    await expect(saveFullText(client, rows)).resolves.toBe(false);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(rows);
    await expect(saveFullText(client, rows)).resolves.toBe(true);
    expect(insert).toHaveBeenCalledTimes(2);
  });
});
