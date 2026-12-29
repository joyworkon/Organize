import { describe, expect, it, vi } from "vitest";
import { scrapeUrl } from "./index";
import { isPublicPreview } from "@/lib/reading/source";
import { decodePage, safeFetchHtml, type HttpRequester } from "./safe-fetch";
import type { AddressLookup } from "./url-safety";

const lookup: AddressLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const response = (body: string, contentType = "text/html") =>
  ({ status: 200, headers: { "content-type": contentType }, body });
const read = (url: string, html: string) => scrapeUrl(url, { lookup, request: async () => response(html) });
const wechat = "https://mp.weixin.qq.com/s/album";
const xhs = "https://www.xiaohongshu.com/explore/abc";
const tweet = "https://x.com/user/status/42";

describe("公众号与相册", () => {
  it("独立图片消息保留图序、描述和转义参数，不混入水印、分享卡片、重复封面", async () => {
    const { data } = await read(wechat, [
      '<h1 id="activity-name">周末相册</h1><div id="js_image_desc">两张图</div>',
      '<script>var msg = {picture_page_info_list: [',
      "{share_cdn_url: 'https://example.org/share', water: [{ cdn_url: 'https://example.org/logo' }],",
      "cdn_url: 'https:\\/\\/mmbiz.qpic.cn/a?name=1\\x26b=2', width: '0' * 1, },",
      '{"cdn_url":"http://mmbiz.qpic.cn/b", "note":"[]"} ,',
      "{cdn_url: 'https://mmbiz.qpic.cn/b'}]};</script>",
    ].join(""));
    expect(data).toMatchObject({ title: "周末相册", cover_image: "https://mmbiz.qpic.cn/a?name=1&b=2" });
    expect(data?.content.match(/<img /g)).toHaveLength(2);
    expect(data?.content).toContain("两张图");
    expect(data?.content).not.toMatch(/logo|share|script/);
    expect(data?.content.indexOf("/a?")).toBeLessThan(data!.content.indexOf("/b\""));
  });

  it("图文文章优先用正文，不重复附加相册，保持文图顺序和相对链接", async () => {
    const { data } = await read(wechat,
      '<div id="js_content" style="visibility:hidden"><p class="fixed" style="display:none">开头</p>' +
      '<img data-src="//mmbiz.qpic.cn/a" width="0" onerror="bad()"><a href="/next">结尾</a></div>' +
      '<script>picture_page_info_list=[{cdn_url:"https://mmbiz.qpic.cn/unused"}]</script>');
    expect(data?.content).toMatch(/开头.*<img .*mmbiz\.qpic\.cn\/a.*https:\/\/mp\.weixin\.qq\.com\/next.*结尾/);
    expect(data?.content).not.toMatch(/unused|style=|width=|onerror|class=/);
  });

  it.each([
    [wechat, '<div id="js_verify">环境异常</div>'],
    [wechat, '<div id="js_content"><script>alert(1)</script><img src="javascript:evil()"></div>'],
    [xhs, '<title>小红书 - 你的生活指南</title><meta name="description" content="请登录">'],
    ["https://example.org/", '<title>Just a moment...</title><main>请完成验证</main>'],
    ["https://example.org/", '<article> &#8203; </article>'],
  ])("验证页或空壳不会假装成功 %s", async (url, body) => {
    expect((await read(url, body)).error?.code).toBe("PARSE_FAILED");
  });
});

