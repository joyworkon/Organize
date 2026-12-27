"use client";

import { create } from "zustand";
import { useEffect, useRef } from "react";
import type { NoteViewMode } from "@/components/notes/note-card";
import type { SortField, SortOrder } from "@/app/(main)/notes/page-utils";

export type NoteListPosition = {
  search: string;
  activeGroup: string;
  selectedTagIds: string[];
  sortBy: SortField;
  sortOrder: SortOrder;
  view: NoteViewMode;
  limit: number;
  scrollY: number;
};

export type ListSession = { ownerId: string; position?: NoteListPosition };

// 只保存在本标签页内存，不持久化搜索词、正文或已勾选项。换账号时丢弃整个旧引用，
// 即使旧页的滚动回调晚到也写不到新会话。有有效身份后再复用上次列表位置。
export const useNoteListSession = create<{ current: ListSession | null | undefined }>(() => ({ current: undefined }));

export function bindNoteListOwner(ownerId: string | null) {
  const { current } = useNoteListSession.getState();
  if (ownerId && current?.ownerId === ownerId) return;
  useNoteListSession.setState({ current: ownerId ? { ownerId } : null });
}

export function useNoteListPosition(
  session: ListSession | null, state: Omit<NoteListPosition, "scrollY">, ready: boolean
) {
  const pending = useRef(session?.position?.scrollY ?? 0);
  const { search, activeGroup, selectedTagIds, sortBy, sortOrder, view, limit } = state;
  useEffect(() => {
    if (!session) return;
    session.position = {
      search, activeGroup, selectedTagIds, sortBy, sortOrder, view, limit,
      scrollY: pending.current || window.scrollY,
    };
  }, [session, search, activeGroup, selectedTagIds, sortBy, sortOrder, view, limit]);

  useEffect(() => {
    if (!session) return;
    const save = () => {
      if (session.position && !pending.current) session.position.scrollY = window.scrollY;
    };
    const cancel = () => { pending.current = 0; save(); };
    const events = ["wheel", "pointerdown", "keydown"] as const;
    events.forEach((event) => window.addEventListener(event, cancel, { passive: true }));
    window.addEventListener("scroll", save, { passive: true });
    return () => {
      window.removeEventListener("scroll", save);
      events.forEach((event) => window.removeEventListener(event, cancel));
    };
  }, [session]);

  useEffect(() => {
    if (!session || !ready || !pending.current) return;
    // 等待分组、正文命中和已展开的批次全部挂载，否则会被空骨架的高度截断。
    const frame = requestAnimationFrame(() => {
      if (!pending.current) return;
      window.scrollTo({ top: pending.current, behavior: "instant" });
      pending.current = 0;
      if (session.position) session.position.scrollY = window.scrollY;
    });
    return () => cancelAnimationFrame(frame);
  }, [session, ready]);
}
