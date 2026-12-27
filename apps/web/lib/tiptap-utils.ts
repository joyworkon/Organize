import type { JSONContent } from "@tiptap/core";

export function textToTiptap(paragraphs: string[]): JSONContent {
  return {
    type: "doc",
    content: paragraphs
      .filter(p => p.trim().length > 0)
      .map(p => ({
        type: "paragraph",
        content: p.trim() ? [{ type: "text", text: p.trim() }] : undefined
      }))
      .filter(n => n.content)
  };
}

export function hasBodyText(text: string) {
  return /[^\s\u200b-\u200f\u2060]/.test(text);
}

/** 只在浏览器展开正文。template 保持导入片段惰性，按文本节点遍历一次，避免嵌套块重复。 */
export function htmlToTextParagraphs(html: string): string[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  const rows: string[] = [];
  let text = "";
  let preDepth = 0;
  function flush() {
    for (const line of preDepth ? [text] : text.split(/\r?\n/)) {
      // 只跳过纯占位段。正文中的连接符、预格式化文本中的空行和缩进原样保留。
      if (hasBodyText(line)) rows.push(preDepth ? line : line.trim());
    }
    text = "";
  }
  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const name = node.nodeName;
    if (/^(HEAD|TITLE|STYLE|SCRIPT|NOSCRIPT|TEMPLATE)$/.test(name)) return;
    const boundary = /^(P|BR|DIV|SECTION|ARTICLE|ADDRESS|MAIN|HEADER|FOOTER|ASIDE|HR|H[1-6]|LI|UL|OL|BLOCKQUOTE|FIGURE|FIGCAPTION|PRE|DT|DD|TR|TD|TH|CAPTION)$/.test(name);
    if (boundary) flush();
    if (name === "PRE") preDepth++;
    node.childNodes.forEach(visit);
    if (boundary) flush();
    if (name === "PRE") preDepth--;
  }
  template.content.childNodes.forEach(visit);
  flush();
  return rows;
}
