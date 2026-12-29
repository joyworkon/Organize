"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { GitGraph, LayoutGrid, Link2, Loader2 } from "@/components/icons";
import { planNotes, type NotesLayout } from "@/lib/canvas/outline-notes";
import { CANVAS_LIMITS } from "@/lib/canvas/validation";
import { collectReadingItem } from "@/lib/reading/collect";
import { createClient } from "@/lib/supabase/client";
import { fetchReadingSnapshot, type SourceItem } from "@/lib/library/material-source";
import { extractAllUrls, extractFirstUrl, linkList } from "@/lib/inbox/batch-import";
import { websiteName } from "@/lib/reading/platform";
import { isImeComposing } from "@/lib/input/submit-guard";
import { toast } from "@/hooks/use-toast";

const EXAMPLE = "周末旅行\n  交通\n    预订车票\n    规划骑行路线\n  住宿\n  行李清单";

function submitShortcut(event: KeyboardEvent<HTMLTextAreaElement>, submit: () => void) {
  if (isImeComposing(event) || event.repeat || event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
  event.preventDefault();
  event.stopPropagation();
  submit();
}

export function OutlineNotesDialog({ onClose, onCreate, remaining }: {
  onClose: () => void;
  onCreate: (text: string, layout: NotesLayout) => string | null;
  remaining: number;
}) {
  const [input, setInput] = useState("");
  const [layout, setLayout] = useState<NotesLayout>("tree");
  const [error, setError] = useState("");
  const plan = planNotes(input, layout);
  const count = plan.entries.length;
  const reason = plan.error || (count > remaining ? "此画布还可放置 " + remaining + " 张便签，请减少行数。" : error);
  const submit = () => {
    if (!count || reason) return;
    const failure = onCreate(input, layout);
    if (failure) setError(failure);
    else onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>批量创建便签</DialogTitle>
          <DialogDescription>粘贴清单或大纲，每行生成一张可编辑的便签。整组可以一步撤销。</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="便签布局">
          {(["tree", "grid"] as const).map((kind) => {
            const Icon = kind === "tree" ? GitGraph : LayoutGrid;
            return <Button key={kind} variant={kind === layout ? "secondary" : "outline"} aria-pressed={kind === layout}
              onClick={() => { setLayout(kind); setError(""); }} className="gap-2">
              <Icon className="h-4 w-4" />{kind === "tree" ? "分支图" : "便签网格"}
            </Button>;
          })}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <label htmlFor="canvas-outline-input">便签内容</label>
            {!input.trim() && <button type="button" className="text-xs text-muted-foreground hover:underline"
              onClick={() => { setInput(EXAMPLE); setError(""); }}>填入示例</button>}
          </div>
          <Textarea id="canvas-outline-input" autoFocus rows={7} className="resize-y leading-6"
            placeholder={layout === "tree" ? EXAMPLE : "第一条想法\n第二条想法\n第三条想法"} value={input}
            onKeyDown={(e) => submitShortcut(e, submit)}
            onChange={(e) => { setInput(e.target.value); setError(""); }} />
          <p className="text-xs leading-5 text-muted-foreground">{layout === "tree"
            ? "每级缩进两个空格或一个制表符。没有缩进时，第一行作为中心主题。"
            : "按输入顺序从左向右排列，自动适应不同长度的文字。"}</p>
          <p role="status" className={reason ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {reason || (count ? count + " 张便签" + (layout === "tree" ? " · " + plan.edgeCount + " 条连接线" : "") :
              "还可添加 " + Math.min(remaining, CANVAS_LIMITS.maxFreeItems) + " 张便签")}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button disabled={!count || !!reason} onClick={submit} title="⌘ / Ctrl + Enter">
            {layout === "tree" ? "生成分支图" : "生成便签网格"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CanvasLinkDialog({ initial, userId, onClose, onInsert }: {
  initial: string;
  userId: string;
  onClose: () => void;
  onInsert: (item: SourceItem) => string | null;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const url = extractFirstUrl(text);
  const multiple = (linkList(text.trim()) ?? extractAllUrls(text)).length > 1;
  const reason = multiple ? "此处一次收录一条链接，批量导入请前往资料库。" :
    text.trim() && !url ? "没有找到有效链接" : error;
  const submit = async () => {
    if (!url || multiple || busy || !userId) return;
    setBusy(true);
    setError("");
    let saved = false;
    try {
      const result = await collectReadingItem(url, { expectedUserId: userId });
      if (!alive.current) return;
      if (result.status === "error" || !result.itemId) { setError(result.message || "收录失败，请重试"); return; }
      saved = true;
      const snapshot = await fetchReadingSnapshot(createClient(), result.itemId);
      if (!alive.current) return;
      if (!snapshot) { setError("链接已在资料库中，暂时无法读取快照。请重试。"); return; }
      const message = onInsert({ source_type: "reading", id: result.itemId, title: snapshot.title, excerpt: snapshot.text, url });
      if (message) { setError("链接已在资料库中。" + message); return; }
      toast({
        title: result.status === "duplicate" ? "已将原条目放到画布" : "已收录并放到画布",
        description: result.status === "saved-link-only" ? "未取得正文，可打开来源补全。"
          : result.previewOnly ? "网站只提供了公开预览。" : "可在便签属性中打开来源。",
      });
      onClose();
    } catch {
      if (alive.current) setError(saved ? "链接已在资料库中，未添加到画布。请重试。" : "暂时无法收录，请重试。");
    } finally { if (alive.current) setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>收录链接到画布</DialogTitle>
          <DialogDescription>原文存入稍后读，摘要放到画布上作为便签。撤销便签不会删除原文。</DialogDescription>
        </DialogHeader>
        <Textarea aria-label="网址或分享文案" autoFocus disabled={busy} rows={4}
          placeholder="粘贴网页、公众号、小红书或 X 的分享链接…" value={text}
          onKeyDown={(e) => submitShortcut(e, submit)}
          onChange={(e) => { setText(e.target.value); setError(""); }} />
        {reason ? <p role="alert" className="text-sm text-destructive">{reason}</p> :
          <p role="status" className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
            <Link2 className="h-4 w-4 shrink-0" />{url && websiteName(url) + " · "}重复链接会使用已存内容。抓取失败时仍保留链接。
          </p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>取消</Button>
          <Button disabled={!url || multiple || busy || !userId} title="⌘ / Ctrl + Enter" onClick={() => void submit()}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{busy ? "收录中…" : "收录并添加便签"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
