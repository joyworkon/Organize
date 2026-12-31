"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { normalizeEmbedUrl } from "@/lib/canvas/embed-insert";
import { Textarea } from "@/components/ui/textarea";
import { GitGraph, LayoutGrid, Link2, Loader2, ArrowRight, BookOpen, StickyNote, PlaySquare } from "@/components/icons";
import { connectorPath } from "@/lib/canvas/connector-path";
import { branchSides, layoutNotes, planNotes, type NotesLayout, type NotesPlan } from "@/lib/canvas/outline-notes";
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

function LayoutPreview({ layout, plan }: { layout: NotesLayout; plan: NotesPlan }) {
  const sample = !plan.entries.length && !plan.error;
  const preview = sample ? planNotes(EXAMPLE, layout) : plan;
  let id = 0;
  const { items, heights } = layoutNotes(preview, layout, (block, width) => {
    const units = block.type === "text" ? Array.from(block.text).reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 16 : 8), 0) : 0;
    return Math.ceil(units / width) * 26;
  }, () => String(++id));
  const boxes = items.map((item, index) => ({ ...item, height: heights[index] }));
  const w = Math.max(400, ...boxes.map((b) => b.x + b.width));
  const h = Math.max(0, ...boxes.map((b) => b.y + b.height));
  const offset = (w - Math.max(0, ...boxes.map((b) => b.x + b.width))) / 2;
  return (
    <div className="canvas-import-preview" aria-hidden="true">
      {plan.error ? <span>修正内容后可预览</span> : <svg viewBox={`${-offset - 16} -16 ${w + 32} ${h + 32}`} data-layout={layout}>
        {preview.entries.map(({ parent }, i) => {
          if (parent === null) return null;
          const sides = branchSides(boxes[parent], boxes[i]);
          const { d, points } = connectorPath(sides, boxes[parent], boxes[i]);
          const end = points.at(-1)!;
          const dx = sides.fromSide === "left" ? -9 : 9;
          return <path key={i} d={d + ` M${end.x - dx} ${end.y - 5}l${dx} 5 ${-dx} 5`} fill="none" stroke="var(--cv-text-gray)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {boxes.map((item, i) => {
          const text = Array.from(preview.entries[i].text);
          const value = text.length > 7 ? text.slice(0, 6).join("") + "…" : text.join("");
          return <g key={item.id}>
            <rect x={item.x} y={item.y} width={item.width} height={item.height} rx="12" fill={`var(--cv-bg-${item.block.style?.background})`}
              stroke="currentColor" strokeOpacity=".12" strokeWidth="2" />
            <text x={item.x + item.width / 2} y={item.y + item.height / 2 + 8} textAnchor="middle" fill="currentColor" fontSize="23" fontWeight="500">{value}</text>
          </g>;
        })}
      </svg>}
      {sample && <span className="canvas-preview-caption">示例</span>}
    </div>
  );
}

