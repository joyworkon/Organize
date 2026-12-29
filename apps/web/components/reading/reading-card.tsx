"use client";

import Image from "next/image";
import Link from "next/link";
import { isInternalUrn, readingSourceLabel } from "@/lib/reading/source";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "./status-badge";
import { TagBadge } from "@/components/tags/tag-badge";
import { AutoTagDialog } from "@/components/tags/auto-tag-dialog";
import { ShareDialog } from "@/components/share/share-dialog";
import { ListItemContextMenu } from "@/components/context-menu/context-menu-list";
import { cn } from "@/lib/utils";
import type { ReadingItem, ReadingStatus, Tag } from "@organize/shared";
import { ExternalLink, Trash2, Pin, Globe, Clock } from "@/components/icons";
import { estimateReadingTime, formatReadingTime } from "@/lib/reading-time";
import { cycleStatus } from "./reading-card-utils";
import { useState, type MouseEvent } from "react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Check, Share2, Sparkles } from "@/components/icons";
import { FavoriteButton } from "@/components/favorite-button";

interface ReadingCardProps {
  item: ReadingItem;
  onStatusChange?: (id: string, status: ReadingStatus) => void;
  onDelete?: (id: string) => void;
  selected?: boolean;
  onSelectChange?: (id: string, selected: boolean) => void;
  selectionMode?: boolean;
  onRowSelect?: (event: MouseEvent) => void;
  onTogglePin?: (id: string, pinned: boolean) => void;
  onTagsApplied?: (id: string, tagNames: string[]) => void;
}

