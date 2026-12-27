"use client";

// P0-04：设置页「从备份恢复」入口。
// 流程：选择 JSON 文件 → 客户端 inspect 预检（版本/行数/问题清单）→ 二次确认
// （仅写入空账户）→ POST /api/backup/restore → 逐表结果报告。
// B07-4：可选第二输入「附件包」（.zip，与 JSON 成对导出的 organize-files-*.zip）——
// 浏览器内完成安全解包校验 + Storage 重放（用户会话，只写自己 bucket），
// 重映射随请求交服务端重写载荷（fail-closed 校验）；缺文件/上传失败进 missing
// 清单不阻断。mock 后端无 Storage，整个附件恢复区隐藏（B07-2/3 明示合同）。
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { inspectBackupV2, type BackupTable, type BackupV2, type BackupIssue } from "@/lib/backup/schema";
import { restoreAccountBackup, type RestoreReport } from "@/lib/backup/restore-client";
import { toast } from "@/hooks/use-toast";
import { createClient } from "@/lib/supabase/client";
import { Loader2, Upload, CheckCircle2, AlertTriangle, PackageOpen } from "@/components/icons";

const isMockMode = process.env.NEXT_PUBLIC_MOCK_BACKEND === "true";

const tableLabels: Record<BackupTable, string> = {
  reading_items: "阅读条目", notes: "笔记", tags: "标签", item_tags: "文章标签", note_tags: "笔记标签",
  tasks: "任务", task_dependencies: "任务依赖", task_checklists: "任务清单项", task_tags: "任务标签",
  lessons: "经验", lesson_tags: "经验标签", highlights: "高亮", favorites: "收藏",
  note_versions: "笔记历史版本", note_comment_threads: "评论主题", note_comments: "评论", note_suggestions: "建议",
  synced_blocks: "同步块", db_databases: "数据库块", db_rows: "数据行", task_lists: "任务清单",
  task_reminders: "任务提醒", task_attachments: "任务附件记录", task_activities: "任务动态",
  task_templates: "任务模板", countdown_days: "倒数日", memos: "速记", task_item_refs: "任务引用",
  memo_notes: "速记关联", canvas_documents: "构思画布", import_tasks: "导入任务", import_files: "导入文件",
  collections: "集合", collection_items: "集合条目", digest_sources: "整理稿来源",
  note_groups: "笔记分组", note_group_members: "已分组笔记",
};

