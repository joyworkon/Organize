"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ReadingItem } from "@organize/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, PenLine } from "@/components/icons";
import { toast } from "@/hooks/use-toast";
import { buildReadingNoteContent, readingNoteTitle } from "@/lib/reading/reading-note";
import { fetchArticleHighlights, fetchReadingChoices, type ReadingChoice } from "@/lib/reading/reading-note-choices";
import { nextReadingNoteIdAfterLookup } from "@/lib/reading/reading-note-lookup-load";
import { isInternalUrn } from "@/lib/reading/source";

export function useReadingNotes(client: SupabaseClient, item: ReadingItem | null, source: string) {
  const router = useRouter();
  const [choices, setChoices] = useState<ReadingChoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const generation = useRef(0);
  const busyRef = useRef<"load" | "action" | null>(null);
  const selected = choices.find((choice) => choice.isDefault);

  const run = useCallback(async (action: "load" | "manage" | "open" | "choose" | "new" | "independent", target?: string) => {
    // 允许用户主动操作取代首屏的后台查询，写入期间仍互斥。
    if (busyRef.current === "action" && action !== "load") return;
    const request = ++generation.current;
    busyRef.current = action === "load" ? "load" : "action";
    setBusy(true);
    try {
      if (action === "load" || action === "manage" || action === "open") {
        const rows = await fetchReadingChoices(client, source);
        if (generation.current !== request) return;
        setChoices(rows);
        setError(null);
        if (action === "load") return;
        const current = rows.find((row) => row.isDefault);
        if (action === "manage" || (rows.length && !current)) {
          setOpen(true);
          return;
        }
        if (current) {
          router.push("/notes/" + current.id);
          return;
        }
      }
      if (!item || item.id !== source) return;
      const independent = action === "independent";
      const sourceInfo = { id: item.id, title: item.title, url: item.url, isInternal: isInternalUrn(item.url) };
      const title = independent ? "随笔 · " + (item.title || "无标题文章") : readingNoteTitle(sourceInfo);
      const excerpts = independent || target ? [] : (await fetchArticleHighlights(client, source)).reverse();
      if (generation.current !== request) return;
      const content = buildReadingNoteContent(sourceInfo, excerpts);
      let noteId: string;
      if (independent) {
        const { data: { user } } = await client.auth.getUser();
        if (generation.current !== request) return;
        if (!user) throw new Error("请先登录");
        const { data, error } = await client.from("notes")
          .insert({ user_id: user.id, title, content, reading_item_id: source }).select("id").single();
        if (error || !data?.id) throw new Error("独立笔记创建失败");
        noteId = data.id;
      } else {
        const { data, error } = await client.rpc("choose_reading_note", {
          p_reading_item_id: source,
          p_note_id: target ?? null,
          p_previous_note_id: target ? selected?.id ?? null : null,
          p_title: target ? null : title,
          p_content: target ? null : content,
        });
        if (error || typeof data !== "string") {
          throw new Error(error?.code === "40001" ? "默认笔记已变化，请重试后再选择" : "未能设置读书笔记，请重试");
        }
        noteId = data;
      }
      if (generation.current !== request) return;
      setOpen(false);
      setError(null);
      router.push("/notes/" + noteId);
    } catch (cause) {
      if (generation.current !== request) return;
      const result = nextReadingNoteIdAfterLookup({
        previous: selected?.id ?? null, ok: false, error: cause instanceof Error ? cause : null,
      });
      setError(result.loadError);
      if (action !== "load") toast({ title: result.loadError || "读书笔记加载失败", variant: "destructive" });
    } finally {
      if (generation.current === request) {
        setBusy(false);
        busyRef.current = null;
      }
    }
  }, [client, source, item, router, selected?.id]);

  const invalidate = useCallback(() => { generation.current++; }, []);
  const load = useRef(run);
  useEffect(() => { load.current = run; }, [run]);
  useEffect(() => {
    setOpen(false);
    setChoices([]);
    setError(null);
    void load.current("load");
    return invalidate;
  }, [source, invalidate]);

  return {
    open: () => run("open"),
    manage: () => run("manage"),
    actions: (
      <>
        <Button size="sm" disabled={busy} onClick={() => void run(error ? "manage" : "open")} title={error || undefined}>
          {busy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <PenLine className="mr-1.5 size-3.5" />}
          {error ? "重试关联笔记" : selected ? "打开读书笔记" : choices.length ? "选择读书笔记" : "写读书笔记"}
        </Button>
        <Dialog open={open} onOpenChange={(value) => { if (!busy) setOpen(value); }}>
          <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>本文的笔记</DialogTitle>
              <DialogDescription>
                默认读书笔记汇总本文摘录。改选只改变打开和汇总的位置，保留每篇笔记的正文。
              </DialogDescription>
            </DialogHeader>
            {error && (
              <div role="alert" className="flex items-center justify-between gap-2 text-sm">
                {error}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("manage")}>重试</Button>
              </div>
            )}
            {choices.length > 0 && (
              <ul className="divide-y">
                {choices.map((row) => (
                  <li key={row.id} className="flex items-center gap-2 py-2">
                    <button
                      type="button" disabled={busy}
                      onClick={() => router.push("/notes/" + row.id)}
                      className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left text-sm hover:underline"
                    >
                      <span className="w-full truncate font-medium">{row.title || "无标题笔记"}</span>
                      <span className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString("zh-CN")}</span>
                    </button>
                    {row.isDefault ? <span className="shrink-0 text-xs text-muted-foreground">当前默认</span> : (
                      <Button size="sm" variant="outline" disabled={busy || !!error} onClick={() => void run("choose", row.id)}>
                        设为默认
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {!selected && (
                <Button disabled={busy || !!error} onClick={() => void run("new")}>新建读书笔记</Button>
              )}
              <Button variant="outline" disabled={busy || !!error} onClick={() => void run("independent")}>新建独立笔记</Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    ),
  };
}
