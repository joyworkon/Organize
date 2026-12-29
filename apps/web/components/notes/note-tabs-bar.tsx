"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FileText,
  Loader2,
  Plus,
  X,
} from "@/components/icons";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { createNewNote, describeCreateNoteResult } from "@/lib/notes/create-note";
import { toast } from "@/hooks/use-toast";
import { useOpenTabsStore } from "@/lib/notes/open-tabs-store";
import { cn } from "@/lib/utils";

const NOTE_ID_RE = /^\/notes\/([^/]+)/;

/**
 * 桌面端顶部笔记标签页条（Chrome 式）：
 * - 只在打开某篇笔记（/notes/[id]）时显示；笔记列表页 /notes 不渲染
 *   （原来在列表页也挂一条带前进/后退/「+」的空壳条，那里既没有"上一篇"语义也与页头动作重复）
 * - 不提供浏览器式前进/后退；右侧常驻「+」创建笔记并打开标签页
 * - 访问 /notes/[id] 自动开标签，标题/图标由笔记页经 organize:note-tab 事件回填
 * - 点标签切换、X 或中键关闭，关闭当前标签后聚焦左侧邻位（无则右侧/回列表）
 * - 右侧「+」新建笔记；标签持久化，刷新后恢复
 */
export function NoteTabsBar() {
  const pathname = usePathname();
  // 只有笔记详情页才有"标签页"语义；列表页不渲染这条
  const isNoteDetailRoute = pathname.startsWith("/notes/");
  const router = useRouter();
  const tabs = useOpenTabsStore((state) => state.tabs);
  const ownerId = useOpenTabsStore((state) => state.ownerId);
  const openTab = useOpenTabsStore((state) => state.openTab);
  const updateMeta = useOpenTabsStore((state) => state.updateMeta);
  const removeTab = useOpenTabsStore((state) => state.removeTab);
  const forgetNote = useOpenTabsStore((state) => state.forgetNote);
  const moveTab = useOpenTabsStore((state) => state.moveTab);

  // zustand persist 在客户端挂载后才回放 localStorage，先渲染空条避免 SSR 水合不一致
  const [mounted, setMounted] = useState(false);
  // 拖拽排序进行中的标签 id（Chrome 式：悬停到目标标签上即实时换位）
  const [dragId, setDragId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const supabase = useMemo(() => createClient(), []);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const handleNewNote = async (trigger: HTMLButtonElement) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      const result = await createNewNote(supabase);
      if (result.status === "failed" || result.status === "unauthenticated") {
        toast({ title: describeCreateNoteResult(result), variant: "destructive" });
        return;
      }
      if (result.status === "queued") toast({ title: describeCreateNoteResult(result) });
      // 同一个标签栏跨页保留。部分浏览器短暂禁用按钮后仍保留焦点，
      // 只有本次创建的那一页可以从这个按钮接走焦点。
      trigger.dataset.newNoteTarget = result.noteId;
      openTab({ id: result.noteId, title: "", icon: null });
      window.dispatchEvent(new CustomEvent("organize:notes-changed"));
      router.push(`/notes/${result.noteId}`);
    } catch {
      toast({ title: "新建笔记失败，请重试", variant: "destructive" });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const activeId = pathname.match(NOTE_ID_RE)?.[1] ?? null;

  // 已确认不存在 / 已删除的笔记 id：ownerId 异步就绪会让下面的 effect 重跑，
  // 不记住的话会把刚移除的「无标题笔记」标签又加回来
  const removedIdsRef = useRef<Set<string>>(new Set());

  // 路由进入某篇笔记 → 确保它有标签页（标题先占位，笔记页加载后事件回填）
  useEffect(() => {
    if (!activeId || !ownerId) return;
    if (removedIdsRef.current.has(activeId)) return;
    openTab({ id: activeId, title: "", icon: null });
  }, [activeId, ownerId, openTab]);

  // 笔记页加载/标题变更 → 回填标签页与最近列表的展示
  useEffect(() => {
    const handleMeta = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; title: string; icon: string | null }>).detail;
      if (!detail?.id) return;
      // 笔记成功加载（例如从垃圾箱恢复后再次打开）→ 解除「已移除」标记并补回标签页
      if (removedIdsRef.current.delete(detail.id)) openTab({ id: detail.id, title: detail.title, icon: detail.icon });
      updateMeta({ id: detail.id, title: detail.title, icon: detail.icon });
    };
    window.addEventListener("organize:note-tab", handleMeta);
    return () => window.removeEventListener("organize:note-tab", handleMeta);
  }, [updateMeta, openTab]);

  // 笔记被删除/移入垃圾箱 → 从标签页与最近列表中移除
  useEffect(() => {
    const handleRemove = (event: Event) => {
      const id = (event as CustomEvent<{ id: string }>).detail?.id;
      if (id) {
        removedIdsRef.current.add(id);
        forgetNote(id);
      }
    };
    window.addEventListener("organize:note-tab-remove", handleRemove);
    return () => window.removeEventListener("organize:note-tab-remove", handleRemove);
  }, [forgetNote]);

  const closeTab = (id: string) => {
    // 关的是当前标签才做导航；关后台标签保持原地（Chrome 行为）
    if (id !== activeId) {
      removeTab(id);
      return;
    }
    const neighborId = removeTab(id);
    router.push(neighborId ? `/notes/${neighborId}` : "/notes");
  };

  // 非笔记详情页不渲染（hooks 已全部声明完毕，事件监听保持挂载以便回填 store）
  if (!isNoteDetailRoute) return null;
  // Keep the new-note control reachable while the account-bound tabs hydrate.

  return (
    <>
    {/* M01：移动端切换入口已收进笔记页顶栏（MobileNoteTabsButton），不再在此浮动 */}
    <div className="note-tabs-bar organize-chrome-bar sticky top-0 z-50 hidden h-10 items-center gap-1 px-2 md:flex">
      <div className="note-tabs-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1">
        {mounted &&
          tabs.map((tab) => {
            const active = tab.id === activeId;
            return (
              <div
                key={tab.id}
                draggable
                onDragStart={(event) => {
                  setDragId(tab.id);
                  event.dataTransfer.effectAllowed = "move";
                  // Firefox 需要 setData 才会启动拖拽
                  event.dataTransfer.setData("text/plain", tab.id);
                }}
                onDragOver={(event) => {
                  if (!dragId || dragId === tab.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  moveTab(dragId, tab.id);
                }}
                onDrop={(event) => event.preventDefault()}
                onDragEnd={() => setDragId(null)}
                onAuxClick={(event) => {
                  // 中键点标签任意位置即关闭（Chrome 行为），并拦截浏览器「新窗口打开」
                  event.preventDefault();
                  closeTab(tab.id);
                }}
                data-state={active ? "on" : "idle"}
                className={cn(
                  // 四角圆角矩形胶囊：选中态白纸面浮起、未选中态平贴灰条（配色见 .organize-chrome-pill）
                  "note-tab organize-chrome-pill group/tab relative flex h-7 max-w-[200px] min-w-[112px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  dragId === tab.id && "opacity-40"
                )}
              >
                <Link
                  prefetch={false}
                  href={`/notes/${tab.id}`}
                  draggable={false}
                  className="flex min-w-0 flex-1 items-center gap-1.5"
                  title={tab.title || "无标题笔记"}
                >
                  <span className="shrink-0 text-[13px] leading-none">
                    {tab.icon || <FileText className="h-3.5 w-3.5" />}
                  </span>
                  <span className="truncate">{tab.title || "无标题笔记"}</span>
                </Link>
                <button
                  type="button"
                  title="关闭标签页"
                  aria-label={`关闭 ${tab.title || "无标题笔记"}`}
                  onClick={() => closeTab(tab.id)}
                  className={cn(
                    // × 只在当前标签或悬停时出现（截图行为），其余时候让位给标题
                    "grid h-5 w-5 shrink-0 place-items-center rounded-sm text-muted-foreground/70 transition-opacity hover:bg-accent hover:text-foreground",
                    active ? "opacity-90" : "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100"
                  )}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
      </div>
      <button type="button" aria-label="新建笔记并打开标签页" title="新建笔记" disabled={creating}
        onClick={(event) => void handleNewNote(event.currentTarget)}
        onBlur={(event) => { delete event.currentTarget.dataset.newNoteTarget; }}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50">
        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
      </button>
    </div>
    </>
  );
}

/**
 * 移动端「已打开笔记 N」切换 sheet（D04 §3，M01 重构）：
 * 触发按钮改为内联形态，由笔记页顶栏（note-topbar-actions）收纳——
 * 不再 fixed 浮动与顶栏互相遮挡；列出全部标签（当前高亮、可关闭），
 * 保留与桌面一致的切换/关闭/新建；Radix Dialog 自带 Esc / 遮罩关闭。
 */
export function MobileNoteTabsButton({ className }: { className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const [creating, setCreating] = useState(false);
  const tabs = useOpenTabsStore((state) => state.tabs);
  const removeTab = useOpenTabsStore((state) => state.removeTab);
  const activeId = pathname?.match(NOTE_ID_RE)?.[1] ?? null;
  const [open, setOpen] = useState(false);

  const handleNewNote = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const result = await createNewNote(supabase);
      if (result.status === "unauthenticated" || result.status === "failed") {
        toast({ title: describeCreateNoteResult(result), variant: "destructive" });
        return;
      }
      if (result.status === "queued") {
        toast({ title: describeCreateNoteResult(result) });
      }
      window.dispatchEvent(new CustomEvent("organize:notes-changed"));
      setOpen(false);
      router.push(`/notes/${result.noteId}`);
    } finally {
      setCreating(false);
    }
  };

  if (open === false && tabs.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-8 items-center gap-1 rounded-full border bg-card px-2.5 text-xs text-muted-foreground shadow-sm",
          className
        )}
        aria-label={`已打开笔记 ${tabs.length}`}
      >
        <FileText className="h-3.5 w-3.5" />
        {tabs.length}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm" hideCloseButton>
          <DialogHeader>
            <DialogTitle className="text-base">已打开笔记 {tabs.length}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-1 overflow-y-auto">
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={cn(
                  "flex items-center gap-2 rounded-md border p-2 text-sm",
                  tab.id === activeId && "bg-accent text-accent-foreground"
                )}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  onClick={() => {
                    router.push(`/notes/${tab.id}`);
                    setOpen(false);
                  }}
                >
                  {tab.icon ? <span aria-hidden="true">{tab.icon}</span> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="truncate">{tab.title || "无标题笔记"}</span>
                  {tab.id === activeId && <span className="ml-auto shrink-0 text-xs text-muted-foreground">当前</span>}
                </button>
                <button
                  type="button"
                  aria-label={`关闭 ${tab.title || "无标题笔记"}`}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => removeTab(tab.id)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          <Button variant="outline" className="w-full" onClick={() => { setOpen(false); void handleNewNote(); }} disabled={creating}>
            {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
            新建笔记
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
