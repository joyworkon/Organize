import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { serverError } from "@/lib/api/error";
import { readMemoPage } from "@/lib/memos/read-page";

// 保留标签独立入口，按未删速记聚合，只回传计数。
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "未授权" }, { status: 401 });
  try {
    const { tags } = await readMemoPage(supabase, user.id, {
      q: "", tag: null, before: null, beforeId: null, limit: 0, includeTags: true,
    });
    return NextResponse.json(tags!.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)));
  } catch (error) {
    return serverError(error);
  }
}