function BackupCounts({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  if (!entries.length) return <p className="text-muted-foreground">空备份</p>;
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-5 gap-y-1.5">
      {entries.map(([table, count]) => (
        <div key={table} className="flex items-baseline justify-between gap-1">
          <dt className="text-muted-foreground [overflow-wrap:anywhere]">{tableLabels[table as BackupTable] ?? table}</dt>
          <dd className="tabular-nums">{count}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RestoreSection() {
  const fileRef = useRef<HTMLInputElement>(null);
  const packageRef = useRef<HTMLInputElement>(null);
  const selectedJson = useRef<File | null>(null);
  const supabase = useMemo(() => createClient(), []);
  const [pending, setPending] = useState<BackupV2 | null>(null);
  const [pendingName, setPendingName] = useState("");
  const [packageFile, setPackageFile] = useState<File | null>(null);
  const [issues, setIssues] = useState<BackupIssue[]>([]);
  const [restoring, setRestoring] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [report, setReport] = useState<RestoreReport | null>(null);

  const pickFile = async (file: File | undefined) => {
    // 允许首次先选 ZIP。更换 JSON 时解除旧配对，迟到的读取结果不得覆盖新选择。
    if (selectedJson.current) setPackageFile(null);
    selectedJson.current = file ?? null;
    setPending(null);
    setIssues([]);
    setReport(null);
    if (!file) return;
    try {
      const text = await file.text();
      if (selectedJson.current !== file) return;
      const parsed: unknown = JSON.parse(text);
      const inspection = inspectBackupV2(parsed);
      if (!inspection.ok) {
        setIssues(inspection.issues);
        toast({ title: "备份校验未通过", description: `${inspection.issues.length} 个问题，见下方清单`, variant: "destructive" });
        return;
      }
      setPending(inspection.backup);
      setPendingName(file.name);
    } catch {
      if (selectedJson.current !== file) return;
      toast({ title: "文件不是有效 JSON", variant: "destructive" });
    }
  };

  const pickPackage = (file: File | undefined) => {
    setReport(null);
    if (!file) {
      setPackageFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setPackageFile(null);
      toast({ title: "附件包需为 .zip 文件（与 JSON 成对导出）", variant: "destructive" });
      return;
    }
    setPackageFile(file);
  };

  const clearSelection = () => {
    selectedJson.current = null;
    setPending(null);
    setPackageFile(null);
  };

  const doRestore = async () => {
    if (!pending || restoring) return;
    setRestoring(true);
    try {
      const result = await restoreAccountBackup(supabase, pending, packageFile, setReplaying);
      setReport(result);
      clearSelection();
      if (result.attachments?.missing.length) {
        toast({ title: "恢复完成，部分附件缺失", description: "请先核对下方清单，再刷新页面" });
      } else {
        toast({ title: "恢复完成", description: "页面即将刷新以加载恢复的数据" });
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "恢复失败，请检查备份和网络",
        variant: "destructive",
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="mt-5 border-t pt-4">
      <div className="flex items-center gap-2 mb-2">
        <Upload className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">从备份恢复</h3>
      </div>
      <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
        请选择 JSON 备份。<b>仅能恢复到空账户</b>，回收站内的内容也计入检查。
        恢复时会重建分组归属、内部链接与任务关联。
        {!isMockMode && " 如有配套的附件包，可一并选择。上传前会先检查账户并校验文件。"}
      </p>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="选择 JSON 备份文件"
        onChange={(e) => {
          void pickFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={packageRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        aria-label="选择附件包 zip 文件（可选）"
        onChange={(e) => {
          pickPackage(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => fileRef.current?.click()}
          disabled={restoring}
        >
          <Upload className="h-4 w-4" />
          选择备份文件
        </Button>
        {!isMockMode && (
          <Button
            variant="outline"
            size="sm"
            className="min-w-0 max-w-full gap-2"
            onClick={() => packageRef.current?.click()}
            disabled={restoring}
          >
            <PackageOpen className="h-4 w-4" />
            <span className="truncate" title={packageFile?.name}>
              {packageFile ? `附件包 · ${packageFile.name}` : "选择附件包（可选）"}
            </span>
          </Button>
        )}
      </div>
      {isMockMode && (
        <p className="text-xs text-muted-foreground mt-2">
          mock 模式无对象存储，附件包恢复不可用；仅支持 JSON 元数据恢复。
        </p>
      )}

      {issues.length > 0 && (
        <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs space-y-1 max-h-40 overflow-y-auto">
          <div className="flex items-center gap-1.5 font-medium text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" /> 校验未通过（{issues.length} 项）
          </div>
          {issues.slice(0, 20).map((entry, index) => (
            <div key={index} className="text-muted-foreground">
              <code className="text-[11px]">{entry.path}</code> · {entry.message}
            </div>
          ))}
          {issues.length > 20 && <div className="text-muted-foreground">…共 {issues.length} 项</div>}
        </div>
      )}

      {pending && (
        <div className="mt-3 rounded-md border bg-muted/30 p-3 text-xs space-y-2">
          <div className="font-medium [overflow-wrap:anywhere]">
            预检通过 · {pendingName}（格式 v{pending.version}，导出于{" "}
            {new Date(pending.exportedAt).toLocaleString("zh-CN")}）
          </div>
          {pending.version < 10 && pending.data.notes.length > 0 && pending.data.note_groups.length === 0 && (
            <p className="text-muted-foreground">这份旧备份没有笔记分组，恢复后笔记会出现在「未分组」。</p>
          )}
          <BackupCounts counts={pending.manifest.counts} />
          <div className="flex gap-2 pt-1">
            <Button size="sm" onClick={() => void doRestore()} disabled={restoring} className="gap-1.5">
              {restoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {restoring && replaying
                ? "附件重放中…"
                : restoring && packageFile
                  ? "恢复中…"
                  : packageFile
                    ? "确认恢复（含附件包）"
                    : "确认恢复"}
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection} disabled={restoring}>
              取消
            </Button>
          </div>
        </div>
      )}

      {report && (
        <div className="mt-3 rounded-md border border-success/30 bg-success/10 p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-medium text-success">
            <CheckCircle2 className="h-3.5 w-3.5" /> 恢复成功
          </div>
          <BackupCounts counts={report.counts} />
          {report.attachments && (
            <div className="text-muted-foreground space-y-0.5">
              <div>
                附件包：迁移 {report.attachments.migrated.files} 个文件（
                {(report.attachments.migrated.bytes / 1024 / 1024).toFixed(2)} MB）
                ；外链图片 {report.attachments.externalUrlCount} 条未打包（依赖原站）；
                base64 内联 {report.attachments.inlineBase64Count} 处（自包含）
              </div>
              {report.attachments.missing.length > 0 && (
                <div className="text-warning">
                  缺失 {report.attachments.missing.length} 个附件（原样保留为失效引用）：
                  {report.attachments.missing
                    .slice(0, 5)
                    .map((entry) => entry.file_key)
                    .join("、")}
                  {report.attachments.missing.length > 5 && " …"}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
