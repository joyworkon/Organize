"use client";

// 资料库统一输入框（阶段 C）：写点什么、粘贴链接，或拖入文件。
// 分流口径在 lib/library/classify-capture.ts（纯函数，单测钉住）：
//   单 URL → collectReadingItem；多 URL → 逐条 collect；文字夹带 URL → 完整文字存速记
//   + toast 动作「另存其中链接」；≤5000 字纯文本 → 速记；>5000 字 → 确定性物料切块
//   （不截断，超 4 万字符明确报错）。
// IME 防误提交（F01 同款 isImeComposing 守卫）、草稿（lib/memos/draft.ts，入口 "library" 与旧 "main"）、
// 提交互斥、速记离线队列与幂等 id 全部沿用既有链路（lib/memos/save-memo.ts）。
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Link2, Paperclip, PenLine } from "@/components/icons";
import { toast, dismiss as dismissToast } from "@/hooks/use-toast";
import { isImeComposing } from "@/lib/input/submit-guard";
import { classifyCapture, CAPTURE_MEMO_MAX_LENGTH, instantPasteUrls } from "@/lib/library/classify-capture";
import { collectReadingItem, collectResultToast } from "@/lib/reading/collect";
import { useMemoComposer, MemoSaveActions } from "./memo-submission";
import { textToMaterialResult } from "@/lib/materials/text-material";
import { materialFingerprint } from "@/lib/materials/article";
import { parseMemoTags } from "@/lib/memos/tags";
import { emitDataChanged } from "@/lib/desktop/notch";
import { LinkReceipts, type LinkBatch } from "./link-receipts";
import { readingPlatform, websiteName } from "@/lib/reading/platform";
import { copyPictures, pictureCopySummary } from "@/lib/reading/copy-pictures";
import { IMAGE_COPY_HINT } from "@/lib/reading/image-sources";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export interface UnifiedCaptureHandle {
  focus(): void;
}

export interface UnifiedCaptureProps {
  /** 任意内容入库成功后回调（页面刷新各视图） */
  onCaptured?: () => void;
  /** 由 LibraryAccountBoundary 注入的当前账号；换号时整个组件按 key 重建 */
  userId?: string | null;
  importsOpen?: boolean;
  onToggleImports?: () => void;
}

/** 文件拖入统一输入框默认保留原件，FileImport 持续监听。 */
export const IMPORT_FILES_EVENT = "organize:import-files";

function supportsBackup(url: string): boolean {
  const platform = readingPlatform(new URL(url).hostname);
  return platform === "wechat" || platform === "xiaohongshu" || platform === "x";
}

