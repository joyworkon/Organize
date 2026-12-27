"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BookOpen, FileText, Plus, StickyNote } from "@/components/icons";
import { appendMobileCapture, canvasSourceHref, captureViewport, MOBILE_STICKY_LIMIT, type MobileCapture } from "@/lib/canvas/mobile-capture";
import type { CanvasDoc } from "@/lib/canvas/model";
import type { Scene } from "@/lib/canvas/layout";
import { collectSourceRefs, sourceRefKey } from "@/lib/canvas/source-ref";
import { CanvasMaterialPanel } from "./canvas-material-panel";
import type { CanvasStore } from "./canvas-store";
import { statusOf, type SourceStatusMap } from "./use-source-status";

type Panel = "library" | "sticky" | "sources";

interface MobileActionsProps {
  store: CanvasStore;
  doc: CanvasDoc;
  scene: Scene;
  shell: RefObject<HTMLDivElement>;
  statuses: SourceStatusMap;
  visible: boolean;
  blocked: boolean;
}

export function CanvasMobileActions({ store, doc, scene, shell, statuses, visible, blocked }: MobileActionsProps) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stickyField = useRef<HTMLTextAreaElement>(null);
  const refs = useMemo(() => visible ? collectSourceRefs(doc) : [], [doc, visible]);
  const empty = !doc.boards.length && !doc.freeItems.length;

  // 插入后先等可视区排好，再定位到新便签。仅在本次命令后运行，不劫持平移和缩放。
  useLayoutEffect(() => {
    if (!pending.current || !shell.current) return;
    const { width, height } = shell.current.getBoundingClientRect();
    const next = captureViewport(scene, pending.current, width, height);
    pending.current = null;
    if (next && visible && store.getState().doc === doc) store.getState().setViewport(next);
  }, [doc, scene, shell, store, visible]);

  function show(next: Panel | null) {
    setError("");
    setPanel(next);
  }

  function insert(capture: MobileCapture) {
    const state = store.getState();
    if (state.doc !== doc || state.readOnly || state.previewMode || !visible || blocked ||
      state.saveStatus === "conflict" || state.recoveredFromDraft || state.draftWriteFailed) {
      setError("画布状态已变化，请检查保存提示后重试。");
      return;
    }
    const size = shell.current?.getBoundingClientRect();
    const result = appendMobileCapture(doc, scene, capture, {
      sideBySide: !!size && size.width >= 500 && size.height < 340,
    });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    pending.current = result.itemId;
    state.apply(capture.kind === "sticky" ? "写便签" : "添加资料摘录", () => ({ doc: result.doc }));
    store.getState().select(null);
    if (capture.kind === "sticky") setDraft("");
    show(null);
  }

  if (!visible) return null;
  const notice = doc.freeItems.length >= 2 ? "选中元素，点“连接”后再选目标。" :
    doc.freeItems.length === 1 ? "再添加一项即可连线。" : "手机端可添加资料和便签。";

  return (
    <>
      {empty ? (
        <section className="canvas-mobile-start" aria-label="开始构思">
          <h2 className="text-base font-semibold">开始构思</h2>
          <p role="note" className="text-sm text-muted-foreground">手机端可摘录、写便签和连线。<br />桌面端可自由排版。</p>
          <Button type="button" disabled={blocked} onClick={() => show("library")}>
            <BookOpen className="mr-2 h-4 w-4" />从资料库添加
          </Button>
          <Button type="button" disabled={blocked} variant="outline" onClick={() => show("sticky")}>
            <StickyNote className="mr-2 h-4 w-4" />{draft ? "继续写便签" : "写便签"}
          </Button>
        </section>
      ) : (
        <div className="canvas-mobile-tools">
          <p role="note" className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">{notice}</p>
          {refs.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => show("sources")}>来源 {refs.length}</Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={() => show(draft ? "sticky" : "library")}>
            <Plus className="mr-1 h-4 w-4" />添加
          </Button>
        </div>
      )}
      <Dialog open={panel !== null} onOpenChange={(open) => { if (!open) show(null); }}>
        <DialogContent
          className="canvas-mobile-dialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (panel === "sticky") stickyField.current?.focus();
            else heading.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle ref={heading} tabIndex={-1}>{panel === "sources" ? "画布来源" : "添加到画布"}</DialogTitle>
            <DialogDescription>
              {panel === "sources" ? "打开资料库中的原件。即使来源已移除，摘录也会保留。" : "添加后可以撤销，也可以在桌面端继续编辑。"}
            </DialogDescription>
          </DialogHeader>
          {panel === "sources" ? (
            <ul className="divide-y">
              {refs.map((ref) => {
                const status = statusOf(statuses, ref);
                const type = ref.kind === "memo" ? "速记" : "资料";
                const label = <><span className="text-xs text-muted-foreground">{type}</span><span className="line-clamp-2 break-words">{ref.title}</span></>;
                return (
                  <li key={sourceRefKey(ref.kind, ref.id)} className="py-1 text-sm">
                    {status === "missing" ? (
                      <div className="grid gap-1 py-2">{label}<span className="text-xs text-muted-foreground">来源不可用</span></div>
                    ) : (
                      <Link className="grid min-h-11 gap-1 rounded-md py-2 hover:bg-accent" href={canvasSourceHref(ref)}>
                        {label}
                        <span className="text-xs text-link">{status === "error" ? "来源状态未知，尝试打开" : "打开来源"}</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <>
              <div role="group" aria-label="添加方式" className="flex gap-2">
                <Button aria-pressed={panel === "library"} variant={panel === "library" ? "secondary" : "ghost"} onClick={() => show("library")}>
                  <FileText className="mr-1 h-4 w-4" />资料库
                </Button>
                <Button aria-pressed={panel === "sticky"} variant={panel === "sticky" ? "secondary" : "ghost"} onClick={() => show("sticky")}>
                  <StickyNote className="mr-1 h-4 w-4" />写便签
                </Button>
              </div>
              {blocked || error ? <p className="text-sm text-destructive" role="alert">{blocked ? "请先处理画布的保存提示，便签文字已暂留在此窗口。" : error}</p> : null}
              {panel === "library" && (
                <CanvasMaterialPanel onInsertCard={(item) => insert({ kind: "source", item })} compact />
              )}
              {panel === "sticky" && (
                <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); insert({ kind: "sticky", text: draft }); }}>
                  <textarea
                    ref={stickyField}
                    aria-label="便签内容" placeholder="写下此刻的想法" value={draft}
                    className="min-h-28 resize-y rounded-md border border-input bg-background p-3 text-base"
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <span className="text-right text-xs tabular-nums text-muted-foreground">{draft.length} / {MOBILE_STICKY_LIMIT}</span>
                  <Button type="submit" disabled={blocked || !draft.trim() || draft.length > MOBILE_STICKY_LIMIT}>添加便签</Button>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
