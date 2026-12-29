// 客户端统一抓取入口：真实模式走 POST /api/scrape（服务端缓存 + 解析），
// mock 后端模式（NEXT_PUBLIC_MOCK_BACKEND=true）本地生成样例文章，
// 让「保存 → 阅读 → 进度/状态/标签」链路在无 Docker/Supabase 的开发机上完整可用。
import type { ScrapeResult } from "@organize/shared";

const MOCK_BACKEND = process.env.NEXT_PUBLIC_MOCK_BACKEND === "true";

function prettyTitleFromUrl(url: string): string {
  try {
    const { pathname, hostname } = new URL(url);
    const segment = pathname.split("/").filter(Boolean).pop();
    // 空路径（裸域名）直接用主机名；扩展名剥离只作用于 slug
    if (!segment) return hostname;
    const text = decodeURIComponent(segment)
      .replace(/\.\w{1,5}$/, "")
      .replace(/[-_+]+/g, " ")
      .trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : hostname;
  } catch {
    return url;
  }
}

function mockScrape(url: string): ScrapeResult {
  let hostname = url;
  try {
    hostname = new URL(url).hostname;
  } catch {}
  const title = prettyTitleFromUrl(url);
  const paragraphs = [
    `这是一篇 mock 模式的样例文章：开发环境不发起真实抓取，原文链接 ${url}。`,
    "保存、阅读进度、三态流转、标签与高亮等链路都可以在这份假数据上完整验证。",
    "接真实 Supabase 后端后，同一入口会改为抓取并解析真实正文，保存流程不变。",
  ];
  return {
    url,
    title,
    content: paragraphs.map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join(""),
    excerpt: paragraphs[0],
    cover_image: `https://picsum.photos/seed/${encodeURIComponent(hostname)}/640/360`,
    site_name: hostname,
    author: null,
    published_time: null,
  };
}

/** 抓取失败时抛错，由调用方按「仅存链接」降级（与 /api/scrape 失败语义一致） */
export async function scrapeUrl(url: string, options: { force?: boolean } = {}): Promise<ScrapeResult> {
  if (MOCK_BACKEND) return mockScrape(url);
  const res = await fetch("/api/scrape", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, ...(options.force ? { force: true } : {}) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const reasons: Record<string, string> = {
      TIMEOUT: "网站响应超时",
      URL_BLOCKED: "该地址不允许抓取",
      NON_HTML: "此链接不是网页，可尝试导入文件",
      TOO_LARGE: "网页超过大小限制",
      HTTP_ERROR: "网站暂时无法访问，可能需要登录",
      DNS_FAILED: "无法连接到该网站",
      PARSE_FAILED: "未找到公开正文，可能需要登录或验证",
      TOO_MANY_REDIRECTS: "网页跳转次数过多",
    };
    throw new Error(reasons[data?.code] || "抓取失败");
  }
  if (typeof data?.content !== "string" || !data.content.trim()) throw new Error("未找到公开正文");
  return data;
}
