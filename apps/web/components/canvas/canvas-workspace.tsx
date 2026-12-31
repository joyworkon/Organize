"use client";

/**
 * 构思画布工作区（docs/idea-canvas-plan.md §5）。
 *
 * 装配：数据加载与草稿恢复 → 自动保存（串行 CAS）→ 视口/工具条/属性栏/
 * 缩放控件 → 键盘快捷键 → 智能比例触发点。所有副作用（保存、草稿、上传）
 * 都在订阅与事件处理器中，不进入 setState 更新器。
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Keyboard } from "lucide-react";
import { findCanvasContent } from "@/lib/canvas/board-find";
import { CanvasFindBar } from "./canvas-find-bar";
import { useRouter, useSearchParams } from "next/navigation";
import { selectionForFocus, withoutCanvasFocus } from "@/lib/canvas/focus-link";
import { MATERIAL_ADD_ERROR, MATERIAL_ADD_SUCCESS } from "@/lib/canvas/material-feedback";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Pencil,
  ChevronLeft,
  ChevronRight,
  ArrowDownToLine,
  Eye,
  Loader2,
  Maximize2,
  Minus,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Search,
  Undo2,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { hasOpenDialog, isTypingTarget } from "@/lib/hooks/use-hotkey";
import { previewPageStep, resolvePreviewBoardId, stepPreviewBoardId } from "@/lib/canvas/preview-nav";
import { createClient } from "@/lib/supabase/client";
import {
  CANVAS_SCHEMA_VERSION,
  createButtonBlock,
  createDividerBlock,
  createImageBlock,
  createMaterialCardBlock,
  createTextBlock,
  findBlockLocation,
  type CanvasBlock,
  type CanvasDoc,
} from "@/lib/canvas/model";
import {
  applyCanvasTemplate,
  createBoardSkeleton,
  createFreeImage,
  createFreeText,
  createFreeSticky,
  createFreeShape,
  insertBlockAtTarget,
  updateMaterialSnapshot,
  type CanvasTemplateKind,
} from "@/lib/canvas/commands";
import { hasCanvasClipboard } from "@/lib/canvas/clipboard";
import {
  applyCanvasStarterTemplate,
  canvasStarterTemplateName,
  isCanvasDocEmpty,
  type CanvasStarterTemplateId,
} from "@/lib/canvas/starter-templates";
import {
  describeInsertTarget,
  resolveInsertTarget,
  type ExplicitInsertPosition,
  type InsertTarget,
} from "@/lib/canvas/insert-target";
import { replaceImage, startImageInsert } from "@/lib/canvas/image-insert";
import { startEmbedInsert } from "@/lib/canvas/embed-insert";
import { worldCenter, worldViewportRect } from "@/lib/canvas/coords";
import {
  duplicateCanvas,
  getCanvas,
  type CanvasRow,
} from "@/lib/canvas/repository";
import { loadDraft } from "@/lib/canvas/draft";
import { bindCanvasPersistence } from "./canvas-persistence";
import { CanvasRecovery } from "./canvas-recovery";
import { isMockBackend, resolveAssetUrl, uploadCanvasImage } from "@/lib/canvas/assets";
import { membersForBoardExport } from "@/lib/canvas/board-export";
import { CanvasBoardExportSurface, runBoardExport } from "./canvas-board-export";
import { createCanvasStore, type CanvasSelection, type CanvasViewport } from "./canvas-store";
import { boundsForSelection } from "@/lib/canvas/selection-bounds";
import { BLOCK_CHROME, computeScene } from "@/lib/canvas/layout";
import { createCanvasMeasure, useCanvasScene, useFontsReady } from "./use-canvas-scene";
import { useSourceStatus } from "./use-source-status";
import { CanvasMobileActions } from "./canvas-mobile-actions";
import { CanvasEmbedDialog, CanvasLinkDialog, OutlineNotesDialog } from "./canvas-import-dialogs";
import { buildOutlineNotes, type NotesLayout } from "@/lib/canvas/outline-notes";
import { appendMobileCapture, stickySnapshot } from "@/lib/canvas/mobile-capture";
import { CANVAS_LIMITS } from "@/lib/canvas/validation";
import { CanvasMaterialPanel } from "./canvas-material-panel";
import {
  excerptSnapshot,
  fetchImageBlob,
  fetchReadingSnapshot,
  fetchSourceSnapshot,
  sourceRefFromLibraryItem,
  type SourceItem,
} from "@/lib/library/material-source";
import type { LibraryItem } from "@organize/shared";
import { CanvasViewportView, clampZoom, zoomToFit, zoomToFitBounds } from "./canvas-viewport";
import { CanvasMinimap, CanvasMinimapToggle, useMinimapOpen } from "./canvas-minimap";
import { isFreeItemDragging } from "./canvas-free-item";
import { applyArrangeAction, isFreeArrangeAction, nudgeFreeItems, toggleSelectedFreeItemsLocked } from "./free-item-actions";
import { allFreeItemsLocked, hasLockedFreeItems } from "@/lib/canvas/free-lock";
import { freeIdsFromSelection } from "@/lib/canvas/free-selection";
import { CanvasPropertyBar, recomputeSmartSection } from "./canvas-property-bar";
import { canDetachSelection, commitDetachSelection } from "./canvas-detach-actions";
import { CanvasAddPanel, type AddBlockKind } from "./canvas-add-panel";
import { allCanvasBlockIds, canvasShortcutLabels, commitCanvasDuplicate, matchCanvasShortcut, zoomCanvasAtCenter } from "./canvas-shortcuts";
import { CanvasShortcutsDialog } from "./canvas-shortcuts-dialog";
import { hitTestInsertPosition } from "./canvas-hit-test";
import {
  applyDeleteCanvasSelection,
  commitCanvasCopy,
  commitCanvasCut,
  commitCanvasPasteFromClipboard,
} from "./canvas-clipboard-actions";
import {
  CanvasClipboardMenu,
  canvasContextMenuModel,
  type CanvasContextMenuAction,
  type CanvasContextMenuPoint,
  type CanvasContextMenuRequest,
} from "./canvas-context-menu";
import { useIsNarrowViewport } from "./use-is-narrow-viewport";
import { displayKey } from "./canvas-block";
import { useCanvasSelector } from "./use-canvas-selector";
export interface CanvasWorkspaceProps {
  documentId: string;
  /** Explicit read-only mode disables every mutation, including connections. */
  readOnly?: boolean;
  /** Mobile allows captures and connector edits, with layout tools reserved for desktop. */
  mobileMode?: boolean;
}

interface LoadState {
  phase: "loading" | "ready" | "not-found" | "unauthorized";
}

/** 添加面板「非图片 / 非链接视频」五项的块工厂与事务标签（模块级常量，避免每次渲染重建）。 */
const ADD_BLOCK_FACTORY: Record<Exclude<AddBlockKind, "image" | "embed">, () => CanvasBlock> = {
  title: () => createTextBlock("title"),
  body: () => createTextBlock("body"),
  list: () => createTextBlock("list"),
  divider: () => createDividerBlock(),
  button: () => createButtonBlock(),
};
const ADD_BLOCK_LABEL: Record<AddBlockKind, string> = {
  title: "插入标题",
  body: "插入正文",
  image: "插入图片",
  list: "插入列表",
  divider: "插入分隔线",
  button: "插入行动按钮",
  embed: "插入链接/视频",
};

interface CloudChoice {
  row: CanvasRow;
  userId: string;
  generation: number;
}

/** 选用另一份内容时重建编辑器。旧会话的图片、链接和素材请求只能操作已卸载的 store。 */
export function CanvasWorkspace(props: CanvasWorkspaceProps) {
  const [choice, setChoice] = useState<CloudChoice | null>(null);
  useEffect(() => { setChoice(null); }, [props.documentId]);
  const seed = choice?.row.id === props.documentId ? choice : null;
  return (
    <CanvasSession
      key={`${props.documentId}:${seed?.generation ?? 0}`}
      {...props}
      seed={seed}
      onUseCloud={(row, userId) => setChoice({ row, userId, generation: (seed?.generation ?? 0) + 1 })}
    />
  );
}

