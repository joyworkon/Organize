"use client";

// 资料库（阶段 C）：稍后读 + 速记融合后的统一入口。五个视图：
//   全部（统一游标列表，双源卡片）/ 稍后读（原阅读库能力）/ 速记（原速记页能力）。
// 统一输入框在页顶各视图共用；旧 /memos、/inbox 重定向兼容（query 透传）。
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { PageSearch } from "@/components/layout/page-search";
import { UnifiedCapture, type UnifiedCaptureHandle } from "@/components/library/unified-capture";
import { UnifiedView } from "@/components/library/unified-view";
import { ReadingView } from "@/components/library/reading-view";
import { MemosView } from "@/components/library/memos-view";
import { FilesView } from "@/components/library/files-view";
import { CollectionsView } from "@/components/collections/collections-view";
import { LibraryAccountBoundary } from "@/components/library/library-account-boundary";
import { FileImport } from "@/components/library/file-import";
import { MaterialImport } from "@/components/reading/material-import";
import { useHotkey, hasOpenDialog } from "@/lib/hooks/use-hotkey";
import { cn } from "@/lib/utils";
import { Library } from "@/components/icons";

type LibraryView = "all" | "reading" | "memos" | "files" | "collections";

const viewTabs: { value: LibraryView; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "reading", label: "稍后读" },
  { value: "memos", label: "速记" },
  { value: "files", label: "文件" },
  { value: "collections", label: "集合" },
];

/** ?view= 归一化：缺省 all；memo 是 memos 的历史别名（旧链接兼容） */
function normalizeView(raw: string | null): LibraryView {
  if (raw === "reading") return "reading";
  if (raw === "memos" || raw === "memo") return "memos";
  if (raw === "files") return "files";
  if (raw === "collections") return "collections";
  return "all";
}

export default function LibraryPage() {
  // useSearchParams 需要 Suspense 边界（与 tasks 页同一模式）
  return (
    <Suspense fallback={<div className="grid h-screen place-items-center text-muted-foreground">加载中…</div>}>
      <LibraryAccountBoundary>{(userId) => <LibraryPageInner userId={userId} />}</LibraryAccountBoundary>
    </Suspense>
  );
}

