import { defaultFilter } from "cmdk";

// 命令继续使用 cmdk 原有的关键词和模糊匹配。内容已由查询层筛过，唯一值只用于键盘选中与跳转。
export function contentResultValue(type: string, id: string) {
  return "content:" + type + ":" + id;
}

export function paletteFilter(value: string, query: string, keywords?: string[]) {
  if (value.startsWith("content:")) return 1;
  const term = query.trim();
  return term ? defaultFilter(value, term, keywords) : 1;
}

/** 从匹配附近开始截取，确保手机窄屏也能先看到关键字。 */
export function matchPreview(text: string | null | undefined, query: string) {
  const value = text?.trim() ?? "";
  const term = query.trim();
  const index = value.toLowerCase().indexOf(term.toLowerCase());
  let start = Math.max(0, index - 6);
  let end = Math.min(value.length, start + Math.max(78, term.length + 14));
  if (start && /[\uDC00-\uDFFF]/.test(value[start])) start--;
  if (end < value.length && /[\uDC00-\uDFFF]/.test(value[end])) end++;
  return (start ? "…" : "") + value.slice(start, end) + (end < value.length ? "…" : "");
}

/** PostgREST 的 or() 解析逗号和括号。先转义 LIKE 通配符，再把整个值作为带引号的参数。 */
export function palettePattern(query: string) {
  const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  return { pattern, quoted: '"' + pattern.replace(/[\\"]/g, "\\$&") + '"' };
}