function CanvasSession({
  documentId, readOnly = false, mobileMode = false, seed, onUseCloud,
}: CanvasWorkspaceProps & { seed: CloudChoice | null; onUseCloud: (row: CanvasRow, userId: string) => void }) {
  const router = useRouter();
  const focusBlockId = useSearchParams().get("focus");
  const handledFocus = useRef<string | null>(null);
  const [load, setLoad] = useState<LoadState>({ phase: "loading" });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [initialAssetDoc, setInitialAssetDoc] = useState<CanvasDoc | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findIndex, setFindIndex] = useState(0);
  const [findFocusNonce, setFindFocusNonce] = useState(0);
  const [findActivationNonce, setFindActivationNonce] = useState(0);
  const findButtonRef = useRef<HTMLButtonElement>(null);
  const openFind = useCallback(() => {
    setFindOpen(true);
    setFindFocusNonce((nonce) => nonce + 1);
  }, []);
  const closeFind = useCallback(() => {
    setFindOpen(false);
    findButtonRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    setFindOpen(false);
    setFindQuery("");
    setFindIndex(0);
  }, [documentId]);
  /** 预览演示的当前页（进入预览与翻页时更新；指示条与翻页键的数据源）。 */
  const freePreviewOrigin = useRef<CanvasViewport | null>(null);
  const [previewBoardId, setPreviewBoardId] = useState<string | null>(null);
  /** 「快速开始」面板本次打开会话是否已关闭（Esc / 空白画布）；换文档重新显示。 */
  const [starterDismissed, setStarterDismissed] = useState(false);
  useEffect(() => {
    setStarterDismissed(false);
  }, [documentId]);
  /** 固定点击时的文档和几何，导出期间的新编辑不会错位。boardId 为空表示整图。 */
  const [exportJob, setExportJob] = useState<{
    boardId: string | null; doc: CanvasDoc; scene: ReturnType<typeof computeScene>; title: string;
  } | null>(null);
  const exportStageRef = useRef<HTMLDivElement | null>(null);
  const exportingRef = useRef(false);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuRequest | null>(null);
  const contextMenuRef = useRef<CanvasContextMenuRequest | null>(null);
  const contextNonce = useRef(0);
  /** 右键粘贴 URL 的接管（runEmbedInsert 定义在本组件后段，经 ref 桥接避免前向引用）。 */
  const embedInsertRef = useRef<((url: string, explicit?: ExplicitInsertPosition | null) => void) | null>(null);
  const [shortcutLabels, setShortcutLabels] = useState(() => canvasShortcutLabels());
  useEffect(() => {
    setShortcutLabels(canvasShortcutLabels(navigator.platform));
  }, []);
  const [userId, setUserId] = useState("");
  const narrow = useIsNarrowViewport();

  /** 左侧面板折叠（窄空间可折叠，默认展开）。 */
  const [panelOpen, setPanelOpen] = useState(true);
  const [workAreaWidth, setWorkAreaWidth] = useState(0);
  const compact = workAreaWidth > 0 && workAreaWidth < 820;
  const [minimapOpen, toggleMinimap] = useMinimapOpen(narrow || compact);
  const pendingFit = useRef<"all" | CanvasSelection>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  /** 自由放置「自由图片」的独立选择器（显式次级入口）。 */
  const freeImageInputRef = useRef<HTMLInputElement | null>(null);
  /** 「图片」按钮点击瞬间的目标快照：文件选择器打开后选区变化不影响在途目标。 */
  const imageTargetSnapshotRef = useRef<InsertTarget | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  const store = useMemo(
    () =>
      createCanvasStore({
        doc: { schemaVersion: CANVAS_SCHEMA_VERSION, boards: [], freeItems: [] },
        readOnly,
      }),
    [readOnly],
  );
  const loadedWorkspace = useRef<{ documentId: string; store: typeof store } | null>(null);
  const fontsReady = useFontsReady();
  const doc = useCanvasSelector(store, useCallback((s) => s.doc, []));
  const measureEpoch = useCanvasSelector(store, useCallback((s) => s.measureEpoch, []));
  const { scene, measurer } = useCanvasScene(doc, { measureEpoch, fontsReady });
  /** 资料来源可达性（E）：文档内 sourceRef 的 missing 角标。 */
  const sourceStatuses = useSourceStatus(doc);

  // 顶层订阅（避免条件 hooks）
  const title = useCanvasSelector(store, useCallback((s) => s.title, []));
  const saveStatus = useCanvasSelector(store, useCallback((s) => s.saveStatus, []));
  const previewMode = useCanvasSelector(store, useCallback((s) => s.previewMode, []));
  const draftWriteFailed = useCanvasSelector(store, useCallback((s) => s.draftWriteFailed, []));
  const recovered = useCanvasSelector(store, useCallback((s) => s.recoveredFromDraft, []));
  const revision = useCanvasSelector(store, useCallback((s) => s.revision, []));
  const tool = useCanvasSelector(store, useCallback((s) => s.tool, []));
  const viewport = useCanvasSelector(store, useCallback((s) => s.viewport, []));
  const selection = useCanvasSelector(store, useCallback((s) => s.selection, []));
  const editingBlockId = useCanvasSelector(store, useCallback((s) => s.editingBlockId, []));
  const assetUrls = useCanvasSelector(store, useCallback((s) => s.assetUrls, []));
  const localSeq = useCanvasSelector(store, useCallback((s) => s.localSeq, []));
  const lastActiveTarget = useCanvasSelector(store, useCallback((s) => s.lastActiveTarget, []));
  const canUndo = store.getState().history.canUndo;
  const canRedo = store.getState().history.canRedo;
  void localSeq;

  /** 统一插入目标（目标提示 + 各入口共用解析）。 */
  const insertTarget = useMemo(
    () => resolveInsertTarget(doc, selection, null, lastActiveTarget),
    [doc, selection, lastActiveTarget],
  );
  const insertHint = describeInsertTarget(doc, insertTarget);

  const persistence = useRef<ReturnType<typeof bindCanvasPersistence> | null>(null);

  // ---------------- 加载与草稿恢复 ----------------

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | undefined;
    setLoad({ phase: "loading" });

    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const uid = user?.id ?? "anonymous";
      if (cancelled) return;
      setUserId(uid);

      const chosen = seed?.userId === uid ? seed.row : null;
      const remote = chosen ? { ok: true as const, row: chosen } : await getCanvas(documentId);
      if (cancelled) return;
      if (!remote.ok) {
        setLoad({ phase: remote.reason === "unauthorized" ? "unauthorized" : "not-found" });
        return;
      }

      const draft = readOnly || chosen ? null : await loadDraft(uid, documentId);
      if (cancelled) return;
      persistence.current = bindCanvasPersistence(store, uid, remote.row, draft, readOnly);
      loadedWorkspace.current = { documentId, store };
      setInitialAssetDoc(store.getState().doc);
      setLoad({ phase: "ready" });
      if (readOnly) return;
      unsub = store.subscribe((state, prev) => {
        // 编辑结束后按请求重算智能比例。
        if (state.smartRecomputeSeq !== prev.smartRecomputeSeq) {
          for (const board of state.doc.boards) {
            for (const region of board.regions) {
              for (const section of region.sections) {
                if (section.widthMode === "smart") recomputeSmartSection(store, measurer, section.id);
              }
            }
          }
        }
      });
    })();

    return () => {
      cancelled = true;
      unsub?.();
      persistence.current?.dispose();
      persistence.current = null;
      // 当前会话的预览供撤销、重做复用。离开画布时释放，文档中只保留持久地址。
      for (const url of new Set(Object.values(store.getState().assetUrls))) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    };
  }, [documentId, readOnly, store, measurer, seed]);

  // 演示模式新增、粘贴、替换的图片也需要读本机 Blob。真实上传有自己的预览和
  // 存储地址，只需首次打开时恢复未上传的本机图，避免每次编辑都扫描整篇文档。
  const assetDoc = isMockBackend() ? doc : initialAssetDoc;
  useEffect(() => {
    if (!assetDoc || !userId || load.phase !== "ready") return;
    let cancelled = false;
    void (async () => {
      // 解析本机图片（mock-image: / pending）为可渲染对象 URL
      const assets: { blockId: string; asset: Parameters<typeof resolveAssetUrl>[0] }[] = [];
      for (const board of assetDoc.boards)
        for (const region of board.regions)
          for (const section of region.sections)
            for (const column of section.columns)
              for (const block of column.blocks)
                if (block.type === "image" && block.asset)
                  assets.push({ blockId: block.id, asset: block.asset });
      for (const item of assetDoc.freeItems)
        if (item.block.type === "image" && item.block.asset)
          assets.push({ blockId: item.id, asset: item.block.asset });
      for (const entry of assets) {
        if (entry.asset.url && !entry.asset.url.startsWith("mock-image:")) continue;
        const key = displayKey(entry.blockId, entry.asset);
        if (store.getState().assetUrls[key]) continue;
        const url = await resolveAssetUrl(entry.asset, userId);
        if (cancelled || store.getState().assetUrls[key]) {
          if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
          if (cancelled) return;
        } else if (url) {
          store.getState().setAssetUrl(key, url);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [assetDoc, userId, store, load.phase]);

  const selectCloud = (row: CanvasRow) => {
    if (persistence.current?.discardForCloud(row)) onUseCloud(row, userId);
  };

  // 智能比例首算：加载完成且字体就绪后跑一遍
  useEffect(() => {
    if (load.phase !== "ready" || !fontsReady) return;
    const t = setTimeout(() => {
      const state = store.getState();
      for (const board of state.doc.boards) {
        for (const region of board.regions) {
          for (const section of region.sections) {
            if (section.widthMode === "smart") {
              recomputeSmartSection(store, measurer, section.id);
            }
          }
        }
      }
    }, 50);
    return () => clearTimeout(t);
  }, [load.phase, fontsReady, store, measurer]);

  // MiSans 加载前后度量不同：字体就绪事件（PR #319 FontReadyBridge）触发后
  // 清空测量缓存并整体重算场景（文字、节点盒、后续连线锚点都从场景派生）。
  // 初始化时 data-fonts-ready 已为 true 则立即重测一次。
  useEffect(() => {
    const remeasure = () => {
      measurer.clearCache();
      store.getState().bumpMeasureEpoch();
    };
    if (document.documentElement.dataset.fontsReady === "true") {
      remeasure();
    }
    window.addEventListener("organize:fonts-ready", remeasure);
    return () => window.removeEventListener("organize:fonts-ready", remeasure);
  }, [measurer, store]);

  // ---------------- 关闭/刷新前 flush ----------------

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const controller = persistence.current?.controller;
      const unsafe = persistence.current?.flushDraft();
      if (controller?.hasPending || unsafe) {
        if (controller?.hasPending) void controller.flush();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") persistence.current?.flushDraft();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  // ---------------- 工具条动作 ----------------

  // 按实际工作区宽度判断，兼容侧栏开合。空间不足时，添加和属性面板交替使用。
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || load.phase !== "ready") return;
    let previousWidth = 0;
    const update = () => {
      const width = shell.clientWidth;
      if (!width) return;
      setWorkAreaWidth(width);
      if (width < 640 && (!previousWidth || previousWidth >= 640)) setPanelOpen(false);
      if (width >= 820 && previousWidth > 0 && previousWidth < 640) setPanelOpen(true);
      previousWidth = width;
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    return () => observer.disconnect();
  }, [load.phase]);

  useEffect(() => {
    if (compact && selection && selection.kind !== "connector") setPanelOpen(false);
  }, [compact, selection]);

  /** 浮动添加/属性面板覆盖的区域不算可用画布，新建与适合全部使用同一矩形。 */
  const visibleViewportNow = useCallback(() => {
    const shell = shellRef.current;
    if (!shell) return null;
    const rect = shell.getBoundingClientRect();
    // 预览切换时订阅器先于 React 移除面板执行，直接使用即将腾出的完整宽度。
    if (store.getState().previewMode) return { x: 0, y: 40, width: rect.width, height: Math.max(120, rect.height - 104) };
    const parent = shell.parentElement;
    const leftPanel = parent?.querySelector(".canvas-add-panel-wrap")?.getBoundingClientRect();
    const rightPanel = parent?.querySelector(".canvas-property-bar")?.getBoundingClientRect();
    const x = leftPanel ? Math.max(0, leftPanel.right - rect.left + 16) : 0;
    const right = rightPanel ? Math.min(rect.width, rightPanel.left - rect.left - 16) : rect.width;
    return { x, y: 40, width: Math.max(120, right - x), height: Math.max(120, rect.height - 104) };
  }, [store]);

  /** Buttons and shortcuts keep the same visible world point under the viewport center. */
  const changeCanvasZoom = useCallback((zoom: number) => {
    const rect = visibleViewportNow();
    if (rect) store.getState().setViewport(zoomCanvasAtCenter(store.getState().viewport, zoom, rect));
  }, [store, visibleViewportNow]);

  const fitAll = useCallback(() => {
    const rect = visibleViewportNow();
    zoomToFit(
      scene,
      (vp) => store.getState().setViewport({ ...vp, x: (vp.x ?? 0) + (rect?.x ?? 0), y: (vp.y ?? 0) + (rect?.y ?? 0) }),
      rect ? { width: rect.width, height: rect.height } : { width: 1200, height: 800 },
      store.getState().doc.connectors,
    );
  }, [scene, store, visibleViewportNow]);

  const selectionBounds = useMemo(() => boundsForSelection(scene, selection, doc), [scene, selection, doc]);
  const fitSelection = useCallback((target?: CanvasSelection) => {
    const state = store.getState();
    const rect = visibleViewportNow();
    zoomToFitBounds(
      boundsForSelection(scene, target === undefined ? state.selection : target, state.doc),
      (vp) => state.setViewport({ ...vp, x: (vp.x ?? 0) + (rect?.x ?? 0), y: (vp.y ?? 0) + (rect?.y ?? 0) }),
      rect ?? { width: 1200, height: 800 },
    );
  }, [scene, store, visibleViewportNow]);

  // 首次打开已有内容或工作区宽度变化时重定位，不因文档更新而重置手动视口或深链接。
  const fitted = useRef<{ id: string; mobile: boolean; width: number } | null>(null);
  useEffect(() => {
    if (load.phase !== "ready" || !fontsReady || loadedWorkspace.current?.documentId !== documentId) return;
    // 宽度跨过断点且已有选区时，先等左、右面板完成切换。不能把过渡帧记为已定位。
    if (compact && panelOpen && selection && selection.kind !== "connector") return;
    const previous = fitted.current;
    if (!workAreaWidth || (previous?.id === documentId && previous.mobile === mobileMode && previous.width === workAreaWidth)) return;
    const updated = { id: documentId, mobile: mobileMode, width: workAreaWidth };
    if (focusBlockId !== null || isCanvasDocEmpty(doc) || (!previous && store.getState().localSeq > 0)) {
      fitted.current = updated;
      return;
    }
    const frame = requestAnimationFrame(() => {
      fitted.current = updated;
      fitAll();
    });
    return () => cancelAnimationFrame(frame);
  }, [load.phase, fontsReady, documentId, doc, mobileMode, fitAll, focusBlockId, store, workAreaWidth, compact, panelOpen, selection]);

  // 选中时紧凑布局会把添加面板换成属性栏。等布局提交后再取可用宽度，避免内容藏到右面板后。
  useEffect(() => {
    const target = pendingFit.current;
    if (!target || (compact && panelOpen && selection)) return;
    pendingFit.current = null;
    if (target === "all") fitAll();
    else fitSelection(target);
  }, [compact, panelOpen, selection, fitAll, fitSelection]);

  // ---------------- 画布内查找（只读 UI） ----------------

  const findHits = useMemo(() => findCanvasContent(doc, findQuery), [doc, findQuery]);
  const activeFindIndex = findHits.length ? Math.min(findIndex, findHits.length - 1) : 0;
  const activeFindHit = findOpen ? findHits[activeFindIndex] : undefined;
  const stepFind = useCallback((step: 1 | -1) => {
    if (!findHits.length) return;
    setFindActivationNonce((nonce) => nonce + 1);
    setFindIndex((index) => (Math.min(index, findHits.length - 1) + step + findHits.length) % findHits.length);
  }, [findHits.length]);

  useEffect(() => {
    if (!activeFindHit) return;
    const state = store.getState();
    state.stopEdit();
    state.select(activeFindHit.target);
    // 等待属性栏随选区完成渲染，再测量实际可用视口。
    const frame = requestAnimationFrame(() => fitSelection(activeFindHit.target));
    if (state.previewMode && "boardId" in activeFindHit.target) setPreviewBoardId(activeFindHit.target.boardId);
    return () => cancelAnimationFrame(frame);
  }, [activeFindHit, store, fitSelection, findActivationNonce]);

  useEffect(() => {
    if (!activeFindHit) return;
    const attr = { board: "board", region: "region", block: "block", free: "free-item", connector: "connector" }[activeFindHit.kind];
    const element = shellRef.current?.querySelector(`[data-${attr}-id="${CSS.escape(activeFindHit.id)}"]`);
    element?.classList.add("canvas-find-hit");
    const timer = setTimeout(() => element?.classList.remove("canvas-find-hit"), 2000);
    return () => {
      clearTimeout(timer);
      element?.classList.remove("canvas-find-hit");
    };
  }, [activeFindHit, selection, findActivationNonce]);

  // ---------------- 预览按页演示 ----------------

  /** 预览翻页：按 doc.boards 顺序循环选页并适合该页（与「适合选区」同一路径）。 */
  const gotoPreviewPage = useCallback(
    (step: 1 | -1) => {
      const boardId = stepPreviewBoardId(store.getState().doc, previewBoardId, step);
      if (!boardId) return;
      setPreviewBoardId(boardId);
      store.getState().select({ kind: "board", boardId });
      fitSelection({ kind: "board", boardId });
    },
    [store, fitSelection, previewBoardId],
  );

  /**
   * 进入预览自动落页：togglePreview 会清空选区，落页目标取进入前选区
   * （直接归属页 / 自由元素几何最近页 / 第一页）。有页面时保留翻页后的视口。
   * 纯自由画布用完整宽度预览全图，退出时回到原编辑位置。
   */
  useEffect(() => {
    const unsub = store.subscribe((state, prev) => {
      if (state.previewMode === prev.previewMode) return;
      if (!state.previewMode) {
        store.getState().select(null);
        setPreviewBoardId(null);
        if (freePreviewOrigin.current) {
          state.setViewport(freePreviewOrigin.current);
          freePreviewOrigin.current = null;
        }
        return;
      }
      const boardId = resolvePreviewBoardId(state.doc, scene, prev.selection);
      setPreviewBoardId(boardId);
      if (!boardId) {
        if (state.doc.freeItems.length) {
          freePreviewOrigin.current = prev.viewport;
          fitAll();
        }
        return;
      }
      store.getState().select({ kind: "board", boardId });
      fitSelection({ kind: "board", boardId });
    });
    return unsub;
  }, [store, scene, fitSelection, fitAll]);

  /** 指示条数据：记忆页失效（如远端同步删页）时回退第一页展示。 */
  const pagerIndex = previewMode
    ? doc.boards.findIndex((b) => b.id === previewBoardId)
    : -1;
  const pagerBoard = previewMode ? (pagerIndex >= 0 ? doc.boards[pagerIndex] : doc.boards[0] ?? null) : null;

  // ---------------- 导出页面为 PNG ----------------

  const exportingBoard = exportJob !== null;

  /** 导出入口（属性栏/大纲/把手/预览指示条共用）：只读副作用，不写文档。 */
  const startBoardExport = useCallback(
    (boardId: string | null) => {
      if (exportingRef.current) return;
      if (!membersForBoardExport(store.getState().doc, scene, boardId)) {
        toast({ title: "无法导出", description: "页面不存在或画布为空", variant: "destructive" });
        return;
      }
      exportingRef.current = true;
      setExportJob({ boardId, doc: store.getState().doc, scene, title: store.getState().title });
    },
    [scene, store],
  );

  /** 导出编排：等离屏静态层挂载后光栅化并下载；成功轻提示、失败 destructive toast。 */
  useEffect(() => {
    if (exportJob === null) return;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      void (async () => {
        try {
          await runBoardExport({
            stage: exportStageRef.current,
            boardId: exportJob.boardId,
            doc: exportJob.doc,
            scene: exportJob.scene,
            canvasTitle: exportJob.title,
            fontsReady,
          });
          if (!cancelled) toast({ title: "已导出 PNG" });
        } catch (error) {
          if (!cancelled) {
            toast({
              title: "导出失败",
              description: error instanceof Error ? error.message : "光栅化失败，请重试",
              variant: "destructive",
            });
          }
        } finally {
          exportingRef.current = false;
          if (!cancelled) setExportJob(null);
        }
      })();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
    // scene/fontsReady 取点击时刻的闭包值；只在任务变化时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportJob, store]);

  // A link from the library is a one-shot selection, after document/font geometry is ready.
  useEffect(() => {
    if (focusBlockId === null) { handledFocus.current = null; return; }
    const request = `${documentId}:${focusBlockId}`;
    if (load.phase !== "ready" || loadedWorkspace.current?.documentId !== documentId
      || loadedWorkspace.current.store !== store || !fontsReady || handledFocus.current === request) return;
    const target = selectionForFocus(doc, focusBlockId);
    if (target) {
      if (JSON.stringify(selection) !== JSON.stringify(target)) {
        store.getState().select(target);
        return; // Let the property panel render before measuring the unobstructed viewport.
      }
      if (!boundsForSelection(scene, target, doc)) return;
      fitSelection(target);
    }
    handledFocus.current = request;
    router.replace(withoutCanvasFocus(window.location.href), { scroll: false });
  }, [documentId, focusBlockId, load.phase, fontsReady, doc, scene, selection, store, fitSelection, router]);

  const openContextMenu = useCallback((point: CanvasContextMenuPoint) => {
    contextNonce.current += 1;
    const next = { ...point, nonce: contextNonce.current };
    contextMenuRef.current = next;
    setContextMenu(next);
  }, []);

  const onContextAction = useCallback((action: CanvasContextMenuAction) => {
    if (action === "toggle-lock") {
      toggleSelectedFreeItemsLocked(store);
      return;
    }
    if (action === "detach-to-free") {
      commitDetachSelection(store, scene);
      return;
    }
    if (action === "copy") {
      commitCanvasCopy(store);
      return;
    }
    if (action === "cut") {
      commitCanvasCut(store);
      return;
    }
    if (action === "duplicate") {
      commitCanvasDuplicate(store);
      return;
    }
    if (action === "delete") {
      applyDeleteCanvasSelection(store);
      return;
    }
    if (action === "select-all") {
      const blockIds = allCanvasBlockIds(store.getState().doc);
      if (blockIds.length) store.getState().select({ kind: "blocks", blockIds });
      return;
    }
    if (action === "zoom-fit") {
      fitAll();
      return;
    }
    if (isFreeArrangeAction(action)) {
      applyArrangeAction(store, action, scene.freeItems);
      return;
    }
    const request = contextMenuRef.current;
    if (!request) return;
    const explicit = hitTestInsertPosition(store.getState().doc, scene, request.world.x, request.world.y);
    void commitCanvasPasteFromClipboard(store, {
      pointer: request.world,
      explicit,
      atPointer: request.scope === "canvas",
      onShareText: setLinkDraft,
      onInsertEmbed: (url, pasteExplicit) => embedInsertRef.current?.(url, pasteExplicit),
    });
  }, [fitAll, scene, store]);

  // ---------------- 键盘 ----------------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (load.phase !== "ready" || e.defaultPrevented || e.isComposing || e.keyCode === 229 || hasOpenDialog()) return;
      const s = store.getState();
      const inFindBar = (e.target as HTMLElement | null)?.closest(".canvas-find-bar");
      // 查找框自身允许重复 Mod+F，其余输入控件保留原生文字查找。
      if (matchCanvasShortcut(e) === "find" || (inFindBar && !e.altKey && !e.shiftKey &&
        (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f")) {
        e.preventDefault();
        e.stopPropagation();
        openFind();
        return;
      }
      if (findOpen && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeFind();
        return;
      }
      if (s.previewMode && e.key === "Escape") {
        s.togglePreview();
        return;
      }
      // 预览翻页（→ / ← / PageDown / PageUp / Space / Shift+Space）；
      // 匹配留在本 keydown（依赖 previewMode 守卫），输入焦点与弹层让位。
      if (s.previewMode && !isTypingTarget(e)) {
        const step = previewPageStep(e);
        if (step !== 0) {
          e.preventDefault();
          e.stopPropagation();
          gotoPreviewPage(step);
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "z") {
        if (s.readOnly || s.previewMode) return;
        // 目标是否为画布块内文本域（受控 textarea）：画布统一撤销接管，
        // 防止与文档撤销打架；普通输入框（页面名/属性栏/搜索等）走原生，不抢。
        const target = e.target as HTMLElement | null;
        const isCanvasTextarea =
          !!target && target.tagName === "TEXTAREA" && !!target.closest("[data-block-id], [data-free-item-id]");
        if (isTypingTarget(e) && !isCanvasTextarea) return;
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (e.key === "Escape" && !e.isComposing && e.keyCode !== 229 && s.editingBlockId && !hasOpenDialog()) {
        const target = e.target as HTMLElement | null;
        if (target?.closest("[data-block-id], [data-free-item-id]")) {
          e.preventDefault();
          const id = s.editingBlockId;
          s.stopEdit(id);
          target.closest<HTMLElement>("[data-block-id], [data-free-item-id]")?.focus({ preventScroll: true });
          s.requestSmartRecompute();
          return;
        }
      }
      // 输入控件内（区块名编辑/属性栏输入框/对话框）不触发画布快捷键
      if (isTypingTarget(e)) return;
      if (s.editingBlockId) return;
      if (mobileMode && s.selection?.kind !== "connector" && e.key !== "Escape" && matchCanvasShortcut(e) !== "zoom-fit") return;
      if (mobileMode && s.selection?.kind === "connector" && ["cut", "duplicate", "select-all", "paste"].includes(matchCanvasShortcut(e) ?? "")) return;
      const action = matchCanvasShortcut(e);
      // ⌘V 交给 paste 事件，避免按键和系统剪贴板各粘一次。
      if (action === "paste") return;
      if (action) {
        if (action === "pen" && (s.readOnly || s.previewMode || mobileMode || e.repeat || isFreeItemDragging())) return;
        if (action === "duplicate" && (s.readOnly || s.previewMode)) return;
        if (action === "cut" && (s.readOnly || s.previewMode)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        // Capture consumes canvas keys before focused objects and the global ? help.
        e.stopPropagation();
        switch (action) {
          case "pen": s.setTool(s.tool === "pen" ? "select" : "pen"); break;
          case "select-all": {
            const blockIds = allCanvasBlockIds(s.doc);
            if (blockIds.length) s.select({ kind: "blocks", blockIds });
            break;
          }
          case "copy": {
            commitCanvasCopy(store);
            break;
          }
          case "cut": {
            commitCanvasCut(store);
            break;
          }
          case "duplicate": {
            commitCanvasDuplicate(store);
            break;
          }
          case "zoom-in": changeCanvasZoom(s.viewport.zoom * 1.2); break;
          case "zoom-out": changeCanvasZoom(s.viewport.zoom / 1.2); break;
          case "zoom-reset": changeCanvasZoom(1); break;
          case "zoom-fit": fitAll(); break;
          case "zoom-selection": fitSelection(); break;
          case "help": setShowShortcuts(true); break;
        }
        return;
      }
      if (s.readOnly || s.previewMode) return;
      // 选中自由元素：方向键微调 1px（⇧ 10px）；宽度手柄聚焦时左右键留给手柄调宽度；
      // 拖动中不响应（拖动有自己的 Esc/吸附逻辑）。
      const freeNudgeIds = s.selection?.kind === "free" ? [s.selection.itemId]
        : s.selection?.kind === "frees" ? s.selection.itemIds : null;
      if (
        freeNudgeIds &&
        !isFreeItemDragging() &&
        !e.metaKey && !e.ctrlKey && !e.altKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown")
      ) {
        const target = e.target as HTMLElement | null;
        if (target?.closest(".canvas-resize-handle")) return;
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        e.preventDefault();
        nudgeFreeItems(store, freeNudgeIds, dx, dy);
        return;
      }
      if (e.code === "Space") {
        setSpaceHeld(true);
        return;
      }
      if (e.key === "Escape") {
        // 弹层打开时 Esc 让位给弹层自身关闭（属性栏对话框等）；
        // 自由元素拖动中的 Esc 只取消拖动（canvas-free-item 自行处理），不清选区。
        if (hasOpenDialog() || isFreeItemDragging()) return;
        if (s.tool === "pen") { e.preventDefault(); s.setTool("select"); }
        else s.select(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && s.selection) {
        e.preventDefault();
        applyDeleteCanvasSelection(store);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceHeld(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [store, load.phase, changeCanvasZoom, fitAll, fitSelection, gotoPreviewPage, mobileMode, findOpen, openFind, closeFind]);

  const worldCenterNow = useCallback(() => {
    const rect = visibleViewportNow();
    const vp = store.getState().viewport;
    return rect ? worldCenter(rect, vp) : { x: 0, y: 0 };
  }, [store, visibleViewportNow]);

  /** 当前视口的世界矩形（新建页面自动落位用；拿不到容器尺寸时返回 null）。 */
  const worldViewportRectNow = useCallback(() => {
    const rect = visibleViewportNow();
    if (!rect) return null;
    return worldViewportRect(rect, store.getState().viewport);
  }, [store, visibleViewportNow]);

  const addFreeText = useCallback(() => {
    const at = worldCenterNow();
    store.getState().apply("新建自由文本", (d) => createFreeText(d, at));
    const sel = store.getState().selection;
    if (sel?.kind === "free") store.getState().startEdit(sel.itemId);
  }, [store, worldCenterNow]);

  const addFreeSticky = useCallback(() => {
    const at = worldCenterNow();
    store.getState().apply("新建便签", (d) => createFreeSticky(d, at));
    const sel = store.getState().selection;
    if (sel?.kind === "free") store.getState().startEdit(sel.itemId);
  }, [store, worldCenterNow]);

  const addFreeShape = useCallback((kind: "rect" | "ellipse") => {
    const center = worldCenterNow();
    store.getState().apply(`新建${kind === "rect" ? "矩形" : "椭圆"}`, (d) =>
      createFreeShape(d, { kind, x: center.x - 80, y: center.y - (100 + BLOCK_CHROME) / 2 }));
  }, [store, worldCenterNow]);

  /** 面板之间放不下默认页面时，缩小新页面以保留两侧加号的操作空间。 */
  const fitNewPageIfNeeded = useCallback(() => {
    const rect = visibleViewportNow();
    const state = store.getState();
    const board = state.selection?.kind === "block"
      ? findBlockLocation(state.doc, state.selection.blockId)?.board : null;
    if (!rect || !board || board.width * state.viewport.zoom <= rect.width - 48) return;
    const zoom = clampZoom((rect.width - 48) / board.width);
    state.setViewport({ zoom, x: rect.x + 24 - board.x * zoom, y: rect.y + 24 - board.y * zoom });
  }, [store, visibleViewportNow]);

  /**
   * 统一解析插入目标（B2）：explicit 为拖入/粘贴的指针命中位置。
   * 完全空白时先自动建空白页面（视口落位），再二次解析——保证新内容
   * 一定进入页面区块，不默认创建自由内容。
   */
  const resolveInsertTargetNow = useCallback(
    (explicit?: ExplicitInsertPosition | null): InsertTarget => {
      const s = store.getState();
      let target = resolveInsertTarget(s.doc, s.selection, explicit ?? null, s.lastActiveTarget);
      if ("create" in target) {
        s.apply("新建空白页面", (d) =>
          createBoardSkeleton(d, { viewportRect: worldViewportRectNow(), variant: "blank" }),
        );
        fitNewPageIfNeeded();
        const s2 = store.getState();
        target = resolveInsertTarget(s2.doc, s2.selection, null, s2.lastActiveTarget);
      }
      return target;
    },
    [store, worldViewportRectNow, fitNewPageIfNeeded],
  );

  // B1 新建入口：空白页面 / 宣传落地页骨架（落位走 A4 视口逻辑，首标题聚焦）
  const addBlankBoard = useCallback(() => {
    store.getState().apply("新建空白页面", (d) =>
      createBoardSkeleton(d, { viewportRect: worldViewportRectNow(), variant: "blank" }),
    );
    fitNewPageIfNeeded();
  }, [store, worldViewportRectNow, fitNewPageIfNeeded]);

  const addLandingBoard = useCallback(() => {
    store.getState().apply("新建宣传落地页骨架", (d) =>
      createBoardSkeleton(d, { viewportRect: worldViewportRectNow(), variant: "landing" }),
    );
    fitNewPageIfNeeded();
  }, [store, worldViewportRectNow, fitNewPageIfNeeded]);

  /** 选中并把对象平移到视口中央（不改缩放）。 */
  const revealTarget = useCallback(
    (target: { kind: "board"; boardId: string } | { kind: "region"; boardId: string; regionId: string }) => {
      const rect = visibleViewportNow();
      if (!rect) return;
      // 复制命令后 React 尚未提交新 scene，按最新文档立即计算新页面几何。
      const liveScene = store.getState().doc === doc ? scene : computeScene(store.getState().doc, createCanvasMeasure(measurer));
      const sb = liveScene.boards.find((b) => b.boardId === target.boardId);
      if (!sb) return;
      let top: number;
      let height: number;
      if (target.kind === "region") {
        const sr = sb.regions.find((r) => r.regionId === target.regionId);
        if (!sr) return;
        top = sr.y;
        height = sr.height;
      } else {
        top = sb.y;
        height = sb.height;
      }
      const vp = store.getState().viewport;
      store.getState().setViewport({
        // 大于可用视口时对齐左上角，保留第一行可编辑；小对象居中。
        x: rect.x + Math.max(0, (rect.width - sb.width * vp.zoom) / 2) - sb.x * vp.zoom,
        y: rect.y + Math.max(0, (rect.height - height * vp.zoom) / 2) - top * vp.zoom,
      });
    },
    [doc, measurer, scene, store, visibleViewportNow],
  );

  /** 目标在视口内则不跳动；平移远离后新建/插入会把目标带回可视区（B2）。 */
  const revealIfNeeded = useCallback(
    (target: { kind: "board"; boardId: string } | { kind: "region"; boardId: string; regionId: string }) => {
      const rect = visibleViewportNow();
      if (!rect) return;
      const sb = scene.boards.find((b) => b.boardId === target.boardId);
      if (!sb) return;
      let top: number;
      let height: number;
      if (target.kind === "region") {
        const sr = sb.regions.find((r) => r.regionId === target.regionId);
        if (!sr) return;
        top = sr.y;
        height = sr.height;
      } else {
        top = sb.y;
        height = sb.height;
      }
      const vp = store.getState().viewport;
      const viewTop = (rect.y - vp.y) / vp.zoom;
      const viewBottom = viewTop + rect.height / vp.zoom;
      const viewLeft = (rect.x - vp.x) / vp.zoom;
      const viewRight = viewLeft + rect.width / vp.zoom;
      if (top + height > viewTop && top < viewBottom && sb.x + sb.width > viewLeft && sb.x < viewRight) return;
      revealTarget(target);
    },
    [scene, store, revealTarget, visibleViewportNow],
  );

  /** 模板插入当前选中页面（统一解析：无选中 → lastActive → 自动建页面）。 */
  const applyTemplate = useCallback(
    (template: CanvasTemplateKind) => {
      const target = resolveInsertTargetNow();
      if ("create" in target) return;
      store.getState().apply("插入模板", (d) => applyCanvasTemplate(d, { boardId: target.boardId, template }));
      store.getState().requestSmartRecompute();
      revealTarget({ kind: "board", boardId: target.boardId });
    },
    [store, resolveInsertTargetNow, revealTarget],
  );

  /**
   * 空白画布「快速开始」：以可用视口中心为锚点，一次事务插入整套结构（⌘Z 一步回到空白），
   * React 提交最新场景后再按实际可用宽度适合视口。
   */
  const applyStarterTemplate = useCallback(
    (template: CanvasStarterTemplateId) => {
      const state = store.getState();
      if (state.readOnly || state.previewMode || !isCanvasDocEmpty(state.doc)) return;
      const center = worldCenterNow();
      pendingFit.current = "all";
      if (compact) setPanelOpen(false);
      state.apply("快速开始 " + canvasStarterTemplateName(template), (d) =>
        applyCanvasStarterTemplate(d, { template, center }),
      );
    },
    [store, worldCenterNow, compact],
  );

  /** 导入整组便签只占一个历史记录。等属性栏挂载后再按选区实测范围定位。 */
  const commitNotes = (label: string, next: CanvasDoc, ids: string[]) => {
    const state = store.getState();
    const target = ids.length === 1 ? { kind: "free" as const, itemId: ids[0] } :
      { kind: "frees" as const, itemIds: ids };
    pendingFit.current = target;
    if (compact) setPanelOpen(false);
    state.setTool("select");
    state.apply(label, () => ({ doc: next, focus: target }));
  };

  const addOutline = (text: string, layout: NotesLayout) => {
    const state = store.getState();
    if (state.readOnly || state.previewMode || mobileMode) return "请先回到桌面编辑模式";
    const result = buildOutlineNotes(state.doc, text, layout, worldCenterNow(), createCanvasMeasure(measurer));
    if (!result.ok) return result.message;
    commitNotes(layout === "tree" ? "生成分支图" : "批量添加便签", result.doc, result.ids);
    return null;
  };

  const insertSourceNote = (item: SourceItem) => {
    const state = store.getState();
    if (state.readOnly || state.previewMode || mobileMode) return "请先回到桌面编辑模式";
    const live = computeScene(state.doc, createCanvasMeasure(measurer));
    const result = appendMobileCapture(state.doc, live, { kind: "source", item });
    if (!result.ok) return result.message;
    commitNotes("添加资料便签", result.doc, [result.itemId]);
    return null;
  };

  /** 链接 / 视频插入编排（添加面板对话框与粘贴 URL 两入口共用）。 */
  const runEmbedInsert = useCallback(
    async (url: string, explicit?: ExplicitInsertPosition | null) => {
      const target = resolveInsertTargetNow(explicit ?? null);
      if ("create" in target) {
        toast({ title: "无法插入链接", description: "请先选中页面或区块再粘贴链接", variant: "destructive" });
        return;
      }
      await startEmbedInsert({ store, target, url });
      revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
    },
    [store, resolveInsertTargetNow, revealIfNeeded],
  );
  embedInsertRef.current = (url, explicit) => {
    void runEmbedInsert(url, explicit);
  };

  /** 添加面板七项（B2 统一解析 + E 链接视频）。 */
  const addBlock = useCallback(
    (kind: AddBlockKind) => {
      if (kind === "image") {
        // 打开文件选择器前固定目标快照（选择期间选区变化不影响在途目标）
        imageTargetSnapshotRef.current = resolveInsertTargetNow();
        imageInputRef.current?.click();
        return;
      }
      if (kind === "embed") {
        setEmbedOpen(true);
        return;
      }
      const target = resolveInsertTargetNow();
      if ("create" in target) return;
      const block = ADD_BLOCK_FACTORY[kind]();
      store.getState().apply(ADD_BLOCK_LABEL[kind], (d) => insertBlockAtTarget(d, target, block));
      // 平移远离后插入：把目标区块带回可视区（视口内则不跳动）
      revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
    },
    [store, resolveInsertTargetNow, revealIfNeeded],
  );

  /** 图片统一插入编排（面板/拖入/粘贴三入口共用）。 */
  const runImageInsert = useCallback(
    async (files: File[], target: InsertTarget) => {
      const outcome = await startImageInsert({
        store,
        target,
        files,
        upload: uploadCanvasImage,
        userId: userId || "anonymous",
        fallbackPosition: worldCenterNow,
        onInvalidFile: (_file, reason) =>
          toast({ title: "无法插入文件", description: reason, variant: "destructive" }),
        onOrphaned: (name) => {
          if (store.getState().readOnly) return;
          toast({
            title: "图片已上传，但插入位置已被删除",
            description: `${name} 已转为「待重新放置」的自由图片，可在属性栏「移入区块…」归位。`,
          });
        },
        onUploaded: () => store.getState().requestSmartRecompute(),
      });
      void outcome;
      // 面板按钮入口（lastActive 可能已不在可视区）：把目标区块带回视野
      if (!("create" in target)) {
        revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
      }
    },
    [store, userId, worldCenterNow, revealIfNeeded],
  );

  /** 「图片」面板按钮回调：目标已在点击瞬间快照。 */
  const onImageFilesPicked = useCallback(
    async (files: File[] | undefined) => {
      const list = Array.from(files ?? []);
      if (list.length === 0) return;
      const target = imageTargetSnapshotRef.current;
      imageTargetSnapshotRef.current = null;
      if (!target) return;
      if ("create" in target) return; // 解析时已经建过页面，不应出现
      await runImageInsert(list, target);
    },
    [runImageInsert],
  );

  /** 拖入 / 粘贴（B2）：指针命中列/区块 → explicit；空白处就地建页面。 */
  const onInsertFiles = useCallback(
    (files: File[], explicit: ExplicitInsertPosition | null, at: { x: number; y: number }) => {
      if (files.length === 0) return;
      const s = store.getState();
      let target = resolveInsertTarget(s.doc, s.selection, explicit, s.lastActiveTarget);
      if ("create" in target) {
        s.apply("新建空白页面", (d) => createBoardSkeleton(d, { at, variant: "blank" }));
        const s2 = store.getState();
        target = resolveInsertTarget(s2.doc, s2.selection, null, s2.lastActiveTarget);
        if ("create" in target) return;
      }
      void runImageInsert(files, target);
    },
    [store, runImageInsert],
  );

  /** 图片块「替换图片」（占位点击 / 属性栏共用同一入口）。 */
  const onReplaceImage = useCallback(
    (blockId: string, file: File) => {
      void replaceImage({
        store,
        blockId,
        file,
        upload: uploadCanvasImage,
        userId: userId || "anonymous",
        onReplaced: () => store.getState().requestSmartRecompute(),
      }).catch((error: unknown) => {
        toast({
          title: "替换图片失败",
          description: error instanceof Error ? error.message : "请重试",
          variant: "destructive",
        });
      });
    },
    [store, userId],
  );

  /** 自由放置「自由图片」：显式次级入口，上传成功后自由定位。 */
  const onFreeImageFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        const outcome = await uploadCanvasImage(file, userId || "anonymous");
        const at = worldCenterNow();
        store.getState().apply("新建自由图片", (d) => createFreeImage(d, { ...at, asset: outcome.asset }));
        const sel = store.getState().selection;
        if (sel?.kind === "free" && outcome.previewUrl) {
          store.getState().setAssetUrl(displayKey(sel.itemId, outcome.asset), outcome.previewUrl);
        }
        store.getState().requestSmartRecompute();
      } catch (error) {
        toast({
          title: "图片上传失败",
          description: error instanceof Error ? error.message : "请重试",
          variant: "destructive",
        });
      }
    },
    [store, userId, worldCenterNow],
  );

  // ---------------- 资料插入画布（阶段 E，统一插入目标解析） ----------------

  /** 引用整条资料：快照卡片（materialCard）插入统一解析目标。 */
  const insertMaterialCard = useCallback(
    (item: LibraryItem) => {
      const state = store.getState();
      if (state.readOnly || state.previewMode) return;
      const target = resolveInsertTargetNow();
      if ("create" in target) {
        toast({ title: MATERIAL_ADD_ERROR, description: "请选择可用的页面或区块", variant: "destructive" });
        return;
      }
      const sourceRef = sourceRefFromLibraryItem(item);
      const block = createMaterialCardBlock({
        title: sourceRef.title,
        text: excerptSnapshot(sourceRef.excerpt ?? ""),
        sourceRef,
      });
      store.getState().apply("引用资料卡片", (d) => insertBlockAtTarget(d, target, block));
      toast({ title: MATERIAL_ADD_SUCCESS });
      revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
    },
    [store, resolveInsertTargetNow, revealIfNeeded],
  );

  /** 插入文字摘录：正文块（快照副本）+ 来源引用；无选区时取完整摘要。 */
  const insertMaterialExcerpt = useCallback(
    (item: LibraryItem, text: string) => {
      const target = resolveInsertTargetNow();
      if ("create" in target) return;
      const block: CanvasBlock = {
        ...createTextBlock("body", excerptSnapshot(text)),
        sourceRef: sourceRefFromLibraryItem(item),
      };
      store.getState().apply("插入资料摘录", (d) => insertBlockAtTarget(d, target, block));
      revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
    },
    [store, resolveInsertTargetNow, revealIfNeeded],
  );

  /**
   * 插入来源图片：读取 reading 正文第一张图 → 复制上传为画布自有资产
   * （资产生命周期与源解耦：删源不误删画布图）→ 图片块 + 来源引用。
   */
  const insertMaterialImage = useCallback(
    async (item: LibraryItem) => {
      try {
        const supabase = createClient();
        const snapshot = await fetchReadingSnapshot(supabase, item.id);
        if (!snapshot) {
          toast({ title: "来源不可用", description: "资料已删除或无权限，无法读取图片。", variant: "destructive" });
          return;
        }
        if (!snapshot.imageSrc) {
          toast({ title: "正文中没有可用图片", variant: "destructive" });
          return;
        }
        const blob = await fetchImageBlob(snapshot.imageSrc);
        const file = new File([blob], snapshot.imageAlt || "source-image", { type: blob.type || "image/png" });
        const outcome = await uploadCanvasImage(file, userId || "anonymous");
        const target = resolveInsertTargetNow();
        if ("create" in target) return;
        const imageBlock = createImageBlock(outcome.asset);
        imageBlock.alt = snapshot.imageAlt ?? undefined;
        imageBlock.sourceRef = snapshot.sourceRef;
        const block: CanvasBlock = imageBlock;
        store.getState().apply("插入资料图片", (d) => insertBlockAtTarget(d, target, block));
        if (outcome.previewUrl) {
          store.getState().setAssetUrl(displayKey(block.id, outcome.asset), outcome.previewUrl);
        }
        store.getState().requestSmartRecompute();
        revealIfNeeded({ kind: "region", boardId: target.boardId, regionId: target.regionId });
      } catch (error) {
        toast({
          title: "插入资料图片失败",
          description: error instanceof Error ? error.message : "请重试",
          variant: "destructive",
        });
      }
    },
    [store, userId, resolveInsertTargetNow, revealIfNeeded],
  );

  /**
   * 「更新快照」（属性栏）：按来源当前内容重建块内副本（一次可撤销事务）。
   * 来源不可达时保留旧快照并提示——快照永不因来源消失而丢失。
   */
  const refreshMaterialSnapshot = useCallback(
    async (blockId: string) => {
      const state = store.getState();
      if (state.readOnly || state.previewMode) return;
      const free = state.doc.freeItems.find((item) => item.block.id === blockId);
      const block = findBlockLocation(state.doc, blockId)?.block ?? free?.block;
      const current = () => {
        const live = store.getState();
        const latest = findBlockLocation(live.doc, blockId)?.block ?? live.doc.freeItems.find((item) => item.block.id === blockId)?.block;
        if (!live.readOnly && !live.previewMode && JSON.stringify(latest) === JSON.stringify(block)) return true;
        toast({ title: "画布内容已更改，已保留当前内容" });
        return false;
      };
      const ref =
        block && (block.type === "materialCard" || block.type === "text" || block.type === "image")
          ? block.sourceRef
          : undefined;
      if (!block || !ref) return;
      try {
        const supabase = createClient();
        const snapshot = await fetchSourceSnapshot(supabase, ref);
        if (!current()) return;
        if (!snapshot) {
          toast({ title: "来源已删除或无权限", description: "已保留画布中的快照内容。", variant: "destructive" });
          return;
        }
        if (block.type === "image") {
          // 图片来源快照：重新复制来源图（旧画布资产保留，由存储生命周期管理）
          if (!snapshot.imageSrc) {
            toast({ title: "来源正文中已没有图片，快照保留不变", variant: "destructive" });
            return;
          }
          const blob = await fetchImageBlob(snapshot.imageSrc);
          const file = new File([blob], snapshot.imageAlt || "source-image", { type: blob.type || "image/png" });
          const outcome = await uploadCanvasImage(file, userId || "anonymous");
          if (!current()) return;
          store.getState().apply("更新快照", (d) =>
            updateMaterialSnapshot(d, { blockId, asset: outcome.asset, alt: snapshot.imageAlt ?? undefined, sourceRef: snapshot.sourceRef }),
          );
          if (outcome.previewUrl) {
            store.getState().setAssetUrl(displayKey(blockId, outcome.asset), outcome.previewUrl);
          }
          store.getState().requestSmartRecompute();
          toast({ title: "快照已更新" });
          return;
        }
        store.getState().apply("更新快照", (d) =>
          updateMaterialSnapshot(d, {
            blockId,
            title: snapshot.title,
            text: free ? stickySnapshot({ id: ref.id, source_type: ref.kind, title: snapshot.title,
              excerpt: snapshot.text, url: snapshot.sourceRef.url ?? null }).text : snapshot.text,
            sourceRef: snapshot.sourceRef,
          }),
        );
        toast({ title: "快照已更新" });
      } catch (error) {
        toast({
          title: "更新快照失败",
          description: error instanceof Error ? error.message : "请重试",
          variant: "destructive",
        });
      }
    },
    [store, userId],
  );

  // ---------------- 渲染 ----------------

  const connectorsInteractive = !readOnly && !previewMode;
  const interactive = connectorsInteractive && !mobileMode;

  if (load.phase === "loading") {
    return (
      <div className="canvas-page">
        <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> 加载画布…
        </div>
      </div>
    );
  }

  if (load.phase !== "ready") {
    return (
      <div className="canvas-page">
        <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
          <p>{load.phase === "unauthorized" ? "请先登录后查看画布" : "找不到这个画布文档"}</p>
          <div className="flex gap-2">
            <Link href="/canvas" className="rounded-md border px-3 py-1.5 hover:bg-accent">
              返回列表
            </Link>
            {load.phase === "not-found" && (
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  const draft = await loadDraft(userId, documentId);
                  if (!draft) {
                    toast({ title: "本机没有可恢复的草稿", variant: "destructive" });
                    return;
                  }
                  const res = await duplicateCanvas(
                    { id: documentId, title: draft.title, content: draft.doc, revision: 0, created_at: "", updated_at: "" },
                    crypto.randomUUID(),
                  );
                  if (res.ok) router.push(`/canvas/${res.row.id}`);
                }}
              >
                把本机草稿另存为新画布
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const saveLabel = (() => {
    if (readOnly) return "只读预览";
    switch (saveStatus) {
      case "unknown":
        return "…";
      case "saving":
        return "保存中…";
      case "saved":
        return isMockBackend() ? "已保存（演示模式，仅本机）" : "已保存";
      case "local":
        return "未同步";
      case "error":
        return "保存失败，正在重试";
      case "conflict":
        return "存在冲突";
    }
  })();

  return (
    <div className="canvas-page" data-canvas-editor={documentId} data-canvas-mobile={mobileMode || undefined} data-find-open={findOpen || undefined}>
      {/* 顶栏 */}
      <header className="canvas-header">
        <Link href="/canvas" className="canvas-header-back" aria-label="返回画布列表" title="返回画布列表">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <input
          className="canvas-title-input"
          value={title}
          placeholder="未命名画布"
          aria-label="画布名称"
          readOnly={readOnly || previewMode || mobileMode}
          onChange={(e) => store.getState().setTitle(e.target.value)}
        />
        <span
          className={`canvas-save-status is-${saveStatus}`}
          role="status"
          aria-live="polite"
          data-testid="canvas-save-status"
        >
          {!readOnly && saveStatus === "saved" && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          {!readOnly && (saveStatus === "error" || saveStatus === "conflict") && <AlertCircle className="h-4 w-4 shrink-0" />}
          {saveLabel}
        </span>
        <Button ref={findButtonRef} type="button" variant="ghost" size="icon" className="canvas-find-trigger shrink-0 text-muted-foreground"
          aria-label="查找画布内容" title={`查找（${shortcutLabels.mod}F）`} onClick={openFind}>
          <Search className="h-4 w-4" />
        </Button>
        {!mobileMode && (
          <Button type="button" variant="ghost" size="icon" className="canvas-export-all shrink-0 gap-1.5 text-muted-foreground xl:w-auto xl:px-2"
            aria-label="导出整张画布为 PNG" title={exportingBoard ? "正在导出…" : "导出整张画布为 PNG"}
            disabled={exportingBoard || (!doc.boards.length && !doc.freeItems.length)}
            onClick={() => startBoardExport(null)}>
            <ArrowDownToLine className="h-4 w-4" />
            <span className="hidden text-xs xl:inline">{exportingBoard ? "导出中…" : "导出整图"}</span>
          </Button>
        )}
        {readOnly && (
          <div className="canvas-header-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1"
              aria-label="导出页面为 PNG"
              title={doc.boards.length > 0 ? "导出第一页为 PNG" : "画布为空，无法导出"}
              disabled={exportingBoard || doc.boards.length === 0}
              onClick={() => {
                const first = doc.boards[0];
                if (!first) {
                  toast({ title: "无法导出", description: "画布为空，没有可导出的页面", variant: "destructive" });
                  return;
                }
                startBoardExport(first.id);
              }}
            >
              <ArrowDownToLine className="h-4 w-4" /> {exportingBoard ? "正在导出…" : "导出 PNG"}
            </Button>
          </div>
        )}
        {!readOnly && (
          <div className="canvas-header-actions">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-muted-foreground"
              onClick={() => store.getState().undo()}
              disabled={!canUndo || previewMode}
              title={`撤销（${shortcutLabels.mod}Z）`}
              aria-label="撤销"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0 text-muted-foreground"
              onClick={() => store.getState().redo()}
              disabled={!canRedo || previewMode}
              title={`重做（${shortcutLabels.shift}${shortcutLabels.mod}Z）`}
              aria-label="重做"
            >
              <Redo2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={previewMode ? "secondary" : "ghost"}
              size="icon"
              className="canvas-preview-trigger shrink-0"
              onClick={() => store.getState().togglePreview()}
              title={previewMode ? "退出预览（Esc）" : "预览"}
              aria-label={previewMode ? "退出预览" : "预览"}
              aria-pressed={previewMode}
            >
              <Eye className="h-4 w-4" />
              {!mobileMode && <span className="hidden xl:inline">{previewMode ? "退出预览" : "预览"}</span>}
            </Button>
          </div>
        )}
      </header>
      {draftWriteFailed && (
        <p role="alert" className="shrink-0 px-3 py-1 text-sm text-destructive">
          本机存储不可用，修改仅保留在当前标签页。请在离开前同步或另存副本。
        </p>
      )}
      {findOpen && <CanvasFindBar query={findQuery} onQueryChange={(query) => {
        setFindQuery(query);
        setFindIndex(0);
      }} hits={findHits} index={activeFindIndex} onStep={stepFind} onClose={closeFind} focusNonce={findFocusNonce} />}

      {!readOnly && (recovered || saveStatus === "conflict") && (
        <CanvasRecovery
          key={documentId}
          documentId={documentId}
          userId={userId}
          title={title}
          doc={doc}
          revision={revision}
          conflict={saveStatus === "conflict"}
          onContinue={() => persistence.current?.continueDraft()}
          onUseCloud={selectCloud}
          onCopy={(id) => router.push(`/canvas/${id}`)}
        />
      )}

      <CanvasMobileActions
        store={store}
        doc={doc}
        scene={scene}
        shell={shellRef}
        statuses={sourceStatuses}
        visible={mobileMode && connectorsInteractive && !findOpen}
        blocked={Boolean(recovered || draftWriteFailed || saveStatus === "conflict")}
      />

      {/* 左侧添加面板（B2：分组文字面板，替代孤立图标工具条） */}
      {interactive &&
        (panelOpen ? (
          <div className="canvas-add-panel-wrap">
            <div className="canvas-add-panel-topbar">
              <Button
                type="button"
                variant={tool === "select" ? "secondary" : "ghost"}
                size="icon"
                className="shrink-0"
                aria-pressed={tool === "select"}
                title="选择（点击空白取消选择）"
                aria-label="选择工具"
                onClick={() => {
                  store.getState().setTool("select");
                  store.getState().select(null);
                  store.getState().stopEdit();
                }}
              >
                <MousePointerClick className="h-4 w-4" />
              </Button>
              <span className="canvas-tool-title">{tool === "pen" ? <><Pencil className="h-4 w-4" />画笔模式</> : "画布工具"}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 text-muted-foreground"
                title="折叠添加面板"
                aria-label="折叠添加面板"
                onClick={() => setPanelOpen(false)}
              >
                <PanelLeftClose className="h-4 w-4" />
              </Button>
            </div>
            <CanvasAddPanel
              store={store}
              hint={insertHint}
              narrow={narrow || compact}
              onAddBlock={addBlock}
              onOutline={() => setOutlineOpen(true)}
              onCollectLink={() => setLinkDraft("")}
              onAddBlankBoard={addBlankBoard}
              onAddLandingBoard={addLandingBoard}
              onAddFreeText={addFreeText}
              onAddFreeSticky={addFreeSticky}
              onAddFreeShape={addFreeShape}
              onAddFreeImage={() => {
                // 自由放置入口同样固定「视口中心」语义：选择文件前先点按钮
                freeImageInputRef.current?.click();
              }}
              onApplyTemplate={applyTemplate}
              onExportBoard={startBoardExport}
              exporting={exportingBoard}
              material={
                <CanvasMaterialPanel
                  onInsertCard={insertMaterialCard}
                  onInsertNote={(item) => {
                    const error = insertSourceNote(item);
                    toast(error ? { title: MATERIAL_ADD_ERROR, description: error, variant: "destructive" } : { title: MATERIAL_ADD_SUCCESS });
                  }}
                  onInsertExcerpt={insertMaterialExcerpt}
                  onInsertImage={(item) => void insertMaterialImage(item)}
                />
              }
              onReveal={revealTarget}
              onFit={fitSelection}
            />
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="canvas-add-panel-expand text-muted-foreground"
            title="展开添加面板"
            aria-label="展开添加面板"
            onClick={() => setPanelOpen(true)}
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        ))}
      {/* 统一图片文件选择器：「添加→图片」的目标在点击按钮瞬间已快照 */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
        multiple
        className="hidden"
        data-testid="canvas-image-input"
        onChange={(e) => {
          void onImageFilesPicked(e.target.files ? Array.from(e.target.files) : undefined);
          e.target.value = "";
        }}
      />
      {/* 自由放置「自由图片」文件选择器（显式次级入口） */}
      <input
        ref={freeImageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          void onFreeImageFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* 视口 */}
      <div ref={shellRef} className="canvas-shell" data-testid="canvas-shell">
        <CanvasViewportView
          store={store}
          measurer={measurer}
          doc={doc}
          scene={scene}
          userId={userId}
          interactive={interactive}
          connectorsInteractive={connectorsInteractive}
          spaceHeld={spaceHeld}
          selection={selection}
          editingBlockId={editingBlockId}
          assetUrls={assetUrls}
          sourceStatuses={sourceStatuses}
          starter={{
            open: !starterDismissed,
            onSelect: applyStarterTemplate,
            onDismiss: () => setStarterDismissed(true),
          }}
          onReplaceImage={onReplaceImage}
          onInsertFiles={onInsertFiles}
          onShareText={setLinkDraft}
          onInsertEmbed={(url, explicit) => void runEmbedInsert(url, explicit)}
          onOpenContextMenu={openContextMenu}
          onExportBoard={startBoardExport}
          exportingBoard={exportingBoard}
        />
      </div>

      {/* 右侧属性栏 */}
      {interactive && (!compact || !panelOpen) && (
        <CanvasPropertyBar
          store={store}
          measurer={measurer}
          onReplaceImage={onReplaceImage}
          sourceStatuses={sourceStatuses}
          onRefreshSource={(blockId) => void refreshMaterialSnapshot(blockId)}
          onCollectLink={setLinkDraft}
          freeBoxes={scene.freeItems}
          scene={scene}
          onExportBoard={startBoardExport}
          exporting={exportingBoard}
        />
      )}

      {/* 缩放控件 */}
      <div className="canvas-zoom max-w-[calc(100%-24px)] flex-wrap justify-center" role="group" aria-label="缩放">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground"
          title={`缩小（${shortcutLabels.mod}-）`}
          aria-label="缩小"
          onClick={() => changeCanvasZoom(store.getState().viewport.zoom / 1.2)}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="canvas-zoom-value" aria-live="polite"
            aria-label="重置为 100%" title="重置为 100%" onClick={() => changeCanvasZoom(1)}>
            {Math.round(viewport.zoom * 100)}%
          </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground"
          title={`放大（${shortcutLabels.mod}=）`}
          aria-label="放大"
          onClick={() => changeCanvasZoom(store.getState().viewport.zoom * 1.2)}
        >
          <Plus className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground"
          title={`适合全部（${shortcutLabels.shift}1）`}
          aria-label="适合全部"
          onClick={fitAll}
        >
          <Maximize2 className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size={narrow ? "icon" : "sm"} className="shrink-0"
          aria-label="适合选区" disabled={!selectionBounds}
          title={selectionBounds ? `适合选区（${shortcutLabels.shift}2）` : "请先选择页面、区块、模块或自由元素"}
          onClick={() => fitSelection()}>
          {narrow ? <MousePointerClick className="h-4 w-4" /> : "适合选区"}
        </Button>
        {!previewMode && <CanvasMinimapToggle open={minimapOpen} onToggle={toggleMinimap} />}
        {!narrow && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground"
            title="键盘快捷键（?）"
            aria-label="键盘快捷键"
            onClick={() => setShowShortcuts(true)}
          >
            <Keyboard className="h-4 w-4" />
          </Button>
        )}
      </div>
      <CanvasMinimap
        doc={doc}
        open={!previewMode && minimapOpen && (doc.boards.length > 0 || doc.freeItems.length > 0)}
        scene={scene}
        names={Object.fromEntries(doc.boards.map((board) => [board.id, board.name]))}
        viewport={viewport}
        shellRef={shellRef}
        onViewport={(next) => store.getState().setViewport(next)}
      />
      {interactive && outlineOpen && <OutlineNotesDialog remaining={CANVAS_LIMITS.maxFreeItems - doc.freeItems.length}
        remainingEdges={CANVAS_LIMITS.maxConnectors - (doc.connectors?.length ?? 0)}
        onClose={() => setOutlineOpen(false)} onCreate={addOutline} />}
      {interactive && embedOpen && <CanvasEmbedDialog onClose={() => setEmbedOpen(false)} onInsert={(url) => void runEmbedInsert(url)} />}
      {interactive && linkDraft !== null && <CanvasLinkDialog key={documentId} initial={linkDraft} userId={userId}
        onClose={() => setLinkDraft(null)} onInsert={insertSourceNote} />}
      <CanvasShortcutsDialog open={showShortcuts} onOpenChange={setShowShortcuts} labels={shortcutLabels} />
      {contextMenu && (
        <CanvasClipboardMenu
          request={contextMenu}
          entries={canvasContextMenuModel({
            scope: contextMenu.scope,
            selection,
            readOnly: readOnly || previewMode || mobileMode,
            hasClipboard: hasCanvasClipboard(),
            canDetach: canDetachSelection(doc, selection),
            freeLocked: hasLockedFreeItems(doc, freeIdsFromSelection(selection)),
            allFreeLocked: allFreeItemsLocked(doc, freeIdsFromSelection(selection)),
            labels: shortcutLabels,
          })}
          onSelect={onContextAction}
        />
      )}

      {previewMode && (
        pagerBoard ? (
          <div className="canvas-preview-hint canvas-preview-pager" role="status" data-testid="canvas-preview-pager">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="上一页"
              title="上一页（← / PageUp / Shift+Space）"
              onClick={() => gotoPreviewPage(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="canvas-preview-pager-label" aria-live="polite">
              第 {doc.boards.indexOf(pagerBoard) + 1} / {doc.boards.length} 页 · {pagerBoard.name || "未命名页面"}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="下一页"
              title="下一页（→ / PageDown / Space）"
              onClick={() => gotoPreviewPage(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="导出页面为 PNG"
              title={exportingBoard ? "正在导出…" : "导出当前页为 PNG"}
              disabled={exportingBoard}
              onClick={() => startBoardExport(pagerBoard.id)}
            >
              <ArrowDownToLine className="h-4 w-4" />
            </Button>
            <span className="canvas-preview-pager-exit">Esc 退出</span>
          </div>
        ) : (
          <div className="canvas-preview-hint" role="status">
            预览模式 · 按 Esc 退出
          </div>
        )
      )}

      {/* PNG 导出离屏静态层：负偏移隐藏，导出完成后卸载（只读，不写文档） */}
      {exportJob !== null && (
        <div className="canvas-export-stage" ref={exportStageRef} aria-hidden="true">
          <CanvasBoardExportSurface
            doc={exportJob.doc}
            scene={exportJob.scene}
            store={store}
            assetUrls={assetUrls}
            sourceStatuses={sourceStatuses}
            boardId={exportJob.boardId}
          />
        </div>
      )}
    </div>
  );
}
