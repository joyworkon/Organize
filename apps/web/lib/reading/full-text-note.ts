import type { JSONContent } from "@tiptap/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReadingItem } from "@organize/shared";
import { readingExcerptBlocks, type ReadingNoteHighlight } from "./reading-note";
import { readingSourceLabel } from "./source";

type Source = Pick<ReadingItem, "id" | "title" | "url">;
const encoder = new TextEncoder();
// 分篇预算只计正文。给来源、翻页链接和用户后续编辑留出空间。
const BODY_BYTES = 512 * 1024;
const BODY_BLOCKS = 1000;
const size = (block: JSONContent) => encoder.encode(JSON.stringify(block)).length + 1;

export function planFullText(source: string, paragraphs: string[], highlights: ReadingNoteHighlight[]) {
  const parts: JSONContent[][] = [];
  let bytes = 0;
  function fits(count: number, length: number) {
    const part = parts.at(-1);
    return part && bytes + length <= BODY_BYTES && part.length + count <= BODY_BLOCKS;
  }
  function append(group: JSONContent[], length: number) {
    if (length > BODY_BYTES) throw new Error("单条高亮或批注过长，请取消附带高亮后导入。");
    if (!fits(group.length, length)) {
      parts.push([]);
      bytes = 0;
    }
    parts.at(-1)!.push(...group);
    bytes += length;
  }
  function paragraph(text: string) {
    const block = { type: "paragraph", content: [{ type: "text", text }] };
    const length = size(block);
    if (length <= BODY_BYTES) return append([block], length);
    // 极长单段按字符边界继续拆分，避免截断代理对或丢掉后半段。
    let mid = Math.floor(text.length / 2);
    if (/[\uDC00-\uDFFF]/.test(text[mid])) mid++;
    paragraph(text.slice(0, mid));
    paragraph(text.slice(mid));
  }
  if (!paragraphs.length) return parts;
  paragraphs.forEach(paragraph);
  if (highlights.length) {
    // 一条高亮和它的批注始终同篇。换篇时也要带上标题，不能把标题留在上篇末尾。
    const heading = { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "阅读高亮" }] };
    [...highlights].reverse().forEach((entry, index) => {
      const group = readingExcerptBlocks(source, [entry]);
      const length = group.reduce((sum, block) => sum + size(block), 0);
      if (!index || !fits(group.length, length)) append([heading, ...group], size(heading) + length);
      else append(group, length);
    });
  }
  return parts;
}

function link(text: string, href: string): JSONContent {
  return { type: "text", text, marks: [{ type: "link", attrs: { href, target: href.startsWith("/") ? "_self" : "_blank" } }] };
}

export function fullTextRows(source: Source, parts: JSONContent[][], user: string) {
  const ids = parts.map(() => crypto.randomUUID());
  const title = source.title?.trim() || readingSourceLabel(source.url) || "无标题文章";
  return parts.map((blocks, i) => {
    const links = [link("回到阅读库", "/library/" + source.id)];
    if (/^https?:\/\//i.test(source.url)) links.push(link("打开原文", source.url));
    if (i > 0) links.push(link("上一篇", "/notes/" + ids[i - 1]));
    if (i + 1 < ids.length) links.push(link("下一篇", "/notes/" + ids[i + 1]));
    const header = { type: "paragraph", content: links.flatMap((node, index) =>
      index ? [{ type: "text", text: "  ·  " }, node] : [node]) };
    return {
      id: ids[i], user_id: user, reading_item_id: source.id,
      title: "全文 · " + title + (parts.length > 1 ? " · " + (i + 1) + "/" + parts.length : ""),
      content: { type: "doc", content: [header, ...blocks] },
    };
  });
}

type Batch = ReturnType<typeof fullTextRows>;

/** 一次 INSERT 写入所有分篇。响应丢失时按本次预分配的 ID 核对，重试沿用同一组主键。 */
export async function saveFullText(client: SupabaseClient, rows: Batch) {
  if (!rows.length) return false;
  const matches = (data: { id: string }[] | null, expected: Batch) => {
    const saved = new Set(data?.map((row) => row.id));
    return saved.size === expected.length && expected.every((row) => saved.has(row.id));
  };
  try {
    const { data, error } = await client.from("notes").insert(rows).select("id");
    if (!error && matches(data, rows)) return true;
  } catch {
    // 请求可能已经提交。只读核对，不覆盖同名笔记，也不补写部分分篇。
  }
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const { data, error } = await client.from("notes").select("id")
      .eq("user_id", rows[0].user_id).eq("reading_item_id", rows[0].reading_item_id)
      .is("deleted_at", null).in("id", batch.map((row) => row.id));
    if (error || !matches(data, batch)) return false;
  }
  return true;
}
