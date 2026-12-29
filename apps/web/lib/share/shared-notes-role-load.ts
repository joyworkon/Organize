import { isCollabRole, type CollabRole } from "@/lib/collab/roles";

export const SHARED_NOTES_ROLE_LOAD_ERROR_MESSAGE = "部分笔记的权限加载失败，请重试";
export const SHARED_NOTE_ROLE_UNVERIFIED_LABEL = "权限未加载";

export interface ResolvedSharedNoteRole {
  myRole: CollabRole;
  /** resource_role 未成功取到有效角色时为真：前端安全兜底 viewer，但 UI 必须标「权限未加载」而不是「仅查看」 */
  roleUnverified: boolean;
}

/**
 * 「与我共享」逐条 resource_role 结果收敛：
 * - 成功（无 error 且 data 是有效 CollabRole）→ 原样采用；
 * - 失败（error 真值，或 data 非法/为 null）→ 安全兜底 viewer + roleUnverified。
 * 兜底保持只读是安全设计，但调用方必须透传 roleUnverified 让 UI 诚实标注。
 */
export function resolveSharedNoteRole({
  data,
  error,
}: {
  data: unknown;
  error: unknown;
}): ResolvedSharedNoteRole {
  if (!error && isCollabRole(data)) {
    return { myRole: data, roleUnverified: false };
  }
  return { myRole: "viewer", roleUnverified: true };
}

/** 任一条目角色未验证 → 汇总提示；全部验证通过（或空列表）→ null */
export function sharedNotesRoleLoadError(
  items: { roleUnverified: boolean }[]
): string | null {
  return items.some((item) => item.roleUnverified)
    ? SHARED_NOTES_ROLE_LOAD_ERROR_MESSAGE
    : null;
}

type RoleRpc = (
  name: string, params: Record<string, unknown>
) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;

/**
 * 104 每批上限 100。按请求 ID 顺序返回，权限已变化而缺失的行不冒充已验证。
 * 旧库才逐条读 063，避免网络或权限错误时把一次失败放大成一百次重试。
 */
export async function loadSharedNoteRoles(rpc: RoleRpc, ids: string[]): Promise<ResolvedSharedNoteRole[]> {
  const roles = new Map<string, unknown>();
  let legacy = false;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    if (!legacy) {
      try {
        const { data, error } = await rpc("shared_note_roles", { p_note_ids: batch });
        legacy = error?.code === "PGRST202" || error?.code === "42883";
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (typeof row?.note_id === "string") roles.set(row.note_id, row.access_role);
          }
        }
      } catch { /* 该批按未验证展示，保留其它批次 */ }
    }
    if (!legacy) continue;
    for (let i = 0; i < batch.length; i += 6) {
      await Promise.all(batch.slice(i, i + 6).map(async (id) => {
        try {
          const { data, error } = await rpc("resource_role", { p_resource_type: "note", p_resource_id: id });
          if (!error) roles.set(id, data);
        } catch { /* 单行失败不影响其它笔记 */ }
      }));
    }
  }
  return ids.map((id) => resolveSharedNoteRole({ data: roles.get(id), error: null }));
}
