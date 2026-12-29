// 实时协作 WebSocket 服务（P5-03，ADR 0003；067 生产化卡补齐持久化）
//
// 职责：Yjs 文档的鉴权中继 + CRDT blob 存储——每个房间 = 一篇笔记
// （documentName = "note:<uuid>"）。
//   1. 鉴权：token 必须是 Supabase Auth 的 access token，用 anon key 调
//      auth.getUser(token) 验真（不信任客户端自报的 uid）
//   2. 授权：以该用户自己的 JWT 调 PostgREST 的 resource_role('note', id)——
//      063 的唯一判定链，服务端不自建第二套权限逻辑
//   3. viewer 连接置 readOnly（服务端丢弃其更新），owner/editor 可写
//   4. 持久化（067）：
//      - onLoadDocument：经 get_note_ydoc 回放 blob（新鲜度规则由 RPC 内判——
//        notes.updated_at 更新时返回 null，走播种路径，防止旧 CRDT 遮蔽
//        非协作写入的内容）
//      - onStoreDocument：Hocuspocus 内置防抖后经 save_note_ydoc 落库
//        encodeStateAsUpdate 全量快照（base64）。以最后写者的 JWT 调用，
//        失败只记日志不炸房间（可读内容仍由客户端 v2 节流快照兜底）
//   5. 播种租约（seed-lease.ts）：房间为空时只允许一个客户端播种，
//      根除「两客户端并发进入空房间各自播种出重复段落」的竞态
//   6. 存量连接周期重验（A05-3，reauth.ts）：每 REAUTH_INTERVAL_MS 对已建立
//      连接 requestToken → onTokenSync 重跑同一判定链——撤权/降级/链接关闭
//      在窗口内生效（close 或 readOnly 每消息检查），并就地刷新 context.token
//      （长会话 JWT 1h 过期不再让 blob 持久化静默失败）
//   7. 匿名握手限流（A06，anon-auth-limiter.ts）：两级键 30/min + 120/min，
//      默认进程内；RATE_LIMIT_BACKEND=postgres 时多实例共享计数（076 RPC）
//
// 客户端快照与 blob 的分工：notes.content（可读事实源）由客户端经
// save_note_with_tasks_v2(expected_revision = null) 节流落库；本进程只维护
// CRDT blob（回放缓存）。blob 可随时从 content 重建，不进备份。
import { Server } from "@hocuspocus/server";
import { createClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { SeedLease } from "./seed-lease";
import { decideReauth, parseReauthIntervalMs, type ReauthIdentity } from "./reauth";
import {
  AnonAuthLimiter,
  parseBackend,
  type SharedConsume,
} from "./anon-auth-limiter";

const PORT = Number(process.env.PORT ?? 1420);
const HOST = process.env.COLLAB_HOST || "0.0.0.0";
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
// 重验间隔（A05-3）：默认 5 分钟；COLLAB_REAUTH_INTERVAL_MS 可覆盖（E2E 用秒级）
const REAUTH_INTERVAL_MS = parseReauthIntervalMs(process.env.COLLAB_REAUTH_INTERVAL_MS);

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("[collab] 缺少 SUPABASE_URL / SUPABASE_ANON_KEY 环境变量");
  process.exit(1);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseDocumentName(name: string): { noteId: string } | null {
  const prefix = "note:";
  if (!name.startsWith(prefix)) return null;
  const id = name.slice(prefix.length);
  return UUID_RE.test(id) ? { noteId: id } : null;
}

interface CollabContext {
  userId: string;
  role: "owner" | "editor" | "viewer";
  /** 发起连接时的凭证：登录用户为 access token；匿名连接为 share 令牌（无 share: 前缀） */
  token: string;
  /** 匿名公开链接连接（Track B 072）：token 为分享令牌，读写走 *_by_token RPC */
  anonymous?: boolean;
  /**
   * 082 名额闸门：匿名连接的会话凭证。分享设了 session_limit 时，*_by_token RPC
   * 必须带上它，否则被按「无会话证据」拒掉；不设限的链接恒为 null。
   */
  shareSessionId?: string | null;
}

/**
 * 解析匿名握手令牌（072 / 082）：`share:<分享令牌>[:<会话凭证>]`。
 *
 * 分享令牌是 url-safe base64（`[A-Za-z0-9_-]`，**不含 ':'**），因此按**第一个** ':'
 * 切分是安全的——不会被令牌内容里的冒号打乱。返回 null = 形状非法（空令牌）。
 */
function parseShareToken(token: string): { shareToken: string; sessionId: string | null } | null {
  const raw = token.slice("share:".length);
  if (!raw) return null;
  const sep = raw.indexOf(":");
  if (sep === -1) return { shareToken: raw, sessionId: null };
  const shareToken = raw.slice(0, sep);
  if (!shareToken) return null;
  return { shareToken, sessionId: raw.slice(sep + 1) || null };
}

// anon key 仅用于 auth.getUser(token) 验签与携带用户 JWT 调 PostgREST，
// 不持有任何 service 权限
const authClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function asUserClient(token: string) {
  return createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

// 每房间一份播种租约 + 最后写者凭证（onStoreDocument 的 lastContext 即最后
// 写者，token 在此仅作 context 缺失时的兜底）
const rooms = new Map<
  string,
  {
    lease: SeedLease;
    lastWriterToken: string | null;
    lastWriterAnonymous: boolean;
    /** 082：最后写者的会话凭证，与 lastWriterToken 成对使用 */
    lastWriterShareSessionId: string | null;
  }
>();

function roomState(documentName: string) {
  let state = rooms.get(documentName);
  if (!state) {
    state = {
      lease: new SeedLease(),
      lastWriterToken: null,
      lastWriterAnonymous: false,
      lastWriterShareSessionId: null,
    };
    rooms.set(documentName, state);
  }
  return state;
}

// 匿名鉴权限流（§6 非协商项；A06 双 backend 见 anon-auth-limiter.ts 文件头）：
// 两级键 token+IP 30/min、单 token 总量 120/min 语义不变；多实例部署时
// RATE_LIMIT_BACKEND=postgres 切共享计数（076 RPC）。XFF 需由边缘代理覆写，
// 否则按「无 IP」退化为单 token 总量档。
const sharedConsume: SharedConsume | undefined =
  parseBackend(process.env.RATE_LIMIT_BACKEND) === "postgres"
    ? async (key, limit, windowMs) => {
        const { data, error } = await authClient.rpc("consume_rate_limit", {
          p_key: key,
          p_limit: limit,
          p_window_ms: windowMs,
        });
        if (error) throw new Error(error.message);
        if (typeof data !== "boolean") {
          throw new Error(`unexpected consume_rate_limit result: ${typeof data}`);
        }
        return data;
      }
    : undefined;
const anonAuthLimiter = new AnonAuthLimiter({
  backend: parseBackend(process.env.RATE_LIMIT_BACKEND),
  sharedConsume,
});

/**
 * 共享判定链（A05-3）：token → 身份结论。onAuthenticate（握手）与 onTokenSync
 * （存量连接周期重验）走同一条链——resolve_share_access / getUser+resource_role，
 * 不新增第二套权限逻辑。null = 无权/验不过（不区分「不存在」与「无权限」，对齐 065）。
 */
async function validateAccess(
  documentName: string,
  token: string
): Promise<ReauthIdentity | null> {
  const parsed = parseDocumentName(documentName);
  if (!parsed) return null;

  if (token.startsWith("share:")) {
    const parsedShare = parseShareToken(token);
    if (!parsedShare) return null;
    const { data: role, error: roleError } = await authClient.rpc("resolve_share_access", {
      p_token: parsedShare.shareToken,
      p_resource_id: parsed.noteId,
      // 082：设了名额的链接，无有效会话会被判 null（fail-closed，不区分「没名额」与「无权」）
      p_session_id: parsedShare.sessionId,
    });
    if (roleError) {
      console.log("[validate] share role rpc failed:", roleError.message);
      return null;
    }
    if (role !== "editor" && role !== "viewer") return null;
    return { userId: "anon", role, anonymous: true };
  }

  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) {
    console.log("[validate] getUser failed:", userError?.message ?? "no user");
    return null;
  }
  const { data: role, error: roleError } = await asUserClient(token).rpc("resource_role", {
    p_resource_type: "note",
    p_resource_id: parsed.noteId,
  });
  if (roleError) {
    console.log("[validate] role rpc failed:", roleError.message);
    return null;
  }
  if (role !== "owner" && role !== "editor" && role !== "viewer") return null;
  return { userId: userData.user.id, role, anonymous: false };
}

// 周期重验定时器（A05-3）：per 连接，key 为该连接的 context 对象
//（onDisconnect 载荷没有 connection，context 是唯一稳定的每连接键）
const reauthTimers = new Map<unknown, ReturnType<typeof setInterval>>();

const server = new Server<CollabContext>({
  port: PORT,
  address: HOST,

  async onAuthenticate({ token, documentName, connectionConfig, requestHeaders }) {
    console.log("[auth] begin", documentName, "tokenLen", token?.length);
    const parsed = parseDocumentName(documentName);
    if (!parsed) { console.log("[auth] bad name"); throw new Error("bad document name"); }

    // 匿名分支（Track B 072）：token 以 "share:" 前缀携带公开分享令牌。
    // 握手限流只在建立时执行（服务端主动发起的重验不是攻击面）。
    // 限流键用**裸分享令牌**（不含会话凭证）：同一个链接不管换多少个设备/会话，
    // 都该合计算在同一条 token 总量档里——用带 session 的整串会把总量档拆散
    const handshakeShare = token.startsWith("share:") ? parseShareToken(token) : null;
    if (token.startsWith("share:")) {
      const ip = requestHeaders?.get?.("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
      if (!handshakeShare || !(await anonAuthLimiter.allowed(handshakeShare.shareToken, ip))) {
        console.log("[auth] anonymous rate limited or empty token");
        throw new Error("unauthorized");
      }
    }

    const identity = await validateAccess(documentName, token);
    if (!identity) throw new Error("forbidden");
    console.log("[auth] ok", identity.anonymous ? "anonymous" : identity.userId, "role:", identity.role);

    // 3. viewer 只读：服务端丢弃该连接的更新（客户端编辑器本身也是不可编辑态）
    connectionConfig.isAuthenticated = true;
    connectionConfig.readOnly = identity.role === "viewer";
    console.log("[auth] done, readOnly =", identity.role === "viewer");

    // token 落 context 时匿名剥前缀（onStoreDocument 的 *_by_token RPC 要裸令牌），
    // 会话凭证另存一列（082）——两者分别下传给 RPC 的 p_token / p_session_id
    return {
      userId: identity.userId,
      role: identity.role,
      anonymous: identity.anonymous,
      token: identity.anonymous ? (handshakeShare?.shareToken ?? "") : token,
      shareSessionId: identity.anonymous ? (handshakeShare?.sessionId ?? null) : null,
    };
  },

  // 回放 blob（067 / 072）。null = 无 blob / 过期 / 无权——都走客户端播种路径
  async onLoadDocument({ document, documentName, context }) {
    const parsed = parseDocumentName(documentName);
    if (!parsed || !context?.token) return;

    const { data: b64, error } = context.anonymous
      ? await authClient.rpc("get_note_ydoc_by_token", {
          p_token: context.token,
          p_note_id: parsed.noteId,
          // 082：设了名额的链接，回放同样要过会话闸门
          p_session_id: context.shareSessionId ?? null,
        })
      : await asUserClient(context.token).rpc("get_note_ydoc", { p_note_id: parsed.noteId });
    if (error) {
      console.log("[ydoc] load failed:", error.message);
      return; // 播种路径兜底，不阻断房间
    }
    if (b64) {
      Y.applyUpdate(document, new Uint8Array(Buffer.from(b64, "base64")));
      console.log("[ydoc] replayed", documentName, "bytes", b64.length);
    }
    if (!document.isEmpty("default")) {
      roomState(documentName).lease.markSeeded();
    }
  },

  async onChange({ documentName, context }) {
    const state = roomState(documentName);
    // 任何内容更新都终结播种阶段（含回放后的首次编辑）
    state.lease.markSeeded();
    if (context?.role !== "viewer") {
      state.lastWriterToken = context?.token ?? null;
      state.lastWriterAnonymous = !!context?.anonymous;
      state.lastWriterShareSessionId = context?.shareSessionId ?? null;
    }
  },

  // Hocuspocus 内置防抖（默认 2s / 上限 10s）后调用；lastContext = 最后写者。
  // 匿名写者经 save_note_ydoc_by_token（072），登录写者经 save_note_ydoc（067）。
  async onStoreDocument({ document, documentName, lastContext }) {
    const parsed = parseDocumentName(documentName);
    if (!parsed) return;

    const state = roomState(documentName);
    const lastIsWriter =
      lastContext?.role && lastContext.role !== "viewer"
        ? lastContext
        : null;
    const writerToken = lastIsWriter?.token ?? state.lastWriterToken;
    const writerAnonymous = lastIsWriter ? !!lastIsWriter.anonymous : state.lastWriterAnonymous;
    // 082：会话凭证必须与 token 成对取——错配会被 RPC 按无会话证据拒掉（fail-closed）
    const writerShareSessionId = lastIsWriter
      ? (lastIsWriter.shareSessionId ?? null)
      : state.lastWriterShareSessionId;
    if (!writerToken) {
      console.log("[ydoc] no writer token, skip persist", documentName);
      return;
    }

    const b64 = Buffer.from(Y.encodeStateAsUpdate(document)).toString("base64");
    const { error } = writerAnonymous
      ? await authClient.rpc("save_note_ydoc_by_token", {
          p_token: writerToken,
          p_note_id: parsed.noteId,
          p_ydoc_b64: b64,
          p_session_id: writerShareSessionId ?? null,
        })
      : await asUserClient(writerToken).rpc("save_note_ydoc", {
          p_note_id: parsed.noteId,
          p_ydoc_b64: b64,
        });
    if (error) {
      // 常见于权限被撤（属主改回只读/关闭）或会话 JWT 过期：fail-closed，
      // 可读内容仍有客户端快照兜底
      console.log("[ydoc] persist failed:", error.message);
      return;
    }
    console.log("[ydoc] persisted", documentName, "bytes", b64.length);
  },

  // 播种租约仲裁：协议见 seed-lease.ts 文件头
  async onStateless({ connection, documentName, payload }) {
    let msg: { t?: string };
    try {
      msg = JSON.parse(payload);
    } catch {
      return;
    }
    if (msg?.t !== "seed-req") return;

    // 只读连接不能把快照写进 Y.Doc，更不能占住首位编辑者的 8 秒播种租约。
    const decision = connection.readOnly ? "deny" : roomState(documentName).lease.request();
    console.log("[seed]", documentName, decision);
    connection.sendStateless(JSON.stringify({ t: `seed-${decision}` }));
  },

  // 存量连接周期重验（A05-3）：客户端回 Auth(Token)（token 函数现取——登录用户
  // 是刷新后的 JWT）。决策纯函数见 reauth.ts；抛错 = 上游关闭该连接。
  async onTokenSync({ context, token, connection, documentName }) {
    if (!context) return;
    const identity = await validateAccess(documentName, token ?? "");
    const decision = decideReauth(
      { userId: context.userId, role: context.role, anonymous: !!context.anonymous },
      identity
    );
    if (decision.action === "close") {
      console.log("[reauth] close", documentName, context.anonymous ? "anonymous" : context.userId);
      throw new Error("unauthorized");
    }
    // 就地更新（不返回新对象）：connection.context 与 hookPayload.context 同引用，
    // 返回新对象会让 hookPayload.context 换引用而 connection.context 留旧值——
    // onChange/onStoreDocument 的最后写者凭证就断了
    const prevRole = context.role;
    context.userId = decision.identity.userId;
    context.role = decision.identity.role;
    context.anonymous = decision.identity.anonymous;
    // 082：匿名令牌是 "share:<分享令牌>[:<会话凭证>]"，必须用 parseShareToken 切分——
    // 旧的 replace(/^share:/, "") 只剥前缀，会把 ":<会话>" 留在 token 里，
    // 既污染 *_by_token 的 p_token，也会丢掉会话凭证
    const freshShare =
      decision.identity.anonymous && token?.startsWith("share:") ? parseShareToken(token) : null;
    context.token = decision.identity.anonymous ? (freshShare?.shareToken ?? "") : token ?? "";
    context.shareSessionId = decision.identity.anonymous ? (freshShare?.sessionId ?? null) : null;
    connection.readOnly = decision.readOnly;
    if (prevRole !== decision.identity.role) {
      connection.sendStateless(JSON.stringify({ t: "access", readOnly: connection.readOnly }));
      console.log("[reauth] role change", documentName, `${prevRole} -> ${decision.identity.role}`);
    }
  },

  // 连接建立后启动周期重验；断开即回收定时器（撤权生效窗口 ≤ REAUTH_INTERVAL）
  async connected({ connection, documentName, context }) {
    if (!context) return;
    const timer = setInterval(() => {
      try {
        connection.requestToken();
      } catch {
        // 连接可能已关闭（onDisconnect 清理有竞态窗口），忽略
      }
    }, REAUTH_INTERVAL_MS);
    reauthTimers.set(context, timer);
    console.log("[reauth] scheduled", documentName, `every ${REAUTH_INTERVAL_MS}ms`);
  },

  async onDisconnect({ context }) {
    const timer = reauthTimers.get(context);
    if (timer) {
      clearInterval(timer);
      reauthTimers.delete(context);
    }
  },

  // 房间卸载即回收租约；重开时 blob/播种状态重新协商，无跨会话状态
  async afterUnloadDocument({ documentName }) {
    rooms.delete(documentName);
  },
});

server.listen().then(() => {
  process.send?.("collab:ready");
  console.log(`[collab] listening on ws://${HOST}:${PORT}`);
});
