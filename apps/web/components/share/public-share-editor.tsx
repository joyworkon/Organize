"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "@/components/icons";
import { TipTapEditor, type TransactionSource } from "@/components/editor/tiptap-editor";
import { useNoteCollab } from "@/hooks/use-note-collab";

const SAVE_THROTTLE_MS = 3000;
const MAX_SAVE_RETRIES = 2;

interface PublicShareEditorProps {
  token: string;
  noteId: string;
  /** 服务端渲染时的原始内容快照：空房间播种用 */
  seedContent: Record<string, unknown> | null;
  /**
   * 082 名额闸门：本设备的会话凭证（服务端从 httpOnly cookie 取出后传入）。
   * 链接设了 session_limit 时，握手与快照保存都必须带上它，否则被 RPC 按
   * 「无会话证据」拒掉；没设限的链接传 null 即可（通道不校验会话）。
   */
  sessionId: string | null;
}

/**
 * 匿名可编辑公开链接（Track B 072，分叉 2-B）。
 *
 * - 实时：useNoteCollab 匿名分支（token = share:<token> 或 share:<token>:<session>），
 *   与登录用户共享同一房间；
 *   落库双通道 = collab-server 的 CRDT blob + 本组件经 /api/public-share/[token]/save
 *   的节流快照（save_public_note 属主 scope 写）。
 * - 快照乐观锁传 null（节流覆盖写，与协作在线时 v2 的口径一致）：房间里的 Y.Doc
 *   才是本会话的事实源，服务端 RPC 内仍有内容护栏。
 * - 边界：任务勾选禁用（disableTaskItemToggle）、不提供标题编辑、无子资源入口。
 * - 降级：mock 后端 / 未配置 NEXT_PUBLIC_COLLAB_WS_URL → 只读静态视图 + 顶部提示。
 * - 断权：属主改回只读/关闭后，下一次快照保存会收到 forbidden，编辑器即时转只读。
 */
const EMPTY_DOC = { type: "doc", content: [] } as Record<string, unknown>;

