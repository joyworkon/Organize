"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Highlight, ReadingItem } from "@organize/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { fullTextRows, planFullText, saveFullText } from "@/lib/reading/full-text-note";
import { readingSourceLabel } from "@/lib/reading/source";
import { createClient } from "@/lib/supabase/client";
import { htmlToTextParagraphs } from "@/lib/tiptap-utils";

interface Props {
  item: ReadingItem;
  highlights: Highlight[];
  onClose: () => void;
}

export function FullTextDialog({ item, highlights, onClose }: Props) {
  const router = useRouter();
  const [includeHighlights, setIncludeHighlights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const batch = useRef<ReturnType<typeof fullTextRows> | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const paragraphs = useMemo(() => htmlToTextParagraphs(item.content || ""), [item.content]);
  const plan = useMemo(() => {
    try {
      return { parts: planFullText(item.id, paragraphs, includeHighlights ? highlights : []), error: "" };
    } catch (e) {
      return { parts: [], error: e instanceof Error ? e.message : "暂时无法分篇" };
    }
  }, [highlights, includeHighlights, item.id, paragraphs]);
  const count = plan.parts.length;

  async function submit() {
    if (busy.current || !count) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const client = createClient();
      const { data: { user } } = await client.auth.getUser();
      if (!user || (batch.current && batch.current[0].user_id !== user.id)) {
        setError("请使用原账号登录后再试。");
        return;
      }
      batch.current ??= fullTextRows(item, plan.parts, user.id);
      if (!await saveFullText(client, batch.current)) throw new Error();
      if (!mounted.current) return;
      toast({ title: "已导入 " + batch.current.length + " 篇笔记" });
      onClose();
      router.push("/notes/" + batch.current[0].id);
    } catch {
      setError("无法确认全部笔记已保存。请在此重试，或先到笔记列表核对。");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy.current) onClose(); }}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-md" hideCloseButton={saving}>
        <DialogHeader>
          <DialogTitle>导入全文</DialogTitle>
          <DialogDescription>新建独立笔记，保留原文和已有读书笔记。图片和网页排版仍可在原文查看。</DialogDescription>
        </DialogHeader>
        <div className="space-y-1 rounded-xl bg-muted p-3 text-sm">
          <p className="line-clamp-2 break-words font-medium">{item.title || "无标题文章"}</p>
          <p className="break-all text-muted-foreground">{readingSourceLabel(item.url) || "阅读库"} · 正文 {paragraphs.length} 段</p>
        </div>
        {!!highlights.length && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-foreground" checked={includeHighlights}
              disabled={saving || !!batch.current} onChange={(e) => setIncludeHighlights(e.target.checked)} />
            附上 {highlights.length} 条高亮及批注
          </label>
        )}
        <p className="text-sm" aria-live="polite">
          {plan.error || (count > 1 ? "内容较长，将按顺序分为 " + count + " 篇笔记，每篇都带有来源和翻页链接。"
            : count ? "将生成 1 篇笔记，附上来源链接。" : "暂无可导入的正文文字。")}
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button className="min-h-11" variant="outline" onClick={onClose} disabled={saving}>取消</Button>
          <Button className="min-h-11" onClick={submit} disabled={saving || !count}>
            {saving ? "正在导入…" : error ? "重试导入" : count > 1 ? "分篇导入" : "确认导入"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
