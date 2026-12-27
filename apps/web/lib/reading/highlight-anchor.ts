import type { Highlight } from "@organize/shared";
import { unwrapMark } from "./progress";

type Entry = Pick<Highlight, "id" | "content" | "color" | "anchor_path" | "anchor_offset">;
export type HighlightSelection = { content: string; anchor_offset: number; anchor_path: string };
type Piece = { node: Text; start: number; end: number };

const BLOCKS = "p,div,li,ul,ol,h1,h2,h3,h4,h5,h6,blockquote,td,th,pre,section,article,figure,tr,table";
const CONTEXT = 36;
const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

export function samePassage(first: string, second: string) {
  return normalize(first) === normalize(second);
}

// 与 Range.toString() 一样，raw 下标按 DOM 文本的 UTF-16 单元计数。
// 匹配时另投影为折叠空白的字符串。段落和换行有边界，行内样式不分割文字。
function indexArticle(root: HTMLElement) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const pieces: Piece[] = [];
  const offsets: number[] = [];
  let text = "";
  let raw = 0;
  let space = false;
  const push = (char: string, index: number) => {
    const blank = /\s/.test(char);
    if (blank && space) return;
    text += blank ? " " : char;
    offsets.push(index);
    space = blank;
  };
  let previous: Element | null = null;
  let br = false;
  for (let cur = walker.nextNode(); cur; cur = walker.nextNode()) {
    if (cur.nodeType !== Node.TEXT_NODE) {
      if (cur.nodeName === "BR") br = true;
      continue;
    }
    const node = cur as Text;
    const value = node.data;
    const start = raw;
    raw += value.length;
    if (!value || !node.parentElement || node.parentElement.closest("script,style,noscript")) continue;
    const block = node.parentElement.closest(BLOCKS) ?? root;
    if (previous && (br || previous !== block)) push(" ", start);
    previous = block;
    br = false;
    pieces.push({ node, start, end: raw });
    for (let i = 0; i < value.length; i++) push(value[i], start + i);
  }
  // 只用于辨别正文是否变化。即使版本相同也要验证选区、前文和后文。
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return { text, offsets, pieces, version: `${text.length}:${hash >>> 0}` };
}

interface Anchor {
  v: 1;
  version: string;
  before: string;
  after: string;
  repeated: boolean;
  distinct: boolean;
}

function readAnchor(value: string | null | undefined): Anchor | null {
  if (!value || value.length > 2048) return null;
  try {
    const data = JSON.parse(value);
    return data?.v === 1 && typeof data.version === "string"
      && typeof data.before === "string" && data.before.length <= CONTEXT
      && typeof data.after === "string" && data.after.length <= CONTEXT
      && typeof data.repeated === "boolean" && typeof data.distinct === "boolean" ? data : null;
  } catch {
    return null;
  }
}

function unique(text: string, needle: string): number {
  const first = text.indexOf(needle);
  return first < 0 || text.indexOf(needle, first + 1) >= 0 ? -1 : first;
}

/** 以菜单捕获的 Range 为准，在用户确认高亮时才扫描正文。 */
export function captureHighlight(root: HTMLElement, range: Range, selected: string): HighlightSelection | null {
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return null;
  const selection = range.toString();
  if (!selection.trim()) return null;
  const before = root.ownerDocument.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  const rawStart = before.toString().length;
  const index = indexArticle(root);
  // 虚拟段落空格和下一个首字可共享 raw 下标，选取实际首字。
  const start = index.offsets.lastIndexOf(rawStart + selection.length - selection.trimStart().length);
  const end = index.offsets.lastIndexOf(rawStart + selection.trimEnd().length - 1) + 1;
  if (start < 0 || end <= start) return null;
  const excerpt = index.text.slice(start, end);
  const left = index.text.slice(Math.max(0, start - CONTEXT), start);
  const right = index.text.slice(end, end + CONTEXT);
  const anchor: Anchor = {
    v: 1, version: index.version, before: left, after: right,
    repeated: unique(index.text, excerpt) < 0,
    distinct: unique(index.text, left + excerpt + right) >= 0,
  };
  return {
    content: normalize(selected) === excerpt ? selected.trim() : excerpt,
    anchor_path: JSON.stringify(anchor),
    anchor_offset: start,
  };
}

function locate(index: ReturnType<typeof indexArticle>, entry: Entry) {
  const quote = normalize(entry.content);
  if (!quote) return null;
  const anchor = readAnchor(entry.anchor_path);
  const start = entry.anchor_offset;
  let at = -1;
  if (anchor) {
    const framed = anchor.before + quote + anchor.after;
    if (index.version === anchor.version && start != null && Number.isSafeInteger(start)
      && start >= anchor.before.length && index.text.startsWith(framed, start - anchor.before.length)) {
      at = start;
    } else if (anchor.distinct) {
      const match = unique(index.text, framed);
      if (match >= 0) at = match + anchor.before.length;
    }
  }
  // 旧高亮只接受唯一命中。曾经重复的句子即使现在只剩一处，也可能正好是另一处。
  if (at < 0 && !anchor?.repeated) at = unique(index.text, quote);
  if (at < 0) return null;
  return { start: index.offsets[at], end: index.offsets[at + quote.length - 1] + 1 };
}

type Span = { start: number; end: number; entry: Entry };

/** 每个文本节点单独着色。保留链接、段落和重叠高亮，不移动正文中的元素。 */
function markPiece(piece: Piece, spans: Span[]) {
  const doc = piece.node.ownerDocument;
  const fragment = doc.createDocumentFragment();
  const cuts = Array.from(new Set([piece.start, piece.end, ...spans.flatMap(({ start, end }) =>
    [Math.max(piece.start, start), Math.min(piece.end, end)])])).sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const from = cuts[i - 1];
    const to = cuts[i];
    let child: Node = doc.createTextNode(piece.node.data.slice(from - piece.start, to - piece.start));
    for (const { start, end, entry } of spans) {
      if (start > from || end < to) continue;
      const mark = doc.createElement("mark");
      mark.className = `hl-${entry.color}`;
      mark.dataset.highlightId = entry.id;
      mark.dataset.highlightColor = entry.color;
      mark.appendChild(child);
      child = mark;
    }
    fragment.appendChild(child);
  }
  piece.node.replaceWith(fragment);
}

/** 只扫描一次正文。返回未能可靠定位的 ID，摘录仍完整保留在清单里。 */
export function renderHighlights(root: HTMLElement, entries: Entry[]): Set<string> {
  root.querySelectorAll<HTMLElement>("mark[data-highlight-id][data-highlight-color]").forEach(unwrapMark);
  const unresolved = new Set<string>();
  if (!entries.length) return unresolved;
  const index = indexArticle(root);
  const spans: Span[] = [];
  for (const entry of entries) {
    const match = locate(index, entry);
    if (match) spans.push({ ...match, entry });
    else unresolved.add(entry.id);
  }
  spans.sort((a, b) => a.start - b.start);
  let next = 0;
  let active: Span[] = [];
  for (const piece of index.pieces) {
    while (next < spans.length && spans[next].start < piece.end) active.push(spans[next++]);
    active = active.filter((span) => span.end > piece.start);
    if (active.length) markPiece(piece, active);
  }
  return unresolved;
}
