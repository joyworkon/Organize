import { describe, expect, it } from "vitest";
import { contentResultValue, matchPreview, paletteFilter, palettePattern } from "./content";

describe("命令面板内容与命令分开匹配", () => {
  it("正文命中不做第二轮标题筛选，同名内容仍可独立选中", () => {
    const item = contentResultValue("note", "one");
    expect(paletteFilter(item, "正文命中")).toBe(1);
    expect(item).not.toBe(contentResultValue("note", "two"));
    expect(item).not.toBe(contentResultValue("reading", "one"));
    expect(paletteFilter("工作台", "正文命中")).toBe(0);
    expect(paletteFilter("工作台", " 工作 ")).toBeGreaterThan(0);
    expect(paletteFilter("扩展操作", "export", ["Export"])).toBeGreaterThan(0);
  });

  it("跨行与很远的命中也出现在片段开头，保留中英文和表情", () => {
    const result = matchPreview("旧".repeat(220) + "🌏甲乙丙丁戊FIND\n第二行" + "尾".repeat(100), "find");
    expect(result).toMatch(/^…🌏甲乙丙丁戊FIND\n第二行/);
    expect(result.endsWith("…")).toBe(true);
    expect(matchPreview("abc", "xyz")).toBe("abc");
    expect(matchPreview(null, "词")).toBe("");
    expect(matchPreview("a".repeat(77) + "🌏尾", "a")).toBe("a".repeat(77) + "🌏…");
  });

  it("下划线、百分号按字面量匹配，括号、引号和逗号留在值内", () => {
    expect(palettePattern('a_100%(v1),"ok"')).toEqual({
      pattern: '%a\\_100\\%(v1),"ok"%',
      quoted: '"%a\\\\_100\\\\%(v1),\\"ok\\"%"',
    });
  });
});
