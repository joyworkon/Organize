"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Editor, JSONContent } from "@tiptap/core";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";
import { fetchArticleHighlights } from "@/lib/reading/reading-note-choices";
import { pendingExcerpts, readingExcerptBlocks, readingHighlightHref, type LinkedExcerpt } from "@/lib/reading/reading-note";

/** 只有当前用户的默认笔记展示个人汇总。旧正文和协作文档只在用户确认后经编辑器追加。 */
export function ReadingExcerpts({ source, noteId, editor, content, canInsert }: {
  source: string;
  noteId: string;
  editor: Editor | null;
  content: JSONContent | null;
  canInsert: boolean;
}) {
  const [entries, setEntries] = useState<LinkedExcerpt[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let active = true;
    const client = createClient();
    const refresh = () => setRetry((i) => i + 1);
    void (async () => {
      try {
        const { data, error } = await client.from("reading_note_defaults").select("note_id")
          .eq("note_id", noteId).eq("reading_item_id", source).maybeSingle();
        if (error) throw error;
        const rows = data ? (await fetchArticleHighlights(client, source)).reverse() : [];
        if (active) {
          setEntries(rows);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      }
    })();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [source, noteId, retry]);

  const pending = useMemo(() => entries.length ? pendingExcerpts(content, source, noteId, entries) : [],
    [content, entries, source, noteId]);

  const append = () => {
    if (!canInsert || !editor || !editor.isEditable || editor.isDestroyed) return;
    // 点击时再以最新编辑器文档核验，防止双击或协作更新带来重复。
    const missing = pendingExcerpts(editor.getJSON(), source, noteId, entries);
    if (!missing.length) return;
    const ok = editor.commands.insertContentAt(editor.state.doc.content.size, readingExcerptBlocks(source, missing), {
      updateSelection: false,
    });
    toast(ok ? { title: `已追加 ${missing.length} 条摘录` } : { title: "未能追加摘录，请重试", variant: "destructive" });
  };

  if (failed) return (
    <div role="alert" className="flex items-center gap-2 text-sm">
      摘录加载失败
      <Button size="sm" variant="ghost" onClick={() => setRetry((i) => i + 1)}>重试</Button>
    </div>
  );
  if (!pending.length) return null;
  return (
    <section aria-label="本文新增摘录" className="my-4 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="min-h-10 font-medium" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          新增摘录 · {pending.length}　{expanded ? "收起" : "查看"}
        </button>
        <Button size="sm" variant="outline" disabled={!canInsert || !editor?.isEditable} onClick={append}>
          追加到正文
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">仅自己可见。追加到正文后，将随笔记一起分享。</p>
      {expanded && (
        <ol className="mt-2 max-h-64 divide-y overflow-y-auto">
          {pending.map((row) => (
            <li key={row.id} className="py-2">
              <Link className="block break-words leading-relaxed hover:underline" href={readingHighlightHref(source, row.id)}>
                {row.content}
              </Link>
              {row.note && <p className="mt-1 break-words text-muted-foreground">{row.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
