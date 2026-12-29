import { Readability } from "@mozilla/readability";
import * as cheerio from "cheerio";
import { JSDOM } from "jsdom";
import { sanitizeContent } from "@/lib/sanitize/sanitize-html";
import type { ScrapeResult } from "@organize/shared";
import {
  SafeFetchError,
  safeFetchHtml,
  type HttpRequester,
} from "./safe-fetch";
import { fetchXPost, parseXPage, xPostId } from "./x-post";
import { wechatPictureUrls, xhsDetailMap } from "./social-state";
import { readingPlatform } from "@/lib/reading/platform";
import { PUBLIC_PREVIEW_MARKER } from "@/lib/reading/source";
import type { AddressLookup } from "./url-safety";

const FETCH_TIMEOUT = 15000;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export interface ScrapeOptions {
  timeout?: number;
  userAgent?: string;
  lookup?: AddressLookup;
  request?: HttpRequester;
  maxBytes?: number;
  allowSyntheticAddresses?: boolean;
}

export interface ScrapeError {
  code:
    | "INVALID_URL"
    | "URL_BLOCKED"
    | "DNS_FAILED"
    | "FETCH_FAILED"
    | "TIMEOUT"
    | "PARSE_FAILED"
    | "HTTP_ERROR"
    | "TOO_MANY_REDIRECTS"
    | "TOO_LARGE"
    | "NON_HTML";
  message: string;
  statusCode?: number;
}

/**
 * 抓取 URL 内容并提取正文
 */
export async function scrapeUrl(
  url: string,
  options: ScrapeOptions = {}
): Promise<{ data?: ScrapeResult; error?: ScrapeError }> {
  const { timeout = FETCH_TIMEOUT, userAgent = USER_AGENT } = options;
  const end = Date.now() + timeout;
  let html: string;
  let finalUrl: URL;
  try {
    const result = await safeFetchHtml(url, {
      timeout,
      userAgent,
      lookup: options.lookup,
      request: options.request,
      maxBytes: options.maxBytes,
      allowSyntheticAddresses: options.allowSyntheticAddresses,
    });
    html = result.html;
    finalUrl = result.finalUrl;
  } catch (error) {
    if (error instanceof SafeFetchError && error.code === "HTTP_ERROR" && xPostId(new URL(url))) {
      const post = await fetchXPost(new URL(url), { ...options, userAgent, timeout: end - Date.now() });
      if (post) return finishArticle(post, new URL(url));
    }
    if (error instanceof SafeFetchError) {
      return {
        error: {
          code: error.code,
          message: error.message,
          statusCode: error.statusCode,
        },
      };
    }
    return { error: { code: "FETCH_FAILED", message: "无法获取页面内容" } };
  }

  try {
    const original = new URL(url);
    // 已知原文平台或条目编号时，失效跳转不能把其它文章的内容存到原链接下。
    const platform = readingPlatform(original.hostname);
    if (platform === "wechat" && readingPlatform(finalUrl.hostname) !== platform) {
      return unavailable("微信公众号未返回原文，可能需要在微信内验证");
    }
    if (platform === "xiaohongshu") {
      const noteId = xiaohongshuNoteId(original);
      if (readingPlatform(finalUrl.hostname) !== platform || (noteId && noteId !== xiaohongshuNoteId(finalUrl))) {
        return unavailable("小红书笔记当前不可访问");
      }
    }
    const $ = cheerio.load(html);
    const requestedPost = xPostId(original);
    const finalPost = xPostId(finalUrl);
    if (requestedPost || finalPost) {
      const postUrl = requestedPost ? original : finalUrl;
      const samePost = finalPost && (!requestedPost || requestedPost === finalPost) &&
        !declaresDifferentItem($, finalUrl, finalPost, xPostId);
      const page = samePost ? parseXPage($, finalUrl) : null;
      const data = page && !page.previewOnly ? page :
        await fetchXPost(postUrl, { ...options, userAgent, timeout: end - Date.now() }) ?? page;
      if (!data) return unavailable("X 暂未提供这条推文的公开内容");
      if (data !== page && page?.cover_image) {
        const images = cheerio.load(page.content, null, false);
        data.content += images("figure").toString();
        data.cover_image = page.cover_image;
      }
      return finishArticle(data, postUrl);
    }
    return finishArticle(parseHtml(html, finalUrl, $), finalUrl);
  } catch {
    return unavailable("无法解析页面内容");
  }
}

