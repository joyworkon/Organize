"use client";

import { createContext, useContext, useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListItemContextMenu } from "@/components/context-menu/context-menu-list";
import { cn } from "@/lib/utils";
import type { NoteWithTags } from "@organize/shared";
import {
  Pin,
  MoreVertical,
  Download,
  Sparkles,
  History,
  Share2,
  Trash2,
  Link2,
  Star,
  FolderInput,
  Layers,
} from "@/components/icons";
import { ShareDialog } from "@/components/share/share-dialog";
import { exportNoteToMarkdown } from "@/components/share/export-button";
import { AutoTagDialog } from "@/components/tags/auto-tag-dialog";
import { noteHistoryHref } from "@/lib/notes/note-history-nav";
import { TagBadge } from "@/components/tags/tag-badge";
import { nodeText } from "@/components/editor/block-utils";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/hooks/use-toast";
import { NOTE_DRAG_MIME } from "@/components/notes/note-groups-bar";
import type { NoteSearchMatch } from "@/lib/notes/search-match";
import { favoriteToggleFailureTitle } from "@/lib/notes/favorites-state";

export type NoteViewMode = "card" | "list";

type DialogKind = "export" | "autotag" | "share" | null;

/**
 * N04：批量收藏上下文——列表页分页查询收藏状态，卡片经 Context 共享，
 * 避免 100 张卡片打 100 次收藏查询。未提供 Context 的调用方回退为卡片各自查询。
 */
export interface NoteFavoritesContextValue {
  favoritedIds: Set<string>;
  status?: "loading" | "error" | "ready";
  toggleFavorite: (id: string) => Promise<void>;
}
export const NoteFavoritesContext = createContext<NoteFavoritesContextValue | null>(null);

interface NoteCardProps {
  note: NoteWithTags & { preview?: string | null };
  view: NoteViewMode;
  searchMatch?: NoteSearchMatch | null;
  titleMatched?: boolean;
  selected?: boolean;
  onSelectChange?: (id: string, checked: boolean) => void;
  selectionMode?: boolean;
  onTogglePin?: (id: string, pinned: boolean) => void;
  onDelete?: (id: string) => void;
  onTagsApplied?: (id: string, names: string[]) => void;
  onMove?: (id: string) => void;
  /** 提供时：菜单出现「移到分组…」，卡片可拖到笔记页分组条上归类 */
  onMoveToGroup?: (id: string) => void;
}

function extractExcerpt(content: Record<string, unknown> | null, maxLength = 120): string {
  if (!content) return "";
  const text = nodeText(content as any);
  if (!text) return "";
  return text.length > maxLength ? text.slice(0, maxLength) + "…" : text;
}

