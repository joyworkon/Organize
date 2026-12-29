/**
 * 资料来源快照（阶段 E）：画布「资料」面板 / 「更新快照」共用的来源读取。
 *
 * 语义（任务书 §十）：插入画布的是独立可编辑快照；来源读取只服务于
 * 「更新快照」（重建副本）与「打开来源」，画布内容永不回写来源。
 * 读取走 supabase 客户端（mock 下同一接口走内存 mockDb，RLS 语义一致）：
 * 查不到 = 已删除或无权限，调用方必须保留旧快照并提示。
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LibraryItem } from "@organize/shared";
import type { CanvasSourceRef } from "@/lib/canvas/model";
import { MATERIAL_CARD_EXCERPT_MAX } from "@/lib/canvas/model";

/** 从资料库条目（LibraryItem）构建来源引用（快照时间 = 插入时刻）。 */
export type SourceItem = Pick<LibraryItem, "source_type" | "id" | "title" | "excerpt" | "url">;

export function sourceRefFromLibraryItem(item: SourceItem): CanvasSourceRef {
  return {
    kind: item.source_type === "memo" ? "memo" : "reading",
    id: item.id,
    title: clipSnapshot(item.title || firstLine(item.excerpt ?? "") || "未命名资料", 200),
    excerpt: excerptSnapshot(item.excerpt ?? ""),
    // URL 不能截断，过长时仍保留完整的站内来源 ID。
    ...(item.url && item.url.length > 2000 ? {} : { url: item.url ?? "" }),
    updatedAt: new Date().toISOString(),
  };
}

/** 取文本首行（去掉首尾空白；memo 无标题时用正文首行当标题）。 */
export function firstLine(text: string): string {
  return text.split("\n", 1)[0]?.trim() ?? "";
}

/** 省略号包含在协议上限中，避免切开 UTF-16 代理对。 */
export function clipSnapshot(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

export function excerptSnapshot(text: string): string {
  return clipSnapshot(text.trim(), MATERIAL_CARD_EXCERPT_MAX);
}

export interface SourceSnapshot {
  title: string;
  /** 快照正文（卡片 text / 摘录 text）。 */
  text: string;
  /** 来源正文 HTML 中第一张图的地址（无则 null）。 */
  imageSrc: string | null;
  /** 图片 alt/名称（写入图片块 alt）。 */
  imageAlt: string | null;
  sourceRef: CanvasSourceRef;
}

/** 从正文 HTML 取第一张图的 src（不解析脚本；属性正则只匹配 src/alt）。 */
export function firstImageSrcFromHtml(html: string): { src: string; alt: string } | null {
  const img = /<img\b[^>]*>/i.exec(html);
  if (!img) return null;
  const tag = img[0];
  const src = /\ssrc\s*=\s*"([^"]+)"/i.exec(tag) ?? /\ssrc\s*=\s*'([^']+)'/i.exec(tag);
  if (!src || !src[1]) return null;
  const alt = /\salt\s*=\s*"([^"]*)"/i.exec(tag) ?? /\salt\s*=\s*'([^']*)'/i.exec(tag);
  return { src: src[1].replace(/&amp;|&#38;|&#x26;/gi, "&"), alt: stripHtml(alt?.[1] ?? "") };
}

/** 读取 reading 条目当前内容并构建快照；查不到（删除/无权限）返回 null。 */
export async function fetchReadingSnapshot(
  supabase: SupabaseClient,
  id: string,
): Promise<SourceSnapshot | null> {
  const { data } = await supabase
    .from("reading_items")
    .select("id, title, excerpt, content, url, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as {
    id: string;
    title: string | null;
    excerpt: string | null;
    content: string | null;
    url: string | null;
    updated_at: string | null;
  };
  const img = row.content ? firstImageSrcFromHtml(row.content) : null;
  const plain = row.excerpt?.trim() || stripHtml(row.content || "");
  const sourceRef = sourceRefFromLibraryItem({ ...row, source_type: "reading", excerpt: plain });
  return {
    title: sourceRef.title,
    text: sourceRef.excerpt ?? "",
    imageSrc: img?.src ?? null,
    imageAlt: img?.alt || sourceRef.title,
    sourceRef,
  };
}

/** 读取 memo 当前内容并构建快照；查不到返回 null。 */
export async function fetchMemoSnapshot(
  supabase: SupabaseClient,
  id: string,
): Promise<SourceSnapshot | null> {
  const { data } = await supabase
    .from("memos")
    .select("id, content, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as { id: string; content: string; updated_at: string | null };
  const sourceRef = sourceRefFromLibraryItem({
    id: row.id, source_type: "memo", title: firstLine(row.content) || "未命名速记", excerpt: row.content, url: null,
  });
  return {
    title: sourceRef.title,
    text: sourceRef.excerpt ?? "",
    imageSrc: null,
    imageAlt: null,
    sourceRef,
  };
}

/** 按来源引用读取快照（分发 reading/memo）。 */
export async function fetchSourceSnapshot(
  supabase: SupabaseClient,
  ref: CanvasSourceRef,
): Promise<SourceSnapshot | null> {
  return ref.kind === "memo"
    ? fetchMemoSnapshot(supabase, ref.id)
    : fetchReadingSnapshot(supabase, ref.id);
}

/** 极简 HTML→纯文本（快照用：去标签、块级换行、解实体；不信任外部内容）。 */
export function stripHtml(html: string): string {
  return html
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 按来源图片地址取 Blob（插入画布时复制为画布自有资产，
 * 源文件删除不误删画布图片——资产生命周期解耦，任务书 §十）。
 * 支持 http(s)（公网直取）与站内 /storage 路径（带凭据同域请求）。
 */
export async function fetchImageBlob(src: string): Promise<Blob> {
  const res = await fetch(src, { credentials: "same-origin", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(`图片读取失败（HTTP ${res.status}）`);
  const blob = await res.blob();
  if (!blob.type.startsWith("image/")) throw new Error("来源地址不是图片");
  return blob;
}
