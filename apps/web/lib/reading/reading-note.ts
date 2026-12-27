import type { JSONContent } from "@tiptap/core";

export interface ReadingNoteSource {
  id: string;
  title: string | null;
  url: string;
  isInternal: boolean;
}

export interface ReadingNoteHighlight {
  id?: string;
  content: string;
  note?: string | null;
}

/** 读书笔记标题：读《文章标题》的笔记（与 seed / 既有笔记命名保持一致） */
export function readingNoteTitle(source: Pick<ReadingNoteSource, "title" | "url">): string {
  const name = (source.title || "").trim() || source.url;
  return `读《${name}》的笔记`;
}

/**
 * 读书笔记初稿：原文链接 + 摘录（高亮与批注）+「我的想法」空段落。
 * 与「全文转为笔记」不同，不复制正文——笔记是读者自己的产出，正文留在阅读库。
 */
export function buildReadingNoteContent(
  source: ReadingNoteSource,
  highlights: ReadingNoteHighlight[]
): JSONContent {
  const href = source.isInternal ? `/library/${source.id}` : source.url;
  const linkText = source.isInternal ? "查看导入物料" : source.url;
  const excerpt = readingExcerptBlocks(source.id, highlights);
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "原文：" },
          { type: "text", text: linkText, marks: [{ type: "link", attrs: { href, target: "_blank" } }] },
        ],
      },
      ...(excerpt.length
        ? [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "摘录" }] } as JSONContent, ...excerpt]
        : []),
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "我的想法" }] },
      { type: "paragraph" },
    ],
  };
}

export const readingHighlightHref = (source: string, id: string) =>
  `/library/${source}?hl=${encodeURIComponent(id)}`;

export function readingExcerptBlocks(source: string, highlights: ReadingNoteHighlight[]): JSONContent[] {
  return highlights.flatMap((h) => {
    const quote: JSONContent[] = [
      { type: "paragraph", content: [{ type: "text", text: h.content }] },
    ];
    if (h.id) {
      quote.push({ type: "paragraph", content: [{
        type: "text", text: "回到原句",
        marks: [{ type: "link", attrs: { href: readingHighlightHref(source, h.id), target: "_self" } }],
      }] });
    }
    const blocks: JSONContent[] = [{ type: "blockquote", content: quote }];
    if (h.note?.trim()) {
      blocks.push({ type: "paragraph", content: [{ type: "text", text: "批注：" + h.note.trim() }] });
    }
    return blocks;
  });
}

export interface LinkedExcerpt extends ReadingNoteHighlight {
  id: string;
  note_id?: string | null;
}

/** 新摘录以原句链接为身份。已有摘录改写后仍算已收录，同文不同位置不会互相吞掉。 */
export function pendingExcerpts(doc: JSONContent | null, source: string, noteId: string, entries: LinkedExcerpt[]) {
  const links = new Set<string>();
  const legacyQuotes = new Map<string, number>();
  const visit = (node: JSONContent): string => {
    const children = node.content ?? [];
    const text = node.text ?? children.map(visit).join("");
    node.marks?.forEach((mark) => {
      if (mark.type === "link" && typeof mark.attrs?.href === "string") links.add(mark.attrs.href);
    });
    // 旧版初稿仅有一段引用，没有原句链接。按次数消耗相同引文，不回写旧正文。
    if (node.type === "blockquote" && children.length === 1 && text.trim()) {
      const quote = text.trim();
      legacyQuotes.set(quote, (legacyQuotes.get(quote) ?? 0) + 1);
    }
    return text;
  };
  if (doc) visit(doc);
  const seen = new Set<string>();
  const consumeLegacy = (content: string) => {
    const text = content.trim();
    const count = legacyQuotes.get(text) ?? 0;
    if (count) legacyQuotes.set(text, count - 1);
    return count > 0;
  };
  // 显式关联优先。被指定为默认的独立摘录可能对应第二处同句，
  // 先为它扣掉旧版引文，再对其余没有身份的旧引文按次数匹配。
  for (const h of entries) {
    if (seen.has(h.id)) continue;
    if (links.has(readingHighlightHref(source, h.id))) seen.add(h.id);
    else if (h.note_id === noteId) {
      consumeLegacy(h.content);
      seen.add(h.id);
    }
  }
  return entries.filter((h) => {
    if (seen.has(h.id)) return false;
    seen.add(h.id);
    return !consumeLegacy(h.content);
  });
}
