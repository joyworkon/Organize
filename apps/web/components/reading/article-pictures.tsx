"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { showConfirm } from "@/components/ui/prompt-dialog";
import { ChevronLeft, ChevronRight, Image as ImageIcon, ArrowDownToLine, Loader2 } from "@/components/icons";
import { toast } from "@/hooks/use-toast";
import { copyPictures, pictureCopySummary, type PictureCopy } from "@/lib/reading/copy-pictures";
import { canCopyPicture, IMAGE_COPY_HINT, MAX_PICTURES_PER_COPY } from "@/lib/reading/image-sources";

type Photo = { src: string; alt: string };

export function ArticlePictures({ root, html, itemId, canCopy, onCopied }: {
  root: HTMLElement | null;
  html: string;
  itemId: string;
  canCopy: boolean;
  onCopied: (result: PictureCopy) => void;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [index, setIndex] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const alive = useRef(true);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  // 不包裹正文节点，保持高亮锚点和原有图片链接。键盘用户可从「配图」按钮浏览全部。
  useEffect(() => {
    const list = Array.from(root?.querySelectorAll<HTMLImageElement>("img[src]") || []);
    setPhotos(list.map((img) => ({ src: img.currentSrc || img.src, alt: img.alt })));
    const open = (event: MouseEvent) => {
      if (!(event.target instanceof HTMLImageElement) || event.target.closest("a, button")) return;
      const position = list.indexOf(event.target);
      if (position >= 0) setIndex(position);
    };
    root?.addEventListener("click", open);
    return () => { root?.removeEventListener("click", open); };
  }, [root, html]);

  useEffect(() => {
    setFailed(false);
    setZoom(false);
    if (view.current) { view.current.scrollTop = 0; view.current.scrollLeft = 0; }
  }, [index, photos]);

  const current = index == null ? null : photos[index];
  const step = (delta: number) => setIndex((i) => i == null ? null : (i + delta + photos.length) % photos.length);
  const copy = async () => {
    if (busy || !canCopy) return;
    const ok = await showConfirm({
      title: "备份原文配图？",
      description: IMAGE_COPY_HINT + " 每次最多 " + MAX_PICTURES_PER_COPY + " 张，失败的图片仍使用原地址。",
      confirmText: "备份配图",
    });
    if (!ok || !alive.current) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await copyPictures(itemId);
      if (!alive.current) return;
      onCopied(result);
      setMessage(pictureCopySummary(result));
      toast({ title: pictureCopySummary(result) });
    } catch (error) {
      if (alive.current) setMessage(error instanceof Error ? error.message : "配图备份未确认，请稍后重试");
    } finally { if (alive.current) setBusy(false); }
  };
  if (!photos.length) return null;
  return (
    <>
      <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent md:min-h-8"
        onClick={() => setIndex(0)}>
        <ImageIcon className="h-3.5 w-3.5" />{photos.length} 张配图
      </button>
      {canCopy && process.env.NEXT_PUBLIC_MOCK_BACKEND !== "true" && photos.some((photo) => canCopyPicture(photo.src)) && (
        <button type="button" disabled={busy} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent md:min-h-8"
          onClick={() => void copy()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowDownToLine className="h-3.5 w-3.5" />}
          {busy ? "备份中…" : "备份配图"}
        </button>
      )}
      {message && <span role="status" className="w-full text-xs text-muted-foreground">{message}</span>}
      <Dialog open={!!current} onOpenChange={(open) => { if (!open) setIndex(null); }}>
        {current && <DialogContent className="w-[96vw] max-w-5xl gap-3 p-3" onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            event.stopPropagation();
            step(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}>
          <DialogTitle className="px-1 py-2 text-base">文章配图</DialogTitle>
          <DialogDescription className="sr-only">使用左右方向键切换图片，点击图片放大。</DialogDescription>
          <div ref={view} className="grid h-[min(60dvh,640px)] min-w-0 items-center overflow-auto rounded-xl bg-muted/50">
            {failed ? <p className="p-6 text-center text-sm text-muted-foreground">图片暂时无法加载，可打开原文查看或重新抓取。</p> : (
              <button type="button" aria-label={zoom ? "适应窗口" : "放大图片"} aria-pressed={zoom}
                className={zoom ? "w-max min-w-full cursor-zoom-out" : "w-full cursor-zoom-in"} onClick={() => setZoom(!zoom)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={current.src} src={current.src} alt={current.alt || "文章配图"} referrerPolicy="no-referrer"
                  className={zoom ? "mx-auto max-w-none" : "mx-auto max-h-[min(60dvh,640px)] max-w-full object-contain"}
                  onError={() => setFailed(true)} />
              </button>
            )}
          </div>
          <div className="flex items-center justify-center gap-4">
            <Button variant="ghost" className="h-11 w-11" size="icon" aria-label="上一张图片" disabled={photos.length < 2} onClick={() => step(-1)}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <span aria-live="polite" className="max-w-[60%] truncate text-sm tabular-nums">
              {current.alt && current.alt.slice(0, 50) + " · "}{(index ?? 0) + 1} / {photos.length}
            </span>
            <Button variant="ghost" className="h-11 w-11" size="icon" aria-label="下一张图片" disabled={photos.length < 2} onClick={() => step(1)}>
              <ChevronRight className="h-5 w-5" />
            </Button>
          </div>
        </DialogContent>}
      </Dialog>
    </>
  );
}
