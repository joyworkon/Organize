import { load } from "cheerio";
import { isPublicPreview, PUBLIC_PREVIEW_MARKER } from "@/lib/reading/source";
import { canCopyPicture, MAX_PICTURES_PER_COPY, supportedPicture } from "@/lib/reading/image-sources";
import { sanitizeContent } from "@/lib/sanitize/sanitize-html";
import { fetchPublicResource, type HttpRequester } from "./safe-fetch";
import type { AddressLookup } from "./url-safety";

const MAX_PER_IMAGE = 5 * 1024 * 1024;
const MAX_BATCH = 24 * 1024 * 1024;

function extension(bytes: Buffer, type: string) {
  if (type === "image/jpeg" && bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "jpg";
  if (type === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (type === "image/webp" && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (type === "image/gif" && /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))) return "gif";
  return null;
}

/** 只消费已保存文章中的 src。同一张图只复制一次，失败/超额保留原地址，可分批重试。 */
export async function copyArticlePictures(
  content: string,
  cover: string | null,
  upload: (bytes: Buffer, type: string, suffix: string) => Promise<string>,
  transport: { request?: HttpRequester; lookup?: AddressLookup } = {},
) {
  const marker = isPublicPreview(content) ? PUBLIC_PREVIEW_MARKER : "";
  const $ = load(content.slice(marker.length), null, false);
  const sources = new Set<string>();
  $("img[src]").each((_, element) => {
    const src = $(element).attr("src")!;
    if (canCopyPicture(src)) sources.add(src);
  });
  const batch = [...sources].slice(0, MAX_PICTURES_PER_COPY);
  const copies = new Map<string, string>();
  const deadline = Date.now() + 18_000;
  let budget = MAX_BATCH;
  async function worker() {
    while (budget > 0 && Date.now() < deadline) {
      const src = batch.shift();
      if (!src) return;
      try {
        const { bytes, contentType } = await fetchPublicResource(src, {
          ...transport, userAgent: "Cairn/1.0", timeout: Math.min(6500, deadline - Date.now()),
          maxBytes: Math.min(MAX_PER_IMAGE, budget),
        }, "image", supportedPicture);
        if (!bytes || bytes.length > budget) continue;
        const suffix = extension(bytes, contentType);
        if (!suffix) continue;
        budget -= bytes.length;
        copies.set(src, await upload(bytes, contentType, suffix));
      } catch { /* 单图失败不能影响其它图片或覆盖原图 */ }
    }
  }
  await Promise.all([worker(), worker(), worker()]);

  $("img[src]").each((_, element) => {
    const img = $(element);
    const url = copies.get(img.attr("src")!);
    if (!url) return;
    img.attr("src", url).removeAttr("srcset");
    img.closest("picture").find("source").remove();
  });
  return {
    saved: copies.size, remaining: sources.size - copies.size,
    content: copies.size ? marker + sanitizeContent($.html()) : content,
    cover_image: cover ? copies.get(cover) ?? cover : null,
  };
}
