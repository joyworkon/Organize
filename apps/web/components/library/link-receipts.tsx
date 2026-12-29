"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Link2, X } from "@/components/icons";
import { websiteName } from "@/lib/reading/platform";
import type { CollectResult } from "@/lib/reading/collect";
import { cn } from "@/lib/utils";

export interface LinkBatch {
  total: number;
  results: CollectResult[];
  activity?: string;
}

const statuses = {
  saved: { text: "已收录", icon: CheckCircle2 },
  "saved-link-only": { text: "仅存链接", icon: Link2 },
  duplicate: { text: "已收过", icon: Copy },
  error: { text: "未保存", icon: AlertCircle },
};

export function LinkReceipts({ batch, close }: { batch: LinkBatch; close: () => void }) {
  const { results, total, activity } = batch;
  const [filteredBatch, setFilteredBatch] = useState<LinkBatch | null>(null);
  const review = results.filter((row) => row.status === "error" || row.status === "saved-link-only" ||
    row.previewOnly || row.backupIncomplete);
  const filtered = !activity && batch === filteredBatch;
  const summary = !activity && total > 1 ? (Object.keys(statuses) as CollectResult["status"][]).map((key) => {
    const count = results.filter((result) => result.status === key && !result.previewOnly).length;
    return count ? statuses[key].text + " " + count : "";
  }).filter(Boolean) : [];
  const previews = results.filter((row) => row.previewOnly).length;
  if (!activity && total > 1 && previews) summary.push("公开预览 " + previews);
  return (
    <section aria-label="链接导入结果" className="min-w-0 border-t py-1.5">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span role="status" className="min-w-0 flex-1 break-words leading-5">
          {activity || "导入结果"}{total > 1 ? " · " + results.length + " / " + total : ""}
          {!!summary.length && <span className="block md:ml-3 md:inline">{summary.join(" · ")}</span>}
        </span>
        {!activity && review.length > 0 && review.length < total && (
          <button type="button" className="min-h-11 shrink-0 rounded-md px-2 text-foreground hover:bg-accent md:min-h-8"
            aria-pressed={filtered} onClick={() => setFilteredBatch(filtered ? null : batch)}>
            {filtered ? "显示全部 " + total : "只看待处理 " + review.length}
          </button>
        )}
        {!activity && (
          <button type="button" aria-label="收起导入结果" onClick={close}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-accent md:h-7 md:w-7">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <ul key={filtered ? "review" : "all"} className="max-h-[min(21rem,42dvh)] divide-y overflow-y-auto overscroll-contain">
        {(filtered ? review : results).map((result, index) => {
          const { status, itemId, imageCount, previewOnly, url } = result;
          const { text, icon: Icon } = statuses[status];
          const note = result.message || (previewOnly ? "可能只有部分内容" : "");
          const display = result.title && result.title !== url ? result.title : websiteName(url || "") || url || "链接";
          const info = (
            <>
              <Icon className={cn("h-4 w-4 shrink-0", status === "error" ? "text-destructive" : "text-muted-foreground")} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium" title={url || undefined}>{display}</span>
                <span className={cn("block text-xs leading-5 [overflow-wrap:anywhere]", status === "error" ? "text-destructive" : "text-muted-foreground")}>
                  {previewOnly ? "公开预览" : text}
                  {!!imageCount && " · " + imageCount + " 张图"}
                  {note && " · " + note}
                  {result.backup && " · " + result.backup}
                </span>
              </span>
            </>
          );
          const row = "flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 py-1.5";
          return (
            <li key={index}>
              {itemId && !activity ? (
                <Link href={"/library/" + itemId} prefetch={false}
                  className={cn(row, "hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
                  {info}
                  <span className="shrink-0 px-1 text-sm">
                    {status === "saved-link-only" ? "补全正文" : status === "duplicate" ? "查看原条目" : "去阅读"}
                  </span>
                </Link>
              ) : <div className={row}>{info}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
