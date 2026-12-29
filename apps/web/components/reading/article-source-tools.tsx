"use client";

import { useEffect, useRef, useState } from "react";
import type { ReadingItem, ScrapeResult } from "@organize/shared";
import { ExternalLink, Loader2, RotateCw, ClipboardPaste } from "@/components/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { showConfirm } from "@/components/ui/prompt-dialog";
import { h, makeExcerpt } from "@/lib/imports/html";
import { IMPORT_MAX_OUTPUT_CHARS } from "@/lib/imports/budgets";
import { readingBodyKind } from "@/lib/reading/reading-layout";
import { isPublicPreview } from "@/lib/reading/source";
import { scrapeUrl } from "@/lib/scraper/client";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

type ArticleContent = Pick<ScrapeResult, "content" | "excerpt" | "title"> & Partial<Pick<ScrapeResult, "cover_image" | "previewOnly">>;

function describe(html: string | null) {
  const template = document.createElement("template");
  template.innerHTML = html || "";
  const count = template.content.textContent?.trim().length ?? 0;
  return count + " 字、" + template.content.querySelectorAll("img[src]").length + " 张图";
}

const CHANGED = "文章已更新，请刷新后查看";

/** 按文章 id 挂载，切页后丢弃过期结果。手工补录与重抓共用版本检查，保留阅读进度、标签和手写标题。 */
export function ArticleSourceTools({ item, empty, canWrite, onChanged }: {
  item: ReadingItem;
  empty: boolean;
  canWrite: boolean;
  onChanged: (patch: Partial<ReadingItem>) => void;
}) {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState(item.title === item.url ? "" : item.title || "");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const canRename = !item.title?.trim() || item.title === item.url;
  const preview = isPublicPreview(item.content);

  async function save(manual: boolean) {
    if (!canWrite || pending || (manual && ((!empty && !preview) || !text.trim() || text.length > IMPORT_MAX_OUTPUT_CHARS))) return;
    setPending(true);
    setError("");
    try {
      const plain = text.trim().replace(/\r\n?/g, "\n");
      const title = manualTitle.trim() || plain.split("\n")[0].slice(0, 80);
      const data: ArticleContent = manual
        ? { title, content: plain.split(/\n{2,}/).map(h.paragraph).join(""), excerpt: makeExcerpt(plain, title) }
        : await scrapeUrl(item.url, { force: true });
      if (!active.current) return;
      if (readingBodyKind(data.content) === "empty") throw new Error("没有可保存的正文或图片");
      if (!empty && !manual) {
        if (data.content === item.content) { toast({ title: "正文没有变化" }); return; }
        const ok = await showConfirm({
          title: "用新提取的内容更新正文？",
          description: "现有 " + describe(item.content) + "，新内容 " + describe(data.content) + "。" +
            (data.previewOnly ? "网站只返回了部分预览。" : "") +
            "原有配图地址将被替换，部分高亮可能需要重新定位。取消可保留当前版本。",
          confirmText: "更新正文",
        });
        if (!ok || !active.current) return;
      }
      const patch: Partial<ReadingItem> = { content: data.content, excerpt: data.excerpt ?? null };
      if (data.cover_image) patch.cover_image = data.cover_image;
      if (canRename && data.title?.trim()) patch.title = data.title;
      // 读取内容做比较，查询 URL 只携带版本号，避免长文超长或出现在日志中。
      const client = createClient();
      const row = () => client.from("reading_items");
      const { data: latest, error: readError } = await row()
        .select("url, title, content, excerpt, cover_image, updated_at")
        .eq("user_id", item.user_id).eq("id", item.id).is("deleted_at", null).maybeSingle();
      if (!active.current) return;
      if (readError) throw new Error("无法检查文章版本，请重试");
      if (!latest || latest.url !== item.url || latest.content !== item.content || latest.title !== item.title ||
        latest.excerpt !== item.excerpt || latest.cover_image !== item.cover_image) throw new Error(CHANGED);
      const query = row().update(patch).eq("user_id", item.user_id).eq("id", item.id).is("deleted_at", null);
      const result = await (latest.updated_at == null ? query.is("updated_at", null)
        : query.eq("updated_at", latest.updated_at)).select("id").maybeSingle();
      if (!active.current) return;
      if (result.error) throw new Error("保存正文失败，请重试");
      if (!result.data) throw new Error(CHANGED);
      onChanged(patch);
      setOpen(false);
      toast({ title: manual ? "已补全正文" : data.previewOnly ? "已保存公开预览" : "已重新抓取正文" });
    } catch (reason) {
      if (!active.current) return;
      const message = reason instanceof Error ? reason.message : "无法保存正文，请重试";
      setError(message);
      if (!manual) toast({ title: message, variant: "destructive" });
    } finally {
      if (active.current) setPending(false);
    }
  }

  if (!empty && !preview) return canWrite && (
    <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent md:min-h-8"
      onClick={() => void save(false)} disabled={pending}>
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}
      {pending ? "正在抓取" : "重新抓取"}
    </button>
  );
  return (
    <section className="mb-4 w-full space-y-2 rounded-xl border bg-muted/30 px-4 py-4 text-sm">
      <p className="font-medium">{preview ? "仅保存了公开预览" : "仅保存了链接"}</p>
      <p className="text-muted-foreground">{preview ? "原站返回的文字或图片可能不完整。" : "暂无正文。网站可能需要登录或验证。"}{canWrite ? "可以重试，或从原文复制文字补全。" : "可打开原文阅读。"}</p>
      <div className="flex flex-wrap gap-2">
        <a className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11")}
          href={item.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />打开原文
        </a>
        {canWrite && (
          <>
            <Button size="sm" className="min-h-11" variant="ghost" disabled={pending} onClick={() => void save(false)}>
              {pending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RotateCw className="mr-1.5 h-3.5 w-3.5" />}
              重新抓取
            </Button>
            <Button size="sm" className="min-h-11" variant="ghost" disabled={pending} onClick={() => { setOpen(true); setError(""); }}>
              <ClipboardPaste className="mr-1.5 h-3.5 w-3.5" />粘贴正文
            </Button>
          </>
        )}
      </div>
      {error && !open && <p role="status" className="text-destructive">{error}</p>}
      <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>补全正文</DialogTitle>
            <DialogDescription>{preview ? "粘贴的文字将替换预览和预览配图，部分高亮可能需要重新定位。" : "以纯文本保存。"}保留原文链接、标签和阅读记录。</DialogDescription>
          </DialogHeader>
          {canRename && <label className="grid gap-2 text-sm">标题
            <Input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} disabled={pending} maxLength={200} placeholder="留空时取正文首行" />
          </label>}
          <label className="grid gap-2 text-sm">文章正文
            <textarea value={text} disabled={pending} onChange={(e) => setText(e.target.value)}
              className="min-h-40 w-full resize-y rounded-lg border border-input bg-background p-3 text-base md:text-sm"
              placeholder="在这里粘贴从原文复制的文字" />
          </label>
          {text.length > IMPORT_MAX_OUTPUT_CHARS && <p className="text-sm text-destructive">超过 {IMPORT_MAX_OUTPUT_CHARS} 字，请缩短后重试。</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={pending || !text.trim() || text.length > IMPORT_MAX_OUTPUT_CHARS} onClick={() => void save(true)}>
              {pending ? "保存中…" : preview ? "替换预览" : "保存正文"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
