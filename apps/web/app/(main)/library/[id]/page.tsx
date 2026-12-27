"use client";

import { isDigestUrl, isInternalUrn, readingSourceLabel } from "@/lib/reading/source";
import { bionicProcessText } from "@/lib/reading/bionic";
import { DigestEditor } from "@/components/reading/digest-editor";

import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { appEvents } from "@/lib/plugin/events";
import { setCurrentReadingItem } from "@/lib/plugin/current-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { readingBodyKind, readingResumeY, watchReadingLayout } from "@/lib/reading/reading-layout";
import { EmptyState } from "@/components/ui/empty-state";
import { useReadingNotes } from "@/components/reading/reading-note-actions";
import { fetchArticleHighlights } from "@/lib/reading/reading-note-choices";
import { StatusBadge } from "@/components/reading/status-badge";
import { TocMinimap } from "@/components/toc/toc-minimap";
import { HighlightMenu } from "@/components/reading/highlight-menu";
import { HighlightsPanel } from "@/components/reading/highlights-panel";
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { ReadingItem, ReadingStatus, Highlight, HighlightColor, Tag } from "@organize/shared";
import { ArrowLeft, ExternalLink, Loader2, Clock, Zap, BookOpen, Inbox, Highlighter, FileText, PenLine, Check, Maximize2, Minimize2, X, Share2, StretchHorizontal, Tag as TagIcon } from "@/components/icons";
import { estimateReadingTime, formatReadingTime } from "@/lib/reading-time";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { FullTextDialog } from "@/components/reading/full-text-dialog";
import Link from "next/link";
import { CollectionBackLink } from "@/components/layout/mobile-navigation";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "@/components/icons";
import { FavoriteButton } from "@/components/favorite-button";
import { TagSelector } from "@/components/tags/tag-selector";
import { TagBadge } from "@/components/tags/tag-badge";
import { useAllTags, useResourceTags } from "@/components/tags/use-tags";
import { RESOURCE_TAGS_LOAD_ERROR_HINT } from "@/lib/tags/resource-tags-load";
import { ResourceShareDialog } from "@/components/share/resource-share-dialog";
import { type CollabRole } from "@/lib/collab/roles";
import { resolveResourceRole } from "@/lib/share/resource-role-load";
import { prepareReadingContent } from "@/lib/reading-images";
import type { HighlightReferenceState } from "@/lib/reading/highlight-references";
import { renderHighlights, samePassage, type HighlightSelection } from "@/lib/reading/highlight-anchor";
import { restoreReadingScroll } from "@/lib/reading/restore-scroll";
import { focusHighlight } from "@/lib/reading/highlight-locate";
import { nextHighlightsAfterLoad } from "@/lib/reading/highlights-load";
import { nextHighlightReferencesAfterLoad } from "@/lib/reading/highlight-references-load";
import { nextOtherItemsAfterLoad } from "@/lib/reading/other-items-load";
import { canWriteReadingState, findHighlightMarks, nextReadingProgress, readyHighlightDeepLink } from "@/lib/reading/progress";

interface RecommendedItem {
  id: string;
  title: string | null;
  url: string;
  site_name?: string | null;
  content: string | null;
  reading_status: ReadingStatus;
  created_at: string;
  reading_progress: number;
  is_pinned?: boolean;
  tags?: { id: string; name: string }[];
}

function calculateRecommendScore(item: RecommendedItem, currentItem: RecommendedItem, now: number): number {
  let score = 0;
  let isSameDomain = false;
  try {
    isSameDomain = new URL(item.url).hostname === new URL(currentItem.url).hostname;
  } catch {}
  const currentTagNames = new Set((currentItem.tags || []).map((t) => t.name));
  const hasSameTag = (item.tags || []).some((t) => currentTagNames.has(t.name));

  if (isSameDomain && item.reading_status === "unread") score += 100;
  if (hasSameTag && item.reading_status === "reading") score += 80;
  if (item.reading_status === "unread") score += 40;
  if (item.is_pinned) score += 200;
  if (item.reading_status === "reading") score += 30;
  const ageMs = now - new Date(item.created_at).getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  if (ageDays < 7) score += 10;
  const progress = item.reading_progress || 0;
  if (progress > 0 && progress < 0.3) score += 15;
  if (item.reading_status === "read") score -= 100;
  return score;
}

function getNextRecommendation(
  items: RecommendedItem[],
  currentId: string
): RecommendedItem | null {
  const others = items.filter((i) => i.id !== currentId);
  if (others.length === 0) return null;
  const current = items.find((i) => i.id === currentId);
  if (!current) return others[0];
  const now = Date.now();
  const sorted = [...others].sort(
    (a, b) =>
      calculateRecommendScore(b, current, now) - calculateRecommendScore(a, current, now)
  );
  return sorted[0];
}

