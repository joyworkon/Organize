/**
 * 批量导入的纯工具函数：URL 解析、去重、并发控制。
 * 不含任何 React / DOM 依赖，方便单测。
 */

export type BatchItemStatus = "pending" | "scraping" | "saving" | "done" | "duplicate" | "failed";

export interface BatchItem {
  /** 客户端生成的临时 id（用 url 当 id 也行，但去重后保证唯一） */
  id: string;
  url: string;
  status: BatchItemStatus;
  error?: string;
  /** 抓取得到的标题（用于展示） */
  title?: string;
  /** 非失败类提示（如「已存在，跳过」「抓取失败，仅存链接」） */
  note?: string;
}

export const EXPLICIT_HTTP_URL = /https?:\/\/[^\s<>"'，。；！？、（）【】《》「」〖〗“”‘’…\u200b-\u200d\ufeff]+/gi;
const END_MARKS = /[}>.,;!?，。；！？、）】》」〗”’…]+$/u;
const BARE_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)(?::\d{1,5})?(?:[/?#]|$)/i;

function cleanUrl(candidate: string): string | null {
  let text = candidate.replace(END_MARKS, "").replace(/&amp;(?=[a-z0-9_-]+=)/gi, "&");
  // 保留百科条目等路径中配对的括号，仅移除 Markdown/文案多出的右括号。
  for (const [left, right] of [["(", ")"], ["[", "]"]]) {
    let extra = text.split(right).length - text.split(left).length;
    while (extra-- > 0 && text.endsWith(right)) text = text.slice(0, -1);
  }
  if (!/^https?:\/\//i.test(text)) {
    if (!BARE_HOST.test(text)) return null;
    text = "https://" + text;
  }
  try {
    const parsed = new URL(text);
    if (!parsed.hostname.includes(".") || parsed.username || parsed.password || text.includes("\\")) return null;
  } catch { return null; }
  return text;
}

/** 完整网址优先，避免分享文案中的版本号、邮箱或站点名抢占目标。 */
export function extractFirstUrl(raw: string): string | null {
  return extractAllUrls(raw)[0] ?? parseBatchUrls(raw)[0] ?? null;
}

/** 从分享文本中提取显式网址，逗号只在下一项也是 URL 时分隔，保留查询签名。 */
export function extractAllUrls(raw: string): string[] {
  const links = new Set<string>();
  for (const token of raw?.match(EXPLICIT_HTTP_URL) ?? []) {
    for (const part of token.split(/[,;](?=https?:\/\/)/i)) {
      const url = cleanUrl(part);
      if (url) links.add(url);
    }
  }
  return [...links];
}

/** 一整行只有无协议域名时供统一输入框使用。 */
export function bareLink(raw: string): string | null {
  if (/\s/.test(raw) || !BARE_HOST.test(raw) ||
    /^[^/?#]+\.(?:md|txt|ts|tsx|jsx|json|png|jpg|jpeg|gif|svg|css|pdf|docx?|xlsx?|html?|py|csv|mp[34])$/i.test(raw)) return null;
  return cleanUrl(raw);
}

/** 连续网址可以混用带协议链接和域名，不能把个人备注当作网址的一部分吞掉。 */
export function linkList(raw: string): string[] | null {
  const result = new Set<string>();
  for (const part of raw.split(/[\s，、；]+|[,;](?=https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]|$))/i)) {
    if (!part) continue;
    const url = /^https?:\/\//i.test(part)
      ? (part.match(EXPLICIT_HTTP_URL)?.[0] === part ? cleanUrl(part) : null)
      : bareLink(part);
    if (!url) return null;
    result.add(url);
  }
  return result.size ? [...result] : null;
}

/** 多行/空格/逗号分隔，兼容无协议域名和一整段分享文本，保序去重。 */
export function parseBatchUrls(raw: string): string[] {
  const links = new Set<string>();
  for (const token of (raw || "").split(/[\s，]+/)) {
    for (const part of token.split(/,(?=https?:\/\/|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]|$))/i)) {
      const explicit = extractAllUrls(part);
      if (explicit.length) {
        for (const url of explicit) links.add(url);
      } else {
        const url = bareLink(part.replace(/^[-*•·]+/, ""));
        if (url) links.add(url);
      }
    }
  }
  return [...links];
}

/**
 * 简单的并发信号量：限制同时运行的 Promise 数量。
 * 用法：
 *   const gate = createConcurrencyGate(3);
 *   await Promise.all(urls.map(u => gate(() => fetch(u))));
 */
export function createConcurrencyGate(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  const release = () => {
    active -= 1;
    const next = queue.shift();
    if (next) next();
  };

  return async function gate<T>(task: () => Promise<T>): Promise<T> {
    // 占坑：若已达上限，等到有人释放
    if (active >= limit) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    active += 1;
    try {
      return await task();
    } finally {
      release();
    }
  };
}