export const UnifiedCapture = forwardRef<UnifiedCaptureHandle, UnifiedCaptureProps>(
  function UnifiedCapture({ onCaptured, userId: boundUserId, importsOpen, onToggleImports }, ref) {
    const supabase = useMemo(() => createClient(), []);
    const [userId, setUserId] = useState<string | null>(boundUserId ?? null);
    /** 卸载（换号 remount）后为 false：停止剩余批量收集，旧 toast 动作失效 */
    const aliveRef = useRef(true);
    const toastIdsRef = useRef<Set<string>>(new Set());
    useEffect(() => {
      aliveRef.current = true;
      const ids = toastIdsRef.current;
      return () => {
        aliveRef.current = false;
        // 清掉本实例弹出的 toast（含「另存其中链接」按钮），旧账号的动作不再可点
        ids.forEach((id) => dismissToast(id));
        ids.clear();
      };
    }, []);
    const notify = useCallback((props: Parameters<typeof toast>[0]) => {
      if (!aliveRef.current) return;
      const handle = toast(props);
      if (handle?.id) toastIdsRef.current.add(handle.id);
      return handle?.id;
    }, []);
    // 原速记页与资料库各有一份草稿。保留各自的存储键、提交意图和重试 ID。
    const library = useMemoComposer(userId, "library");
    const legacy = useMemoComposer(userId, "main");
    const [choice, setChoice] = useState<"library" | "main" | null>(null);
    const legacyActive = choice ? choice === "main" : !!legacy.input && !library.input;
    const { input, updateInput, clearInputIfSame, saveMemo, retry, draftFailed } = legacyActive ? legacy : library;
    const [editing, setEditing] = useState(false);
    const tags = useMemo(() => parseMemoTags(input), [input]);
    const classification = useMemo(() => classifyCapture(input), [input]);
    const isLinkList = classification.kind === "url" || classification.kind === "urls";
    const links = classification.kind === "url" ? [classification.url]
      : classification.kind === "urls" || classification.kind === "memo-with-urls" ? classification.urls : [];
    const showLinks = !legacyActive && !retry && links.length > 0;
    const [batch, setBatch] = useState<LinkBatch | null>(null);
    const [copyRequested, setCopyRequested] = useState(false);
    // 只在当前账号本次打开的资料库生效，不主动读取剪贴板，也不恢复到下次访问。
    const [instantPaste, setInstantPaste] = useState(false);
    const pasteOption = useRef<HTMLLabelElement>(null);
    const canEnablePaste = !!userId && !input && !retry && !legacyActive && !legacy.input;
    const collecting = useRef(false);
    const allowCopy = showLinks && isLinkList && process.env.NEXT_PUBLIC_MOCK_BACKEND !== "true" &&
      links.some(supportsBackup);
    const expanded = editing || !!input || !!legacy.input || legacyActive;
    const [saving, setSaving] = useState(false);
    const [coarsePointer, setCoarsePointer] = useState(false);
    const [dragging, setDragging] = useState(false);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    // blur 在按下鼠标时发生。此时折叠输入区会把下方的文章或标签移出指针，
    // 从而丢掉这次点击。点击已派发后再收起空输入区，Esc 也可主动收起。
    useEffect(() => {
      if (!editing) return;
      const close = (event: MouseEvent) => {
        if (event.target instanceof Node && pasteOption.current?.contains(event.target)) return;
        if (document.activeElement !== composerRef.current) setEditing(false);
      };
      document.addEventListener("click", close, true);
      return () => document.removeEventListener("click", close, true);
    }, [editing]);

    const onCapturedRef = useRef(onCaptured);
    onCapturedRef.current = onCaptured;

    useEffect(() => {
      if (boundUserId === undefined) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (aliveRef.current) setUserId(session?.user?.id ?? null);
        });
      }
      setCoarsePointer(window.matchMedia("(pointer: coarse)").matches);
    }, [supabase, boundUserId]);

    const focusComposer = useCallback(() => {
      const el = composerRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
    }, []);
    useImperativeHandle(ref, () => ({ focus: focusComposer }), [focusComposer]);

    // 侧栏资料库行内「+」：已在本页时经 organize:memo-compose 聚焦统一输入框
    useEffect(() => {
      const handler = () => focusComposer();
      window.addEventListener("organize:memo-compose", handler);
      return () => window.removeEventListener("organize:memo-compose", handler);
    }, [focusComposer]);

    /** 逐条收集；返回是否全部成功（saved / link-only / duplicate）。任一失败时调用方保留原稿 */
    const collectUrls = useCallback(async (urls: string[], backup = false): Promise<boolean> => {
      if (collecting.current || !aliveRef.current) return false;
      collecting.current = true;
      const results: LinkBatch["results"] = [];
      const progressId = urls.length > 1
        ? notify({ title: "正在收录 " + urls.length + " 个链接", description: "完成前请留在资料库" })
        : undefined;
      const update = (activity?: string) => {
        if (aliveRef.current) setBatch({ total: urls.length, results: [...results], activity });
      };
      try {
        for (const url of urls) {
          if (!aliveRef.current) return false;
          update("正在解析 " + websiteName(url));
          let result = await collectReadingItem(url, userId ? { expectedUserId: userId } : {});
          if (!aliveRef.current) return false;
          if (backup && supportsBackup(url) && result.status === "saved" && result.itemId && result.imageCount) {
            update("正文已保存，正在备份配图");
            try {
              const copied = await copyPictures(result.itemId);
              result = { ...result, backup: pictureCopySummary(copied), backupIncomplete: copied.remaining > 0 };
            } catch (error) {
              result = { ...result, backup: error instanceof Error ? error.message : "请在文章中重试配图备份", backupIncomplete: true };
            }
            if (!aliveRef.current) return false;
          }
          results.push({ ...result, url: result.url || url });
          if (urls.length === 1) notify({ ...collectResultToast(result), description: websiteName(url) });
          if (result.status === "saved" || result.status === "saved-link-only") onCapturedRef.current?.();
        }
        update();
        return results.every((result) => result.status !== "error");
      } finally {
        collecting.current = false;
        if (progressId && toastIdsRef.current.delete(progressId)) dismissToast(progressId);
      }
    }, [userId, notify]);

    // 失败保留完整草稿。收录期间用户续写的内容不应被完成回调抹掉。
    const saveLinkDraft = async (raw: string, urls: string[], backup = false) => {
      if (await collectUrls(urls, backup) && aliveRef.current && clearInputIfSame(raw)) {
        setCopyRequested(false);
      }
    };

    // 混合内容可先收链接，输入框仍保留个人备注，方便继续编辑或存为速记。
    const saveLinksOnly = async (urls: string[]) => {
      if (saving || collecting.current) return;
      setSaving(true);
      try { await collectUrls(urls); } finally { setSaving(false); }
    };

    const handleSubmit = async (memoOnly = false) => {
      const rawInput = input;
      if (!rawInput.trim() || saving || collecting.current) return;
      // 旧输入框允许把网址本身存成速记，不能改成抓取网页。
      // 只有纯网址需要恢复「仅存为速记」的选择。混合文字保留另存链接的入口。
      const asMemo = legacyActive || memoOnly || (isLinkList && retry);
      const cls = asMemo ? { kind: "memo" as const, text: rawInput.trim() } : classification;
      setSaving(true);
      try {
        switch (cls.kind) {
          case "url":
          case "urls": {
            await saveLinkDraft(rawInput, cls.kind === "url" ? [cls.url] : cls.urls, allowCopy && copyRequested);
            break;
          }
          case "memo":
          case "memo-with-urls": {
            const result = await saveMemo(cls.text);
            if (result.status === "error") {
              notify({ title: "保存失败", description: result.message, variant: "destructive" });
              break;
            }
            const cleared = clearInputIfSame(rawInput);
            if (!aliveRef.current) break;
            if (cleared && legacyActive) setChoice("library");
            if (result.status === "queued") {
              window.dispatchEvent(new Event("organize:memo-queued"));
              notify({ title: "当前离线，已本地保存，联网后自动同步" });
              // MemoSyncBridge 在回放成功后通知，离线时不要重新请求服务端列表。
              break;
            } else {
              notify({
                title: "已保存为速记",
                description: cls.kind === "memo-with-urls" ? "文字已完整保留，其中的链接未自动保存" : undefined,
                action: cls.kind === "memo-with-urls" ? (
                  <button
                    type="button"
                    className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                    onClick={() => { if (aliveRef.current) void saveLinksOnly(cls.urls); }}
                  >
                    另存其中链接
                  </button>
                ) : undefined,
              });
            }
            // 与 quick-add.tsx 同一合同：通知工作台/速记视图刷新；全部视图经 onCaptured 走 refreshTick
            onCapturedRef.current?.();
            window.dispatchEvent(new CustomEvent("organize:memos-synced"));
            void emitDataChanged({ topic: "memos", origin: "main" });
            break;
          }
          case "text-material": {
            try {
              const result = textToMaterialResult(cls.text);
              const key = await materialFingerprint({ files: [], text: cls.text, mode: "organize" });
              const saved = await collectReadingItem({
                kind: "material",
                key,
                result,
                sources: ["统一输入框粘贴的长文本"],
              }, userId ? { expectedUserId: userId } : {});
              notify(collectResultToast(saved));
              if (saved.status === "saved" || saved.status === "saved-link-only") {
                clearInputIfSame(rawInput);
                onCapturedRef.current?.();
              } else if (saved.status === "duplicate") {
                clearInputIfSame(rawInput);
              }
            } catch (error) {
              notify({
                title: error instanceof Error ? error.message : "保存失败",
                variant: "destructive",
              });
            }
            break;
          }
        }
      } finally {
        setSaving(false);
      }
    };

    return (
      <div
        className={cn(
          "rounded-2xl border bg-card px-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
          dragging && "border-primary bg-accent"
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const dropped = Array.from(event.dataTransfer.files);
          if (dropped.length) {
            window.dispatchEvent(new CustomEvent(IMPORT_FILES_EVENT, { detail: { files: dropped } }));
          }
        }}
      >
        {/* 先让装饰图标留出空间，单行提示和导入操作始终可用。 */}
        <div className="flex min-w-0 items-start gap-2 [container-type:inline-size]">
          <PenLine className="mt-3.5 h-4 w-4 shrink-0 text-muted-foreground [@container(max-width:14rem)]:hidden" />
          <textarea
            ref={composerRef}
            value={input}
            onFocus={() => setEditing(true)}
            onPaste={(event) => {
              if (!instantPaste || !canEnablePaste || saving || collecting.current ||
                  event.currentTarget.value || event.clipboardData.files.length) return;
              const raw = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
              const urls = instantPasteUrls(raw);
              if (!urls.length) return;
              event.preventDefault();
              setChoice("library");
              setCopyRequested(false);
              updateInput(raw);
              setSaving(true);
              void saveLinkDraft(raw, urls).finally(() => setSaving(false));
            }}
            onChange={(e) => {
              setChoice(legacyActive ? "main" : "library");
              setCopyRequested(false);
              updateInput(e.target.value);
            }}
            onKeyDown={(e) => {
              // F01：输入法组合态（中文选字）的 Enter 不作提交
              if (isImeComposing(e)) return;
              if (e.key === "Escape") {
                setEditing(false);
                e.currentTarget.blur();
              }
              if (e.key === "Enter") {
                const submit = !e.shiftKey && (e.metaKey || e.ctrlKey || !coarsePointer);
                if (!submit) return; // Shift+Enter / 触屏 Enter：换行
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={legacyActive ? "继续写速记" : instantPaste && canEnablePaste ? "粘贴链接即收录" : "写速记或粘贴链接"}
            aria-label="资料库统一输入"
            aria-describedby={showLinks ? "capture-link-info" : undefined}
            rows={expanded ? (showLinks || (canEnablePaste && instantPaste) ? 2 : 3) : 1}
            className="min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-muted-foreground focus-visible:!outline-none md:text-sm"
          />
          {onToggleImports && (
            <button type="button" className={cn(
              "-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm hover:bg-accent",
              importsOpen ? "bg-muted text-foreground" : "text-muted-foreground"
            )} aria-expanded={!!importsOpen} aria-controls="library-imports"
              aria-label="导入文件或识别整理" onClick={onToggleImports}>
              <Paperclip className="h-4 w-4 [@container(max-width:14rem)]:hidden" />导入
            </button>
          )}
        </div>
        {expanded && (
          <div className={cn("flex flex-wrap items-center justify-end gap-2 pb-2", showLinks && "border-t pt-2")}>
          {canEnablePaste && (
            <label ref={pasteOption} className="mr-auto inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs md:min-h-8">
              <Checkbox aria-label="粘贴即收录" checked={instantPaste} disabled={saving}
                onCheckedChange={(value) => {
                  setInstantPaste(value === true);
                  composerRef.current?.focus({ preventScroll: true });
                }} />
              粘贴即收录
            </label>
          )}
          {showLinks && (
          <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-5 text-muted-foreground">
            <span id="capture-link-info" className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
              <Link2 className="h-4 w-4 shrink-0" />
              {links.length === 1 ? websiteName(links[0]) : links.length + " 个链接"}
              {isLinkList ? " · 保存时提取正文和配图" : " · 默认保留全文为速记"}
            </span>
            {allowCopy && (
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 md:min-h-8">
                <Checkbox disabled={saving} checked={copyRequested} onCheckedChange={(value) => setCopyRequested(value === true)} />
                同时备份配图
              </label>
            )}
          </div>
          )}
            {(legacy.input || legacyActive) && (
              <div className="mr-auto flex flex-wrap items-center gap-2 text-xs">
                {legacyActive && <span className="text-muted-foreground">原速记草稿 · 仅存速记</span>}
                <button type="button" className="min-h-11 underline underline-offset-4 md:min-h-8" disabled={saving}
                  onClick={() => {
                    setChoice(legacyActive ? "library" : "main");
                    composerRef.current?.focus();
                  }}>
                  {legacyActive ? "切换到资料库输入" : "切换到原速记草稿"}
                </button>
              </div>
            )}
            {tags.length > 0 && !isLinkList && (
              <span className="mr-auto min-w-0 truncate text-xs text-muted-foreground">
                {tags.map((tag) => `#${tag}`).join(" ")}
              </span>
            )}
            {input.length > CAPTURE_MEMO_MAX_LENGTH * 0.9 && (!isLinkList || legacyActive) && (
              <span className="text-[11px] text-muted-foreground">
                {input.length > CAPTURE_MEMO_MAX_LENGTH && !legacyActive
                  ? "超长文本将作为物料保存（上限 4 万字符）"
                  : `${input.length}/${CAPTURE_MEMO_MAX_LENGTH}`}
              </span>
            )}
            {isLinkList && !legacyActive && !retry && input.trim().length <= CAPTURE_MEMO_MAX_LENGTH && (
              <button type="button" className="min-h-11 rounded-md px-2 text-sm text-muted-foreground hover:bg-accent md:min-h-8"
                disabled={saving} onClick={() => void handleSubmit(true)}>
                仅存为速记
              </button>
            )}
            {showLinks && !isLinkList && (
              <button type="button" className="min-h-11 rounded-lg px-2 text-sm text-muted-foreground hover:bg-accent md:min-h-8"
                disabled={saving} onClick={() => void saveLinksOnly(links)}>
                单独收录链接
              </button>
            )}
            <MemoSaveActions
              input={input}
              retry={retry}
              label={isLinkList && !legacyActive ? "保存到稍后读" : showLinks ? "保存速记" : "保存"}
              draftFailed={draftFailed}
              saving={saving}
              disabled={legacyActive && input.trim().length > CAPTURE_MEMO_MAX_LENGTH}
              onSave={() => void handleSubmit()}
            />
            {allowCopy && copyRequested && <p className="w-full text-xs leading-5 text-muted-foreground">{IMAGE_COPY_HINT}</p>}
            {canEnablePaste && instantPaste && (
              <p className="w-full text-xs leading-5 text-muted-foreground">
                仅限本页空输入框。粘贴完整网址或平台分享文案会直接保存，图片保留原链接。
              </p>
            )}
          </div>
        )}
        {batch && <LinkReceipts batch={batch} close={() => setBatch(null)} />}
      </div>
    );
  }
);
