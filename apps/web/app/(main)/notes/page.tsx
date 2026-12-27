"use client";

import { collectNoteRows, readNoteTree } from "@/lib/notes/checked-pages";
import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Network } from "@/components/icons";
import { TagFilter } from "@/components/tags/tag-filter";
import { useAllTags } from "@/components/tags/use-tags";
import { BatchActionsBar } from "@/components/batch-actions-bar";
import { pruneSelection, useSelection } from "@/hooks/use-selection";
import { toast } from "@/hooks/use-toast";
import { useNoteListSession, useNoteListPosition, type ListSession } from "@/lib/notes/list-position";
import type { NoteWithTags } from "@organize/shared";
import type { NoteTreeItem } from "@/lib/notes/tree";
import { Plus, FileText, ArrowUpDown, ListChecks, Trash2, Pin, Upload, WifiOff } from "@/components/icons";
import { NoteCard, NoteFavoritesContext, type NoteViewMode } from "@/components/notes/note-card";
import { NoteMoveDialog } from "@/components/notes/note-move-dialog";
import { NoteGroupsBar } from "@/components/notes/note-groups-bar";
import { MoveToGroupDialog } from "@/components/notes/move-to-group-dialog";
import { AutoGroupDialog } from "@/components/notes/auto-group-dialog";
import { useNoteGroups } from "@/hooks/use-note-groups";
import { showConfirm, showPrompt } from "@/components/ui/prompt-dialog";
import type { NoteGroup } from "@organize/shared";
import {
  UNGROUPED_KEY,
  createNoteGroup,
  deleteNoteGroup,
  moveNotesToGroup,
  normalizeGroupName,
  notifyNoteGroupsChanged,
  renameNoteGroup,
  shouldShowGroupsLoadError,
} from "@/lib/notes/groups";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "@/components/icons";
import { PageHeader } from "@/components/layout/page-header";
import { PageSearch } from "@/components/layout/page-search";
import { useNoteListRead } from "@/hooks/use-note-list-read";
import {
  NOTE_BATCH, readGroupSamples, readNoteSummaries, readBodyHits, readMatchSnippets, matchesSelectedTags,
} from "@/lib/notes/list-data";
import { filterByPageSearch } from "@/lib/search/page-search";
import { LayoutGrid, List as ListIcon, FileDown } from "@/components/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { JoyspaceImportDialog } from "@/components/notes/joyspace-import-dialog";
import { MarkdownImportDialog } from "@/components/notes/markdown-import-dialog";
import { mutateTrash } from "@/lib/trash/client";
import { MAX_TRASH_IDS } from "@/lib/trash/contracts";
import { isOnline, useOnlineStatus } from "@/lib/offline/network";
import { isNetworkSaveError } from "@/lib/offline/note-sync";
import {
  enqueueNoteCreate,
  makeNoteCreateOp,
  noteCreatesCount,
  readNoteCreates,
  removeNoteCreate,
  replayNoteCreates,
  writeNoteCreates,
  type NoteCreateWriter,
} from "@/lib/offline/note-queue";
import { moveNoteToTrash } from "@/lib/notes/delete-note";
import {
  enqueueNoteDelete,
  noteDeletesCount,
  readNoteDeletes,
  replayNoteDeletes,
  writeNoteDeletes,
  type NoteDeleteWriter,
} from "@/lib/offline/note-delete-queue";
import { groupNotesByDate, type DateGroup } from "@/lib/date-groups";
import { useHotkey, hasOpenDialog } from "@/lib/hooks/use-hotkey";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  SORT_FIELD_LABEL,
  sortSummary,
  applyPinned,
  applyPinnedBatch,
  removeNotes,
  sortNotesLocal,
  persistNoteMove,
  type NoteMoveClient,
  type SortField,
  type SortOrder,
} from "./page-utils";
import { nextNoteTreeAfterLoad } from "@/lib/notes/note-tree-load";
import { favoriteIdsAfterLoad, favoriteIdsAfterToggle } from "@/lib/notes/favorites-state";

export default function NotesPage() {
  const session = useNoteListSession((state) => state.current);
  if (session === undefined) return <div className="py-6 text-sm text-muted-foreground" role="status">整理中…</div>;
  return <NotesList key={session?.ownerId || "signed-out"} session={session} />;
}

