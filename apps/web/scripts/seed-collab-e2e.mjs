// P5-03 协作端到端验证种子脚本（本地真实后端专用）
//
// 用法：node scripts/seed-collab-e2e.mjs
// 前置：supabase start（本地后端运行中）
// 产出：.tmp-e2e/collab-seed.json（noteId + 两个测试账号），供 e2e/collab.spec.ts 读取
//
// 做四件事：
//   1. 从 `supabase status` 取 anon / service_role key
//   2. Admin API 建 A/B 两个账号（幂等，重复运行返回同一账号）
//   3. PostgREST（service_role 直写）建笔记 / 空间 / 成员 / editor 授权（固定 uuid，幂等）
//   4. 写 seed JSON
import { createClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const status = JSON.parse(execSync("supabase status -o json", { encoding: "utf8" }));
const url = status.API_URL;
const serviceKey = status.SERVICE_ROLE_KEY;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

const PASSWORD = "collab-e2e-password";
const USERS = [
  { email: "collab-a@test.local", name: "协作甲" },
  { email: "collab-b@test.local", name: "协作乙" },
];

async function ensureUser({ email, name }) {
  // 先查（幂等）：admin list 过滤
  const list = await admin.auth.admin.listUsers();
  const existing = list.data?.users?.find((u) => u.email === email);
  if (existing) return existing.id;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  return data.user.id;
}

const [userA, userB] = await Promise.all(USERS.map(ensureUser));

// 固定 uuid：笔记 N 属于 A；W 为 A 的团队空间，B 是 member，笔记对 W 授权 editor
const NOTE_ID = "ee000000-0000-4000-8000-000000000001";
const WORKSPACE_ID = "ee000000-0000-4000-8000-000000000002";
// 撤权 E2E（collab-revocation.spec）专用笔记：该套件会往正文写入
// 「降级前可达/降级后不可达」标记并留在房间 blob 里，若与并发编辑共用一篇，
// 排在其后跑的 collab.spec 就会在被污染的文档上做段落数判断与坐标输入
// （PR #313 调查：CI collab.spec:70 两次丢字均伴随污染段落）。隔离后互不影响
const REVOCATION_NOTE_ID = "ee000000-0000-4000-8000-000000000003";

const LIST_NOTE_ID = "ee000000-0000-4000-8000-000000000004";

const db = createClient(url, serviceKey, {
  auth: { persistSession: false },
  db: { schema: "public" },
  global: { headers: { Authorization: `Bearer ${serviceKey}` } },
});

const { error: wsErr } = await db
  .from("workspaces")
  .upsert({ id: WORKSPACE_ID, name: "协作E2E空间", kind: "team", owner_id: userA });
if (wsErr) throw new Error(`workspace: ${wsErr.message}`);

const { error: memErr } = await db.from("workspace_members").upsert(
  [
    { workspace_id: WORKSPACE_ID, user_id: userA, role: "owner" },
    { workspace_id: WORKSPACE_ID, user_id: userB, role: "member" },
  ],
  { onConflict: "workspace_id,user_id" }
);
if (memErr) throw new Error(`members: ${memErr.message}`);

const { error: noteErr } = await db.from("notes").upsert(
  {
    id: NOTE_ID,
    user_id: userA,
    title: "协作端到端验证笔记",
    content: {
      type: "doc",
      content: [{ type: "paragraph" }, { type: "paragraph" }],
    },
    content_revision: 0,
  },
  { onConflict: "id" }
);
if (noteErr) throw new Error(`note: ${noteErr.message}`);

// 重跑清理：删固定 UUID 笔记的协作 ydoc 残留（067）。上轮运行落下的 blob 比
// 本次种子的 notes.updated_at 新时会先回放旧内容而非重新播种，破坏
// 「每次重跑同一起点」（A04：真实后端 E2E 必须可重复运行）
for (const noteId of [NOTE_ID, REVOCATION_NOTE_ID, LIST_NOTE_ID]) {
  const { error: ydocErr } = await db.from("note_ydocs").delete().eq("note_id", noteId);
  if (ydocErr) throw new Error(`note_ydocs cleanup ${noteId}: ${ydocErr.message}`);
}

const { error: revocationNoteErr } = await db.from("notes").upsert(
  {
    id: REVOCATION_NOTE_ID,
    user_id: userA,
    title: "撤权端到端验证笔记",
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "原始快照" }] }, { type: "paragraph" }],
    },
    content_revision: 0,
  },
  { onConflict: "id" }
);
if (revocationNoteErr) throw new Error(`revocation note: ${revocationNoteErr.message}`);

// 已有块 ID 的清单，含不随输入变化的内链。打开它不应触发任何正文迁移。
const paragraph = (id, text, marks = []) => ({
  type: "paragraph", attrs: { id }, content: [{ type: "text", text, marks }],
});
const { error: listErr } = await db.from("notes").upsert({
  id: LIST_NOTE_ID,
  user_id: userA,
  title: "协作请求量验证",
  content_revision: 0,
  content: { type: "doc", content: [
    paragraph("start", "输入区"),
    paragraph("link", "关联笔记", [{ type: "link", attrs: { href: `/notes/${NOTE_ID}` } }]),
    { type: "bulletList", content: Array.from({ length: 256 }, (_, i) => ({
      type: "listItem", attrs: { id: `item-${i}` }, content: [paragraph(`p-${i}`, `清单第 ${i + 1} 项`)],
    })) },
  ] },
});
if (listErr) throw new Error(`list note: ${listErr.message}`);

const { error: aclErr } = await db.from("resource_acl").upsert(
  [NOTE_ID, REVOCATION_NOTE_ID, LIST_NOTE_ID].map((resource_id) => ({
    workspace_id: WORKSPACE_ID,
    resource_type: "note",
    resource_id,
    access_role: "editor",
    created_by: userA,
  })),
  { onConflict: "workspace_id,resource_type,resource_id" }
);
if (aclErr) throw new Error(`acl: ${aclErr.message}`);

mkdirSync(".tmp-e2e", { recursive: true });
writeFileSync(
  ".tmp-e2e/collab-seed.json",
  JSON.stringify(
    {
      noteId: NOTE_ID,
      revocationNoteId: REVOCATION_NOTE_ID,
      listNoteId: LIST_NOTE_ID,
      userA: { email: USERS[0].email, password: PASSWORD },
      userB: { email: USERS[1].email, password: PASSWORD },
      // A05-4：撤权 E2E 直删 workspace_members 需要 userB 的 auth uid。
      // 不能用 admin API 的 ?email= 过滤现查——该过滤在本地 GoTrue 实测
      // 不生效（返回整表首个用户，曾导致撤错人），种子即事实源
      userAId: userA,
      userBId: userB,
    },
    null,
    2
  )
);
console.log("seeded:", { noteId: NOTE_ID, userA, userB });
