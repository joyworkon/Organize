import { describe, expect, it } from "vitest";
import { classifyCapture, CAPTURE_MEMO_MAX_LENGTH, instantPasteUrls } from "./classify-capture";

it("即时粘贴只收录完整链接和平台分享文本，避免把文件名、普通文字送去抓取", () => {
  expect(instantPasteUrls("小林发布了一篇小红书笔记 https://xhslink.com/o/1\nhttps://x.com/a/status/42")).toEqual([
    "https://xhslink.com/o/1", "https://x.com/a/status/42",
  ]);
  expect(instantPasteUrls("https://example.org/a https://example.org/a")).toEqual(["https://example.org/a"]);
  for (const text of ["example.org", "draft.key", "example.org/a https://example.com", "❤️ https://example.org/a",
    "明天再读 https://x.com/a/status/42", "https://mp.weixin.qq.com/s/1\n#读书"]) {
    expect(instantPasteUrls(text)).toEqual([]);
  }
});

describe("classifyCapture 统一输入分流", () => {
  it("空白与纯标点 → empty", () => {
    expect(classifyCapture("")).toEqual({ kind: "empty" });
    expect(classifyCapture("   \n\t ")).toEqual({ kind: "empty" });
    expect(classifyCapture("。。。")).toEqual({ kind: "memo", text: "。。。" });
  });

  it("整条 = 单 URL → url", () => {
    expect(classifyCapture("https://example.com/a")).toEqual({ kind: "url", url: "https://example.com/a" });
    // 剥尾部标点、允许首尾空白
    expect(classifyCapture("  https://example.com/a。")).toEqual({ kind: "url", url: "https://example.com/a" });
    expect(classifyCapture("http://sub.example.com/path?q=1")).toEqual({
      kind: "url",
      url: "http://sub.example.com/path?q=1",
    });
  });

  it("多个 URL 且剥离后只剩空白/换行/逗号 → urls（保序去重）", () => {
    expect(classifyCapture("https://a.com/1\nhttps://b.com/2")).toEqual({
      kind: "urls",
      urls: ["https://a.com/1", "https://b.com/2"],
    });
    expect(classifyCapture("https://a.com/1，https://a.com/1 https://b.com/2 ")).toEqual({
      kind: "urls",
      urls: ["https://a.com/1", "https://b.com/2"],
    });
  });

  it("文字夹带 URL → memo-with-urls（完整文字保留，不丢上下文）", () => {
    const text = "这篇文章 https://example.com/a 值得读，还有 https://b.com/b 也不错";
    expect(classifyCapture(text)).toEqual({
      kind: "memo-with-urls",
      text,
      urls: ["https://example.com/a", "https://b.com/b"],
    });
  });

  it("URL 前后只有括号和说明性空白仍算整条 URL", () => {
    expect(classifyCapture("（https://example.com/a）")).toEqual({ kind: "url", url: "https://example.com/a" });
  });

  it("无 URL 且 ≤5000 字 → memo", () => {
    expect(classifyCapture("一句想法 #标签")).toEqual({ kind: "memo", text: "一句想法 #标签" });
    const exactly = "字".repeat(CAPTURE_MEMO_MAX_LENGTH);
    expect(classifyCapture(exactly)).toEqual({ kind: "memo", text: exactly });
  });

  it("无 URL 且 >5000 字 → text-material（5000 边界 + 4 万内）", () => {
    const over = "字".repeat(CAPTURE_MEMO_MAX_LENGTH + 1);
    expect(classifyCapture(over)).toEqual({ kind: "text-material", text: over });
    const large = "字".repeat(40_000);
    expect(classifyCapture(large)).toEqual({ kind: "text-material", text: large });
  });

  it("含非 http 协议（ftp/mailto）不视为 URL → memo", () => {
    expect(classifyCapture("ftp://example.com/file")).toEqual({ kind: "memo", text: "ftp://example.com/file" });
  });
});

describe("粘贴分享文案", () => {
  it.each([
    ["14 作者发布了一篇小红书笔记，快来看吧！ https://xhslink.cn/o/123，复制本条信息，打开〖小红书〗App查看精彩内容！", "https://xhslink.cn/o/123"],
    ["微信公众号：好文章（https://mp.weixin.qq.com/s/123）", "https://mp.weixin.qq.com/s/123"],
    ["作者 on X: “帖子” https://x.com/name/status/42", "https://x.com/name/status/42"],
    ["example.com/paper", "https://example.com/paper"],
  ])("提取 %s", (raw, url) => {
    expect(classifyCapture(raw)).toEqual({ kind: "url", url });
  });

  it("多行域名与完整网址混排、去重", () => {
    expect(classifyCapture("example.com/a\nhttps://b.org/c https://example.com/a")).toEqual({
      kind: "urls", urls: ["https://example.com/a", "https://b.org/c"],
    });
  });

  it("能混合多条完整分享文案、网址和裸域名", () => {
    const input = "微信公众号：示例 https://mp.weixin.qq.com/s/1\n小李发布了一篇小红书笔记 https://xhslink.cn/o/two，复制本条信息\nsite.example/";
    expect(classifyCapture(input)).toEqual({
      kind: "urls", urls: ["https://mp.weixin.qq.com/s/1", "https://xhslink.cn/o/two", "https://site.example/"],
    });
    expect(classifyCapture(input + "\n对比两份资料")).toMatchObject({ kind: "memo-with-urls" });
  });

  it.each(["main.ts", "1.2.3", "name@example.com", "readme.md", "备注.xlsx"])("不误收 %s", (text) => {
    expect(classifyCapture(text)).toEqual({ kind: "memo", text });
  });

  it.each([
    "这是我在 X 上的灵感 https://x.com/name/status/42",
    "公众号分享 https://mp.weixin.qq.com/s/1 需要复核",
    "微信公众号：标题 https://mp.weixin.qq.com/s/1\n需要复核",
    "作者 on X: 读书 https://x.com/name/status/42 #研究",
    "小林发布了一篇小红书笔记 https://xhslink.com/o/1 睡前再读",
    "下个月再看\n小林发布了一篇小红书笔记 https://xhslink.com/o/1",
    "去小红书逛逛 https://xiaohongshu.com.fake.example/post",
  ])("带个人备注时完整保留 %s", (text) => {
    expect(classifyCapture(text)).toMatchObject({ kind: "memo-with-urls", text });
  });
});