export function NoteCard({
  note,
  view,
  searchMatch,
  titleMatched = false,
  selected = false,
  onSelectChange,
  selectionMode = false,
  onTogglePin,
  onDelete,
  onTagsApplied,
  onMove,
  onMoveToGroup,
}: NoteCardProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const showCheckbox = Boolean(onSelectChange);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [isFavorited, setIsFavorited] = useState(false);
  const [isTogglingFavorite, setIsTogglingFavorite] = useState(false);
  const [isDraggingNote, setIsDraggingNote] = useState(false);

  // 拖到笔记页分组条上归类（只在提供 onMoveToGroup 时启用）
  const dragProps = onMoveToGroup
    ? {
        draggable: true,
        "data-dragging": isDraggingNote || undefined,
        onDragStart: (event: React.DragEvent) => {
          event.dataTransfer.setData(NOTE_DRAG_MIME, note.id);
          event.dataTransfer.effectAllowed = "move";
          setIsDraggingNote(true);
        },
        onDragEnd: () => setIsDraggingNote(false),
      }
    : {};
  const preview = Array.from(note.preview || "");
  const excerpt = searchMatch?.snippet || (preview.length > 120
    ? preview.slice(0, 120).join("") + "…"
    : note.preview || extractExcerpt(note.content));
  const tags = note.tags || [];
  const href =
    !titleMatched && searchMatch?.blockId
      ? `/notes/${note.id}#block-${encodeURIComponent(searchMatch.blockId)}`
      : `/notes/${note.id}`;
  const Excerpt = searchMatch ? (
    <>
      {excerpt.slice(0, searchMatch.matchStart)}
      <mark className="rounded bg-yellow-200 px-0.5 text-inherit dark:bg-yellow-900/70">
        {excerpt.slice(searchMatch.matchStart, searchMatch.matchEnd)}
      </mark>
      {excerpt.slice(searchMatch.matchEnd)}
    </>
  ) : (
    excerpt
  );

  const favoritesBatch = useContext(NoteFavoritesContext);
  useEffect(() => {
    // N04：列表页提供批量状态时直接采用，不再逐卡查询
    if (favoritesBatch) {
      setIsFavorited(favoritesBatch.favoritedIds.has(note.id));
      return;
    }
    let mounted = true;
    async function checkFavorite() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data, error } = await supabase
        .from("favorites")
        .select("id")
        .eq("user_id", user.id)
        .eq("target_type", "note")
        .eq("target_id", note.id)
        .maybeSingle();
      // 查询失败保持现状，不得把失败伪装成「未收藏」
      if (error) return;
      if (mounted) {
        setIsFavorited(!!data);
      }
    }
    checkFavorite();
    return () => { mounted = false; };
  }, [supabase, note.id, favoritesBatch]);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (isTogglingFavorite || favoritesBatch?.status === "loading") return;
    setIsTogglingFavorite(true);
    try {
      if (favoritesBatch) {
        await favoritesBatch.toggleFavorite(note.id);
        return;
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast({ title: "请先登录", variant: "destructive" });
        return;
      }
      if (isFavorited) {
        const { error } = await supabase
          .from("favorites")
          .delete()
          .eq("user_id", user.id)
          .eq("target_type", "note")
          .eq("target_id", note.id);
        // 归一成 Error，让 catch 里的 description 能取到 message（PostgrestError 不是 Error 实例）
        if (error) throw new Error(error.message);
        setIsFavorited(false);
        toast({ title: "已取消收藏" });
      } else {
        const { error } = await supabase
          .from("favorites")
          .insert({
            user_id: user.id,
            target_type: "note",
            target_id: note.id,
          });
        if (error) throw new Error(error.message);
        setIsFavorited(true);
        toast({ title: "已收藏" });
      }
    } catch (error) {
      // 状态未变（成功才 setIsFavorited），按点击时的方向如实提示
      toast({
        title: favoriteToggleFailureTitle(isFavorited),
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setIsTogglingFavorite(false);
    }
  };

  const stop = useCallback((e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleCardClick = (e: React.MouseEvent) => {
    if (showCheckbox) {
      e.preventDefault();
      e.stopPropagation();
      onSelectChange!(note.id, !selected);
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      window.open(href, "_blank");
      return;
    }
    router.push(href);
  };

  const handleCardAuxClick = (e: React.MouseEvent) => {
    if (e.button === 1 && !showCheckbox) {
      e.preventDefault();
      window.open(href, "_blank");
    }
  };

  const handleDelete = () => {
    onDelete?.(note.id);
  };

  const handleTogglePin = () => {
    onTogglePin?.(note.id, !note.is_pinned);
  };

  const Title = (
    <h3
      className={cn(
        "font-medium leading-snug",
        view === "card" ? "line-clamp-2" : "line-clamp-1 flex-1 min-w-0"
      )}
    >
      {showCheckbox ? note.title || "无标题" : (
        <Link
          href={href}
          prefetch={false}
          draggable={false}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          className="rounded-sm focus-visible:outline-none focus-visible:underline"
        >
          {note.title || "无标题"}
        </Link>
      )}
    </h3>
  );

  const Dialogs = (
    <>
      <AutoTagDialog
        resourceType="note"
        resourceId={note.id}
        triggerSize="sm"
        onApplied={(names) => {
          onTagsApplied?.(note.id, names);
          setDialog(null);
        }}
        open={dialog === "autotag"}
        onOpenChange={(o) => setDialog(o ? "autotag" : null)}
      />

      <ShareDialog
        resourceType="note"
        resourceId={note.id}
        triggerSize="sm"
        open={dialog === "share"}
        onOpenChange={(o) => setDialog(o ? "share" : null)}
      />
    </>
  );

  const MoreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          onClick={stop}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") stop(e); }}
          className={cn(
            "p-1 inline-grid place-items-center max-md:min-h-11 max-md:min-w-11 rounded hover:bg-accent text-muted-foreground shrink-0 transition-opacity duration-150",
            !selectionMode && !showCheckbox &&
              "md:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          )}
          title="更多操作"
        >
          <MoreVertical className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={stop}>
        {onTogglePin && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(note.id, !note.is_pinned);
            }}
          >
            <Pin className="h-3.5 w-3.5 mr-2" />
            {note.is_pinned ? "取消置顶" : "置顶"}
          </DropdownMenuItem>
        )}

        <DropdownMenuItem
          onClick={handleToggleFavorite}
          disabled={isTogglingFavorite || favoritesBatch?.status === "loading"}
        >
          <Star className={cn("h-3.5 w-3.5 mr-2", isFavorited && "fill-yellow-500 text-yellow-500")} />
          {favoritesBatch?.status === "loading" ? "正在读取收藏…"
            : favoritesBatch?.status === "error" ? "重试读取收藏"
            : isFavorited ? "取消收藏" : "收藏"}
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            exportNoteToMarkdown(note.id, note.title || undefined);
          }}
        >
          <Download className="h-3.5 w-3.5 mr-2" />
          导出 Markdown
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            setDialog("autotag");
          }}
        >
          <Sparkles className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
          AI 自动打标签
        </DropdownMenuItem>

        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            router.push(noteHistoryHref(note.id));
          }}
        >
          <History className="h-3.5 w-3.5 mr-2" />
          历史版本
        </DropdownMenuItem>

        {onMove && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onMove(note.id);
            }}
          >
            <FolderInput className="h-3.5 w-3.5 mr-2" />
            移动到
          </DropdownMenuItem>
        )}

        {onMoveToGroup && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onMoveToGroup(note.id);
            }}
          >
            <Layers className="h-3.5 w-3.5 mr-2" />
            移到分组…
          </DropdownMenuItem>
        )}

        <DropdownMenuItem
          onClick={(e) => {
            e.stopPropagation();
            setDialog("share");
          }}
        >
          <Share2 className="h-3.5 w-3.5 mr-2" />
          分享
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            onDelete?.(note.id);
          }}
        >
          <Trash2 className="h-3.5 w-3.5 mr-2" />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const CheckboxEl = showCheckbox && (
    <div onClick={stop} className="flex items-center">
      <Checkbox
        aria-label={`选择笔记：${note.title || "无标题笔记"}`}
        checked={selected}
        onCheckedChange={(c) => onSelectChange!(note.id, c === true)}
        className={cn(
          "transition-opacity duration-150",
          !selectionMode &&
            "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=checked]:opacity-100"
        )}
      />
    </div>
  );

  const cardBaseClass = cn(
    "group transition-colors duration-150 relative overflow-hidden",
    // 可拖入分组时用 grab 光标提示拖拽（点击进详情仍是主操作），其余保持 pointer
    onMoveToGroup ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
    showCheckbox ? "hover:bg-primary/5" : "hover:bg-accent",
    selected && "ring-2 ring-primary",
    isDraggingNote && "opacity-60",
    // 置顶态：不再用左缘色条（与圆角/复选框抢位、暗色几乎看不见），
    // 改为「置顶」chip + 极淡底色，列表里还有独立的「置顶」分组标题呼应
    note.is_pinned && "organize-pinned-card"
  );

  const pinnedChip = note.is_pinned && (
    <span className="organize-pinned-chip shrink-0" title="已置顶">
      <Pin className="h-2.5 w-2.5" />
      置顶
    </span>
  );

  const tagsPreview = (count: number) =>
    tags.length > 0 && (
      <span className="hidden max-w-[38%] items-center gap-1 overflow-hidden md:flex">
        {tags.slice(0, count).map((tag) => (
          <TagBadge key={tag.id} tag={tag} size="sm" />
        ))}
        {tags.length > count && (
          <span className="text-xs text-muted-foreground">+{tags.length - count}</span>
        )}
      </span>
    );

  const readingLink = note.reading_item && (
    <span
      className="flex items-center gap-1 text-xs text-muted-foreground shrink-0"
      title={(note.reading_item as any).title || (note.reading_item as any).url}
    >
      <Link2 className="h-3 w-3" />
      <span className="hidden lg:inline truncate max-w-[12rem]">
        {(note.reading_item as any).title || (note.reading_item as any).url}
      </span>
    </span>
  );

  const dateBadge = (
    <span className="text-xs text-muted-foreground shrink-0">
      {new Date(note.updated_at).toLocaleDateString("zh-CN")}
    </span>
  );

  if (view === "list") {
    return (
      <>
        <ListItemContextMenu
          type="note"
          item={note}
          onDelete={onDelete ? handleDelete : undefined}
          onTogglePin={onTogglePin ? handleTogglePin : undefined}
        >
        <Card
          onClick={handleCardClick}
          onMouseDown={handleCardAuxClick}
          {...dragProps}
          className={cn(cardBaseClass, "rounded-none border-0 border-b bg-transparent")}
        >
          <CardContent className="flex items-center gap-2 px-1 py-3">
            {CheckboxEl}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                {Title}
                {tagsPreview(2)}
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-2">
                {pinnedChip}
                {dateBadge}
                {readingLink}
                {excerpt && (
                  <p className="min-w-0 text-xs text-muted-foreground line-clamp-1">{Excerpt}</p>
                )}
              </div>
            </div>
            {MoreMenu}
          </CardContent>
        </Card>
        </ListItemContextMenu>
        {Dialogs}
      </>
    );
  }

  return (
    <>
      <ListItemContextMenu
        type="note"
        item={note}
        onDelete={onDelete ? handleDelete : undefined}
        onTogglePin={onTogglePin ? handleTogglePin : undefined}
      >
      <Card
        onClick={handleCardClick}
        onMouseDown={handleCardAuxClick}
        {...dragProps}
        className={cn(cardBaseClass, "h-full flex flex-col")}
      >
        <CardContent className="p-3 sm:p-4 flex-1 flex flex-col">
          <div className="flex items-start gap-2">
            {CheckboxEl}
            <div className="flex-1 min-w-0">
              {Title}
            </div>
            {MoreMenu}
          </div>
          {excerpt && (
            <p className="text-sm text-muted-foreground line-clamp-3 leading-relaxed mt-2">
              {Excerpt}
            </p>
          )}
          <div className="flex-1" />
          <div className="flex items-center gap-2 mt-3 text-xs text-muted-foreground flex-wrap">
            {pinnedChip}
            {tags.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                {tags.slice(0, 3).map((tag) => (
                  <TagBadge key={tag.id} tag={tag} size="sm" />
                ))}
                {tags.length > 3 && (
                  <span className="text-xs text-muted-foreground">+{tags.length - 3}</span>
                )}
              </div>
            )}
            <div className="flex-1" />
            {note.reading_item && (
              <span
                className="flex items-center gap-1 line-clamp-1"
                title={(note.reading_item as any).title || (note.reading_item as any).url}
                onClick={stop}
              >
                <Link2 className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[8rem]">
                  {(note.reading_item as any).title || (note.reading_item as any).url}
                </span>
              </span>
            )}
            <span className="shrink-0">{new Date(note.updated_at).toLocaleDateString("zh-CN")}</span>
          </div>
        </CardContent>
      </Card>
      </ListItemContextMenu>
      {Dialogs}
    </>
  );
}
