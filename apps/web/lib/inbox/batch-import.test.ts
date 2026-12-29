import { describe, expect, it } from "vitest";
import { extractFirstUrl, parseBatchUrls } from "./batch-import";

describe("parseBatchUrls", () => {
  it("extracts a Xiaohongshu URL from copied share text", () => {
    expect(
      extractFirstUrl(
        "12 示例作者发布了一篇小红书笔记，快来看吧！ https://xhslink.com/o/example，复制本条信息"
      )
    ).toBe("https://xhslink.com/o/example");
  });

  it("accepts mixed plain domains and full URLs without duplicates", () => {
    expect(
      parseBatchUrls(
        "example.com/a\nhttps://x.com/user/status/1 https://x.com/user/status/1"
      )
    ).toEqual(["https://example.com/a", "https://x.com/user/status/1"]);
  });
});

it("跳过版本号和邮箱，保留签名参数与路径括号，剥离粘贴标点", () => {
  expect(extractFirstUrl("1.2.3 user@x.com （https://example.org/a_(b)?size=7,9&amp;sig=1+2==）。"))
    .toBe("https://example.org/a_(b)?size=7,9&sig=1+2==");
  expect(extractFirstUrl("[示例](https://example.com/a)")).toBe("https://example.com/a");
  expect(extractFirstUrl("https://user:pass@example.org/")).toBeNull();
  expect(extractFirstUrl("site.example 版 https://xhslink.cn/o/post")).toBe("https://xhslink.cn/o/post");
});