function unavailable(message: string): { error: ScrapeError } {
  return { error: { code: "PARSE_FAILED", message } };
}

/** 页面未跳转也可能只返回推荐内容。只在明确提供了同平台的另一条编号时排除。 */
function declaresDifferentItem(
  $: cheerio.CheerioAPI, url: URL, expected: string, identify: (candidate: URL) => string | null | undefined,
) {
  for (const el of $('head link[rel~="canonical"][href], head meta[property="og:url"][content]').toArray()) {
    const value = $(el).attr(el.name === "link" ? "href" : "content");
    if (!value) continue;
    try {
      const id = identify(new URL(value, url));
      if (id && id !== expected) return true;
    } catch { /* 无效的元数据不能用于判断条目归属 */ }
  }
  return false;
}

function finishArticle(result: ScrapeResult, url: URL): { data: ScrapeResult } | { error: ScrapeError } {
  const content = sanitizeContent(normalizeContentImages(result.content, url));
  const $ = cheerio.load(content, null, false);
  const text = $.root().text().replace(/[\s\u200b-\u200d\ufeff]+/g, " ").trim();
  if (!text && !$("img[src]").length) return unavailable("网页没有可读取的正文或图片");
  return { data: {
    ...result, content: result.previewOnly ? PUBLIC_PREVIEW_MARKER + content : content,
    title: result.title.trim() || text.slice(0, 70) || url.hostname,
    excerpt: (result.excerpt.trim() || text).slice(0, 500),
    cover_image: result.cover_image || $("img[src]").first().attr("src") || null,
  } };
}

function parseHtml(html: string, url: URL, $: cheerio.CheerioAPI): ScrapeResult {
  if (url.hostname === "mp.weixin.qq.com") {
    const wechat = parseWechat($, url);
    if (!wechat) throw new Error("微信未提供原文");
    return wechat;
  }
  const pageTitle = $("title").first().text().trim();
  if (/^(?:Just a moment\.{0,3}|Attention Required! \| Cloudflare|Access Denied|安全验证|访问验证|请输入验证码|人机验证|环境异常|403 Forbidden|404 Not Found)$/i.test(pageTitle) ||
    ($("#captcha-form, #challenge-running, #js_verify").length && !$("article").length)) {
    throw new Error("需要访问验证");
  }

  const youtube = parseYoutube($, url);
  if (youtube) return youtube;

  const xiaohongshu = parseXiaohongshu(html, $, url);
  if (xiaohongshu) return xiaohongshu;
  if (readingPlatform(url.hostname) === "xiaohongshu") {
    throw new Error("小红书笔记当前不可访问");
  }

  const dom = new JSDOM(html, { url: url.toString() });
  const reader = new Readability(dom.window.document);
  let article;
  try { article = reader.parse(); } finally { dom.window.close(); }

  if (!article) {
    // Fallback: 使用 meta 标签提取基本信息
    const excerpt =
      $("meta[property='og:description']").attr("content") ||
      $("meta[name='description']").attr("content") ||
      "";
    const coverImage =
      resolveAssetUrl(
        $("meta[property='og:image']").attr("content") ||
          $("meta[name='twitter:image']").attr("content"),
        url
      ) || null;
    const title =
      $("meta[property='og:title']").attr("content") ||
      $("title").text() ||
      url.hostname;

    return {
      url: url.toString(),
      title,
      content: $("article, main").first().html() || "",
      excerpt,
      cover_image: coverImage,
      site_name: $("meta[property='og:site_name']").attr("content") || url.hostname,
      author: null,
      published_time: null,
    };
  }

  const coverImage =
    resolveAssetUrl(
      $("meta[property='og:image']").attr("content") ||
        $("meta[name='twitter:image']").attr("content"),
      url
    ) || (article.content ? extractFirstImage(article.content, url) : null);
  // readability 0.6 起 title/content/excerpt 类型为可空，按既有 excerpt 兜底风格收窄
  const content = article.content ?? "";

  return {
    url: url.toString(),
    title: article.title || "",
    content,
    excerpt: article.excerpt || "",
    cover_image: coverImage,
    site_name: article.siteName || url.hostname,
    author: article.byline || null,
    published_time:
      $("meta[property='article:published_time']").attr("content") || null,
  };
}