describe("小红书", () => {
  it("页面指明的笔记与网址不同，不把错误的封面和摘要当成公开预览", async () => {
    const result = await read(xhs, '<title>推荐笔记</title><link rel="canonical" href="/explore/other">' +
      '<meta property="og:image" content="https://sns-img.xhscdn.com/other"><meta name="description" content="推荐摘要">');
    expect(result.error?.code).toBe("PARSE_FAILED");
  });

  it("同一笔记可更换详情路径，跳到另一篇时不保存推荐笔记", async () => {
    for (const id of ["abc", "other"]) {
      const request: HttpRequester = async ({ url }) => url.pathname === "/explore/abc"
        ? { status: 302, headers: { location: "/discovery/item/" + id }, body: "" }
        : response('<title>笔记</title><meta property="og:description" content="公开摘要">');
      const result = await scrapeUrl(xhs, { request, lookup });
      if (id === "abc") expect(result.data?.excerpt).toBe("公开摘要");
      else expect(result.error?.code).toBe("PARSE_FAILED");
    }
  });

  it("跟随短链，忽略非 JSON 的外围状态，只读取匹配 ID 的笔记与配图", async () => {
    const request = vi.fn<HttpRequester>(async ({ url }) => url.hostname === "xhslink.cn" ?
      { status: 302, headers: { location: xhs + "?xsec_token=test" }, body: "" } :
      response('<script>window.__INITIAL_STATE__ = {"view":new Set([]),"note":{"noteDetailMap":{' +
        '"wrong":{"note":{"title":"推荐内容"}},' +
        '"abc":{"note":{"title":"两幅画","desc":"[undefined] NaN }\\n第二段","a":undefined,"b":NaN,' +
        '"user":{"nickname":"小李"},"time":1700000000,"imageList":[{"urlDefault":"//sns-webpic.xhscdn.com/a"},' +
        '{"infoList":[{"url":"https://sns-webpic.xhscdn.com/b"}]},"https://sns-webpic.xhscdn.com/a"]}}}}};</script>'));
    const { data } = await scrapeUrl("https://xhslink.cn/o/abc", { lookup, request });
    expect(request).toHaveBeenCalledTimes(2);
    expect(data).toMatchObject({ title: "两幅画", author: "小李", published_time: "2023-11-14T22:13:20.000Z" });
    expect(data?.content).toMatch(/\[undefined\] NaN }<br\s*\/?>第二段/);
    expect(data?.content.match(/<img /g)).toHaveLength(2);
    expect(data?.content).not.toContain("推荐内容");
  });

  it("只有元数据时标明公开预览，排除站点标志", async () => {
    const { data } = await read(xhs,
      '<title>图记</title><meta property="og:image" content="https://picasso-static.xiaohongshu.com/logo">' +
      '<meta property="og:image" content="https://sns-img.xhscdn.com/real"><meta property="og:image" content="/another">');
    expect(data).toMatchObject({ title: "图记", previewOnly: true, cover_image: "https://sns-img.xhscdn.com/real" });
    expect(isPublicPreview(data?.content)).toBe(true);
    expect(data?.content.match(/<img /g)).toHaveLength(2);
  });
});