export function ReadingCard({
  item,
  onStatusChange,
  onDelete,
  selected = false,
  onSelectChange,
  selectionMode = false,
  onRowSelect,
  onTogglePin,
  onTagsApplied,
}: ReadingCardProps) {
  const showCheckbox = Boolean(onSelectChange);
  const [mobileDialog, setMobileDialog] = useState<"share" | "tags" | null>(null);
  const tags: Tag[] = item.tags || [];
  const hostname = readingSourceLabel(item.url);
  const linkOnly = !isInternalUrn(item.url) && !item.content?.trim();
  const title = !item.title || item.title === item.url ? hostname || item.url : item.title;
  const readingMinutes = item.content ? estimateReadingTime(item.content) : null;

  const stop = (e: MouseEvent) => e.stopPropagation();

  const handleToggleStatus = () => {
    const nextStatus = cycleStatus(item.reading_status);
    onStatusChange?.(item.id, nextStatus);
  };

  const handleDelete = () => {
    onDelete?.(item.id);
  };

  const handleTogglePin = () => {
    onTogglePin?.(item.id, !item.is_pinned);
  };

  return (
    <ListItemContextMenu
      type="reading"
      item={item}
      onDelete={onDelete ? handleDelete : undefined}
      onTogglePin={onTogglePin ? handleTogglePin : undefined}
      onToggleStatus={onStatusChange ? handleToggleStatus : undefined}
    >
    <Card
      onClick={onRowSelect}
      className={cn(
        "reading-list-row group isolate min-w-0 rounded-none border-0 border-b bg-transparent transition-colors duration-100 relative overflow-hidden",
        showCheckbox ? "cursor-pointer hover:bg-primary/5" : "hover:bg-accent",
        selected && "ring-2 ring-primary",
        // 置顶态：不再用左缘色条，改为 meta 行的「置顶」chip + 极淡底色（见 globals.css）
        item.is_pinned && "organize-pinned-card"
      )}
    >
      <CardContent className="reading-list-inner px-1 py-3">
        <div className="flex gap-3">
          {showCheckbox && (
            <div className="list-select-cell flex items-start pt-1" onClick={stop}>
              <Checkbox
                aria-label={`选择文章 ${title}`}
                checked={selected}
                onCheckedChange={(checked) => onSelectChange!(item.id, checked === true)}
                className={cn(!selectionMode && "opacity-0 group-hover:opacity-100 focus-within:opacity-100")}
              />
            </div>
          )}

          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-2">
            {/* 标题本身是链接，伪元素扩至整行。独立按钮在其上方，避免交互嵌套。 */}
            <h2 className="min-w-0 self-start font-medium leading-tight [overflow-wrap:anywhere]">
              {showCheckbox ? <span className="line-clamp-2">{title}</span> : (
                <Link
                  href={`/library/${item.id}`}
                  prefetch={false}
                  className="line-clamp-2 after:absolute after:inset-0 after:z-[1] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                >
                  {title}
                </Link>
              )}
            </h2>
            <div
              className={cn(
                "reading-row-tools relative z-[2] col-start-2 row-span-2 row-start-1 flex items-start gap-0.5 self-start transition-opacity",
                !selectionMode && !item.is_pinned && "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
              )}
              onClick={stop}
            >
              <FavoriteButton targetType="reading" targetId={item.id} className="reading-favorite hidden h-7 w-7 md:inline-flex" />
              <div className="reading-desktop-tools flex items-center gap-0.5">
                {onTogglePin && (
                  <button
                    onClick={(e) => {
                      stop(e);
                      onTogglePin(item.id, !item.is_pinned);
                    }}
                    className={cn(
                      "h-7 w-7 p-0 rounded inline-flex items-center justify-center hover:bg-accent",
                      item.is_pinned ? "text-primary" : "text-muted-foreground"
                    )}
                    title={item.is_pinned ? "取消置顶" : "置顶"}
                  >
                    <Pin className={cn("h-3.5 w-3.5", item.is_pinned && "fill-primary")} />
                  </button>
                )}
                {!isInternalUrn(item.url) && <button
                  type="button"
                  onClick={(e) => {
                    stop(e);
                    window.open(item.url, "_blank", "noopener,noreferrer");
                  }}
                  className="h-7 w-7 p-0 rounded inline-flex items-center justify-center hover:bg-accent"
                  title="打开原文"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                </button>}
                <AutoTagDialog
                  resourceType="reading_item"
                  resourceId={item.id}
                  triggerSize="icon"
                  open={mobileDialog === "tags"}
                  onOpenChange={(open) => setMobileDialog(open ? "tags" : null)}
                  onApplied={(names) => onTagsApplied?.(item.id, names)}
                />
                <ShareDialog
                  resourceType="reading_item"
                  resourceId={item.id}
                  triggerSize="icon"
                  open={mobileDialog === "share"}
                  onOpenChange={(open) => setMobileDialog(open ? "share" : null)}
                />
                {onDelete && (
                  <button
                    onClick={(e) => {
                      stop(e);
                      onDelete(item.id);
                    }}
                    className="hidden h-7 w-7 p-0 rounded md:inline-flex items-center justify-center hover:bg-accent"
                    title="删除"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                  </button>
                )}
              </div>
              <div className="reading-mobile-tools hidden shrink-0" onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><button type="button" className="grid h-11 w-11 place-items-center rounded-lg text-muted-foreground hover:bg-accent" aria-label={`文章操作：${item.title || "无标题"}`}><MoreHorizontal className="h-5 w-5" /></button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="mobile-reading-menu w-52" onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}>
                    {onStatusChange && <DropdownMenuItem onSelect={() => onStatusChange(item.id, item.reading_status === "read" ? "unread" : "read")}><Check className="mr-2 h-4 w-4" />{item.reading_status === "read" ? "标为未读" : "标为已读"}</DropdownMenuItem>}
                    {onTogglePin && <DropdownMenuItem onSelect={handleTogglePin}><Pin className="mr-2 h-4 w-4" />{item.is_pinned ? "取消置顶" : "置顶"}</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => setMobileDialog("tags")}><Sparkles className="mr-2 h-4 w-4" />自动打标签</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setMobileDialog("share")}><Share2 className="mr-2 h-4 w-4" />分享</DropdownMenuItem>
                    {!isInternalUrn(item.url) && <DropdownMenuItem onSelect={() => window.open(item.url, "_blank", "noopener,noreferrer")}><ExternalLink className="mr-2 h-4 w-4" />打开原文</DropdownMenuItem>}
                    {onDelete && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={handleDelete} className="text-destructive"><Trash2 className="mr-2 h-4 w-4" />移到垃圾箱</DropdownMenuItem></>}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <div className="col-start-1 mt-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              {hostname && (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <Globe className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[10rem]">{hostname}</span>
                </span>
              )}
              {readingMinutes && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span>{formatReadingTime(readingMinutes)}</span>
                </span>
              )}
              <span className="shrink-0">
                {new Date(item.created_at).toLocaleDateString("zh-CN")}
              </span>
            </div>

            {item.excerpt && (
              <p className="col-span-full mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {item.excerpt}
              </p>
            )}

            <div className="reading-list-meta col-span-full mt-2.5 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {item.is_pinned && (
                <span className="organize-pinned-chip" title="已置顶">
                  <Pin className="h-2.5 w-2.5" />
                  置顶
                </span>
              )}
              <StatusBadge
                className="relative z-[2]"
                status={item.reading_status}
                onClick={
                  onStatusChange
                    ? () => onStatusChange(item.id, cycleStatus(item.reading_status))
                    : undefined
                }
              />

              {linkOnly && <span>仅存链接</span>}
              {item.reading_progress > 0 && item.reading_status !== "read" && (
                <div className="flex items-center gap-1.5" onClick={stop}>
                  <div className="w-12 h-1 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300"
                      style={{ width: `${Math.round(item.reading_progress * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px]">
                    {Math.round(item.reading_progress * 100)}%
                  </span>
                </div>
              )}

              {tags.length > 0 && (
                <div className="flex min-w-0 items-center gap-1 flex-wrap" onClick={stop}>
                  {tags.slice(0, 3).map((t) => (
                    <TagBadge key={t.id} tag={t} size="sm" />
                  ))}
                  {tags.length > 3 && (
                    <span className="text-[10px] text-muted-foreground">+{tags.length - 3}</span>
                  )}
                </div>
              )}
            </div>
          </div>
          {item.cover_image && (
            <div className="reading-cover relative hidden h-20 w-20 shrink-0 overflow-hidden rounded-md sm:block">
              <Image
                unoptimized
                src={item.cover_image}
                alt=""
                fill
                sizes="80px"
                className="object-cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
    </ListItemContextMenu>
  );
}
