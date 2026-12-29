/** 只读取字面量，绝不执行外站脚本。跳过带括号、转义引号的字符串及嵌套的水印/分享封面。 */
function containerEnd(source: string, start: number): number {
  let depth = 0;
  let quote = "";
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i;
  }
  return -1;
}

/** 不解析 __INITIAL_STATE__ 整棵树。其它模块常带 new Set(...)，会让全文 JSON.parse 失败。 */
export function xhsDetailMap(script: string): Record<string, unknown> | null {
  const state = /(?:window\.)?__INITIAL_STATE__\s*=\s*\{/.exec(script);
  if (!state) return null;
  const map = /"noteDetailMap"\s*:\s*\{/g;
  map.lastIndex = state.index + state[0].length;
  if (!map.exec(script)) return null;
  const start = map.lastIndex - 1;
  const end = containerEnd(script, start);
  if (end < 0) return null;
  // 裸 undefined 不是 JSON 值。引号中的同名英文必须保留。
  const raw = script.slice(start, end + 1).replace(
    /"(?:[^"\\]|\\.)*"|\b(?:undefined|NaN)\b/g,
    (token) => token[0] === '"' ? token : "null",
  );
  try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
}

function decodeString(value: string): string {
  return value
    .replace(/\\(?:x([\da-f]{2})|u([\da-f]{4})|([\\/'"nr]))/gi, (_, x, u, literal) =>
      x || u ? String.fromCharCode(parseInt(x || u, 16)) : literal === "n" ? "\n" : literal === "r" ? "\r" : literal)
    .replace(/&amp;|&#38;/gi, "&");
}

/** 微信图片消息可以没有 #js_content。只取列表项本层的 cdn_url，保持原图顺序。 */
export function wechatPictureUrls(script: string): string[] {
  const field = /\bpicture_page_info_list["']?\s*[:=]\s*\[/.exec(script);
  if (!field) return [];
  const urls = new Set<string>();
  const token = /(?:,|(?:"cdn_url"|'cdn_url'|cdn_url)\s*:\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[\w$]+|[^'"\s{}[\]])/y;
  let i = field.index + field[0].length;
  while (i < script.length && urls.size < 100) {
    const c = script[i];
    if (/\s|,/.test(c)) { i++; continue; }
    if (c !== "{") break;
    const end = containerEnd(script, i);
    if (end < 0) break;
    let cursor = i + 1;
    while (cursor < end) {
      if (/\s/.test(script[cursor])) { cursor++; continue; }
      if (script[cursor] === "{" || script[cursor] === "[") {
        const close = containerEnd(script, cursor);
        if (close < 0) break;
        cursor = close + 1;
        continue;
      }
      token.lastIndex = cursor;
      const match = token.exec(script);
      if (!match) break;
      if (match[1]) {
        const value = decodeString(match[1].slice(1, -1));
        if (/^(?:https?:)?\/\/[^/]+\/.+/i.test(value)) urls.add(value);
        break;
      }
      cursor = token.lastIndex;
    }
    i = end + 1;
  }
  return [...urls];
}