describe("公开 X 推文", () => {
  it("页面指明的是其他帖子且没有原帖嵌入时不保存预览", async () => {
    const result = await read(tweet, '<meta property="og:url" content="https://twitter.com/other/status/777">' +
      '<meta property="og:image" content="https://pbs.twimg.com/media/wrong"><meta property="og:description" content="其他帖子">');
    expect(result.error?.code).toBe("PARSE_FAILED");
  });

  it("短链未给出帖子编号时接受目标帖，兼容同帖不同域名的规范网址", async () => {
    const request = vi.fn<HttpRequester>(async ({ url }) => url.hostname === "t.co"
      ? { status: 302, headers: { location: tweet }, body: "" }
      : response('<link rel="canonical" href="https://twitter.com/user/status/42">' +
        '<article><div data-testid="tweetText">短链正文</div></article>'));
    const result = await scrapeUrl("https://t.co/test", { lookup, request });
    expect(result.data?.excerpt).toBe("短链正文");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("原帖跳到其他帖时只接受原帖的公开嵌入，不混入跳转页的图文", async () => {
    const request = vi.fn<HttpRequester>(async ({ url }) => {
      if (url.href === tweet) return { status: 302, headers: { location: "/other/status/777" }, body: "" };
      if (url.hostname === "publish.x.com") return response(JSON.stringify({
        url: tweet, html: '<blockquote class="twitter-tweet"><p>原帖子</p></blockquote>',
      }), "application/json");
      return response('<meta property="og:image" content="https://pbs.twimg.com/media/wrong">' +
        '<article><a href="/other/status/777"><time>10</time></a><div data-testid="tweetText">其他帖子</div></article>');
    });
    const { data } = await scrapeUrl(tweet, { lookup, request });
    expect(data).toMatchObject({ excerpt: "原帖子", cover_image: null });
    expect(data?.content).not.toMatch(/其他帖子|wrong/);
    expect(request.mock.calls[2][0].url.searchParams.get("url")).toBe(tweet);
  });

  it("同一 ID 在 Twitter 和 X 两种路径间跳转时直接采用原页", async () => {
    const request = vi.fn<HttpRequester>(async ({ url }) => url.hostname === "twitter.com"
      ? { status: 302, headers: { location: tweet + "/photo/1" }, body: "" }
      : response('<article><a href="/user/status/42"><time>10</time></a><div data-testid="tweetText">原帖子</div></article>'));
    const { data } = await scrapeUrl("https://twitter.com/user/statuses/42", { lookup, request });
    expect(data?.excerpt).toBe("原帖子");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([wechat, xhs, "https://xhslink.cn/o/abc"])("其他平台文章跳到 X 时不误收新帖 %s", async (link) => {
    const request = vi.fn<HttpRequester>(async ({ url }) => url.href === link
      ? { status: 302, headers: { location: tweet }, body: "" }
      : response('<article><div data-testid="tweetText">其他帖子</div></article>'));
    expect((await scrapeUrl(link, { lookup, request })).error?.code).toBe("PARSE_FAILED");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("优先匹配时间戳，保留换行和表情；引用中的图片不混入，同图不同尺寸只收一张", async () => {
    const reply = '<article><a href="/user/status/42">引用</a><a href="/other/status/7"><time>12</time></a>' +
      '<div data-testid="tweetText">回复</div></article>';
    const { data } = await read(tweet, '<meta property="og:image" content="https://pbs.twimg.com/media/photo?name=small">' +
      reply + '<article><a href="/user/status/42"><time>11</time></a><div data-testid="tweetText">第一行<br>第二行<img alt="😊"></div>' +
      '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/photo?name=large"></div>' +
      '<div data-testid="quoteTweet"><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/quote"></div></div></article>');
    expect(data?.excerpt).toBe("第一行\n第二行😊");
    expect(data?.content.match(/<img /g)).toHaveLength(1);
    expect(data?.content).not.toMatch(/quote|回复/);
    expect((await read(tweet, reply)).error?.code).toBe("PARSE_FAILED");
  });

  it("只采集目标推文，排除头像和其他回复的图片", async () => {
    const { data } = await read(tweet, '<meta property="og:image" content="https://pbs.twimg.com/profile_images/1">' +
      '<article><div data-testid="tweetText">别的内容</div><div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/reply"></div></article>' +
      '<article><a href="/user/status/42"></a><div data-testid="tweetText">目标正文</div>' +
      '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/photo"></div></article>');
    expect(data).toMatchObject({ excerpt: "目标正文", cover_image: "https://pbs.twimg.com/media/photo" });
    expect(data?.content).not.toMatch(/reply|profile|别的/);
  });

  it("空页面使用公开嵌入，保留正文和链接，不发原参数、不存脚本", async () => {
    const request = vi.fn<HttpRequester>(async ({ url }) => url.hostname === "publish.x.com"
      ? response(JSON.stringify({ url: tweet, author_name: "测试用户", html:
          '<blockquote class="twitter-tweet"><p>第一行<br><a href="https://t.co/post" onclick="bad()">第二行</a></p></blockquote><script>bad()</script>' }), "application/json")
      : response("<html><title>X</title><div id='root'></div></html>"));
    const { data } = await scrapeUrl("https://twitter.com/user/status/42/photo/1?s=123", { request, lookup });
    expect(request.mock.calls[1][0].url.searchParams.get("url")).toBe(tweet);
    expect(data).toMatchObject({ author: "测试用户", excerpt: "第一行\n第二行" });
    expect(data?.content).toContain("https://t.co/post");
    expect(data?.content).not.toMatch(/onclick|script|bad/);
  });

  it("不接受其他帖子的嵌入或跳到其他主机的接口", async () => {
    for (const fallback of [
      response(JSON.stringify({ url: tweet + "1", html: '<blockquote class="twitter-tweet"><p>其他</p></blockquote>' }), "application/json"),
      { status: 302, headers: { location: "https://example.org/" }, body: "" },
    ]) {
      const request = vi.fn<HttpRequester>(async ({ url }) => url.hostname === "publish.x.com" ? fallback : response("<title>X</title>"));
      expect((await scrapeUrl(tweet, { lookup, request })).error?.code).toBe("PARSE_FAILED");
      expect(request).toHaveBeenCalledTimes(2);
    }
  });
});

describe("传输边界", () => {
  it("支持在响应头或页面中声明的中文编码", () => {
    const bytes = Buffer.from("d6d0cec4", "hex");
    expect(decodePage(bytes, 'text/html; charset="GB2312"')).toBe("中文");
    expect(decodePage(Buffer.concat([Buffer.from("<meta charset=gbk>"), bytes]))).toContain("中文");
  });
  it("DNS 等待也受超时限制", async () => {
    await expect(safeFetchHtml(wechat, { lookup: () => new Promise(() => {}), timeout: 15, userAgent: "test" }))
      .rejects.toMatchObject({ code: "TIMEOUT" });
  });
});
