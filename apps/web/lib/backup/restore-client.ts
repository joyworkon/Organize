import type { SupabaseClient } from "@supabase/supabase-js";
import type { PackageBucket } from "./attachment-package";
import {
  restoreAttachmentPackage,
  serializeAttachmentMapping,
  type AttachmentMappingWire,
} from "./attachment-restore";
import type { BackupV2 } from "./schema";

export interface RestoreReport {
  counts: Record<string, number>;
  attachments?: Omit<AttachmentMappingWire, "urlMap" | "pathMap">;
}

const NON_EMPTY = "目标账户非空，请换用空账户恢复";
const UNCONFIRMED = "暂时无法确认恢复结果，请刷新后核对内容再重试";

// 只回收本次 upsert:false 且已确认创建成功的对象。绝不使用备份传入的旧路径。
async function removeUploads(client: SupabaseClient, uploaded: Map<PackageBucket, string[]>) {
  let complete = true;
  for (const [bucket, paths] of uploaded) {
    for (let offset = 0; offset < paths.length; offset += 100) {
      const batch = paths.slice(offset, offset + 100);
      try {
        const { data, error } = await client.storage.from(bucket).remove(batch);
        if (error || data?.length !== batch.length) complete = false;
      } catch {
        complete = false;
      }
    }
  }
  return complete;
}

/** 上传前预检只用于避免无效上传。最终判定始终由同一事务内的恢复 RPC 做出。 */
export async function restoreAccountBackup(
  client: SupabaseClient,
  backup: BackupV2,
  packageFile: File | null,
  setReplaying: (value: boolean) => void,
): Promise<RestoreReport> {
  const uploaded = new Map<PackageBucket, string[]>();
  let attachments: AttachmentMappingWire | undefined;
  let targetUserId: string | undefined;
  let canRemove = true;
  try {
    if (packageFile) {
      const { data: { user } } = await client.auth.getUser();
      if (!user) throw new Error("请先登录");
      targetUserId = user.id;
      const { data: empty, error } = await client.rpc("can_restore_backup");
      if (error || typeof empty !== "boolean") throw new Error("无法检查目标账户，未开始上传");
      if (!empty) throw new Error(NON_EMPTY);

      setReplaying(true);
      try {
        const mapping = await restoreAttachmentPackage(new Uint8Array(await packageFile.arrayBuffer()), {
          supabase: client,
          userId: user.id,
          onUploaded(bucket, path) {
            const paths = uploaded.get(bucket) ?? [];
            paths.push(path);
            uploaded.set(bucket, paths);
          },
        });
        attachments = serializeAttachmentMapping(mapping);
      } finally {
        setReplaying(false);
      }
    }

    const body = JSON.stringify(attachments ? { backup, attachments, targetUserId } : backup);
    // 请求发出后，断网、网关错误或响应损坏都不能证明事务回滚。
    canRemove = false;
    const res = await fetch("/api/backup/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    const result = await res.json();
    if (!res.ok && result?.notWritten === true) {
      canRemove = true;
      throw new Error(result.code === "ACCOUNT_NOT_EMPTY" ? NON_EMPTY : result.error || "恢复失败");
    }
    if (!res.ok || result?.success !== true) throw new Error(UNCONFIRMED);
    return {
      counts: result.counts ?? {},
      attachments: attachments && {
        migrated: attachments.migrated,
        missing: attachments.missing,
        externalUrlCount: attachments.externalUrlCount,
        inlineBase64Count: attachments.inlineBase64Count,
      },
    };
  } catch (error) {
    if (!canRemove) throw new Error(UNCONFIRMED);
    if (!(await removeUploads(client, uploaded))) {
      throw new Error("恢复未完成，部分新上传的附件未能确认清理，请保留备份并核对存储");
    }
    throw error;
  }
}
