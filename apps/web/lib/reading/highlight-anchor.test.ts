// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { captureHighlight, renderHighlights, samePassage } from "./highlight-anchor";
import { findHighlightMarks } from "./progress";

function article(html: string) {
  const root = document.createElement("article");
  root.innerHTML = html;
  return root;
}

function pick(root: HTMLElement, at: number, quote: string) {
  const text = root.querySelectorAll("p")[at].firstChild as Text;
  const start = text.data.indexOf(quote);
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, start + quote.length);
  const result = captureHighlight(root, range, quote);
  expect(result).not.toBeNull();
  return { ...result!, id: "test", color: "green" as const };
}

const legacy = { id: "old", content: "原文", color: "blue" as const };

describe("旧摘录只匹配正文中的唯一位置", () => {
  it("保留颜色和段落", () => {
    const root = article("<p>开头</p><p>正文原文。</p>");
    expect(renderHighlights(root, [legacy]).size).toBe(0);
    expect(root.querySelector("mark.hl-blue")?.textContent).toBe("原文");
    expect(root.textContent).toBe("开头正文原文。");
  });

  it("跨内联元素时保留格式与链接节点", () => {
    const root = article('<p>前半<strong>加粗目标</strong><a href="#a">后半</a></p>');
    const link = root.querySelector("a");
    renderHighlights(root, [{ ...legacy, content: "前半加粗目标后半" }]);
    expect(root.querySelector("strong mark")?.textContent).toBe("加粗目标");
    expect(root.querySelector("a")).toBe(link);
    expect(findHighlightMarks(root, legacy.id).map(m => m.textContent).join("")).toBe("前半加粗目标后半");
  });

  it.each(["段首\n   跨行\n  目标词 仍应命中\n 尾部", "hello   world"])("空白折叠但不改动原文 %s", (text) => {
    const root = article("<p>" + text + "</p>");
    renderHighlights(root, [{ ...legacy, content: text.replace(/\s+/g, " ") }]);
    expect(root.querySelector("mark")?.textContent).toBe(text);
  });

  it("跨段逐段着色，兼容选区的换行", () => {
    const root = article("<p>第一段开头</p><p>第二段结尾</p>");
    renderHighlights(root, [{ ...legacy, content: "开头\n\n第二段" }]);
    expect(findHighlightMarks(root, legacy.id).map(m => m.textContent)).toEqual(["开头", "第二段"]);
    expect(root.querySelectorAll("p")).toHaveLength(2);
  });

  it.each(["陌生文章", "原文与原文", "<script>原文</script>", "原文原文"])("找不到或重复时不猜测 %s", (html) => {
    const root = article(html);
    expect(renderHighlights(root, [{...legacy, anchor_path: "旧路径" }])).toEqual(new Set(["old"]));
    expect(root.querySelector("mark")).toBeNull();
  });
});

describe("选区锚点", () => {
  it("重复句选中第二处，正文前插一段后按上下文定位，重绘幂等", () => {
    const root = article("<p>原文" + "甲".repeat(40) + "</p><p>🍊 第二段原文。末尾</p>");
    const selected = pick(root, 1, "原文");
    for (let i = 0; i < 3; i++) {
      if (i === 1) root.insertAdjacentHTML("afterbegin", "<p>新增</p>");
      expect(renderHighlights(root, [selected]).size).toBe(0);
      expect(root.querySelectorAll("mark")).toHaveLength(1);
      expect(root.querySelector("p:last-of-type mark.hl-green")?.textContent).toBe("原文");
    }
  });

  it("重抓删除了第二处，即使第一处唯一也不能误标", () => {
    const root = article("<p>最早的原文</p><p>新的原文</p>");
    const selected = pick(root, 1, "原文");
    root.lastChild!.remove();
    expect(renderHighlights(root, [selected])).toEqual(new Set(["test"]));
    expect(root.querySelector("mark")).toBeNull();
  });

  it("两处上下文完全相同，原文未变按位置恢复，变化后要求确认", () => {
    const root = article(("<p>" + "前".repeat(40) + "原文" + "后".repeat(40) + "</p>").repeat(2));
    const selected = pick(root, 1, "原文");
    renderHighlights(root, [selected]);
    expect(root.querySelector("p:nth-child(2) mark")?.textContent).toBe("原文");
    root.insertAdjacentHTML("afterbegin", "<p>新增</p>");
    expect(renderHighlights(root, [selected]).has(selected.id)).toBe(true);
    expect(root.querySelector("mark")).toBeNull();
  });

  it("多段、行内格式、换行、首尾空白与 emoji 的 UTF-16 边界", () => {
    const root = article("<p>  一🍊<br>二</p><p><b>三</b>四  </p>");
    const range = document.createRange();
    range.selectNodeContents(root);
    const captured = captureHighlight(root, range, " 一🍊\n二\n三四  ")!;
    expect(captured.content).toBe("一🍊\n二\n三四");
    renderHighlights(root, [{ ...legacy, ...captured }]);
    expect(findHighlightMarks(root, legacy.id).map(m => m.textContent)).toEqual(["一🍊", "二", "三", "四"]);
    expect(samePassage(captured.content, "一🍊 二 三四")).toBe(true);
    expect(samePassage(captured.content, "一🍊 二 三五")).toBe(false);
  });

  it("重叠、删除和清空维持正文内容", () => {
    const root = article("<p>一二三四五</p>");
    const one = pick(root, 0, "二三");
    const two = { ...legacy, content: "三四" };
    renderHighlights(root, [one, two]);
    expect(findHighlightMarks(root, one.id).map(m => m.textContent).join("")).toBe("二三");
    expect(findHighlightMarks(root, two.id).map(m => m.textContent).join("")).toBe("三四");
    renderHighlights(root, [two]);
    expect(root.querySelectorAll("mark")).toHaveLength(1);
    expect(root.querySelector("mark")?.textContent).toBe("三四");
    renderHighlights(root, []);
    expect(root.innerHTML).toBe("<p>一二三四五</p>");
  });
});
