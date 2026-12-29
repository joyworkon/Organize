import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { copyArticlePictures } from "@/lib/scraper/picture-copy";
import { checkRateLimit } from "@/lib/ai/rate-limit";
import { isInternalUrn } from "@/lib/reading/source";
import { saveReadingSource } from "@/lib/reading/save-source";

const failure = (error: string, status: number) => NextResponse.json({ error }, { status });
const conflict = () => failure("文章已更新，请刷新后再备份配图", 409);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ||
      request.headers.get("x-copy-pictures") !== "1") return failure("请从文章中发起备份", 400);
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return failure("请先登录", 401);
  if (!checkRateLimit("reading-pictures:" + user.id, { limit: 12, windowMs: 60_000 }).allowed) {
    return failure("备份次数较多，请稍后重试", 429);
  }

  const storage = client.storage.from("images");
  const paths: string[] = [];
  let keepCopies = false;
  const read = () => client.from("reading_items")
    .select("url, content, cover_image, updated_at")
    .eq("user_id", user.id).eq("id", id).is("deleted_at", null).maybeSingle();
  try {
    const { data: item, error } = await read();
    if (error) return failure("无法读取文章，请稍后重试", 500);
    if (!item?.content || isInternalUrn(item.url)) return failure("没有可备份的网页正文", 404);
    const result = await copyArticlePictures(item.content, item.cover_image, async (bytes, type, suffix) => {
      const path = user.id + "/reading/" + crypto.randomUUID() + "." + suffix;
      const { error } = await storage.upload(path, bytes, { contentType: type, upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      paths.push(path);
      return storage.getPublicUrl(path).data.publicUrl;
    });
    if (!result.saved) {
      return failure(result.remaining ? "配图暂时无法备份，已保留原图链接" : "没有需要备份的平台配图", 422);
    }
    const outcome = await saveReadingSource(client, {
      id, userId: user.id, original: item, patch: { content: result.content, cover_image: result.cover_image },
    });
    keepCopies = outcome === "saved" || outcome === "write-unconfirmed";
    if (outcome === "changed") return conflict();
    if (outcome !== "saved") return failure("配图备份未确认，请刷新文章后重试", 500);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return failure("配图备份未确认，请刷新文章后重试", 500);
  } finally {
    // 明确未提交才删本次临时文件；写回响应丢失时不能误删已被引用的副本。
    if (!keepCopies && paths.length) await storage.remove(paths).catch(() => undefined);
  }
}
