import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { serverError } from "@/lib/api/error";
import { parseMemoTags } from "@/lib/memos/tags";
import { memoResponse, parseMemoQuery, MEMO_UUID } from "@/lib/memos/query";
import { readMemoPage } from "@/lib/memos/read-page";

// 默认保持数组与 X-Total-Count。format=page 同时返回是否有下一页和首屏标签统计。
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "未授权" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const query = parseMemoQuery(params);
  if (!query) return NextResponse.json({ error: "速记游标无效" }, { status: 400 });
  try {
    const page = await readMemoPage(supabase, user.id, query);
    const { body, headers } = memoResponse(page, params.get("format"));
    return NextResponse.json(body, { headers });
  } catch (error) {
    return serverError(error);
  }
}

// POST /api/memos - 新建速记（body: { content, id? }，#标签 由服务端解析）。
// F02 幂等合同：客户端可携带显式 uuid id（离线队列回放用），主键冲突时
// 返回既有行（200）而非报错，同一内容不会被重复插入。
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "未授权" }, { status: 401 });

  const body = await request.json();
  if (body?.expected_user_id && body.expected_user_id !== user.id) {
    return NextResponse.json({ error: "登录账号已变化，草稿未提交" }, { status: 409 });
  }
  const content = String(body?.content || "").trim();
  if (!content || content.length > 5000) {
    return NextResponse.json({ error: "内容无效（1-5000 字）" }, { status: 400 });
  }
  const explicitId = typeof body?.id === "string" && body.id.trim() ? body.id.trim() : null;
  if (explicitId && !MEMO_UUID.test(explicitId)) {
    return NextResponse.json({ error: "id 无效" }, { status: 400 });
  }

  const insert = async (id: string | null) => {
    const payload: Record<string, unknown> = {
      user_id: user.id,
      content,
      tags: parseMemoTags(content),
    };
    if (id) payload.id = id;
    return supabase
      .from("memos")
      .insert(payload)
      .select()
      .single();
  };

  if (explicitId) {
    const { data, error } = await insert(explicitId);
    if (!error) return NextResponse.json(data, { status: 201 });
    // 主键冲突 = 该 id 已创建过（重放/重复提交）：返回既有行，语义为幂等成功
    if ((error as { code?: string }).code === "23505") {
      const { data: existing } = await supabase
        .from("memos")
        .select("*")
        .eq("id", explicitId)
        .single();
      if (existing) return NextResponse.json(existing);
    }
    return serverError(error);
  }

  const { data, error } = await insert(null);
  if (error) return serverError(error);
  return NextResponse.json(data, { status: 201 });
}