export function OutlineNotesDialog({ onClose, onCreate, remaining, remainingEdges }: {
  onClose: () => void;
  onCreate: (text: string, layout: NotesLayout) => string | null;
  remaining: number;
  remainingEdges: number;
}) {
  const [input, setInput] = useState("");
  const [layout, setLayout] = useState<NotesLayout>("tree");
  const [error, setError] = useState("");
  const plan = planNotes(input, layout);
  const count = plan.entries.length;
  const reason = plan.error || (plan.edgeCount > remainingEdges ? "还可添加 " + remainingEdges + " 条连接线，请减少分支或选择便签网格。" :
    count > remaining ? "此画布还可放置 " + remaining + " 张便签，请减少行数。" : error);
  const submit = () => {
    if (!count || reason) return;
    const failure = onCreate(input, layout);
    if (failure) setError(failure);
    else onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="canvas-import-dialog sm:max-w-[760px]">
        <DialogHeader>
          <DialogTitle>批量创建便签</DialogTitle>
          <DialogDescription>每行生成一张便签，添加后可编辑或整组撤销。</DialogDescription>
        </DialogHeader>
        <div className="canvas-import-columns">
          <div className="canvas-import-column">
            <div className="canvas-import-caption">
              <label htmlFor="canvas-outline-input">便签内容</label>
              {!input.trim() && <button type="button" className="text-xs text-muted-foreground hover:underline"
                onClick={() => { setInput(EXAMPLE); setError(""); }}>填入示例</button>}
            </div>
            <Textarea id="canvas-outline-input" autoFocus rows={8} className="resize-y leading-6"
              placeholder={layout === "tree" ? EXAMPLE : "第一条想法\n第二条想法\n第三条想法"} value={input}
              onKeyDown={(e) => submitShortcut(e, submit)}
              onChange={(e) => { setInput(e.target.value); setError(""); }} />
          </div>
          <div className="canvas-import-column">
            <div className="canvas-import-caption">
              布局预览
              <div className="canvas-import-switch" role="group" aria-label="便签布局">
                {(["tree", "grid"] as const).map((kind) => {
                  const Icon = kind === "tree" ? GitGraph : LayoutGrid;
                  return <button key={kind} type="button" aria-pressed={kind === layout}
                    onClick={() => { setLayout(kind); setError(""); }}>
                    <Icon className="h-4 w-4" />{kind === "tree" ? "分支图" : "便签网格"}
                  </button>;
                })}
              </div>
            </div>
            <LayoutPreview plan={plan} layout={layout} />
          </div>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{layout === "tree"
          ? "每级缩进两个空格或一个制表符。没有缩进时，第一行作为中心主题。"
          : "按输入顺序从左向右排列，自动适应不同长度的文字。"}</p>
        <DialogFooter>
          <p role="status" className={reason ? "text-destructive" : "text-muted-foreground"}>
            {reason || (count ? count + " 张便签" + (layout === "tree" ? " · " + plan.edgeCount + " 条连接线" : "") :
              "还可添加 " + Math.min(remaining, CANVAS_LIMITS.maxFreeItems) + " 张便签")}
          </p>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button disabled={!count || !!reason} onClick={submit} title="⌘ / Ctrl + Enter">
            {layout === "tree" ? "生成分支图" : "生成便签网格"}<ArrowRight />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CanvasEmbedDialog({ onClose, onInsert }: {
  onClose: () => void;
  onInsert: (url: string) => void;
}) {
  const [input, setInput] = useState("");
  const url = normalizeEmbedUrl(input);
  const submit = () => {
    if (!url) return;
    onClose();
    onInsert(url);
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="canvas-import-dialog sm:max-w-[488px]">
        <DialogHeader>
          <DialogTitle>插入链接或视频</DialogTitle>
          <DialogDescription>网页会生成链接卡片，支持嵌入的视频可在预览时播放。</DialogDescription>
        </DialogHeader>
        <div className="canvas-link-target">
          <Link2 /> 链接卡片 <span className="mx-2 h-4 border-l" /> <PlaySquare /> 嵌入视频
        </div>
        <Input type="url" aria-label="链接 / 视频" autoFocus placeholder="https://…" autoComplete="off"
          value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (isImeComposing(e) || e.repeat || e.key !== "Enter") return;
            e.preventDefault();
            submit();
          }} />
        {input.trim() && !url ? <p role="alert" className="text-sm text-destructive">请输入有效的网页或视频地址。</p> :
          <p role="status" className="truncate text-xs leading-5 text-muted-foreground">
            {url ? websiteName(url) + " · " + url : "支持 YouTube、哔哩哔哩等网站。"}
          </p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button disabled={!url} onClick={submit}>插入<ArrowRight /></Button>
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
      <DialogContent hideCloseButton={busy} className="canvas-import-dialog sm:max-w-[488px]">
        <DialogHeader>
          <DialogTitle>收录链接到画布</DialogTitle>
          <DialogDescription>原文保存到稍后读，撤销画布上的便签会保留原文。</DialogDescription>
        </DialogHeader>
        <div className="canvas-link-target">
          <BookOpen /> 稍后读 <ArrowRight className="mx-1 text-muted-foreground" /> <StickyNote /> 资料便签
        </div>
        <Textarea aria-label="网址或分享文案" autoFocus disabled={busy} rows={4}
          placeholder="粘贴网页、公众号、小红书或 X 的分享链接…" value={text}
          onKeyDown={(e) => submitShortcut(e, submit)}
          onChange={(e) => { setText(e.target.value); setError(""); }} />
        {reason ? <p role="alert" className="text-sm text-destructive">{reason}</p> :
          <p role="status" className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
            <Link2 className="h-4 w-4 shrink-0" />{url
              ? <span className="truncate" title={url}>{websiteName(url)} · {url}</span>
              : "重复链接会使用已存内容。抓取失败时仍保留链接。"}
          </p>}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>取消</Button>
          <Button disabled={!url || multiple || busy || !userId} title="⌘ / Ctrl + Enter" onClick={() => void submit()}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{busy ? "收录中…" : "收录并添加便签"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
