import { NextRequest, NextResponse } from "next/server";
import { scrapeUrl } from "@/lib/scraper";
import { createClient } from "@/lib/supabase/server";
import { extractFirstUrl } from "@/lib/inbox/batch-import";

// 内存缓存：避免重复抓取同一 URL（ISR 风格缓存）
const scrapeCache = new Map<string, { data: unknown; timestamp: number }>();
const MAX_CACHE_ENTRIES = 120;
const MAX_CACHE_ITEM = 256 * 1024;
const CACHE_TTL = 60 * 60 * 1000; // 1 小时缓存

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "未授权", code: "UNAUTHORIZED" }, { status: 401 });
    }

    const { url: rawUrl, force } = (await request.json().catch(() => null)) ?? {};
    const url = typeof rawUrl === "string" ? extractFirstUrl(rawUrl) : null;

    if (!url || url.length > 8192) {
      return NextResponse.json({ error: "无效的 URL" }, { status: 400 });
    }

    const key = JSON.stringify([user.id, url]);
    // 检查缓存（除非强制刷新）
    if (!force) {
      const cached = scrapeCache.get(key);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return NextResponse.json(cached.data, {
          headers: { "Cache-Control": "private, no-store", "X-Cache": "HIT" },
        });
      }
    }

    const { data, error } = await scrapeUrl(url);

    if (error) {
      const statusMap: Record<string, number> = {
        INVALID_URL: 400,
        URL_BLOCKED: 403,
        DNS_FAILED: 422,
        TIMEOUT: 408,
        HTTP_ERROR: 422,
        FETCH_FAILED: 422,
        PARSE_FAILED: 422,
        TOO_MANY_REDIRECTS: 422,
        TOO_LARGE: 413,
        NON_HTML: 415,
      };
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: statusMap[error.code] || 500 }
      );
    }

    // 不跨账号重用结果，限制进程内存。空正文、超大页面、部分预览不阻碍下次重试。
    scrapeCache.delete(key);
    if (data?.content && !data.previewOnly && Buffer.byteLength(JSON.stringify(data)) < MAX_CACHE_ITEM) {
      if (scrapeCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = scrapeCache.keys().next().value;
        if (oldest) scrapeCache.delete(oldest);
      }
      scrapeCache.set(key, { data, timestamp: Date.now() });
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store", "X-Cache": "MISS" },
    });
  } catch {
    return NextResponse.json({ error: "服务器内部错误" }, { status: 500 });
  }
}