function LibraryPageInner({ userId }: { userId: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = normalizeView(searchParams.get("view"));
  const [tabStopView, setTabStopView] = useState(view);
  useEffect(() => setTabStopView(view), [view]);
  // 集合详情深链：/library?view=collections&collection=<id>
  const collectionId = searchParams.get("collection");
  const setCollectionId = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("collection", id);
      else params.delete("collection");
      router.replace(params.toString() ? `${pathname}?${params.toString()}` : pathname, {
        scroll: false,
      });
    },
    [searchParams, router, pathname],
  );

  const [importsOpen, setImportsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const unifiedRef = useRef<UnifiedCaptureHandle>(null);
  // 统一输入框/物料导入入库后递增，挂载中的视图据此刷新
  const [refreshTick, setRefreshTick] = useState(0);
  const bumpRefresh = useCallback(() => setRefreshTick((t) => t + 1), []);

  // 页面统一注册 Esc：先看视图是否消费（稍后读多选退出），否则清空搜索
  const escapeHandlerRef = useRef<(() => boolean) | null>(null);
  const registerEscape = useCallback((handler: (() => boolean) | null) => {
    escapeHandlerRef.current = handler;
  }, []);

  // 页面快捷键：/ 聚焦搜索、Esc 退出多选或清空搜索（弹层打开时让位）
  useHotkey([
    {
      key: "/",
      ctrlKey: false,
      metaKey: false,
      handler: () => { if (!hasOpenDialog()) searchInputRef.current?.focus(); },
    },
    {
      key: "escape",
      ctrlKey: false,
      metaKey: false,
      handler: () => {
        if (hasOpenDialog()) return;
        if (escapeHandlerRef.current?.()) return;
        if (search) setSearch("");
      },
    },
  ]);

  // 速记视图空态的「清空搜索」按钮经事件上抛（search state 在页面层）
  useEffect(() => {
    const clear = () => setSearch("");
    window.addEventListener("organize:page-search-clear", clear);
    return () => window.removeEventListener("organize:page-search-clear", clear);
  }, []);

  // ?compose=1（侧栏资料库行内「+」）：聚焦统一输入框后抹掉参数（保留其他筛选）
  useEffect(() => {
    if (searchParams.get("compose") !== "1") return;
    const timer = setTimeout(() => {
      unifiedRef.current?.focus();
      const params = new URLSearchParams(searchParams.toString());
      params.delete("compose");
      window.history.replaceState(null, "", `${pathname}${params.size ? `?${params}` : ""}`);
    }, 120);
    return () => clearTimeout(timer);
  }, [searchParams, pathname]);

  const setView = (next: LibraryView) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("view");
    else params.set("view", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const searchPlaceholder =
    view === "memos"
      ? "搜索速记（正文 / 标签）"
      : view === "reading"
        ? "搜索稍后读（标题 / 标签）"
        : view === "files"
          ? "搜索已加载文件（文件名）"
          : view === "collections"
            ? collectionId
              ? "搜索集合内容"
              : "搜索已加载集合（名称）"
            : "搜索资料库（标题 / 正文 / 标签）";

  return (
    <div className="space-y-2 md:space-y-4">
      <PageHeader
        icon={Library}
        title="资料库"
        search={
          <PageSearch
            ref={searchInputRef}
            value={search}
            onChange={setSearch}
            placeholder={searchPlaceholder}
          />
        }
      />

      <UnifiedCapture
        ref={unifiedRef}
        userId={userId}
        onCaptured={bumpRefresh}
        importsOpen={importsOpen}
        onToggleImports={() => setImportsOpen((open) => !open)}
      />
      {/* 折叠不卸载，拖入文件时仍能接收事件，收起再展开也保留进度与失败重试。 */}
      <div id="library-imports" hidden={!importsOpen}>
        <div className="grid min-w-0 grid-cols-1 gap-2 xl:grid-cols-2">
          <FileImport onImported={bumpRefresh} onBegin={() => setImportsOpen(true)} compact={view !== "files"} />
          <MaterialImport onAdded={bumpRefresh} />
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b md:gap-4" role="tablist" aria-label="资料库视图">
        {viewTabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            id={`library-tab-${tab.value}`}
            aria-controls="library-panel"
            aria-selected={view === tab.value}
            tabIndex={tabStopView === tab.value ? 0 : -1}
            onClick={() => {
              setTabStopView(tab.value);
              setView(tab.value);
            }}
            onKeyDown={(event) => {
              const index = viewTabs.findIndex((entry) => entry.value === tab.value);
              const nextIndex = event.key === "ArrowRight"
                ? (index + 1) % viewTabs.length
                : event.key === "ArrowLeft"
                  ? (index - 1 + viewTabs.length) % viewTabs.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? viewTabs.length - 1
                      : null;
              if (nextIndex === null) return;
              event.preventDefault();
              const nextView = viewTabs[nextIndex].value;
              setTabStopView(nextView);
              setView(nextView);
              document.getElementById(`library-tab-${nextView}`)?.focus();
            }}
            className={cn(
              "min-h-11 min-w-11 flex-1 whitespace-nowrap border-b-2 px-1 text-sm font-medium transition-colors focus-visible:outline-offset-[-3px] md:min-h-9 md:flex-none",
              view === tab.value
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div id="library-panel" role="tabpanel" aria-labelledby={`library-tab-${view}`}>
        {view === "all" ? (
          <UnifiedView search={search} refreshTick={refreshTick} />
        ) : view === "reading" ? (
          <ReadingView search={search} refreshTick={refreshTick} registerEscape={registerEscape} />
        ) : view === "files" ? (
          <FilesView search={search} refreshTick={refreshTick} onImported={bumpRefresh} />
        ) : view === "collections" ? (
          <CollectionsView search={search} collectionId={collectionId} onCollectionIdChange={setCollectionId} />
        ) : (
          <MemosView userId={userId} search={search} />
        )}
      </div>
    </div>
  );
}
