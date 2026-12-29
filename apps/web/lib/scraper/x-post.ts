import * as cheerio from "cheerio";
import type { ScrapeResult } from "@organize/shared";
import { fetchPublicResource } from "./safe-fetch";
import type { ScrapeOptions } from "./index";

function postUrl(url: URL): string | null {
  if (!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/i.test(url.hostname) ||
    url.username || url.password || url.port || !/^https?:$/.test(url.protocol)) return null;
  const match = /^\/([\w]{1,20}|i\/web)\/status(?:es)?\/(\d{1,22})(?:\/|$)/i.exec(url.pathname);
  return match ? "https://x.com/" + match[1] + "/status/" + match[2] : null;
}

export function isXPost(url: URL) { return postUrl(url) !== null; }

/** 不直接存远程 HTML 或组件脚本。只保留推文段落的正文和链接，媒体仅用该帖的图片。 */
function post(
  url: URL, title: string, author: string | null, text: string, body: string, photos: string[],
): ScrapeResult | null {
  if (!text && !photos.length) return null;
  const $ = cheerio.load("", null, false);
  const root = $("<div>");
  if (body) root.append($("<p>").html(body));
  else if (text) {
    const paragraph = $("<p>");
    text.split(/\r?\n/).forEach((line, index) => {
      if (index) paragraph.append("<br>");
      paragraph.append($("<span>").text(line));
    });
    root.append(paragraph);
  }
  photos.forEach((src) => root.append($("<figure>").append($("<img>").attr({ src, alt: "推文配图" }))));
  return {
    url: url.href,
    title: title || (author ? author + " · " : "") + (text.slice(0, 80) || "X 推文"),
    author, content: root.html() || "", excerpt: text.slice(0, 500),
    cover_image: photos[0] ?? null, site_name: "X", published_time: null,
  };
}

export function parseXPage($: cheerio.CheerioAPI, url: URL): ScrapeResult | null {
  const articles = $("article");
  const target = postUrl(url)?.split("/").pop();
  // 回复或引用中也可能含目标帖的链接。优先核对发布时间对应的永久链接。
  const article = articles.filter((_, element) => {
    const links = $(element).find("a[href]").filter((_, a) =>
      $(a).closest("article")[0] === element && !$(a).closest('[data-testid="tweetText"], [data-testid="quoteTweet"], blockquote').length);
    const timed = links.has("time");
    const ids = (timed.length ? timed.first() : links).toArray().map((a) => {
      try { return postUrl(new URL($(a).attr("href")!, url))?.split("/").pop(); }
      catch { return undefined; }
    }).filter(Boolean);
    return ids.length ? ids[0] === target : articles.length === 1;
  }).first();
  const own = article.clone();
  own.find('article, [data-testid="quoteTweet"], blockquote').remove();
  const content = own.find('[data-testid="tweetText"]').first();
  content.find("br").replaceWith("\n");
  content.find("img[alt]").each((_, image) => { $(image).replaceWith($("<span>").text($(image).attr("alt") || "")); });
  const text = content.text().trim() || $('meta[property="og:description"], meta[name="twitter:description"]').first().attr("content")?.trim() || "";
  const title = $('meta[property="og:title"], meta[name="twitter:title"]').first().attr("content")?.trim() || "";
  if (/^(?:log in to x|sign up for x|it’s what’s happening|from breaking news|登录\s*X|发生了什么)/i.test(text)) return null;
  const photos = new Map<string, string>();
  $('meta[property="og:image"], meta[name="twitter:image"]').add(own.find('[data-testid="tweetPhoto"] img')).each((_, node) => {
    const value = $(node).attr("content") || $(node).attr("src");
    if (!value) return;
    try {
      const image = new URL(value, url);
      if (image.hostname === "pbs.twimg.com" && /^\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//.test(image.pathname)) {
        image.protocol = "https:";
        photos.set(image.pathname, image.href);
      }
    } catch { /* 无效配图不影响其它内容 */ }
  });
  const data = post(url, title, $('meta[name="author"]').attr("content") || null, text, "", [...photos.values()]);
  if (data && !content.text().trim()) data.previewOnly = true;
  return data;
}

/** 官方公开嵌入接口只接收规范化单帖地址，不转发查询参数、凭据或浏览器 cookie。 */
export async function fetchXPost(url: URL, options: ScrapeOptions & { userAgent: string; timeout: number }) {
  const canonical = postUrl(url);
  if (!canonical || options.timeout <= 0) return null;
  const api = new URL("https://publish.x.com/oembed");
  api.search = new URLSearchParams({ url: canonical, omit_script: "true", dnt: "true" }).toString();
  try {
    const { body } = await fetchPublicResource(api.href, {
      ...options, maxBytes: Math.min(options.maxBytes ?? Infinity, 192 * 1024),
    }, "json", (next) => next.origin === api.origin && next.pathname === api.pathname);
    const result = JSON.parse(body);
    if (typeof result?.html !== "string" || typeof result.url !== "string" ||
      postUrl(new URL(result.url))?.split("/").pop() !== canonical.split("/").pop()) return null;
    const $ = cheerio.load(result.html, null, false);
    const p = $("blockquote.twitter-tweet > p").first();
    p.find("script,style,iframe,img,svg").remove();
    p.find("*").each((_, node) => {
      const el = $(node);
      if (!el.is("br, a")) { el.replaceWith(el.contents()); return; }
      const href = el.attr("href");
      for (const key of Object.keys(node.attribs)) el.removeAttr(key);
      if (href && /^https?:\/\//i.test(href)) el.attr("href", href);
    });
    const plain = p.clone();
    plain.find("br").replaceWith("\n");
    const author = typeof result.author_name === "string" ? result.author_name.trim() : null;
    return post(url, "", author, plain.text().trim(), p.html() || "", []);
  } catch { return null; }
}
