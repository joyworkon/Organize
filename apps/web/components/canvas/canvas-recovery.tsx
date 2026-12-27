"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { summarizeCanvas } from "@/lib/canvas/list-summary";
import type { CanvasBlock, CanvasDoc, CanvasFreeItemBlock } from "@/lib/canvas/model";
import { duplicateCanvas, getCanvas, type CanvasRow } from "@/lib/canvas/repository";
import { createClient } from "@/lib/supabase/client";
import { CanvasListThumbnail } from "./canvas-list-thumbnail";
import { serializeDocForSave } from "./canvas-persistence";

function blockLabel(block: CanvasBlock | CanvasFreeItemBlock) {
  switch (block.type) {
    case "text":
    case "materialCard": return block.text;
    case "embed": return block.title || block.url;
    case "image": return block.asset?.name || "图片";
    case "button": return block.label;
    case "shape": return block.kind === "rect" ? "矩形" : "椭圆";
    case "divider": return "分隔线";
    case "ink": return "手绘";
  }
}

function Version({ label, title, doc }: { label: string; title: string; doc: CanvasDoc }) {
  const summary = summarizeCanvas(doc);
  const lines: string[] = [];
  for (const board of doc.boards) {
    if (board.name) lines.push(board.name);
    for (const region of board.regions) {
      if (region.name) lines.push(region.name);
      for (const section of region.sections) for (const column of section.columns) {
        lines.push(...column.blocks.map(blockLabel));
      }
    }
  }
  for (const item of doc.freeItems) lines.push(blockLabel(item.block));
  for (const edge of doc.connectors ?? []) if (edge.label) lines.push(edge.label);
  return (
    <section className="min-w-0 rounded-xl border p-3 text-sm">
      <h3 className="text-xs text-muted-foreground">{label}</h3>
      <p className="mb-2 break-words font-semibold">{title || "未命名画布"}</p>
      <div className="mx-auto max-w-48"><CanvasListThumbnail summary={summary} /></div>
      {summary && <p className="my-2 text-xs text-muted-foreground">{summary.pages} 页 · {summary.blocks} 个内容块</p>}
      <div tabIndex={0} className="max-h-[24vh] overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">
        {lines.filter(Boolean).join("\n")}
      </div>
    </section>
  );
}

interface Props {
  documentId: string;
  userId: string;
  title: string;
  doc: CanvasDoc;
  revision: number;
  conflict: boolean;
  onContinue: () => void;
  onUseCloud: (row: CanvasRow) => void;
  onCopy: (id: string) => void;
}

export function CanvasRecovery({ documentId, userId, title, doc, revision, conflict, onContinue, onUseCloud, onCopy }: Props) {
  const [remote, setRemote] = useState<CanvasRow | null>(null);
  const [busy, setBusy] = useState(false);

  async function compare() {
    setBusy(true);
    try {
      const result = await getCanvas(documentId);
      if (result.ok) setRemote(result.row);
      else toast({ title: "无法读取云端版本，已保留本机草稿", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    setBusy(true);
    try {
      const { data } = await createClient().auth.getUser();
      if (data.user?.id !== userId) {
        toast({ title: "登录账户已变化，请切回原账户后再另存", variant: "destructive" });
        return;
      }
      const result = await duplicateCanvas({
        id: documentId, title: title.slice(0, 197), content: serializeDocForSave(doc),
        revision, created_at: "", updated_at: "",
      }, crypto.randomUUID());
      if (result.ok) onCopy(result.row.id);
      else toast({ title: "另存失败，已保留本机草稿", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="canvas-feedback" style={remote ? { display: "none" } : undefined}>
        <div role="alert" className={`canvas-banner${conflict ? " is-warning" : ""}`}
          data-testid={conflict ? "canvas-conflict-banner" : "canvas-draft-banner"}>
          <span className="w-full">
            {conflict ? "本机草稿与云端版本不同，已暂停同步。" : "已恢复本机草稿，确认后再同步。"}
          </span>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={compare}>比较版本</Button>
          {conflict ? (
            <Button type="button" size="sm" disabled={busy} onClick={copy}>将本地内容另存为副本</Button>
          ) : (
            <Button type="button" size="sm" disabled={busy} onClick={onContinue}>继续编辑并同步</Button>
          )}
        </div>
      </div>
      <Dialog open={!!remote} onOpenChange={(open) => { if (!open) setRemote(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>比较画布版本</DialogTitle>
            <DialogDescription>使用云端版将丢弃本机修改。要同时保留两份，可以将本机草稿另存为副本。</DialogDescription>
          </DialogHeader>
          {remote && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Version label={`本机草稿 · 基于第 ${revision ?? "?"} 版`} title={title} doc={doc} />
              <Version label={`云端 · 第 ${remote.revision} 版`} title={remote.title} doc={remote.content} />
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRemote(null)}>返回</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => remote && onUseCloud(remote)}>
              丢弃本机草稿，使用云端版
            </Button>
            <Button type="button" disabled={busy} onClick={copy}>另存副本</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