export default function PublicShareEditor({
  token,
  noteId,
  seedContent,
  sessionId,
}: PublicShareEditorProps) {
  const realBackend = process.env.NEXT_PUBLIC_MOCK_BACKEND !== "true";
  const wsConfigured = Boolean(process.env.NEXT_PUBLIC_COLLAB_WS_URL);
  const enabled = realBackend && wsConfigured;

  const collab = useNoteCollab({
    noteId,
    enabled,
    displayName: "访客",
    anonymousToken: token,
    // 082：设了名额的链接，握手必须带会话凭证（collab-server 透传给判权 RPC）
    anonymousSessionId: sessionId,
  });
  // collab.user 身份对象必须 memo：useEditor 以 collab?.user 为重建依赖，
  // 内联对象每帧换新会让编辑器无限重建（Maximum update depth 实测）
  const collabUser = useMemo(
    () => ({ name: "访客", color: collab.selfColor || "#6b7280" }),
    [collab.selfColor]
  );

  const liveProvider = collab.synced && (!collab.readOnly || collab.hasRoomContent) ? collab.provider : null;
  const binding = useMemo(() => liveProvider
    ? { provider: liveProvider, user: collabUser, seedContent: collab.readOnly ? null : seedContent }
    : null, [liveProvider, collabUser, seedContent, collab.readOnly]);

  const lastJsonRef = useRef<Record<string, unknown> | null>(null);
  const pendingRef = useRef(false);
  const savingRef = useRef(false);
  const writableRef = useRef(false);
  const syncedRef = useRef(false);
  // null 表示没有定时保存，0 是首轮。用轮次区分同步失败后的重试，避免 React
  // 合并同一批次中的 false → true，导致 effect 不再调度。
  const [saveAttempt, setSaveAttempt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [quotaBlocked, setQuotaBlocked] = useState(false);

  // 等实际同步/播种完成再收本地变更。用正文是否仍包含原文来判断会误拦正常改写。
  const editable = !!binding && (!seedContent || collab.hasRoomContent) && !collab.readOnly && !revoked;
  writableRef.current = editable && !quotaBlocked;
  syncedRef.current = collab.connectionSynced;

  const flushSave = useCallback(async (attempt: number) => {
    const json = lastJsonRef.current;
    if (!json || !pendingRef.current || !writableRef.current || !syncedRef.current || savingRef.current) return;
    pendingRef.current = false;
    setSaveAttempt(null);
    savingRef.current = true;
    setSaving(true);
    const retry = () => {
      // 新输入已有自己的保存计划。仅对传输失败和服务端暂时不可用做有限重试。
      if (pendingRef.current || !writableRef.current) return;
      pendingRef.current = true;
      if (attempt < MAX_SAVE_RETRIES) setSaveAttempt(attempt + 1);
    };
    try {
      const res = await fetch(`/api/public-share/${token}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: json, expected_revision: null }),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
      if (data.status === "forbidden") {
        // 权限已被实时收回（改回只读/关闭/过期）：立即停写并置只读
        writableRef.current = false;
        setRevoked(true);
        return;
      }
      if (data.status === "quota_exceeded") {
        // 083 每日写入额度用尽。**不能**置只读——权限并未被收回，谎称收回会让
        // 访客以为分享者关掉了链接。如实提示并停掉后续尝试即可（额度次日重置）
        writableRef.current = false;
        setQuotaBlocked(true);
        return;
      }
      if (!res.ok || data.status !== "ok") {
        if (res.status >= 500 || res.status === 408) retry();
        setNotice(data.error || "快照保存失败，内容仍在实时会话中");
      } else {
        setNotice(null);
      }
    } catch {
      retry();
      setNotice("快照保存失败，内容仍在实时会话中");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [token]);

  // 在途保存期间的输入保留在下一轮，不能在前一轮结束前清掉。
  useEffect(() => {
    if (saveAttempt === null || saving || !editable || quotaBlocked || !collab.connectionSynced) return;
    const delay = SAVE_THROTTLE_MS * Math.max(1, saveAttempt);
    const timer = setTimeout(() => void flushSave(saveAttempt), delay);
    return () => clearTimeout(timer);
  }, [saveAttempt, saving, editable, quotaBlocked, collab.connectionSynced, flushSave]);

  useEffect(() => {
    const onOnline = () => {
      if (!pendingRef.current || !writableRef.current) return;
      setSaveAttempt(0);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // 卸载/切页前尽力补一次快照（fetch keepalive，页面关闭也能发出）
  useEffect(() => {
    // 访客没有账号草稿。断线时禁止提交单方快照，关闭前提醒保留尚未同步的输入。
    const warnIfDisconnected = (event: BeforeUnloadEvent) => {
      if (!writableRef.current || syncedRef.current || !pendingRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const handler = () => {
      if (!writableRef.current || !syncedRef.current || !pendingRef.current || !lastJsonRef.current) return;
      pendingRef.current = false;
      setSaveAttempt(null);
      void fetch(`/api/public-share/${token}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: lastJsonRef.current, expected_revision: null }),
        keepalive: true,
      }).catch(() => { pendingRef.current = true; });
    };
    window.addEventListener("beforeunload", warnIfDisconnected);
    window.addEventListener("pagehide", handler);
    return () => {
      window.removeEventListener("beforeunload", warnIfDisconnected);
      window.removeEventListener("pagehide", handler);
      handler();
    };
  }, [token]);

  // 只由本地输入排队。等待节流期间若收到对端改动，保存合并后的正文，避免写回旧版本。
  const handleUpdate = useCallback(
    (content: Record<string, unknown>, source: TransactionSource) => {
      if (source === "remote-sync") {
        if (collab.hasRoomContent) lastJsonRef.current = content;
        return;
      }
      if (source !== "user" || !writableRef.current) return;
      lastJsonRef.current = content;
      pendingRef.current = true;
      setSaveAttempt(0);
    },
    [collab.hasRoomContent]
  );

  // 降级：mock 后端 / WS 未配置 → 只读静态视图（不假成功）
  if (!enabled) {
    return (
      <>
        <Notice
          tone="muted"
          text="当前环境不支持匿名实时编辑，以下为只读视图。"
        />
        <TipTapEditor
          noteId={noteId}
          content={seedContent ?? EMPTY_DOC}
          editable={false}
          onUpdate={() => {}}
        />
      </>
    );
  }

  return (
    <>
      {notice && (
        <Notice tone="warning" text={notice} onClose={() => setNotice(null)} />
      )}
      {revoked || collab.readOnly ? (
        <Notice
          tone="warning"
          text="分享者已关闭可编辑权限，当前为只读视图。"
        />
      ) : null}
      {quotaBlocked ? (
        <Notice
          tone="warning"
          text="今天的编辑次数已达这条链接的上限，改动暂时无法保存（实时会话内仍可编辑）。明天恢复，或请分享者重新分享。"
        />
      ) : null}
      {editable && !collab.connectionSynced && !quotaBlocked && (
        <Notice tone="warning" text="正在重新连接。请保持页面打开，连接恢复后再同步这段时间的修改。" />
      )}
      {!collab.synced && collab.status !== "error" && (
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          正在进入实时会话…
        </div>
      )}
      {collab.status === "error" && (
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5" />
          实时协作暂不可用，以下为只读快照；刷新页面可重试。
        </div>
      )}
      <div className="relative">
        <TipTapEditor
          key={binding?.provider.document.clientID ?? "snapshot"}
          noteId={noteId}
          content={lastJsonRef.current ?? seedContent ?? EMPTY_DOC}
          editable={editable}
          disableTaskItemToggle
          collab={binding}
          onUpdate={handleUpdate}
        />
        {saving && (
          <div className="absolute bottom-2 right-4 flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            保存中…
          </div>
        )}
      </div>
    </>
  );
}

function Notice({
  tone,
  text,
  onClose,
}: {
  tone: "muted" | "warning";
  text: string;
  onClose?: () => void;
}) {
  return (
    <div
      className={`mb-4 flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
        tone === "warning"
          ? "border-warning/30 bg-warning/10 text-warning"
          : "bg-muted text-muted-foreground"
      }`}
    >
      {tone === "warning" && <AlertTriangle className="h-4 w-4 shrink-0" />}
      <span className="flex-1">{text}</span>
      {onClose && (
        <button onClick={onClose} className="text-xs hover:underline">
          知道了
        </button>
      )}
    </div>
  );
}