function extractFirstImage(html: string, url: URL): string | null {
  const $ = cheerio.load(html, null, false);
  const img = $("img").first();
  const lazySource = readFirstAttribute(img, LAZY_IMAGE_ATTRIBUTES);
  return (
    resolveAssetUrl(lazySource, url) ||
    resolveAssetUrl(img.attr("src"), url) ||
    firstSrcsetUrl(img.attr("data-srcset") || img.attr("srcset"), url)
  );
}

function resolveAssetUrl(
  value: string | null | undefined,
  baseUrl: URL
): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^data:image\/(?:png|gif|jpeg|webp|avif);base64,/i.test(raw)) return raw;

  try {
    const resolved = new URL(raw, baseUrl);
    if (resolved.username || resolved.password || (resolved.protocol !== "http:" && resolved.protocol !== "https:")) {
      return null;
    }
    if (
      resolved.protocol === "http:" &&
      supportsHttpsMedia(resolved.hostname)
    ) {
      resolved.protocol = "https:";
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function supportsHttpsMedia(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return ["xhscdn.com", "qpic.cn", "twimg.com", "ytimg.com"].some(
    (domain) => normalized === domain || normalized.endsWith(`.${domain}`)
  );
}

const LAZY_IMAGE_ATTRIBUTES = [
  "data-original",
  "data-original-src",
  "data-lazy-src",
  "data-img-src",
  "data-actualsrc",
  "data-url",
  "data-src",
  "data-lazyload",
  "data-echo",
] as const;

/**
 * 统一还原各站点的懒加载图片，并让浏览器不发送本地阅读页 Referer。
 * 微信等图片 CDN 会对 localhost Referer 返回防盗链占位图，但允许无 Referer 请求。
 */
function normalizeContentImages(html: string, baseUrl: URL): string {
  if (!html) return "";

  const $ = cheerio.load(html, null, false);
  $("script, style, iframe, noscript, template, [hidden]").remove();
  // 外站 CSS、类名不能影响阅读页交互或遮住正文；代码语言交给已有 data-language。
  $("[style], [class]").removeAttr("style class");
  $("a[href]").each((_, element) => {
    const link = $(element);
    const raw = link.attr("href")?.trim();
    if (!raw || /^(mailto:|tel:)/i.test(raw)) return;
    const target = resolveAssetUrl(raw, baseUrl);
    if (target && !target.startsWith("data:")) link.attr("href", target);
    else link.removeAttr("href");
  });
  $("img").each((_, element) => {
    const image = $(element);
    const lazySource = readFirstAttribute(image, LAZY_IMAGE_ATTRIBUTES);
    const responsiveSource =
      firstSrcsetUrl(image.attr("data-srcset") || image.attr("srcset"), baseUrl) ||
      firstPictureSource(image, baseUrl);
    const source =
      resolveAssetUrl(lazySource, baseUrl) ||
      resolveAssetUrl(image.attr("src"), baseUrl) ||
      responsiveSource;

    if (!source) { image.remove(); return; }
    image.attr("src", source);
    if (image.attr("width") === "0" || image.attr("height") === "0") image.removeAttr("width height");

    const normalizedSrcset = normalizeSrcset(
      image.attr("data-srcset") || image.attr("srcset"),
      baseUrl
    );
    if (normalizedSrcset) image.attr("srcset", normalizedSrcset);
    else image.removeAttr("srcset");

    image.removeAttr([...LAZY_IMAGE_ATTRIBUTES, "data-srcset"].join(" "));
    image.attr("loading", image.attr("loading") || "lazy");
    image.attr("decoding", "async");
    image.attr("referrerpolicy", "no-referrer");
  });

  $("source").each((_, element) => {
    const source = $(element);
    const srcset = normalizeSrcset(
      source.attr("data-srcset") || source.attr("srcset"),
      baseUrl
    );
    const src =
      resolveAssetUrl(source.attr("data-src"), baseUrl) ||
      resolveAssetUrl(source.attr("src"), baseUrl);

    if (srcset) source.attr("srcset", srcset);
    else source.removeAttr("srcset");
    if (src) source.attr("src", src);
    else source.removeAttr("src");
    source.removeAttr("data-src data-srcset");
  });

  return $.html();
}

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

function readFirstAttribute(
  element: CheerioSelection,
  names: readonly string[]
): string | null {
  for (const name of names) {
    const value = element.attr(name)?.trim();
    if (value) return value;
  }
  return null;
}

function firstPictureSource(
  image: CheerioSelection,
  baseUrl: URL
): string | null {
  const source = image.closest("picture").find("source").first();
  if (!source.length) return null;
  return (
    firstSrcsetUrl(source.attr("data-srcset") || source.attr("srcset"), baseUrl) ||
    resolveAssetUrl(source.attr("data-src") || source.attr("src"), baseUrl)
  );
}

function firstSrcsetUrl(
  value: string | null | undefined,
  baseUrl: URL
): string | null {
  const normalized = normalizeSrcset(value, baseUrl);
  if (!normalized) return null;
  if (normalized.startsWith("data:")) return normalized;
  return normalized.split(",")[0]?.trim().split(/\s+/)[0] || null;
}

function normalizeSrcset(
  value: string | null | undefined,
  baseUrl: URL
): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^data:/i.test(raw)) return /^data:image\/(?:png|gif|jpeg|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(raw) ? raw : null;

  const normalized = raw
    .split(",")
    .map((candidate) => {
      const [source, ...descriptor] = candidate.trim().split(/\s+/);
      const resolved = resolveAssetUrl(source, baseUrl);
      if (!resolved || descriptor.length > 1 || (descriptor.length && !/^(?:\d+w|(?:\d*\.)?\d+x)$/.test(descriptor[0]))) return null;
      return [resolved, ...descriptor].join(" ");
    })
    .filter((candidate): candidate is string => Boolean(candidate));

  return normalized.length ? normalized.join(", ") : null;
}

/**
 * 微信公众号文章专用解析器
 *
 * 微信文章正文位于 #js_content 容器，且默认 visibility:hidden（由 JS 渲染后显示），
 * 这会导致 Readability 误判为隐藏内容而跳过。图片使用 data-src 懒加载。
 * 因此需要直接提取 #js_content 并修复图片地址。
 */
function parseWechat($: cheerio.CheerioAPI, url: URL): ScrapeResult | null {
  const article = $("#js_content").first();
  if (/\/(?:wappoc_appmsgcaptcha|mp\/verify|mp\/appmsgerr)/i.test(url.pathname) ||
    ($("#js_verify, #js_unset, #captcha").length && !article.length)) return null;
  // 普通长文也可能带 picture_page_info_list，正文优先，避免重复拼图。
  article.find("script, style, iframe, svg, #js_article_bottom_bar").remove();
  article.find("img").removeAttr("width height");
  let content = article.html()?.trim() || "";
  const caption = $("#js_image_desc, #js_picture_desc, .rich_media_content .js_image_desc").first();
  if (!article.find("img").length) {
    const photos = new Set<string>();
    $("script").each((_, script) => {
      const source = $(script).text();
      if (!source.includes("picture_page_info_list")) return;
      for (const raw of wechatPictureUrls(source)) {
        const image = resolveAssetUrl(raw, url);
        if (image && /^https:\/\//.test(image)) photos.add(image);
      }
    });
    $("#js_image_list img, #js_picture_list img, .swiper-slide img").each((_, el) => {
      const img = $(el);
      const image = resolveAssetUrl(readFirstAttribute(img, LAZY_IMAGE_ATTRIBUTES) || img.attr("src"), url);
      if (image) photos.add(image);
    });
    if (photos.size) {
      const description = article.text().trim() ? content : caption.html() ||
        escapeHtml($('meta[property="og:description"]').attr("content") || "").replace(/\r?\n/g, "<br>");
      content = Array.from(photos, (src, i) =>
        '<figure><img src="' + escapeHtml(src) + '" alt="图片 ' + (i + 1) + '"></figure>').join("") + description;
    } else if (!article.text().trim()) return null;
  }
  if (!content) return null;

  const title =
    $("#activity-name").text().trim() ||
    $("h1.rich_media_title").text().trim() ||
    $("meta[property='og:title']").attr("content") ||
    $("title").text().trim() ||
    url.hostname;

  const author =
    $("#js_name").text().trim() ||
    $("meta[name='author']").attr("content") ||
    null;

  const excerpt =
    $("meta[name='description']").attr("content") ||
    $("meta[property='og:description']").attr("content") ||
    "";

  const coverImage =
    resolveAssetUrl($("meta[property='og:image']").attr("content"), url) ||
    extractFirstImage(content, url);

  return {
    url: url.toString(),
    title,
    content,
    excerpt,
    cover_image: coverImage,
    site_name: "微信公众号",
    author,
    published_time:
      $("meta[property='article:published_time']").attr("content") || null,
  };
}

function parseYoutube(
  $: cheerio.CheerioAPI,
  url: URL
): ScrapeResult | null {
  if (!isYoutubeHostname(url.hostname)) return null;

  const videoId = extractYoutubeId(url);
  const title =
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("title").text().trim() ||
    "YouTube 视频";
  const excerpt =
    $("meta[property='og:description']").attr("content")?.trim() ||
    $("meta[name='description']").attr("content")?.trim() ||
    "";
  const coverImage =
    resolveAssetUrl($("meta[property='og:image']").attr("content"), url) ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : null);
  const content = [
    coverImage
      ? `<figure><img src="${escapeHtml(coverImage)}" alt="${escapeHtml(title)}"></figure>`
      : "",
    excerpt ? `<p>${escapeHtml(excerpt)}</p>` : "",
  ].join("");

  return {
    url: url.toString(),
    title,
    content,
    excerpt,
    cover_image: coverImage,
    site_name: "YouTube",
    previewOnly: true,
    author:
      $("meta[itemprop='author']").attr("content") ||
      $("link[itemprop='name']").attr("content") ||
      null,
    published_time:
      $("meta[itemprop='datePublished']").attr("content") || null,
  };
}

function isYoutubeHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "youtu.be" ||
    normalized === "youtube.com" ||
    normalized.endsWith(".youtube.com")
  );
}