function NotesList({ session }: { session: ListSession | null }) {
  const saved = session?.position;
  const router = useRouter();
  const [notes, setNotes] = useState<NoteWithTags[]>([]);
  const [loading, setLoading] = useState(true);
  /** 列表加载失败（在线时）：没有已加载的笔记时显示错误 + 重试，而不是「还没有笔记」 */
  const [listError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState(saved?.search ?? "");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortField>(saved?.sortBy ?? "updated_at");
  const [sortOrder, setSortOrder] = useState<SortOrder>(saved?.sortOrder ?? "desc");
  const [view, setView] = useState<NoteViewMode>(saved?.view ?? "list");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(saved?.selectedTagIds ?? []);
  const [importOpen, setImportOpen] = useState(false);
  const [mdImportOpen, setMdImportOpen] = useState(false);
  const [allNotes, setAllNotes] = useState<NoteTreeItem[]>([]);
  /** 笔记树加载失败：移动对话框据此提示候选可能不完整并提供重试，不冒充「没有别的页面」 */
  const [allNotesLoadError, setAllNotesLoadError] = useState<string | null>(null);
  const [moveDialogNoteId, setMoveDialogNoteId] = useState<string | null>(null);

  const selection = useSelection<NoteWithTags>();
  const { selectedIds: rawSelection, isSelectMode, selectAll, clear, isSelected, retainOnly } = selection;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchRef = useRef<HTMLInputElement>(null);

  const supabase = useMemo(() => createClient(), []);
  const { tags: allTags, loading: allTagsLoading, loadError: allTagsLoadError, refresh: refreshTags } =
    useAllTags();

  const reqIdRef = useRef(0);
  const showCheckbox = selectionMode || isSelectMode;

  // X1 离线同步：网络状态 + 待回放操作数（离线创建 + 离线删除）
  const online = useOnlineStatus();
  const [pendingOps, setPendingOps] = useState(0);
  const refreshPendingOps = useCallback(() => {
    const count = noteCreatesCount(localStorage) + noteDeletesCount(localStorage);
    setPendingOps(count);
    return count;
  }, []);
  useEffect(() => {
    refreshPendingOps();
  }, [refreshPendingOps]);

  /** 待同步创建转为列表乐观条目（仅保留列表渲染所需字段） */
  const pendingCreatesAsNotes = useCallback((userId: string): NoteWithTags[] => {
    return readNoteCreates(localStorage)
      .filter((op) => op.note.user_id === userId)
      .map((op) => ({
        id: String(op.note.id),
        user_id: String(op.note.user_id || ""),
        title: (op.note.title as string | null) ?? null,
        content: (op.note.content as Record<string, unknown> | null) ?? null,
        reading_item_id: null,
        is_pinned: false,
        created_at: new Date(op.created_at).toISOString(),
        updated_at: new Date(op.created_at).toISOString(),
        tags: [],
      }));
  }, []);

  // N04：按用户分页读收藏，不再将整库 ID 塞入 URL。旧响应不能覆盖后续的手动切换。
  const [favoritedIds, setFavoritedIds] = useState<Set<string>>(new Set());
  const [favoriteStatus, setFavoriteStatus] = useState<"loading" | "error" | "ready">("loading");
  const favoritesRequest = useRef(0);
  const loadFavorites = useCallback(async (userId: string) => {
    const request = ++favoritesRequest.current;
    setFavoriteStatus("loading");
    try {
      const data = await collectNoteRows<{ target_id: string }>(
        supabase.from("favorites").select("target_id", { count: "exact" })
          .eq("user_id", userId).eq("target_type", "note").order("target_id"), "target_id"
      );
      if (request !== favoritesRequest.current) return;
      setFavoritedIds((current) => favoriteIdsAfterLoad(current, { data, error: null }));
      setFavoriteStatus("ready");
    } catch (error) {
      if (request !== favoritesRequest.current) return;
      setFavoriteStatus("error");
      if (isOnline()) {
        toast({ title: "收藏状态加载失败", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
      }
    }
  }, [supabase]);

  const fetchNotes = useCallback(async () => {
    const myReqId = ++reqIdRef.current;
    setLoading(true);
    const fail = (message: string) => {
      if (reqIdRef.current !== myReqId) return;
      setLoadError(isOnline() ? message : "当前离线，无法更新笔记列表");
      setLoading(false);
    };
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (!user || authError) {
        fail("未能确认登录状态，请重试或重新登录");
        return;
      }

      const data = await readNoteSummaries(supabase, user.id, sortBy, sortOrder === "asc");
      if (reqIdRef.current !== myReqId) return;
      const serverIds = new Set(data.map((note) => note.id));
      const pending = pendingCreatesAsNotes(user.id).filter((note) => !serverIds.has(note.id));
      setNotes([...pending, ...data]);
      setLoadError(null);
      setLoading(false);
      void loadFavorites(user.id);
    } catch (error) {
      const message = error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message : "";
      fail(message || "加载笔记列表失败");
    }
  }, [sortBy, sortOrder, supabase, pendingCreatesAsNotes, loadFavorites]);

  /** 回放离线队列（创建 + 删除）：联网后按序推送，应用成功的触发一次列表刷新 */
  const replayPendingOps = useCallback(async () => {
    const createOps = readNoteCreates(localStorage);
    const deleteOps = readNoteDeletes(localStorage);
    if (createOps.length === 0 && deleteOps.length === 0) {
      setPendingOps(0);
      return;
    }
    const createWriter: NoteCreateWriter = {
      insertNote: async (note) => {
        const { error } = await supabase.from("notes").insert(note);
        return { error };
      },
    };
    const createResult = await replayNoteCreates(createWriter, createOps);
    writeNoteCreates(localStorage, createResult.remaining);
    // 软删除必须走 mutate_trash RPC：直写 deleted_at 被 RLS 拒绝；
    // RPC 幂等（目标已删/不存在时更新 0 行，不报错）
    const deleteWriter: NoteDeleteWriter = {
      softDeleteNote: async (id) => {
        const { error } = await supabase.rpc("mutate_trash", {
          p_action: "soft_delete",
          p_resource_type: "note",
          p_ids: [id],
        });
        return { error };
      },
    };
    const deleteResult = await replayNoteDeletes(deleteWriter, deleteOps);
    writeNoteDeletes(localStorage, deleteResult.remaining);
    setPendingOps(createResult.remaining.length + deleteResult.remaining.length);
    const applied = createResult.applied + deleteResult.applied;
    if (applied > 0) {
      await fetchNotes();
      window.dispatchEvent(new CustomEvent("organize:notes-changed"));
      toast({ title: `已同步 ${applied} 项离线更改` });
    }
  }, [fetchNotes, supabase]);

  // 联网即回放（含首次挂载时队列有积压的场景）。
  // 排序或标签变化不应触发离线队列重放。
  const replayRef = useRef(replayPendingOps);
  useEffect(() => {
    replayRef.current = replayPendingOps;
  });
  useEffect(() => {
    if (online) void replayRef.current();
  }, [online]);

  useEffect(() => {
    void fetchNotes();
  }, [fetchNotes]);

  /** 笔记树上次成功快照：loadAllNotes 读它避免闭包旧值（详情页 allNotesRef 同款做法） */
  const allNotesRef = useRef<NoteTreeItem[]>([]);
  useEffect(() => {
    allNotesRef.current = allNotes;
  }, [allNotes]);

  const treeReadId = useRef(0);
  const loadAllNotes = useCallback(async () => {
    const currentRead = ++treeReadId.current;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await readNoteTree(supabase, user.id);
    if (treeReadId.current !== currentRead) return;
    // 失败不吞成空数组：保留上次成功快照，错误交给 NoteMoveDialog 展示 + 重试，
    // 否则候选列表被清空，像是「没有别的页面」
    const plan = nextNoteTreeAfterLoad({ previous: allNotesRef.current, data, error });
    setAllNotes(plan.notes);
    // 列表页语境是「笔记树加载失败」；helper 默认文案「子页面加载失败」是详情页语境
    setAllNotesLoadError(plan.loadError ? "笔记树加载失败" : null);
  }, [supabase]);

  useEffect(() => {
    void loadAllNotes();
  }, [loadAllNotes]);

  useEffect(() => {
    const reload = () => {
      void loadAllNotes();
      void fetchNotes();
    };
    window.addEventListener("organize:notes-changed", reload);
    return () => window.removeEventListener("organize:notes-changed", reload);
  }, [loadAllNotes, fetchNotes]);

  const exitSelection = useCallback(() => {
    clear();
    setSelectionMode(false);
  }, [clear]);

  const createNote = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      // X1：getSession 读本地会话（无网络请求），离线创建可用；getUser 离线返回 null 会静默吞掉创建
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;

      if (!user) throw new Error("未登录，请先登录");

      // X1：id 始终由客户端生成——离线创建可立即入队并跳转编辑器，
      // 服务端主键唯一约束保证回放幂等（23505 视为已应用）
      const insertPayload: Record<string, unknown> = {
        id: crypto.randomUUID(),
        user_id: user.id,
        // 空标题：编辑页用浅灰占位符「无标题笔记」展示 + 自动聚焦；列表/侧边栏显示时回退
        title: "",
        content: { type: "doc", content: [{ type: "paragraph" }] },
      };
      const applyOfflineCreate = () => {
        enqueueNoteCreate(localStorage, makeNoteCreateOp(insertPayload));
        refreshPendingOps();
        // 离线时客户端路由跳转不可靠（RSC 请求会失败）：就地插入列表顶部，
        // 联网回放后经 fetchNotes 去重收敛（serverIds 判定）
        const optimistic: NoteWithTags = {
          id: insertPayload.id as string,
          user_id: user.id,
          title: "",
          content: insertPayload.content as Record<string, unknown>,
          reading_item_id: null,
          is_pinned: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          tags: [],
        };
        setNotes((current) => current.some((n) => n.id === optimistic.id) ? current : [optimistic, ...current]);
        toast({ title: "已离线创建，联网后自动同步" });
      };
      if (!isOnline()) {
        applyOfflineCreate();
        return;
      }

      const { data, error } = await supabase
        .from("notes")
        .insert(insertPayload)
        .select()
        .single();

      if (error) {
        // X1：网络错误按离线创建处理（客户端 id 保证回放不重复）
        if (isNetworkSaveError(error)) {
          applyOfflineCreate();
          return;
        }
        throw error;
      }

      if (data) {
        router.push(`/notes/${data.id}`);
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "创建失败");
    } finally {
      setCreating(false);
    }
  };

  // 页面快捷键：n 新建、/ 聚焦搜索、Esc 退出多选或清空搜索（弹层打开时让位）
  useHotkey([
    {
      key: "n",
      ctrlKey: false,
      metaKey: false,
      handler: () => { if (!hasOpenDialog() && !creating) void createNote(); },
    },
    {
      key: "/",
      ctrlKey: false,
      metaKey: false,
      handler: () => {
        if (hasOpenDialog()) return;
        const visible = [searchInputRef.current, mobileSearchRef.current].find((input) => input?.getClientRects().length);
        visible?.focus();
      },
    },
    {
      key: "escape",
      ctrlKey: false,
      metaKey: false,
      handler: () => {
        if (hasOpenDialog()) return;
        if (showCheckbox) exitSelection();
        else if (search) setSearch("");
      },
    },
  ]);

  const deleteNote = async (id: string) => {
    const ok = await showConfirm({
      title: "将这篇笔记移入垃圾箱？",
      description: "之后可以恢复。",
      confirmText: "移入垃圾箱",
      destructive: true,
    });
    if (!ok) return;
    // X1：在线 mutate_trash / 离线入队回放（含丢弃未同步草稿）收敛于 moveNoteToTrash，
    // 侧栏笔记树的删除走同一入口
    try {
      const result = await moveNoteToTrash(id);
      refreshPendingOps();
      setNotes((prev) => removeNotes(prev, new Set([id])));
      toast({
        title: result === "queued" ? "已离线删除，联网后自动同步" : "笔记已移入垃圾箱",
      });
    } catch (error) {
      toast({
        title: "删除失败",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  const togglePin = async (id: string, pinned: boolean) => {
    setNotes((prev) => sortNotesLocal(applyPinned(prev, id, pinned), sortBy, sortOrder));
    const { error } = await supabase.from("notes").update({ is_pinned: pinned }).eq("id", id);
    if (error) {
      setNotes((prev) => sortNotesLocal(applyPinned(prev, id, !pinned), sortBy, sortOrder));
      toast({ title: pinned ? "置顶失败" : "取消置顶失败", variant: "destructive" });
    }
  };

  const handleToggleSelect = useCallback(
    (id: string, checked: boolean) => {
      if (checked) {
        selection.select(id);
      } else {
        selection.deselect(id);
      }
    },
    [selection]
  );

  const query = useDebouncedValue(search.trim(), 150);
  const taggedNotes = useMemo(() => {
    if (!selectedTagIds.length) return notes;
    const ids = new Set(selectedTagIds);
    return notes.filter((note) => matchesSelectedTags(note, ids));
  }, [notes, selectedTagIds]);
  const hitRequest = useMemo(() => !query || !notes.length ? null :
    (signal: AbortSignal) => readBodyHits(supabase, notes, query, signal), [notes, query, supabase]);
  const hits = useNoteListRead(hitRequest);
  const searchedNotes = useMemo(() => {
    if (!query) return taggedNotes;
    if (!hits.data) return [];
    return filterByPageSearch(taggedNotes, query, (note) => ({
      title: note.title, tags: note.tags, extra: hits.data?.get(note.id),
    }));
  }, [taggedNotes, query, hits.data]);

  // ---- 笔记分组（094）：分组条筛选 + 移到分组 + 自动分组 ----
  // 页面自己的 loadError 是「笔记列表」的失败态；分组加载失败单独收敛在 groupsLoadError
  const {
    userId: groupsUserId,
    groups,
    membership,
    loaded: groupsLoaded,
    loadError: groupsLoadError,
    reload: reloadGroups,
  } = useNoteGroups();
  const [activeGroup, setActiveGroup] = useState<string>(saved?.activeGroup ?? "all");
  const [groupDialogNoteId, setGroupDialogNoteId] = useState<string | null>(null);
  const [autoGroupOpen, setAutoGroupOpen] = useState(false);
  useEffect(() => {
    // 完整读回后才允许剔除已删除分组，首屏与错误重试都保留上次筛选。
    if (!groupsLoaded || groupsLoadError) return;
    if (activeGroup !== "all" && activeGroup !== UNGROUPED_KEY && !groups.some((g) => g.id === activeGroup)) {
      setActiveGroup("all");
    }
  }, [groups, activeGroup, groupsLoaded, groupsLoadError]);
  const groupKeyOf = useCallback((noteId: string) => membership.get(noteId) ?? UNGROUPED_KEY, [membership]);
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>([["all", searchedNotes.length]]);
    for (const note of searchedNotes) {
      const key = groupKeyOf(note.id);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [searchedNotes, groupKeyOf]);
  const matchingNotes = useMemo(
    () => (activeGroup === "all" ? searchedNotes : searchedNotes.filter((note) => groupKeyOf(note.id) === activeGroup)),
    [searchedNotes, activeGroup, groupKeyOf]
  );

  // 总数与筛选使用完整摘要。每次只挂载一批卡片，批量操作只处理已经展示的条目。
  const scope = JSON.stringify([query, activeGroup, selectedTagIds, sortBy, sortOrder]);
  const [expanded, setExpanded] = useState(() => ({ scope, limit: saved?.limit ?? NOTE_BATCH }));
  const limit = expanded.scope === scope ? expanded.limit : NOTE_BATCH;
  const requested = useMemo(() => matchingNotes.slice(0, limit), [matchingNotes, limit]);
  const snippetRequest = useMemo(() => {
    const rows = requested.filter((note) => hits.data?.has(note.id));
    return rows.length
      ? (signal: AbortSignal, previous?: Awaited<ReturnType<typeof readMatchSnippets>>) =>
          readMatchSnippets(supabase, rows, query, signal, previous)
      : null;
  }, [hits.data, requested, query, supabase]);
  const snippets = useNoteListRead(snippetRequest, hits.data);
  // 展开下一批时保留原卡片和滚动位置。正文片段未就绪前不能误跳到笔记开头。
  const visibleNotes = useMemo(() => {
    if (!snippets.loading) return requested;
    const next = requested.findIndex((note) => hits.data?.has(note.id) && !snippets.data?.has(note.id));
    return next < 0 ? requested : requested.slice(0, next);
  }, [hits.data, snippets.data, snippets.loading, requested]);
  const searchError = hits.error ?? snippets.error;
  const loadError = listError ?? searchError;
  const filtering = loading || query !== search.trim() || hits.loading || (snippets.loading && !snippets.data);
  useNoteListPosition(session, { search, activeGroup, selectedTagIds, sortBy, sortOrder, view, limit },
    !filtering && !loadError && !snippets.loading && groupsLoaded && !groupsLoadError);
  const visibleIds = useMemo(() => new Set(visibleNotes.map((note) => note.id)), [visibleNotes]);
  const selectedIds = pruneSelection(rawSelection, visibleIds) ?? rawSelection;
  useEffect(() => {
    if (!filtering) retainOnly(visibleIds);
  }, [filtering, retainOnly, visibleIds]);

  const batchDelete = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    if (ids.length > MAX_TRASH_IDS) {
      toast({ title: `一次最多移入垃圾箱 ${MAX_TRASH_IDS} 篇`, description: "请减少选择后分批操作。当前选择已保留。" });
      return;
    }
    const idSet = new Set(ids);
    const ok = await showConfirm({
      title: `将选中的 ${ids.length} 篇笔记移入垃圾箱？`,
      confirmText: "移入垃圾箱",
      destructive: true,
    });
    if (!ok) return;
    // 离线队列里尚未落库的条目只在本地存在：不进服务端垃圾桶 RPC，
    // 单独按"丢弃离线草稿"如实计数
    const offlineIds = new Set(readNoteCreates(localStorage).map((op) => op.note.id));
    const serverIds = ids.filter((id) => !offlineIds.has(id));
    const offlineCount = ids.length - serverIds.length;
    // X1：离线删除——草稿直接丢弃，服务端已有笔记入删除队列，联网回放
    const offlineBatchDelete = () => {
      if (offlineCount > 0) ids.forEach((id) => removeNoteCreate(localStorage, id));
      serverIds.forEach((id) => enqueueNoteDelete(localStorage, id));
      refreshPendingOps();
      setNotes((prev) => removeNotes(prev, idSet));
      exitSelection();
      toast({
        title:
          offlineCount > 0
            ? `${serverIds.length} 篇已离线删除、${offlineCount} 篇离线草稿已丢弃，联网后自动同步`
            : `已离线删除 ${serverIds.length} 篇笔记，联网后自动同步`,
      });
    };
    if (!isOnline()) {
      offlineBatchDelete();
      return;
    }
    try {
      const deleted = serverIds.length > 0 ? await mutateTrash("note", serverIds, "soft_delete") : 0;
      if (offlineCount > 0) {
        // 丢弃离线草稿要真实生效：同步移出队列并刷新计数，
        // 否则 pendingCreatesAsNotes 会把它们重新合并回列表、联网后被回放插入
        ids.forEach((id) => removeNoteCreate(localStorage, id));
        refreshPendingOps();
      }
      setNotes((prev) => removeNotes(prev, idSet));
      exitSelection();
      if (deleted !== serverIds.length) {
        toast({
          title: `${deleted} 篇已移入垃圾箱，${serverIds.length - deleted} 篇状态有变`,
          description: offlineCount > 0 ? `另有 ${offlineCount} 篇离线草稿已丢弃，正在刷新列表` : "正在刷新列表",
        });
        void fetchNotes();
        return;
      }
      toast({
        title:
          offlineCount > 0
            ? `${serverIds.length} 篇已移入垃圾箱，${offlineCount} 篇离线草稿已丢弃`
            : `${serverIds.length} 篇笔记已移入垃圾箱`,
      });
    } catch (error) {
      // X1：网络错误按离线删除处理——入队待回放，不回滚乐观移除
      if (isNetworkSaveError(error)) {
        offlineBatchDelete();
        return;
      }
      toast({
        title: "批量删除失败",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  const batchTogglePin = async (pinned: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const count = ids.length;
    const { error } = ids.length > NOTE_BATCH && process.env.NEXT_PUBLIC_MOCK_BACKEND !== "true"
      ? await supabase.rpc("set_note_list_pinned", { p_ids: ids, p_pinned: pinned })
      : await supabase.from("notes").update({ is_pinned: pinned }).in("id", ids);
    if (error) {
      toast({
        title: "操作失败", variant: "destructive",
        description: error.code === "23514" ? "部分笔记已发生变化，请刷新后重新选择" : error.message,
      });
      return;
    }
    setNotes((prev) => sortNotesLocal(applyPinnedBatch(prev, selectedIds, pinned), sortBy, sortOrder));
    exitSelection();
    toast({ title: `已${pinned ? "置顶" : "取消置顶"} ${count} 篇笔记` });
  };

  const handleSelectAllVisible = () => {
    // 排除仍在离线队列、尚未落库的条目：全选后批量删除/置顶对它们必然无效，
    // 却会提示"成功处理 N 篇"，制造假成功
    const pendingIds = new Set(readNoteCreates(localStorage).map((op) => op.note.id));
    selectAll(visibleNotes.filter((n) => !pendingIds.has(n.id)).map((n) => n.id));
  };

  const runGroupOp = useCallback(async (op: () => Promise<void>, success?: string) => {
    try {
      await op();
      notifyNoteGroupsChanged();
      if (success) toast({ title: success });
    } catch (err) {
      notifyNoteGroupsChanged();
      toast({ title: "分组操作失败", description: err instanceof Error ? err.message : undefined, variant: "destructive" });
    }
  }, []);
  const handleCreateGroup = useCallback(async () => {
    if (!groupsUserId) return;
    const name = await showPrompt({ title: "新建分组", placeholder: "分组名称，如「读书笔记」", confirmText: "创建" });
    if (!name?.trim()) return;
    await runGroupOp(async () => {
      const created = await createNoteGroup(supabase, groupsUserId, name, groups.length);
      setActiveGroup(created.id);
    }, `已创建分组「${normalizeGroupName(name)}」`);
  }, [groupsUserId, groups.length, runGroupOp, supabase]);
  const handleRenameGroup = useCallback(async (group: NoteGroup) => {
    const name = await showPrompt({ title: "重命名分组", defaultValue: group.name, confirmText: "保存" });
    if (!name?.trim() || name.trim() === group.name) return;
    await runGroupOp(() => renameNoteGroup(supabase, group.id, name));
  }, [runGroupOp, supabase]);
  const handleDeleteGroup = useCallback(async (group: NoteGroup) => {
    const ok = await showConfirm({
      title: `删除分组「${group.name}」？`,
      description: "只删除分组，组内笔记不会被删除，会回到「未分组」。",
      confirmText: "删除分组",
      destructive: true,
    });
    if (!ok) return;
    await runGroupOp(() => deleteNoteGroup(supabase, group.id), "分组已删除");
  }, [runGroupOp, supabase]);
  const handleMoveNoteToGroup = useCallback(async (noteId: string, groupId: string | null) => {
    if (!groupsUserId) return;
    const name = groupId ? groups.find((g) => g.id === groupId)?.name : "未分组";
    await runGroupOp(() => moveNotesToGroup(supabase, groupsUserId, [noteId], groupId), `已移到「${name ?? "分组"}」`);
  }, [groups, groupsUserId, runGroupOp, supabase]);
  const groupDialogNote = useMemo(
    () => (groupDialogNoteId ? notes.find((n) => n.id === groupDialogNoteId) ?? null : null),
    [groupDialogNoteId, notes]
  );
  const [autoGroupNotes, setAutoGroupNotes] = useState<Awaited<ReturnType<typeof readGroupSamples>>>([]);
  const [preparingGroups, setPreparingGroups] = useState(false);
  const prepareGroups = async () => {
    if (preparingGroups) return;
    setPreparingGroups(true);
    try {
      setAutoGroupNotes(await readGroupSamples(supabase, taggedNotes));
      setAutoGroupOpen(true);
    } catch {
      toast({ title: "未能加载分组所需的笔记，请重试", variant: "destructive" });
    } finally {
      setPreparingGroups(false);
    }
  };

  // 列表视图 + 默认排序（更新时间降序）+ 非搜索态时按时间分组（今天/昨天/本周/更早），
  // 置顶笔记独立成组保持在最上；其余排序方式或搜索态下保持平铺，不干扰用户预期。
  const noteSections = useMemo<DateGroup<NoteWithTags>[] | null>(() => {
    if (view !== "list" || sortBy !== "updated_at" || sortOrder !== "desc" || search.trim()) {
      return null;
    }
    const pinned = visibleNotes.filter((note) => note.is_pinned);
    const groups = groupNotesByDate(visibleNotes.filter((note) => !note.is_pinned));
    return pinned.length > 0
      ? [{ key: "pinned", label: "置顶", items: pinned }, ...groups]
      : groups;
  }, [visibleNotes, view, sortBy, sortOrder, search]);

  const toggleFavoriteById = useCallback(async (id: string) => {
    if (favoriteStatus === "loading") return;
    const request = favoritesRequest.current;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast({ title: "请先登录", variant: "destructive" });
      return;
    }
    if (favoriteStatus === "error") return loadFavorites(user.id);
    const wasFavorited = favoritedIds.has(id);
    const { error } = wasFavorited
      ? await supabase
          .from("favorites")
          .delete()
          .eq("user_id", user.id)
          .eq("target_type", "note")
          .eq("target_id", id)
      : await supabase
          .from("favorites")
          .insert({ user_id: user.id, target_type: "note", target_id: id });
    // 写失败抛给调用方提示，本地状态保持原样（星星不得停在与服务器相反的一侧）
    if (error) throw new Error(error.message);
    setFavoritedIds((current) => current.has(id) === wasFavorited
      ? favoriteIdsAfterToggle(current, id, false) ?? current : current);
    // 写入期间如有刷新，重新读取最新快照，不能丢掉其他页的收藏。
    if (request !== favoritesRequest.current) void loadFavorites(user.id);
    toast({ title: wasFavorited ? "已取消收藏" : "已收藏" });
  }, [supabase, favoritedIds, favoriteStatus, loadFavorites]);
  const favorites = useMemo(() => ({
    favoritedIds, status: favoriteStatus, toggleFavorite: toggleFavoriteById,
  }), [favoritedIds, favoriteStatus, toggleFavoriteById]);

  const noteCardProps = (note: NoteWithTags) => ({
    note,
    view,
    searchMatch: snippets.data?.get(note.id),
    titleMatched:
      !!search.trim() &&
      (note.title || "").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    selected: isSelected(note.id),
    onSelectChange: showCheckbox && !loadError ? handleToggleSelect : undefined,
    selectionMode: selectionMode || isSelectMode,
    onTogglePin: togglePin,
    onDelete: deleteNote,
    onTagsApplied: () => fetchNotes(),
    onMove: (id: string) => setMoveDialogNoteId(id),
    onMoveToGroup: (id: string) => setGroupDialogNoteId(id),
  });

  const moveTargetNote = useMemo(
    () => (moveDialogNoteId ? notes.find((n) => n.id === moveDialogNoteId) ?? allNotes.find((n) => n.id === moveDialogNoteId) : null),
    [moveDialogNoteId, notes, allNotes]
  );

  const handleConfirmMove = useCallback(
    async (noteId: string, nextParentId: string | null, oldParentId: string | null) => {
      if (nextParentId === oldParentId) return;
      setNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, parent_note_id: nextParentId } : n))
      );
      setAllNotes((prev) =>
        prev.map((n) => (n.id === noteId ? { ...n, parent_note_id: nextParentId } : n))
      );
      // 注意：notes-changed 必须在写库完成后再广播——提前广播会让侧栏树与列表在写入前
      // 重新取数，读到旧父级并覆盖乐观状态，之后再没有刷新，移动看起来没生效
      try {
        await persistNoteMove(supabase as unknown as NoteMoveClient, noteId, nextParentId, () =>
          window.dispatchEvent(new CustomEvent("organize:notes-changed"))
        );
        toast({ title: "已移动" });
      } catch (err) {
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, parent_note_id: oldParentId } : n))
        );
        setAllNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, parent_note_id: oldParentId } : n))
        );
        window.dispatchEvent(new CustomEvent("organize:notes-changed"));
        toast({
          title: "移动失败",
          description: err instanceof Error ? err.message : undefined,
          variant: "destructive",
        });
        throw err;
      }
    },
    [supabase]
  );

  return (
    <div className="note-collection space-y-3 md:space-y-4">
      {/* U03：移动端顶栏已显示分区名，内容区大标题隐藏 */}
      <div className="hidden md:block">
      <PageHeader
        icon={FileText}
        title={
          <>
            笔记
            {!online && (
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground" role="status">
                <WifiOff className="h-3.5 w-3.5" />
                离线中{pendingOps > 0 ? ` · ${pendingOps} 篇待同步` : ""}
              </span>
            )}
          </>
        }
        search={
          <PageSearch
            ref={searchInputRef}
            value={search}
            onChange={setSearch}
            label="搜索笔记（标题 / 正文 / 标签）" placeholder="搜标题、正文、标签"
          />
        }
        actions={
          <>
            {/* U-layout 第六步：导入两件套与图谱收进「更多」，页头只留一个主动作 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="shrink-0 gap-1.5" title="更多笔记操作" aria-label="更多笔记操作">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">更多</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={() => setImportOpen(true)}>
                  <FileDown className="mr-2 h-4 w-4" />
                  从 JoySpace 导入
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setMdImportOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" />
                  导入 Markdown
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {/* D00 迁移表：图谱仍是笔记页入口，从工具行挪到这里 */}
                <DropdownMenuItem onSelect={() => router.push("/graph")}>
                  <Network className="mr-2 h-4 w-4" />
                  知识图谱
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button onClick={createNote} disabled={creating} className="shrink-0" title="新建笔记（按 n）">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline ml-2">新建笔记</span>
            </Button>
          </>
        }
      />
      </div>

      <div className="flex min-w-0 items-center gap-2 md:hidden">
        <PageSearch ref={mobileSearchRef} className="mobile-collection-search min-w-0 flex-1"
          value={search} onChange={setSearch} label="搜索笔记（标题 / 正文 / 标签）" placeholder="搜标题、正文、标签" />
        <p role="status" className="sr-only">{filtering ? "整理中…" : searchError ? "搜索未完成" : listError && !notes.length ? "加载未完成" : `${matchingNotes.length} 篇笔记`}{!online ? " · 离线中" : ""}</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="min-h-11 min-w-11 shrink-0" aria-label="笔记列表更多操作"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setMdImportOpen(true)}>导入 Markdown</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setImportOpen(true)}>从 JoySpace 导入</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push("/graph")}>查看知识图谱</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => window.dispatchEvent(new CustomEvent("organize:navigation"))}>查看页面目录</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <JoyspaceImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(id) => router.push(`/notes/${id}`)}
      />
      <MarkdownImportDialog
        open={mdImportOpen}
        onOpenChange={setMdImportOpen}
        onImported={(id) => router.push(`/notes/${id}`)}
      />

      {createError && (
        <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {createError}
        </div>
      )}

      <div className="note-list-controls flex min-w-0 items-start justify-between gap-2">
        <NoteGroupsBar
          groups={groups}
          counts={groupCounts}
          active={activeGroup}
          onActiveChange={setActiveGroup}
          onCreate={() => void handleCreateGroup()}
          onRename={(group) => void handleRenameGroup(group)}
          onDelete={(group) => void handleDeleteGroup(group)}
          onDropNote={(noteId, groupId) => void handleMoveNoteToGroup(noteId, groupId)}
          onAutoGroup={() => void prepareGroups()}
        />
        <div className="note-list-tools flex shrink-0 items-center gap-1">
          <TagFilter
            options={allTags}
            selectedIds={selectedTagIds}
            onChange={setSelectedTagIds}
            compact
            loadError={allTagsLoadError}
            onRetry={() => void refreshTags()}
            loading={allTagsLoading}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                title="排序与视图"
                aria-label={`排序与视图：${sortSummary(sortBy, sortOrder)}，${view === "list" ? "列表" : "卡片"}视图`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{sortSummary(sortBy, sortOrder)}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="note-display-menu w-48">
              <DropdownMenuLabel>视图</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={view} onValueChange={(v) => setView(v as NoteViewMode)}>
                <DropdownMenuRadioItem value="list"><ListIcon className="mr-2 h-4 w-4" />列表视图</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="card"><LayoutGrid className="mr-2 h-4 w-4" />卡片视图</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>排序字段</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sortBy} onValueChange={(v) => setSortBy(v as SortField)}>
                {(Object.keys(SORT_FIELD_LABEL) as SortField[]).map((field) => (
                  <DropdownMenuRadioItem key={field} value={field}>
                    {SORT_FIELD_LABEL[field]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>顺序</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sortOrder} onValueChange={(v) => setSortOrder(v as SortOrder)}>
                <DropdownMenuRadioItem value="desc">降序</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="asc">升序</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant={showCheckbox ? "default" : "ghost"}
            size="sm"
            className="gap-1.5"
            aria-pressed={showCheckbox}
            aria-label={showCheckbox ? "退出多选" : "多选"}
            title={showCheckbox ? "退出多选" : "多选"}
            onClick={() => showCheckbox ? exitSelection() : setSelectionMode(true)}
          >
            <ListChecks className="h-4 w-4" />
            <span className="hidden sm:inline">{showCheckbox ? "取消" : "多选"}</span>
          </Button>
        </div>
      </div>

      {/* toast 会消失：分组加载失败还要有持久的行内提示 + 就地重试（离线失败由顶栏角标表达，不显示） */}
      {shouldShowGroupsLoadError(groupsLoadError, online) && (
        <div
          className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2"
          role="alert"
        >
          <div className="min-w-0">
            <p className="text-xs text-destructive">分组加载失败{groups.length > 0 ? "，当前显示的是上次内容" : ""}</p>
            {groupsLoadError && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{groupsLoadError}</p>}
          </div>
          <Button size="sm" variant="ghost" className="shrink-0" onClick={() => void reloadGroups()}>
            重试
          </Button>
        </div>
      )}

      {!filtering && !loadError && selectedIds.size > 0 && (
        <BatchActionsBar
          selectedCount={selectedIds.size}
          totalCount={visibleNotes.length}
          onClear={exitSelection}
          onSelectAll={handleSelectAllVisible}
          typeLabel="篇笔记"
          actions={
            <>
              <Button size="sm" variant="ghost" className="gap-1" onClick={() => batchTogglePin(true)} title="置顶">
                <Pin className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">置顶</span>
              </Button>
              <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={batchDelete} title="删除">
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">删除</span>
              </Button>
            </>
          }
        />
      )}

      {!filtering && listError && !searchError && visibleNotes.length > 0 && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>笔记列表更新失败，正在显示上次加载的内容</span>
          <Button variant="outline" size="sm" onClick={() => void fetchNotes()}>重试</Button>
        </div>
      )}
      {filtering ? (
        <div className="grid gap-0" aria-busy="true" aria-label="笔记加载中">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-[88px] animate-pulse rounded-lg bg-muted/60" />
          ))}
        </div>
      ) : searchError ? (
        <EmptyState
          icon={FileText}
          title="笔记搜索失败"
          description="未能读取完整的搜索结果，请重试。"
          action={<Button variant="outline" onClick={() => void fetchNotes()}>重试</Button>}
        />
      ) : loadError && !visibleNotes.length ? (
        <EmptyState
          icon={FileText}
          title="笔记列表加载失败"
          description={loadError}
          action={<Button variant="outline" onClick={() => void fetchNotes()}>重试</Button>}
        />
      ) : visibleNotes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={search.trim() || selectedTagIds.length > 0 || activeGroup !== "all" ? activeGroup !== "all" && !search.trim() ? "这个分组里还没有笔记" : "没有找到匹配的笔记" : "还没有笔记"}
          description={
            search.trim() || selectedTagIds.length > 0 || activeGroup !== "all"
              ? activeGroup !== "all" && !search.trim() ? "可以把笔记拖到上方分组上，或在笔记菜单里选「移到分组…」" : "换个关键词或筛选条件试试"
              : "记录你的想法、灵感和阅读笔记"
          }
          action={
            search.trim() || selectedTagIds.length > 0 || activeGroup !== "all" ? undefined : (
              <Button onClick={createNote} disabled={creating}>
                <Plus className="h-4 w-4 mr-2" />
                新建笔记
              </Button>
            )
          }
        />
      ) : view === "list" ? (
        noteSections ? (
          <div className="space-y-5">
            {noteSections.map((section) => (
              <section key={section.key}>
                <h2 className="mb-2 px-1 text-xs font-medium text-muted-foreground">
                  {section.label}
                  <span className="ml-1.5">{section.items.length}</span>
                </h2>
                <NoteFavoritesContext.Provider value={favorites}>
                  <div className="grid gap-0">
                    {section.items.map((note) => (
                      <NoteCard key={note.id} {...noteCardProps(note)} />
                    ))}
                  </div>
                </NoteFavoritesContext.Provider>
              </section>
            ))}
          </div>
        ) : (
          <NoteFavoritesContext.Provider value={favorites}>
            <div className="grid gap-0">
              {visibleNotes.map((note) => (
                <NoteCard key={note.id} {...noteCardProps(note)} />
              ))}
            </div>
          </NoteFavoritesContext.Provider>
        )
      ) : (
        <NoteFavoritesContext.Provider value={favorites}>
          <div className="grid gap-2 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleNotes.map((note) => (
              <NoteCard key={note.id} {...noteCardProps(note)} />
            ))}
          </div>
        </NoteFavoritesContext.Provider>
      )}

      {!filtering && !loadError && visibleNotes.length < matchingNotes.length && (
        <div className="flex justify-center">
          <Button variant="outline" disabled={snippets.loading} onClick={() => setExpanded({ scope, limit: limit + NOTE_BATCH })}>
            {snippets.loading ? "正在读取更多笔记…" : `显示更多笔记（已显示 ${visibleNotes.length} / ${matchingNotes.length}）`}
          </Button>
        </div>
      )}

      {groupDialogNote && (
        <MoveToGroupDialog
          open={!!groupDialogNote}
          onOpenChange={(open) => { if (!open) setGroupDialogNoteId(null); }}
          noteTitle={groupDialogNote.title || "无标题笔记"}
          groups={groups}
          currentGroupId={membership.get(groupDialogNote.id) ?? null}
          onSelect={(groupId) => handleMoveNoteToGroup(groupDialogNote.id, groupId)}
          onCreateAndSelect={(name) =>
            runGroupOp(async () => {
              if (!groupsUserId) return;
              const created = await createNoteGroup(supabase, groupsUserId, name, groups.length);
              await moveNotesToGroup(supabase, groupsUserId, [groupDialogNote.id], created.id);
            }, `已移到「${name.trim()}」`)
          }
        />
      )}

      {preparingGroups && <p role="status" className="text-sm text-muted-foreground">正在读取分组所需的笔记…</p>}
      <AutoGroupDialog
        open={autoGroupOpen}
        onOpenChange={(open) => { setAutoGroupOpen(open); if (!open) setAutoGroupNotes([]); }}
        notes={autoGroupNotes}
        groups={groups}
        membership={membership}
        supabase={supabase}
        userId={groupsUserId}
      />

      {moveTargetNote && (
        <NoteMoveDialog
          open={!!moveDialogNoteId}
          onOpenChange={(o) => { if (!o) setMoveDialogNoteId(null); }}
          noteId={moveTargetNote.id}
          noteTitle={moveTargetNote.title || "无标题笔记"}
          currentParentId={moveTargetNote.parent_note_id ?? null}
          notes={allNotes}
          loadError={allNotesLoadError}
          onRetry={() => void loadAllNotes()}
          onConfirm={(parentId) =>
            handleConfirmMove(
              moveTargetNote.id,
              parentId,
              moveTargetNote.parent_note_id ?? null
            )
          }
        />
      )}
    </div>
  );
}
