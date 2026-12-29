/** 只按主机边界判断来源。分享链接里的签名、短链路径都原样保留。 */
export function readingPlatform(hostname: string): "wechat" | "xiaohongshu" | "x" | "youtube" | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const matches = (domain: string) => host === domain || host.endsWith("." + domain);
  if (host === "mp.weixin.qq.com") return "wechat";
  if (matches("xiaohongshu.com") || matches("xhslink.com") || matches("xhslink.cn")) return "xiaohongshu";
  if (matches("x.com") || matches("twitter.com") || host === "t.co") return "x";
  if (matches("youtube.com") || host === "youtu.be") return "youtube";
  return null;
}

const NAMES = { wechat: "微信公众号", xiaohongshu: "小红书", x: "X", youtube: "YouTube" };

export function websiteName(url: string): string {
  try {
    const { hostname } = new URL(url);
    const platform = readingPlatform(hostname);
    return platform ? NAMES[platform] : hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 仅识别平台生成的分享话术。个人随笔即使带平台链接也默认保留完整原文。 */
export function isShareMessage(text: string, url: string): boolean {
  let platform;
  try { platform = readingPlatform(new URL(url).hostname); } catch { return false; }
  if (platform === "xiaohongshu") {
    return /发布了(?:一篇|一条)小红书(?:笔记|视频)|复制本条信息|拷走链接|打开[【〖「“]?小红书[】〗」”]?\s*(?:App|查看)|去[【〖「“]?小红书[】〗」”]?逛逛/i.test(text)
      && !text.split(/\n+/).some((line) => !/https?:\/\/|小红书|复制本条信息|拷走链接|快来看/.test(line));
  }
  if (platform === "wechat") return /^(?:(?:来自|分享自|转自|打开|分享一篇)微信公众(?:号|平台)|微信公众(?:号|平台)[:：])/.test(text);
  if (platform === "x") return /^(?:[Xx]\s*上的.+?[:：]|.{1,60}?\s+(?:在\s*X\s*上|on (?:X|Twitter))[:：]|查看\s*@\w+\s*的(?:推文|帖子))/.test(text);
  return false;
}
