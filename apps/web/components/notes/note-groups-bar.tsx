"use client";

import { useEffect, useRef, useState } from "react";
import type { NoteGroup } from "@organize/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, MoreHorizontal, Pencil, Plus, Sparkles, Trash2 } from "@/components/icons";
import { UNGROUPED_KEY } from "@/lib/notes/groups";
import { cn } from "@/lib/utils";

export const NOTE_DRAG_MIME = "application/x-organize-note";

/** 文档级感知「正在拖 NOTE_DRAG_MIME 的笔记」：笔记卡片与侧栏笔记树拖起时都置真 */
function useNoteDragActive(): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const onDragStart = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes(NOTE_DRAG_MIME)) setActive(true);
    };
    // dragend 在源元素上触发并冒泡到 document（含 drop 成功与 Esc 取消两种结束方式）；
    // 无条件清：置真只可能来自笔记拖拽，结束时不必再区分类型
    const onDragEnd = () => setActive(false);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("dragend", onDragEnd);
    return () => {
      document.removeEventListener("dragstart", onDragStart);
      document.removeEventListener("dragend", onDragEnd);
    };
  }, []);
  return active;
}

/**
 * 笔记页分组条：「全部 / 各分组 / 未分组」筛选，分组可改名、删除；
 * 笔记卡片可直接拖到某个分组上归类（拖到「未分组」= 移出分组）。
 */
export function NoteGroupsBar({
  groups,
  counts,
  active,
  onActiveChange,
  onCreate,
  onRename,
  onDelete,
  onDropNote,
  onAutoGroup,
}: {
  groups: NoteGroup[];
  /** key（分组 id / UNGROUPED_KEY / "all"）→ 篇数 */
  counts: Map<string, number>;
  active: string;
  onActiveChange: (key: string) => void;
  onCreate: () => void;
  onRename: (group: NoteGroup) => void;
  onDelete: (group: NoteGroup) => void;
  onDropNote: (noteId: string, groupId: string | null) => void;
  onAutoGroup: () => void;
}) {
  const [dropKey, setDropKey] = useState<string | null>(null);
  const noteDragging = useNoteDragActive();
  const strip = useRef<HTMLDivElement>(null);
  const current = groups.find((group) => group.id === active);
  const label = active === "all" ? "全部" : active === UNGROUPED_KEY ? "未分组" : current?.name ?? "当前分组";
  useEffect(() => {
    const box = strip.current;
    const chip = box?.querySelector('[aria-pressed="true"]')?.parentElement;
    if (!box || !chip) return;
    const outer = box.getBoundingClientRect();
    const inner = chip.getBoundingClientRect();
    if (inner.left < outer.left) box.scrollLeft += inner.left - outer.left;
    else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
  }, [active, groups]);

  const chip = (key: string, label: string, group?: NoteGroup) => {
    const selected = active === key;
    const droppable = key !== "all";
    return (
      <div
        key={key}
        className={cn(
          "group/chip flex shrink-0 items-center rounded-full border text-sm transition-colors",
          selected ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
          // 拖拽进行中的轻量可投放态（虚线）；对准后的 ring-2 是更强一档的「当前对准」态
          noteDragging && droppable && "border-dashed border-primary/60",
          dropKey === key && "ring-2 ring-primary ring-offset-1"
        )}
        onDragOver={(event) => {
          if (!droppable || !event.dataTransfer.types.includes(NOTE_DRAG_MIME)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDropKey(key);
        }}
        onDragLeave={() => setDropKey((k) => (k === key ? null : k))}
        onDrop={(event) => {
          const noteId = event.dataTransfer.getData(NOTE_DRAG_MIME);
          setDropKey(null);
          if (!droppable || !noteId) return;
          event.preventDefault();
          onDropNote(noteId, key === UNGROUPED_KEY ? null : key);
        }}
        data-group-chip={key}
      >
        <button
          type="button"
          aria-pressed={selected}
          onClick={() => onActiveChange(key)}
          className="flex items-center gap-1.5 py-1 pl-3 pr-3"
        >
          <span className="max-w-[10rem] truncate">{label}</span>
          <span className={cn("text-xs", selected ? "text-background/70" : "text-muted-foreground")}>{counts.get(key) ?? 0}</span>
        </button>
        {group && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`分组「${group.name}」操作`}
                className={cn(
                  "-ml-1.5 mr-1 grid h-6 w-6 place-items-center rounded-full opacity-60 hover:opacity-100",
                  selected ? "hover:bg-background/20" : "hover:bg-background"
                )}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => onRename(group)}>
                <Pencil className="mr-2 h-3.5 w-3.5" />
                重命名
              </DropdownMenuItem>
              <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onDelete(group)}>
                <Trash2 className="mr-2 h-3.5 w-3.5" />
                删除分组
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    );
  };

  return (
    <div className="min-w-0 flex-1" aria-label="笔记分组">
      <div className="lg:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="min-h-11 max-w-full gap-1.5 px-2"
              aria-label={`笔记分组：${label}，${counts.get(active) ?? 0} 篇`}>
              <span className="min-w-0 truncate">{label}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{counts.get(active) ?? 0}</span>
              <ChevronDown className="h-4 w-4 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="note-display-menu w-64">
            <DropdownMenuRadioGroup value={active} onValueChange={onActiveChange}>
              {[{ id: "all", name: "全部" }, ...groups, ...(groups.length ? [{ id: UNGROUPED_KEY, name: "未分组" }] : [])]
                .map((group) => (
                  <DropdownMenuRadioItem key={group.id} value={group.id}>
                    <span className="min-w-0 flex-1 truncate">{group.name}</span>
                    <span className="ml-2 shrink-0 text-xs tabular-nums text-muted-foreground">{counts.get(group.id) ?? 0}</span>
                  </DropdownMenuRadioItem>
                ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onCreate}>新建分组</DropdownMenuItem>
            <DropdownMenuItem onSelect={onAutoGroup}>自动分组</DropdownMenuItem>
            {current && (
              <>
                <DropdownMenuItem onSelect={() => onRename(current)}>重命名当前分组</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDelete(current)} className="text-destructive">删除当前分组</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="hidden items-center gap-2 lg:flex">
        <div ref={strip} className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1">
          {chip("all", "全部")}
          {groups.map((g) => chip(g.id, g.name, g))}
          {groups.length > 0 && chip(UNGROUPED_KEY, "未分组")}
          <Button variant="ghost" size="sm" className="shrink-0 gap-1 text-muted-foreground" onClick={onCreate}>
            <Plus className="h-3.5 w-3.5" />
            新建分组
          </Button>
        </div>
        <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={onAutoGroup}>
          <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
          自动分组
        </Button>
      </div>
      {groups.length > 0 && (
        <p className="mt-1 hidden select-none text-xs text-muted-foreground lg:block">拖动笔记到分组上可归类</p>
      )}
    </div>
  );
}