function extractYoutubeId(url: URL): string | null {
  if (url.hostname.toLowerCase() === "youtu.be") {
    return url.pathname.split("/").filter(Boolean)[0] || null;
  }

  const queryId = url.searchParams.get("v");
  if (queryId) return queryId;

  return (
    url.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]+)/)?.[1] ||
    null
  );
}

function xiaohongshuNoteId(url: URL): string | undefined {
  if (!isXiaohongshuHostname(url.hostname)) return undefined;
  return url.pathname.match(/\/(?:explore|discovery\/item|user\/profile\/[^/]+)\/([^/?]+)/i)?.[1];
}

function parseXiaohongshu(
  html: string,
  $: cheerio.CheerioAPI,
  url: URL
): ScrapeResult | null {
  const noteId = xiaohongshuNoteId(url);
  if (!noteId || declaresDifferentItem($, url, noteId, xiaohongshuNoteId)) return null;
  const state = xhsDetailMap(html);
  const note = findXiaohongshuNote(state, noteId);
  if (!note) return parseXiaohongshuMeta($, url, noteId);

  const title =
    readString(note.title) ||
    readString(note.displayTitle) ||
    $("meta[property='og:title']").attr("content")?.trim() ||
    "小红书笔记";
  const excerpt =
    readString(note.desc) ||
    readString(note.description) ||
    $("meta[property='og:description']").attr("content")?.trim() ||
    "";
  const imageUrls = extractXiaohongshuImages(note, url);
  if (!imageUrls.length) imageUrls.push(...xhsMetaImages($, url));
  const content = [
    excerpt ? `<p>${escapeHtml(excerpt).replace(/\r?\n/g, "<br>")}</p>` : "",
    ...imageUrls.map(
      (imageUrl) => `<figure><img src="${escapeHtml(imageUrl)}" alt="小红书图片" loading="lazy"></figure>`
    ),
  ].join("");

  if (!content) return null;

  const user = isRecord(note.user) ? note.user : null;
  return {
    url: url.toString(),
    title,
    content,
    excerpt,
    cover_image:
      imageUrls[0] ||
      resolveAssetUrl($("meta[property='og:image']").attr("content"), url),
    site_name: "小红书",
    author: user ? readString(user.nickName) || readString(user.nickname) : null,
    published_time: typeof note.time === "number" && note.time > 0 && note.time < 1e14 ? new Date(note.time < 1e11 ? note.time * 1000 : note.time).toISOString() : readString(note.time),
  };
}

function isXiaohongshuHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === "xiaohongshu.com" || normalized.endsWith(".xiaohongshu.com");
}

function xhsMetaImages($: cheerio.CheerioAPI, url: URL): string[] {
  const photos = new Set<string>();
  $('meta[property="og:image"], meta[name="twitter:image"]').each((_, el) => {
    const src = resolveAssetUrl($(el).attr("content"), url);
    if (src && !/\/\/(?:picasso-static|fe-static)\.xiaohongshu\.com\//i.test(src)) photos.add(src);
  });
  return [...photos];
}

function parseXiaohongshuMeta(
  $: cheerio.CheerioAPI,
  url: URL,
  noteId: string
): ScrapeResult | null {
  if (!noteId) return null;

  const title =
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("title").text().trim();
  const excerpt =
    $("meta[property='og:description']").attr("content")?.trim() ||
    $("meta[name='description']").attr("content")?.trim() ||
    "";
  const photos = xhsMetaImages($, url);
  const coverImage = photos[0] ?? null;
  const pageText = `${title} ${excerpt}`;

  if (
    !title ||
    /当前笔记暂时无法浏览|页面不见了|页面不存在|内容不存在|访问受限|登录后查看|你的生活兴趣社区|你的生活指南|笔记已删除|该笔记已被删除/.test(pageText) ||
    (!excerpt && !coverImage)
  ) {
    return null;
  }

  return {
    url: url.toString(),
    title,
    content: [
      excerpt ? `<p>${escapeHtml(excerpt).replace(/\r?\n/g, "<br>")}</p>` : "",
      ...photos.map((src) => '<figure><img src="' + escapeHtml(src) + '" alt="小红书图片"></figure>'),
    ].join(""),
    excerpt,
    cover_image: coverImage,
    site_name: "小红书",
    previewOnly: true,
    author: null,
    published_time: null,
  };
}

function findXiaohongshuNote(map: Record<string, unknown> | null, noteId: string) {
  if (!map) return null;
  const entry = map[noteId];
  if (!isRecord(entry)) return null;
  const note = isRecord(entry.note) ? entry.note : entry;
  return note.noteId && note.noteId !== noteId ? null : note;
}

function extractXiaohongshuImages(
  note: Record<string, unknown>,
  url: URL
): string[] {
  const images = Array.isArray(note.imageList)
    ? note.imageList
    : Array.isArray(note.images)
      ? note.images
      : [];

  return [...new Set(images
    .map((item) => {
      if (typeof item === "string") return resolveAssetUrl(item, url);
      if (!isRecord(item)) return null;

      const infoList = Array.isArray(item.infoList) ? item.infoList : [];
      const infoUrl = infoList.find(
        (info) => isRecord(info) && typeof info.url === "string"
      );
      const value =
        item.urlDefault ||
        item.urlOriginal ||
        item.url ||
        item.urlPre ||
        (isRecord(infoUrl) ? infoUrl.url : null);
      return typeof value === "string" ? resolveAssetUrl(value, url) : null;
    })
    .filter((value): value is string => Boolean(value)))];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] || character
  );
}
