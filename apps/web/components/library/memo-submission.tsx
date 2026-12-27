"use client";

import { useEffect, useRef, useState } from "react";
import { browserMemoStorage, clearMemoDraft, loadMemoDraft, saveMemoDraft } from "@/lib/memos/draft";
import { Button } from "@/components/ui/button";
import { Loader2 } from "@/components/icons";
import { toast } from "@/hooks/use-toast";
import { submitMemo, type SubmitMemoResult } from "@/lib/memos/save-memo";

type Attempt = { userId: string; content: string; memoId: string };

/** 两个入口共享确认条件。原文重试沿用相同 ID，防止服务端已写入但响应丢失时重复创建。 */
export function useMemoComposer(userId: string | null, entry: "library" | "main") {
  const [input, setInput] = useState("");
  const [draftFailed, setDraftFailed] = useState(false);
  const inputRef = useRef("");
  const restored = useRef(false);
  useEffect(() => {
    if (!userId || restored.current) return;
    restored.current = true;
    const draft = loadMemoDraft(browserMemoStorage, userId, entry);
    if (draft && !inputRef.current) {
      inputRef.current = draft;
      setInput(draft);
    }
  }, [userId, entry]);

  const updateInput = (text: string) => {
    inputRef.current = text;
    setInput(text);
    if (userId) setDraftFailed(!saveMemoDraft(browserMemoStorage, userId, entry, text));
  };

  // 保存期间可能已续写，另一标签页也可能更新同一份草稿。
  const clearInputIfSame = (submitted: string) => {
    if (inputRef.current !== submitted) return false;
    inputRef.current = "";
    setInput("");
    setDraftFailed(false);
    if (userId && loadMemoDraft(browserMemoStorage, userId, entry) === submitted) {
      clearMemoDraft(browserMemoStorage, userId, entry);
    }
    return true;
  };

  const [failed, setFailed] = useState<Attempt | null>(null);
  const retry = failed?.userId === userId && failed?.content === input.trim();

  const saveMemo = async (raw: string): Promise<SubmitMemoResult> => {
    if (!userId) return { status: "error", message: "尚未确认当前账户，请稍后重试" };
    const content = raw.trim();
    const attempt = failed?.userId === userId && failed.content === content
      ? failed
      : { userId, content, memoId: crypto.randomUUID() };
    const result = await submitMemo(attempt);
    if (result.status === "queued" && !result.persisted) {
      setFailed(attempt);
      return {
        status: "error",
        message: "本地存储不可用，原文已保留在输入框，请复制或联网后重试",
      };
    }
    setFailed(result.status === "error" ? attempt : null);
    return result;
  };
  return { input, updateInput, clearInputIfSame, saveMemo, retry, draftFailed };
}

interface SaveActionsProps {
  input: string;
  retry: boolean;
  label: string;
  draftFailed: boolean;
  saving: boolean;
  disabled?: boolean;
  onSave: () => void;
}

export function MemoSaveActions({ input, retry, label, draftFailed, saving, disabled, onSave }: SaveActionsProps) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(input);
      toast({ title: "已复制原文" });
    } catch {
      toast({ title: "请在输入框选中原文后复制", variant: "destructive" });
    }
  };

  return (
    <>
      {draftFailed && input && (
        <span role="status" className="text-xs text-destructive">草稿未能写入本机，请先复制或保存</span>
      )}
      {(retry || (draftFailed && input)) && (
        <Button type="button" size="sm" variant="outline" className="h-11 sm:h-8" onClick={copy}>
          复制原文
        </Button>
      )}
      <Button type="button" size="sm" className="h-11 sm:h-8"
        onClick={onSave} disabled={!input.trim() || saving || disabled}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : retry ? "重试" : label}
      </Button>
    </>
  );
}