export default function ReadingDetailPage() {
  const params = useParams();
  const router = useRouter();
  const itemId = params.id as string;
  const supabase = useMemo(() => createClient(), []);

  // 页面属性：标签（item_tags，经 /api/reading-items/[id]/tags 增删，hook 内乐观更新）
  const { tags: allTagOptions, refresh: refreshAllTags } = useAllTags();
  const {
    tags: itemTags,
    loadError: itemTagsLoadError,
    refresh: refreshItemTags,
    addTag: addItemTag,
    removeTag: removeItemTag,
  } = useResourceTags("reading_item", itemId);
  // 展示用补全颜色：GET /api/reading-items/[id]/tags 只回 id/name，颜色从全量标签对齐
  const displayItemTags = useMemo(
    () =>
      itemTags.map((t) => ({
        ...t,
        color: t.color ?? allTagOptions.find((o) => o.id === t.id)?.color,
      })),
    [itemTags, allTagOptions]
  );
  const contentRef = useRef<HTMLDivElement | null>(null);
  // 整理稿（阶段 4）：独立可编辑文章的编辑态开关
  const [editingDigest, setEditingDigest] = useState(false);
  const focusContentRef = useRef<HTMLDivElement>(null);
  const focusScrollContainerRef = useRef<HTMLDivElement>(null);
  const topbarRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const manualOverride = useRef(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const deepLinkId = useSearchParams().get("hl");
  const consumedLink = useRef<string | null>(null);
  const locatedHighlight = useRef(false);
  const [importSource, setImportSource] = useState<string | null>(null);
  const [isRefetching, setIsRefetching] = useState(false);
  const [scrollProgress, setScrollProgress] = useState<number | null>(null);

  const [item, setItem] = useState<ReadingItem | null>(null);
  const readingNotes = useReadingNotes(supabase, item, itemId);
  const isDigest = Boolean(item?.url && isDigestUrl(item.url));
  const [loading, setLoading] = useState(true);
  const [bionicMode, setBionicMode] = useState(false);
  const [otherItems, setOtherItems] = useState<RecommendedItem[]>([]);
  const otherItemsRef = useRef<RecommendedItem[]>([]);
  const [otherItemsLoadError, setOtherItemsLoadError] = useState<string | null>(null);
  const [otherItemsLoadAttempt, setOtherItemsLoadAttempt] = useState(0);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const highlightsRef = useRef<Highlight[]>([]);
  const [unresolved, setUnresolved] = useState<Set<string>>(new Set());
  const [reanchorId, setReanchorId] = useState<string | null>(null);
  const reanchor = highlights.find((h) => h.id === reanchorId);
  const articleGeneration = useRef(0);
  const referenceRequest = useRef(0);
  const invalidateHighlightRequests = useCallback(() => {
    articleGeneration.current++;
    referenceRequest.current++;
  }, []);
  const changeHighlights = useCallback((change: (current: Highlight[]) => Highlight[]) => {
    highlightsRef.current = change(highlightsRef.current);
    setHighlights(highlightsRef.current);
  }, []);
  const [highlightsLoadError, setHighlightsLoadError] = useState<string | null>(null);
  const [highlightsLoadAttempt, setHighlightsLoadAttempt] = useState(0);
  const [highlightReferences, setHighlightReferences] = useState<
    Record<string, HighlightReferenceState>
  >({});
  const highlightReferencesRef = useRef<Record<string, HighlightReferenceState>>({});
  const [highlightReferencesLoadError, setHighlightReferencesLoadError] = useState<string | null>(null);
  const [showHighlightsPanel, setShowHighlightsPanel] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  // 协作角色（069 移交属主）：属主无需 RPC（行的 user_id 即事实）；
  // 协作者调 063 的唯一判定入口 resource_role，拿不到有效结论时按 viewer 处理（安全兜底），
  // 同时标 readingRoleUnverified 让分享对话框诚实提示「权限未加载」并可重试，不伪装「仅查看」
  const [readingRole, setReadingRole] = useState<CollabRole | null>(null);
  const [readingRoleUnverified, setReadingRoleUnverified] = useState(false);
  const [roleLoadAttempt, setRoleLoadAttempt] = useState(0);
  const [fullWidth, setFullWidth] = useState(false);

  const bodyKind = useMemo(() => readingBodyKind(item?.content), [item?.content]);
  const readingMinutes = useMemo(() => bodyKind === "text" && item?.content
    ? estimateReadingTime(item.content) : null, [bodyKind, item?.content]);
  const renderedContent = useMemo(
    () => prepareReadingContent(item?.content || ""),
    [item?.content]
  );
  // React 19 按 dangerouslySetInnerHTML 对象引用比较：每次渲染新建对象会在任意重渲染
  // （如滚动进度 setItem）时重写正文 innerHTML，冲掉已注入的高亮 <mark>。引用必须稳定。
  const contentHtml = useMemo(() => ({ __html: renderedContent || "" }), [renderedContent]);
  // 目录刻度直接读正文 DOM：正文节点挂载/替换后交给它
  const [tocRoot, setTocRoot] = useState<HTMLDivElement | null>(null);

  const attachContent = useCallback((el: HTMLDivElement | null) => {
    contentRef.current = el;
    setTocRoot(el);
  }, []);

  const recommendedItem = useMemo(() => {
    return getNextRecommendation(otherItems, itemId);
  }, [otherItems, itemId]);

  const loadHighlightReferences = useCallback(async () => {
    const request = ++referenceRequest.current;
    const { data, error } = await supabase.rpc("get_highlight_reference_states", {
      p_reading_item_id: itemId,
    });
    if (request !== referenceRequest.current) return;
    const plan = nextHighlightReferencesAfterLoad<HighlightReferenceState>(
      error || !data
        ? { previous: highlightReferencesRef.current, ok: false, error }
        : {
            previous: highlightReferencesRef.current,
            ok: true,
            references: (data as HighlightReferenceState[]).reduce<Record<string, HighlightReferenceState>>(
              (result, row) => {
                result[row.highlight_id] = row;
                return result;
              },
              {}
            ),
          }
    );
    setHighlightReferences(plan.references);
    setHighlightReferencesLoadError(plan.loadError);
    if (plan.loadError === null) {
      highlightReferencesRef.current = plan.references;
    }
  }, [itemId, supabase]);

  const retryLoadHighlightReferences = useCallback(() => {
    setHighlightReferencesLoadError(null);
    void loadHighlightReferences();
  }, [loadHighlightReferences]);

  // 同步当前条目到插件上下文（ctx.getCurrentItem），卸载时清空
  useEffect(() => {
    setCurrentReadingItem(item);
    return () => setCurrentReadingItem(null);
  }, [item]);

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  /** 当前用户是否条目属主：只有属主回写阅读状态/进度（分享来的只读条目不写） */
  const canWriteStateRef = useRef(false);
  const [canWriteState, setCanWriteState] = useState(false);
  useEffect(() => {
    let active = true;
    let cancelRestore: (() => void) | undefined;
    // 切换到另一篇（如「下一篇推荐」）时先清空旧条目，避免旧正文/进度串到新条目
    setLoading(true);
    setLoadError(false);
    setItem(null);
    setImportSource(null);
    otherItemsRef.current = [];
    setOtherItems([]);
    setOtherItemsLoadError(null);
    consumedLink.current = null;
    locatedHighlight.current = false;
    setReanchorId(null);
    setShowHighlightsPanel(false);
    highlightsRef.current = [];
    setHighlights([]);
    setHighlightsLoadError(null);
    highlightReferencesRef.current = {};
    setHighlightReferences({});
    setHighlightReferencesLoadError(null);
    setScrollProgress(null);
    setFocusMode(false);
    setEditingDigest(false);
    setIsRefetching(false);
    manualOverride.current = false;
    setSavingStatus(false);
    canWriteStateRef.current = false;
    setCanWriteState(false);
    async function loadItem() {
      const [{ data, error }, { data: sessionData }] = await Promise.all([supabase
        .from("reading_items")
        .select("*, tags:tags!item_tags(id, name)")
        .eq("id", itemId)
        .maybeSingle(), supabase.auth.getSession()]);
      if (!active) return;
      if (error) {
        setLoadError(true);
        setLoading(false);
        return;
      }

      if (data) {
        const writable = canWriteReadingState(data.user_id, sessionData.session?.user.id);
        canWriteStateRef.current = writable;
        setCanWriteState(writable);
        setItem(data as ReadingItem);
        setFullWidth(data.full_width ?? false);
        if (data.reading_progress > 0.01 && readingBodyKind(data.content) === "text"
          && !new URLSearchParams(window.location.search).get("hl")) {
          cancelRestore = restoreReadingScroll(
            () => readingResumeY(data.reading_progress, contentRef.current, topbarRef.current, footerRef.current),
            () => locatedHighlight.current,
          );
        }
      }
      if (active) setLoading(false);
    }
    void loadItem();
    return () => {
      active = false;
      cancelRestore?.();
      invalidateHighlightRequests();
    };
  }, [itemId, supabase, loadAttempt, invalidateHighlightRequests]);

  // 角色判定在条目加载后进行（协作者经 064 RLS 也能读到行，属主判定看 user_id）
  useEffect(() => {
    if (!item) return;
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      if (item.user_id === user.id) {
        if (active) {
          setReadingRole("owner");
          setReadingRoleUnverified(false);
        }
        return;
      }
      // resource_role 失败（error 或抛错）不能静默伪装成「仅查看」：读 error + try/catch，
      // 统一经 resolveResourceRole 收敛——兜底 viewer 保留，但 unverified 必须透传给 UI
      let outcome: { data: unknown; error: unknown };
      try {
        outcome = await supabase.rpc("resource_role", {
          p_resource_type: "reading_item",
          p_resource_id: itemId,
        });
      } catch (e) {
        outcome = { data: null, error: e };
      }
      if (!active) return;
      const result = resolveResourceRole(outcome);
      setReadingRole(result.role);
      setReadingRoleUnverified(result.unverified);
    })();
    return () => {
      active = false;
    };
  }, [item, itemId, supabase, roleLoadAttempt]);

  const retryLoadReadingRole = useCallback(() => {
    setRoleLoadAttempt((attempt) => attempt + 1);
  }, []);

  const retryLoadHighlights = useCallback(() => {
    setHighlightsLoadError(null);
    setHighlightsLoadAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadHighlights() {
      const previous = highlightsRef.current;
      const plan = await fetchArticleHighlights(supabase, itemId).then(
        (rows) => nextHighlightsAfterLoad<Highlight>({ previous, ok: true, highlights: rows }),
        () => nextHighlightsAfterLoad<Highlight>({ previous, ok: false }),
      );
      if (!active) return;
      // 加载期间写入了新高亮，再读一次，不能用较旧的列表覆盖写入结果。
      if (previous !== highlightsRef.current) {
        retryLoadHighlights();
        return;
      }
      setHighlights(plan.highlights);
      setHighlightsLoadError(plan.loadError);
      if (plan.loadError === null) {
        highlightsRef.current = plan.highlights;
        await loadHighlightReferences();
      }
    }
    if (itemId) {
      void loadHighlights();
    }
    return () => {
      active = false;
    };
  }, [itemId, loadAttempt, loadHighlightReferences, supabase, highlightsLoadAttempt, retryLoadHighlights]);

  const retryLoadOtherItems = useCallback(() => {
    setOtherItemsLoadError(null);
    setOtherItemsLoadAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadOtherItems() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active || !user) return;
      const { data, error } = await supabase
        .from("reading_items")
        .select("id, title, url, content, reading_status, created_at, reading_progress, is_pinned, tags:tags!item_tags(id, name)")
        .eq("user_id", user.id)
        .neq("id", itemId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (!active) return;
      const plan = nextOtherItemsAfterLoad<RecommendedItem>(
        error || !data
          ? { previous: otherItemsRef.current, ok: false, error }
          : { previous: otherItemsRef.current, ok: true, items: data as RecommendedItem[] }
      );
      setOtherItems(plan.items);
      setOtherItemsLoadError(plan.loadError);
      if (plan.loadError === null) {
        otherItemsRef.current = plan.items;
      }
    }
    void loadOtherItems();
    return () => {
      active = false;
    };
  }, [itemId, supabase, otherItemsLoadAttempt]);

  const savedProgress = item?.reading_progress;
  const savedStatus = item?.reading_status;
  const loadedId = item?.id;
  useEffect(() => {
    const content = focusMode ? focusContentRef.current : contentRef.current;
    if (loading || editingDigest || !content || loadedId !== itemId || !savedStatus || bodyKind !== "text") return;
    const generation = articleGeneration.current;
    return watchReadingLayout({
      content,
      scroller: focusMode ? focusScrollContainerRef.current : null,
      header: focusMode ? null : topbarRef.current,
      footer: focusMode ? null : footerRef.current,
      onProgress: setScrollProgress,
      async onStable(percent) {
        if (!canWriteStateRef.current || manualOverride.current) return;
        const progress = savedProgress ?? 0;
        // 正文真正可见后才算开始阅读，包括长文尚未滚动的 0%。
        const next = nextReadingProgress(percent, progress, savedStatus, { bodyVisible: true });
        if (!next) return;
        const patch = { reading_progress: next.progress, reading_status: next.status };
        // 只更新仍在旧状态且进度不领先的行，避免较慢的请求回退另一端的进度。
        const query = supabase.from("reading_items").update(patch)
          .eq("id", itemId).eq("reading_status", savedStatus).is("deleted_at", null);
        const { data, error } = await (savedProgress == null
          ? query.is("reading_progress", null)
          : query.lte("reading_progress", patch.reading_progress)).select("id").maybeSingle();
        if (error || !data || manualOverride.current || generation !== articleGeneration.current) return;
        setItem((prev) => prev?.id === itemId && (prev.reading_progress ?? 0) <= patch.reading_progress
          ? { ...prev, ...patch } : prev);
        if (savedStatus !== patch.reading_status) {
          appEvents.emit("reading:status-changed", { itemId, from: savedStatus, to: patch.reading_status });
        }
      },
    });
  }, [bodyKind, editingDigest, focusMode, itemId, loadedId, loading, renderedContent, savedProgress, savedStatus, supabase]);

  useEffect(() => {
    if (focusMode) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [focusMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focusMode]);

  const applyBionicToElement = useCallback((el: HTMLElement) => {
    if (el.querySelector("[data-bionic-node='true']")) return;
    const walker = document.createTreeWalker(
      el,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tagName = parent.tagName.toLowerCase();
          if (
            tagName === "script" ||
            tagName === "style" ||
            tagName === "b" ||
            parent.closest("[data-bionic-node='true']")
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          if (!node.textContent || node.textContent.trim() === "") {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );

    const textNodes: Text[] = [];
    let currentNode = walker.nextNode();
    while (currentNode) {
      textNodes.push(currentNode as Text);
      currentNode = walker.nextNode();
    }

    textNodes.forEach((textNode) => {
      const originalText = textNode.textContent || "";
      const processedHtml = bionicProcessText(originalText);

      const tempSpan = document.createElement("span");
      tempSpan.setAttribute("data-bionic-node", "true");
      tempSpan.innerHTML = processedHtml;

      textNode.parentNode?.replaceChild(tempSpan, textNode);
    });
  }, []);

  const unwrapBionicElement = useCallback((el: HTMLElement): boolean => {
    const nodes = el.querySelectorAll("[data-bionic-node='true']");
    if (nodes.length === 0) return false;
    nodes.forEach((node) => {
      node.replaceWith(document.createTextNode(node.textContent || ""));
    });
    el.normalize();
    return true;
  }, []);

  // 先还原速读包装，在真实正文上按 ID 分段绘制，最后重新应用速读。
  // 普通和专注模式各有一份 DOM。只在正文/模式/高亮变化时重建，进度写回不会重绘。
  useEffect(() => {
    if (loading || item?.id !== itemId) return;
    const roots = [contentRef.current, focusContentRef.current];
    let missing = new Set(highlights.map((h) => h.id));
    for (const root of roots) {
      if (!root) continue;
      unwrapBionicElement(root);
      missing = renderHighlights(root, renderedContent ? highlights : []);
      if (!renderedContent) missing = new Set(highlights.map((h) => h.id));
      if (bionicMode) applyBionicToElement(root);
    }
    setUnresolved(missing);
  }, [bionicMode, loading, item?.id, itemId, renderedContent, highlights, editingDigest, focusMode, applyBionicToElement, unwrapBionicElement]);

  const locateHighlight = useCallback((id: string) => {
    const root = focusMode ? focusContentRef.current : contentRef.current;
    const mark = root && findHighlightMarks(root, id)[0];
    if (mark) {
      locatedHighlight.current = true;
      setShowHighlightsPanel(false);
      focusHighlight(mark);
    } else {
      setShowHighlightsPanel(true);
    }
  }, [focusMode]);

  useEffect(() => {
    if (!deepLinkId) consumedLink.current = null;
    const id = readyHighlightDeepLink(deepLinkId, {
      loading,
      hasContainer: !!contentRef.current,
      bodyUnavailable: bodyKind === "empty" && !editingDigest,
      highlightCount: highlights.length,
    });
    if (!id || item?.id !== itemId || consumedLink.current === id || !highlights.some((h) => h.id === id)) return;
    consumedLink.current = id;
    locateHighlight(id);
  }, [bodyKind, deepLinkId, editingDigest, highlights, loading, item?.id, itemId, locateHighlight]);

  useEffect(() => {
    setBionicMode(false);
  }, [itemId]);

  const updateStatus = async (status: ReadingStatus) => {
    if (!canWriteStateRef.current || savingStatus || item?.id !== itemId) return;
    const generation = articleGeneration.current;
    const previousOverride = manualOverride.current;
    // 手动选择在本次打开期间优先，尤其不能让短文在「撤销」后立即自动读完。
    manualOverride.current = true;
    setSavingStatus(true);
    try {
      const { data, error } = await supabase
        .from("reading_items").update({ reading_status: status })
        .eq("id", itemId).is("deleted_at", null).select("id").maybeSingle();
      if (error || !data) throw new Error();
      if (generation !== articleGeneration.current) return;
      setItem((prev) => prev?.id === itemId ? { ...prev, reading_status: status } : prev);
      if (item.reading_status !== status) {
        appEvents.emit("reading:status-changed", { itemId, from: item.reading_status, to: status });
      }
    } catch {
      if (generation !== articleGeneration.current) return;
      manualOverride.current = previousOverride;
      toast({ title: "状态更新失败，请重试", variant: "destructive" });
    } finally {
      if (generation === articleGeneration.current) setSavingStatus(false);
    }
  };

  // 全宽 / 默认宽度切换：乐观更新，失败回滚（与笔记页 full_width 语义一致，按文章持久化）
  const toggleFullWidth = useCallback(async () => {
    const next = !fullWidth;
    setFullWidth(next);
    setItem((prev) => (prev ? { ...prev, full_width: next } : null));
    const { error } = await supabase
      .from("reading_items")
      .update({ full_width: next })
      .eq("id", itemId);
    if (error) {
      setFullWidth(!next);
      setItem((prev) => (prev ? { ...prev, full_width: !next } : null));
      toast({ title: "宽度设置保存失败", variant: "destructive" });
    }
  }, [fullWidth, itemId, supabase]);

  // 抓取失败（只存了链接）的条目：在阅读页直接重新抓取，而不是只显示「无法提取正文内容」
  const handleRefetch = useCallback(async () => {
    if (item?.id !== itemId || !canWriteStateRef.current || isRefetching || isInternalUrn(item.url)) return;
    const generation = articleGeneration.current;
    setIsRefetching(true);
    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: item.url, force: true }),
      });
      const data = await res.json().catch(() => null);
      if (generation !== articleGeneration.current) return;
      if (!res.ok || typeof data?.content !== "string" || readingBodyKind(data.content) === "empty") {
        toast({
          title: "仍然无法抓取正文",
          description: data?.error || "该网站可能需要登录或禁止抓取，可以点「原文」在浏览器中阅读",
          variant: "destructive",
        });
        return;
      }
      const patch: Record<string, unknown> = { content: data.content, excerpt: data.excerpt ?? null };
      if (data.cover_image) patch.cover_image = data.cover_image;
      // 标题仍是 URL（抓取失败时的占位）才用抓到的标题覆盖，用户改过的标题不动
      if (data.title && (!item.title?.trim() || item.title === item.url)) patch.title = data.title;
      // 等待抓取期间，另一台设备也可能补全正文。允许无关的阅读状态变动，
      // 但要核对将覆盖的字段，再用刚读取的版本做条件写，避免把正文放进过滤 URL。
      const { data: latest, error } = await supabase.from("reading_items")
        .select("url, title, content, excerpt, cover_image, updated_at")
        .eq("id", itemId).is("deleted_at", null).maybeSingle();
      if (generation !== articleGeneration.current) return;
      if (error) throw error;
      if (!latest || latest.url !== item.url || latest.content !== item.content
        || latest.excerpt !== item.excerpt || latest.title !== item.title || latest.cover_image !== item.cover_image) {
        toast({ title: "文章已更新，请刷新后查看" });
        return;
      }
      const query = supabase.from("reading_items").update(patch).eq("id", itemId).is("deleted_at", null);
      const result = await (latest.updated_at == null ? query.is("updated_at", null)
        : query.eq("updated_at", latest.updated_at)).select("id").maybeSingle();
      if (generation !== articleGeneration.current) return;
      if (result.error || !result.data) {
        toast(result.error ? { title: "保存抓取结果失败，请重试", variant: "destructive" }
          : { title: "文章已更新，请刷新后查看" });
        return;
      }
      setItem((prev) => prev?.id === itemId ? ({ ...prev, ...patch } as ReadingItem) : prev);
      toast({ title: "已重新抓取正文" });
    } catch {
      if (generation === articleGeneration.current) toast({ title: "重新抓取失败，请重试", variant: "destructive" });
    } finally {
      if (generation === articleGeneration.current) setIsRefetching(false);
    }
  }, [isRefetching, item, itemId, supabase]);

  const handleConvertHighlight = useCallback(async (
    highlightId: string,
    targetType: "note" | "task",
    openAfterCreate = false
  ) => {
    const generation = articleGeneration.current;
    const { data, error } = await supabase.rpc("convert_highlight_reference", {
      p_highlight_id: highlightId,
      p_target_type: targetType,
    });
    if (generation !== articleGeneration.current) return;
    if (error || !data?.target_id) {
      toast({
        title: `转为${targetType === "note" ? "笔记" : "任务"}失败`,
        description: error?.message,
        variant: "destructive",
      });
      return;
    }
    const targetId = String(data.target_id);
    changeHighlights((current) =>
      current.map((highlight) =>
        highlight.id === highlightId
          ? {
              ...highlight,
              [targetType === "note" ? "note_id" : "task_id"]: targetId,
            }
          : highlight
      )
    );
    await loadHighlightReferences();
    if (generation !== articleGeneration.current) return;
    toast({
      title: data.status === "existing"
        ? `${targetType === "note" ? "笔记" : "任务"}已存在`
        : `${targetType === "note" ? "笔记" : "任务"}创建成功`,
    });
    if (openAfterCreate) router.push(`/${targetType === "note" ? "notes" : "tasks"}/${targetId}`);
  }, [changeHighlights, loadHighlightReferences, router, supabase]);

  const handleCreateHighlight = useCallback(async (
    selection: HighlightSelection,
    color: HighlightColor,
    targetType?: "note" | "task" | "summary"
  ) => {
    const generation = articleGeneration.current;
    let created: Highlight;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (generation !== articleGeneration.current) return;
      if (!user) {
        toast({ title: "请先登录", variant: "destructive" });
        return;
      }
      const { data, error } = await supabase
        .from("highlights")
        .insert({ user_id: user.id, reading_item_id: itemId, ...selection, color })
        .select()
        .single();
      if (generation !== articleGeneration.current) return;
      if (error || !data) throw error;
      created = data as Highlight;
    } catch {
      toast({ title: "高亮保存失败", variant: "destructive" });
      return;
    }
    changeHighlights((prev) => [created, ...prev.filter((h) => h.id !== created.id)]);
    if (targetType === "summary") await readingNotes.open();
    else if (targetType) await handleConvertHighlight(created.id, targetType, true);
    else toast({ title: "高亮已添加" });
  }, [changeHighlights, handleConvertHighlight, itemId, supabase, readingNotes]);

  const handleReanchor = useCallback(async (selection: HighlightSelection) => {
    if (!reanchor) return;
    if (!samePassage(reanchor.content, selection.content)) {
      toast({ title: "请选中与原摘录相同的文字", description: "原摘录和关联笔记均已保留。" });
      return;
    }
    const generation = articleGeneration.current;
    const { anchor_path, anchor_offset } = selection;
    try {
      const { data, error } = await supabase.from("highlights")
        .update({ anchor_path, anchor_offset }).eq("id", reanchor.id).eq("reading_item_id", itemId)
        .select("*").single();
      if (generation !== articleGeneration.current) return;
      if (error || !data) throw error;
      changeHighlights((prev) => prev.map((h) => h.id === reanchor.id ? { ...h, anchor_path, anchor_offset } : h));
      setReanchorId(null);
      toast({ title: "高亮位置已更新" });
    } catch {
      toast({ title: "位置保存失败，请重试", variant: "destructive" });
    }
  }, [changeHighlights, reanchor, itemId, supabase]);

  const handleDeleteHighlight = useCallback(async (id: string) => {
    const generation = articleGeneration.current;
    try {
      const { error } = await supabase.from("highlights").delete().eq("id", id).eq("reading_item_id", itemId);
      if (generation !== articleGeneration.current) return;
      if (error) throw error;
      changeHighlights((prev) => prev.filter((h) => h.id !== id));
      const next = { ...highlightReferencesRef.current };
      delete next[id];
      highlightReferencesRef.current = next;
      setHighlightReferences(next);
      toast({ title: "高亮已删除" });
    } catch {
      toast({ title: "删除失败", variant: "destructive" });
    }
  }, [changeHighlights, itemId, supabase]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState
        icon={FileText}
        title="加载失败"
        description="网络或服务异常，内容暂时无法打开"
        action={<Button variant="outline" size="sm" onClick={() => setLoadAttempt((n) => n + 1)}>重试</Button>}
      />
    );
  }

  if (!item) {
    return (
      <EmptyState
        icon={FileText}
        title="内容不存在"
        description="内容可能已被删除或链接无效"
        action={
          <Link href="/library">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              返回资料库
            </Button>
          </Link>
        }
      />
    );
  }

  // 标签增删：TagSelector 回传全量列表，与当前 diff 出新增/移除；新建标签走 name 创建
  const handleItemTagsChange = async (next: Pick<Tag, "id" | "name" | "color">[]) => {
    const currentIds = new Set(itemTags.map((t) => t.id));
    const nextIds = new Set(next.map((t) => t.id));
    let changed = false;
    for (const t of next) {
      if (currentIds.has(t.id)) continue;
      changed = true;
      if (t.id.startsWith("new:")) {
        const createdId = await addItemTag({ name: t.name });
        if (createdId) void refreshAllTags();
      } else {
        await addItemTag({ id: t.id, name: t.name });
      }
    }
    for (const t of itemTags) {
      if (nextIds.has(t.id)) continue;
      changed = true;
      await removeItemTag(t.id);
    }
    if (changed) window.dispatchEvent(new CustomEvent("organize:tags-changed"));
  };

  // 抓取失败时标题可能只是很长的 URL。保留完整链接，不将网址放大数十行。
  const urlTitle = !isInternalUrn(item.url) && (!item.title?.trim() || item.title === item.url);
  const displayTitle = urlTitle ? readingSourceLabel(item.url) || "已保存链接" : item.title || "无标题";
  const sourceText = urlTitle ? item.url : readingSourceLabel(item.url);

  const handleRemoveItemTag = async (tagId: string) => {
    await removeItemTag(tagId);
    window.dispatchEvent(new CustomEvent("organize:tags-changed"));
  };

  return (
    <div
      className={cn(
        "organize-lane-full relative xl:transition-[padding-right] xl:duration-300",
        // 高亮面板是 xl 下 fixed 的右侧栏（w-80），打开时整体右移内容列避免遮挡
        showHighlightsPanel && "xl:pr-80"
      )}
    >
      <TocMinimap root={tocRoot} mobileSheet />
      {reanchor && (
        <div role="status" className="fixed inset-x-3 bottom-20 z-[55] mx-auto flex max-w-lg items-center gap-3 rounded-xl border bg-popover px-4 py-2 text-sm shadow-md md:bottom-6">
          <div className="min-w-0 flex-1">
            请在正文中重新选中这段摘录
            <p className="line-clamp-2 break-words text-muted-foreground">{reanchor.content}</p>
          </div>
          <button type="button" className="min-h-11 px-2" onClick={() => setReanchorId(null)}>取消</button>
        </div>
      )}
      <HighlightsPanel
        isOpen={showHighlightsPanel}
        onClose={() => setShowHighlightsPanel(false)}
        highlights={highlights}
        unresolved={unresolved}
        onLocate={locateHighlight}
        onReanchor={canWriteState && bodyKind === "text" && !editingDigest ? (id) => {
          setShowHighlightsPanel(false);
          setReanchorId(id);
        } : undefined}
        references={highlightReferences}
        loadError={highlightsLoadError}
        onRetry={retryLoadHighlights}
        referencesLoadError={highlightReferencesLoadError}
        onRetryReferences={retryLoadHighlightReferences}
        onReadNote={() => {
          setShowHighlightsPanel(false);
          void readingNotes.open();
        }}
        onDelete={handleDeleteHighlight}
        onConvert={(id, targetType) => handleConvertHighlight(id, targetType)}
        onOpenReference={(targetType, id) =>
          router.push(`/${targetType === "note" ? "notes" : "tasks"}/${id}`)
        }
      />

      {/* 顶栏：全宽吸顶（负 margin 抵消主布局 p-4/md:p-6）。
          左侧返回+面包屑，右侧操作；进度条贴顶栏下沿 */}
      <div ref={topbarRef} className="reading-topbar organize-chrome-bar sticky top-14 md:top-0 z-30 -mx-4 -mt-4 mb-8 backdrop-blur md:-mx-6 md:-mt-6">
        <div className="flex h-14 items-center justify-between gap-2 px-2 md:h-10 md:px-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <CollectionBackLink section="library" aria-label="返回阅读列表" className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-accent md:h-8 md:w-8">
              <ArrowLeft className="h-5 w-5" />
            </CollectionBackLink>
            <span className="truncate text-sm font-medium md:hidden">{displayTitle}</span>
            <Breadcrumb className="hidden min-w-0 md:block">
              <BreadcrumbList>
                <BreadcrumbItem className="hidden sm:inline-flex">
                  <BreadcrumbLink href="/">首页</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:block" />
                <BreadcrumbItem>
                  <BreadcrumbLink href="/library">稍后读</BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage
                    className="max-w-[20ch] sm:max-w-[30ch]"
                    title={item.title ?? undefined}
                  >
                    {displayTitle}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
            <StatusBadge status={item.reading_status} className="hidden shrink-0 lg:inline-flex" />
          </div>
          {/* 桌面动作簇（第八步收密度）：常用四件套 + 唯一 outline 主动作「原文」，
              速读 / 全宽 / 转为笔记 / 分享 收进「更多」菜单；开启态用浮起胶囊 */}
          <div className="reading-topbar-actions hidden items-center gap-1 sm:gap-1.5 md:flex">
            <Button
              variant="ghost"
              size="sm"
              className={`gap-1 sm:gap-1.5 ${showHighlightsPanel ? "bg-card text-primary shadow-xs hover:bg-card dark:bg-accent dark:hover:bg-accent" : ""}`}
              onClick={() => setShowHighlightsPanel(!showHighlightsPanel)}
              disabled={!canWriteState}
              title={canWriteState ? "高亮" : "只读来源不支持划线"}
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">高亮</span>
              {highlights.length > 0 && (
                <span className="ml-0.5 rounded-full bg-primary/10 px-1 text-xs text-primary sm:ml-1 sm:px-1.5">
                  {highlights.length}
                </span>
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={`gap-1 sm:gap-1.5 ${focusMode ? "bg-card text-primary shadow-xs hover:bg-card dark:bg-accent dark:hover:bg-accent" : ""}`}
              onClick={() => setFocusMode(!focusMode)}
              disabled={bodyKind === "empty"}
              title="专注"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">专注</span>
            </Button>
            <FavoriteButton targetType="reading" targetId={itemId} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1 sm:gap-1.5" aria-label="更多阅读工具" title="更多">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">更多</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => setBionicMode(!bionicMode)}>
                  <Zap className="mr-2 h-4 w-4" />
                  {bionicMode ? "关闭速读" : "速读"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={toggleFullWidth}>
                  <StretchHorizontal className="mr-2 h-4 w-4" />
                  {fullWidth ? "恢复默认宽度" : "全宽阅读"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void readingNotes.manage()}>
                  <PenLine className="mr-2 h-4 w-4" />本文的笔记
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setImportSource(item.id)}>
                  <FileText className="mr-2 h-4 w-4" />导入全文…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShareDialogOpen(true)}>
                  <Share2 className="mr-2 h-4 w-4" />
                  分享文章
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {!isInternalUrn(item.url) && (
              <a href={item.url} target="_blank" rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-2")}>
                <ExternalLink className="h-3.5 w-3.5" />原文
              </a>
            )}
          </div>
          <div className="mobile-reading-actions hidden">
            <FavoriteButton targetType="reading" targetId={itemId} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="阅读工具"><MoreHorizontal className="h-5 w-5" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="mobile-reading-menu w-60">
                <DropdownMenuItem disabled={!canWriteState} onSelect={() => setShowHighlightsPanel(true)}><Highlighter className="mr-2 h-4 w-4" />{canWriteState ? "高亮与摘记" : "只读来源不支持划线"}{highlights.length ? ` · ${highlights.length}` : ""}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void readingNotes.manage()}>
                  <PenLine className="mr-2 h-4 w-4" />本文的笔记
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setImportSource(item.id)}>
                  <FileText className="mr-2 h-4 w-4" />导入全文…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setShareDialogOpen(true)}><Share2 className="mr-2 h-4 w-4" />分享文章</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setBionicMode(!bionicMode)}><Zap className="mr-2 h-4 w-4" />{bionicMode ? "关闭速读" : "开启速读"}</DropdownMenuItem>
                <DropdownMenuItem disabled={bodyKind === "empty"} onSelect={() => setFocusMode(!focusMode)}><Maximize2 className="mr-2 h-4 w-4" />{focusMode ? "退出专注阅读" : "专注阅读"}</DropdownMenuItem>
                <DropdownMenuItem onSelect={toggleFullWidth}><StretchHorizontal className="mr-2 h-4 w-4" />{fullWidth ? "恢复默认宽度" : "全宽阅读"}</DropdownMenuItem>
                <DropdownMenuSeparator />
                {!isInternalUrn(item.url) && <DropdownMenuItem asChild><a href={item.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />打开原文</a></DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* 内容列：标题 / 元信息 / 正文 / 推荐共用同一宽度与文字轴。
          默认 max-w-3xl 居中；全宽 max-w-none + md:px-10（与笔记页一致） */}
      <div
        className={cn(
          "mx-auto w-full transition-[max-width,padding] duration-200",
          fullWidth ? "max-w-none md:px-10" : "max-w-3xl"
        )}
      >
        {/* 文章标题 */}
        <header className="mb-8">
          <h1 className="text-balance text-[32px] font-semibold leading-[42px] [overflow-wrap:anywhere]">
            {displayTitle}
          </h1>
          <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <a
              href={isInternalUrn(item.url) ? undefined : item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 truncate hover:text-primary transition-colors"
              title={sourceText}
            >
              {sourceText}
            </a>
            <span>·</span>
            <span className="shrink-0">{new Date(item.created_at).toLocaleDateString("zh-CN")}</span>
            {readingMinutes && (
              <>
                <span>·</span>
                <span className="flex shrink-0 items-center gap-1">
                  <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span>{formatReadingTime(readingMinutes)}</span>
                </span>
              </>
            )}
          </div>

          {/* 标签：与笔记页同一套交互，徽标可点 X 移除，「标签」打开选择器（支持输入新名直接创建） */}
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {displayItemTags.map((t) => (
              <TagBadge key={t.id} tag={t} size="sm" onRemove={() => void handleRemoveItemTag(t.id)} />
            ))}
            <TagSelector
              selected={itemTags}
              options={allTagOptions}
              onChange={(next) => void handleItemTagsChange(next)}
            >
              <button
                type="button"
                className="tag-select-trigger inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <TagIcon className="h-3 w-3" />
                标签
              </button>
            </TagSelector>
          </div>
          {itemTagsLoadError && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-destructive">
              <span>{RESOURCE_TAGS_LOAD_ERROR_HINT}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-2 text-xs text-destructive hover:text-destructive"
                onClick={() => void refreshItemTags()}
              >
                重试
              </Button>
            </div>
          )}
        </header>

        {/* 文章内容（整理稿可编辑：编辑态下暂不渲染高亮菜单） */}
        {isDigest && editingDigest ? (
          <DigestEditor
            itemId={item.id}
            initialTitle={item.title || ""}
            initialHtml={item.content || ""}
            onSaved={(title, contentHtml) => {
              setItem((prev) =>
                prev ? { ...prev, title, content: contentHtml } : prev,
              );
              setEditingDigest(false);
            }}
            onCancel={() => setEditingDigest(false)}
          />
        ) : (
          <>
            {isDigest && (
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  className="rounded-md border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  onClick={() => setEditingDigest(true)}
                >
                  编辑整理稿（独立文章，不改动来源）
                </button>
              </div>
            )}
            {bodyKind === "empty" ? (
              <div role="status" className="mb-4 space-y-2 rounded-xl border bg-muted/30 px-4 py-3 text-sm">
                {isInternalUrn(item.url) ? <p>这份资料暂无正文。</p> : (
                  <>
                    <p>暂无正文。{canWriteState && item.reading_status !== "read" ? "读完原文后可手动标记已读。" : "可打开原文阅读。"}</p>
                    <div className="flex flex-wrap gap-2">
                      <a className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11")}
                        href={item.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="mr-1.5 h-3.5 w-3.5" />打开原文
                      </a>
                      {canWriteState && (
                        <Button size="sm" className="min-h-11" variant="ghost" disabled={isRefetching} onClick={() => void handleRefetch()}>
                          {isRefetching && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                          重新抓取
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <HighlightMenu allowHighlight={canWriteState && bodyKind === "text"} onCreateHighlight={handleCreateHighlight} onReanchor={reanchor ? handleReanchor : undefined}>
                <div
                  ref={attachContent}
                  className="reader-content"
                  dangerouslySetInnerHTML={contentHtml}
                />
              </HighlightMenu>
            )}
          </>
        )}

        {/* 下一篇推荐 */}
        <div className={cn("pb-24", bodyKind === "empty" ? "mt-4" : "mt-12")}>
          {otherItemsLoadError && (
            <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-destructive">
              <span>{otherItemsLoadError}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-2 text-destructive hover:text-destructive"
                onClick={retryLoadOtherItems}
              >
                重试
              </Button>
            </div>
          )}
          {recommendedItem ? (
            <Link href={`/library/${recommendedItem.id}`}>
              <div className="border rounded-md p-4 hover:bg-accent transition-colors cursor-pointer">
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                  <BookOpen className="h-4 w-4" />
                  <span>继续阅读</span>
                </div>
                <h3 className="line-clamp-2 text-lg font-semibold mb-2 [overflow-wrap:anywhere]">
                  {recommendedItem.title || "无标题"}
                </h3>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <span>
                    {recommendedItem.site_name ||
                      (() => {
                        try {
                          return readingSourceLabel(recommendedItem.url);
                        } catch {
                          return "未知来源";
                        }
                      })()}
                  </span>
                  {recommendedItem.content && (
                    <>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatReadingTime(estimateReadingTime(recommendedItem.content))}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </Link>
          ) : otherItemsLoadError ? null : (
            <Link href="/library">
              <div className="border rounded-md p-4 hover:bg-accent transition-colors cursor-pointer text-center">
                <div className="flex items-center justify-center gap-2 text-muted-foreground">
                  <Inbox className="h-4 w-4" />
                  <span>返回稍后读</span>
                </div>
              </div>
            </Link>
          )}
        </div>
      </div>

      {/* 底部操作 */}
      {/* 高亮面板打开时（xl 为固定右栏）让出右侧，避免「标记已读 / 写读书笔记」被面板遮住 */}
      <div
        ref={footerRef}
        className={cn(
          "organize-sidebar-fixed-left fixed bottom-0 left-0 right-0 border-t bg-background/95 p-3 backdrop-blur transition-[left,right] duration-200",
          showHighlightsPanel && "xl:right-80"
        )}
      >
        <div
          className={cn(
            "mx-auto w-full flex items-center justify-between",
            fullWidth ? "max-w-none md:px-10" : "max-w-3xl"
          )}
        >
          <span className="shrink-0 text-xs text-muted-foreground">
            {bodyKind === "empty" ? (isInternalUrn(item.url) ? "暂无正文" : "仅链接")
              : bodyKind === "media" ? "媒体" : scrollProgress === null || editingDigest ? "—"
                : "阅读进度 " + Math.round(scrollProgress) + "%"}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* 阅读状态是单一开关：已读时只提供「撤销」，未读/在读时只提供「标记已读」 */}
            {!canWriteState ? null : item.reading_status === "read" ? (
              <Button variant="ghost" size="sm" disabled={savingStatus} onClick={() => updateStatus("unread")} title="标记为未读">
                <Check className="mr-1.5 h-3.5 w-3.5" />
                已读 · 撤销
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled={savingStatus} onClick={() => updateStatus("read")}>
                标记已读
              </Button>
            )}
            {readingNotes.actions}
          </div>
        </div>
      </div>

      {/* 专注模式全屏覆盖层（与正文共用 .reader-content 排版与宽度设置） */}
      {focusMode && (
        <div ref={focusScrollContainerRef} className="fixed inset-0 z-50 bg-background overflow-y-auto animate-in fade-in duration-200">
          <Button
            variant="ghost"
            size="icon"
            className="fixed top-4 right-4 z-10 h-10 w-10 rounded-full bg-background/80 backdrop-blur hover:bg-accent"
            onClick={() => setFocusMode(false)}
          >
            <X className="h-5 w-5" />
          </Button>
          <div
            className={cn(
              "mx-auto w-full px-4 sm:px-6 py-12 sm:py-16",
              fullWidth ? "max-w-none md:px-10" : "max-w-3xl"
            )}
          >
            <header className="mb-8">
              <h1 className="text-balance text-[32px] font-semibold leading-[42px] [overflow-wrap:anywhere]">
                {displayTitle}
              </h1>
              <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                <a
                  href={isInternalUrn(item.url) ? undefined : item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 truncate hover:text-primary transition-colors"
                  title={sourceText}
                >
                  {sourceText}
                </a>
                <span>·</span>
                <span className="shrink-0">{new Date(item.created_at).toLocaleDateString("zh-CN")}</span>
                {readingMinutes && (
                  <>
                    <span>·</span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                      <span>{formatReadingTime(readingMinutes)}</span>
                    </span>
                  </>
                )}
              </div>
            </header>
            <HighlightMenu allowHighlight={canWriteState && bodyKind === "text"} onCreateHighlight={handleCreateHighlight} onReanchor={reanchor ? handleReanchor : undefined}>
              <div
                ref={focusContentRef}
                className="reader-content"
                dangerouslySetInnerHTML={contentHtml}
              />
            </HighlightMenu>
            <div className="mt-16 pt-8 border-t text-center">
              <Button
                variant="ghost"
                size="sm"
                className="gap-2"
                onClick={() => setFocusMode(false)}
              >
                <Minimize2 className="h-4 w-4" />
                退出专注模式
              </Button>
            </div>
          </div>
        </div>
      )}

      {importSource === item.id && (
        <FullTextDialog item={item} highlights={highlights} onClose={() => setImportSource(null)} />
      )}
      <ResourceShareDialog
        resourceType="reading_item"
        resourceId={itemId}
        myRole={readingRole}
        open={shareDialogOpen}
        onOpenChange={setShareDialogOpen}
        roleUnverified={readingRoleUnverified}
        onRetryRole={retryLoadReadingRole}
      />
    </div>
  );
}
