"use client";
import { readingSourceLabel } from "@/lib/reading/source";
import {
  COMMAND_PALETTE_SEARCH_ERROR_MESSAGE,
  nextCommandPaletteSearchAfterLoad,
  type CommandPaletteSearchCounts,
} from "@/lib/search/command-palette-search-load";
import {
  clearRecentSearches,
  getRecentSearches,
  isSearchableQuery,
  saveRecentSearch,
} from "@/lib/search/recent-searches";

import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from "@/components/ui/command";
import { useHotkey } from "@/lib/hooks/use-hotkey";
import { commandRegistry, type CommandDefinition } from "@/lib/commands/registry";

// useSyncExternalStore 要求 subscribe / getSnapshot / getServerSnapshot 在两次渲染间保持引用稳定，
// 否则 React 会报「The result of getServerSnapshot should be cached to avoid an infinite loop」。
// 因此将三个回调提升为模块级常量；SSR 时命令注册表为空，返回同一 frozen 空数组即可。
const EMPTY_SERVER_SNAPSHOT: readonly CommandDefinition[] = Object.freeze<CommandDefinition[]>([]);
const subscribeCommands = (onStoreChange: () => void) => commandRegistry.subscribe(onStoreChange);
const getCommandsSnapshot = () => commandRegistry.list();
const getCommandsServerSnapshot = (): readonly CommandDefinition[] => EMPTY_SERVER_SNAPSHOT;
import { collectNotice } from "@/components/reading/collect-notice";
import { collectReadingItem } from "@/lib/reading/collect";
import { createCanvas } from "@/lib/canvas/repository";
import { CANVAS_SCHEMA_VERSION } from "@/lib/canvas/model";
import { createClient } from "@/lib/supabase/client";
import { createNewNote } from "@/lib/notes/create-note";
import { toast } from "@/hooks/use-toast";
import {
  Home,
  BookOpen,
  FileText,
  ListChecks,
  Lightbulb,
  Zap,
  Tag,
  BarChart3,
  CalendarDays,
  Puzzle,
  Link as LinkIcon,
  FilePlus,
  BookOpenCheck,
  CheckSquare,
  StickyNote,
  MessageSquareText,
  Sparkles,
  Search as SearchIcon,
  Clock,
  X,
  HelpCircle,
  Settings,
  Network,
  LayoutGrid,
} from "@/components/icons";
import { resetOnboarding } from "@/components/onboarding";
import type { TaskStatus, LessonType } from "@organize/shared";
import { contentResultValue, matchPreview, paletteFilter } from "@/lib/search/content";
import { EMPTY_COUNTS, SEARCH_LIMIT, searchPalette, type SearchResult } from "@/lib/search/palette-query";
import { findNoteSearchMatch, noteSearchText } from "@/lib/notes/search-match";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type SearchSnapshot = {
  query: string;
  results: SearchResult[];
  counts: CommandPaletteSearchCounts;
  loadError: string | null;
};

const NAV_ITEMS = [
  { label: "工作台", path: "/", icon: Home, shortcut: "G H" },
  { label: "资料库", path: "/library", icon: BookOpen, shortcut: "G L" },
  { label: "笔记", path: "/notes", icon: FileText, shortcut: "G N" },
  { label: "构思画布", path: "/canvas", icon: LayoutGrid, shortcut: "G C" },
  { label: "待办", path: "/tasks", icon: ListChecks, shortcut: "G D" },
  { label: "复盘", path: "/tasks/lessons", icon: Lightbulb, shortcut: "G E" },
  // 速记并入资料库（阶段 C）：/memos 重定向兼容，直达速记视图
  { label: "速记", path: "/library?view=memos", icon: Zap, shortcut: "G M" },
  { label: "图谱", path: "/graph", icon: Network, shortcut: "G G" },
  { label: "标签", path: "/tags", icon: Tag, shortcut: "G T" },
  { label: "回顾", path: "/?view=review", icon: CalendarDays, shortcut: "G R" },
  { label: "统计", path: "/?view=stats", icon: BarChart3, shortcut: "G S" },
  { label: "插件", path: "/plugins", icon: Puzzle, shortcut: "G P" },
  { label: "设置", path: "/settings", icon: Settings, shortcut: "" },
];

const NAV_SECTION = "导航";

function CommandIcon({ icon }: { icon?: CommandDefinition["icon"] }) {
  if (!icon) return null;
  if (typeof icon === "string") {
    return <span className="mr-2 w-4 text-center">{icon}</span>;
  }
  const Icon = icon;
  return <Icon className="mr-2 h-4 w-4" />;
}

function getTypeIcon(type: SearchResult["type"]) {
  switch (type) {
    case "reading":
      return BookOpenCheck;
    case "note":
      return StickyNote;
    case "task":
      return CheckSquare;
    case "lesson":
      return Sparkles;
    case "tag":
      return Tag;
    case "memo":
      return MessageSquareText;
  }
}

function getTypeLabel(type: SearchResult["type"]) {
  switch (type) {
    case "reading":
      return "阅读";
    case "note":
      return "笔记";
    case "task":
      return "任务";
    case "lesson":
      return "复盘";
    case "tag":
      return "标签";
    case "memo":
      return "速记";
  }
}

function getItemPath(type: SearchResult["type"], id: string) {
  switch (type) {
    case "reading":
      return `/library/${id}`;
    case "note":
      return `/notes/${id}`;
    case "task":
      // F05：带 task 参数直达详情（/tasks?task= 已有打开详情语义）
      return `/tasks?task=${id}`;
    case "lesson":
      return `/lessons/${id}`;
    case "tag":
      return `/tags`;
    case "memo":
      // F05：?memo= 定位 + 按 ID 补取 + 滚动高亮（阶段 C 起指向资料库速记视图）
      return `/library?view=memos&memo=${id}`;
  }
}

function getDomainFromUrl(url: string): string {
  try {
    const hostname = readingSourceLabel(url);
    return hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "";
  const date = new Date(dateStr);
  const now = new Date();
  const diff = date.getTime() - now.getTime();
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));

  if (days < 0) return "已逾期";
  if (days === 0) return "今天";
  if (days === 1) return "明天";
  if (days < 7) return `${days}天后`;
  return date.toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
}

function getTaskStatusLabel(status: TaskStatus): string {
  const labels: Record<TaskStatus, string> = {
    todo: "待办",
    in_progress: "进行中",
    done: "已完成",
    cancelled: "已取消",
  };
  return labels[status];
}

function getLessonTypeLabel(type: LessonType): string {
  const labels: Record<LessonType, string> = {
    reflection: "任务复盘",
    lesson: "经验教训",
    insight: "灵感",
  };
  return labels[type];
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query || !text) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-primary/15 px-0.5 font-medium text-foreground">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  );
}

// 最近搜索的读写、属主绑定与可搜索判定在 lib/search/recent-searches.ts（按账号隔离）

export function CommandPalette() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [snapshot, setSnapshot] = useState<SearchSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const term = searchQuery.trim();
  const current = snapshot?.query === term ? snapshot : null;
  const results = current?.results ?? [];
  const counts = current?.counts ?? EMPTY_COUNTS;
  const loadError = current?.loadError;
  const showSearch = isSearchableQuery(term);
  const loading = showSearch && !current;
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [submittingLink, setSubmittingLink] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  // 命令注册表（Obsidian 风格「一切皆命令」）：导航项注册为命令，
  // 插件通过 ctx.registerCommand 贡献的命令也出现在这里。
  const registryCommands = useSyncExternalStore(
    subscribeCommands,
    getCommandsSnapshot,
    getCommandsServerSnapshot
  );

  useEffect(() => {
    const disposers = NAV_ITEMS.map((item) =>
      commandRegistry.register({
        id: `app:nav:${item.path}`,
        title: item.label,
        section: NAV_SECTION,
        icon: item.icon,
        shortcut: item.shortcut,
        run: () => router.push(item.path),
      })
    );
    return () => disposers.forEach((dispose) => dispose());
  }, [router]);

  const navCommands = registryCommands.filter((command) => command.section === NAV_SECTION);
  const pluginCommandSections = new Map<string, CommandDefinition[]>();
  registryCommands
    .filter((command) => command.section !== NAV_SECTION)
    .forEach((command) => {
      const section = command.section || "命令";
      const bucket = pluginCommandSections.get(section) ?? [];
      bucket.push(command);
      pluginCommandSections.set(section, bucket);
    });

  const renderRegistryCommand = (command: CommandDefinition) => (
    <CommandItem
      key={command.id}
      value={[command.title, ...(command.keywords ?? [])].join(" ")}
      onSelect={() => {
        setOpen(false);
        void command.run();
      }}
    >
      <CommandIcon icon={command.icon} />
      <span>{command.title}</span>
      {command.shortcut && <CommandShortcut>{command.shortcut}</CommandShortcut>}
    </CommandItem>
  );

  useHotkey([
    {
      key: "k",
      metaKey: true,
      handler: () => setOpen((prev) => !prev),
      allowInInput: false,
    },
    {
      key: "k",
      ctrlKey: true,
      handler: () => setOpen((prev) => !prev),
      allowInInput: false,
    },
  ]);

  const returnFocusRef = useRef<HTMLElement | null>(null);
  // 手机顶部/导航抽屉：经 window 事件打开同一面板。
  useEffect(() => {
    const openPalette = (event: Event) => {
      const target = (event as CustomEvent<{ returnFocus?: HTMLElement | null }>).detail?.returnFocus;
      returnFocusRef.current = target instanceof HTMLElement ? target : null;
      setOpen(true);
    };
    window.addEventListener("organize:command-palette", openPalette);
    return () => window.removeEventListener("organize:command-palette", openPalette);
  }, []);

  useEffect(() => {
    if (open) setRecentSearches(getRecentSearches());
    else {
      setSearchQuery("");
      setSnapshot(null);
      setLinkInputOpen(false);
      setLinkUrl("");
    }
  }, [open]);

  const handlePasteLink = async () => {
    if (!linkUrl.trim()) return;
    setSubmittingLink(true);
    try {
      // 收集语义统一走 collectReadingItem：抓取、仅存链接降级、去重、事件都在服务内
      const result = await collectReadingItem(linkUrl);
      toast(collectNotice(result));
      if (result.status === "error") return;
      setLinkInputOpen(false);
      setLinkUrl("");
      setOpen(false);
      router.push("/library");
    } finally {
      setSubmittingLink(false);
    }
  };

  useEffect(() => {
    if (!open || linkInputOpen || !showSearch) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      let outcome: { ok: true; results: SearchResult[]; counts: CommandPaletteSearchCounts } | { ok: false };
      try {
        outcome = { ok: true, ...await searchPalette(supabase, term, signal) };
      } catch {
        outcome = { ok: false };
      }
      // 认证与 mock 查询不支持中断。关闭、换词或重试后，旧请求的成功和失败都要忽略。
      if (signal.aborted) return;
      setSnapshot((previous) => {
        const sameQuery = previous?.query === term ? previous : null;
        return {
          query: term,
          ...nextCommandPaletteSearchAfterLoad<SearchResult>({
            previousResults: sameQuery?.results ?? [],
            previousCounts: sameQuery?.counts ?? EMPTY_COUNTS,
            ...outcome,
          }),
        };
      });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, linkInputOpen, open, showSearch, supabase, term]);

  // 构思画布：客户端生成 UUID 幂等创建（规格 §6.3），mock 与真实后端同一契约
  const handleCreateCanvas = async () => {
    setOpen(false);
    try {
      const result = await createCanvas({
        id: crypto.randomUUID(),
        content: { schemaVersion: CANVAS_SCHEMA_VERSION, boards: [], freeItems: [] },
      });
      if (result.ok) {
        router.push(`/canvas/${result.row.id}`);
      } else {
        toast({ title: "创建画布失败", variant: "destructive" });
      }
    } catch {
      toast({ title: "创建画布失败", variant: "destructive" });
    }
  };

  const handleCreateNote = async () => {
    setOpen(false);
    try {
      // N02：统一创建服务（离线入队返回 queued，客户端 id 即最终地址）
      const result = await createNewNote(supabase);
      if (result.status === "unauthenticated") {
        router.push("/login");
        return;
      }
      if (result.status === "failed") {
        toast({ title: "创建笔记失败", description: result.message, variant: "destructive" });
        return;
      }
      if (result.status === "queued") {
        toast({ title: result.persisted ? "已离线创建，联网后自动同步" : "本地存储不可用，离线创建可能丢失" });
      }
      router.push(`/notes/${result.noteId}`);
    } catch {
      toast({ title: "创建笔记失败", variant: "destructive" });
    }
  };

  const handleSelect = (path: string) => {
    if (isSearchableQuery(searchQuery)) {
      saveRecentSearch(searchQuery);
      setRecentSearches(getRecentSearches());
    }
    setOpen(false);
    router.push(path);
  };

  const handleRecentSearchClick = (query: string) => {
    setSearchQuery(query);
  };

  const handleClearRecentSearches = () => {
    clearRecentSearches();
    setRecentSearches([]);
    toast({ title: "已清除最近搜索" });
  };

  const renderSearchResultItem = (result: SearchResult, query: string) => {
    const Icon = getTypeIcon(result.type);
    let path = getItemPath(result.type, result.item.id);
    let title = "";
    let subtitle = "";
    let meta = "";
    const matched = (text?: string | null) => text?.toLowerCase().includes(term.toLowerCase());

    if (result.type === "reading") {
      const item = result.item;
      title = item.title || item.url;
      subtitle = matched(item.excerpt) ? matchPreview(item.excerpt, query) : getDomainFromUrl(item.url);
    } else if (result.type === "note") {
      const item = result.item;
      title = item.title || "无标题笔记";
      const match = findNoteSearchMatch(item.content, query);
      subtitle = matchPreview(match?.snippet || noteSearchText(item.content), query);
      if (!matched(title) && match?.blockId) path += "#block-" + encodeURIComponent(match.blockId);
    } else if (result.type === "task") {
      const item = result.item;
      title = item.title;
      const status = getTaskStatusLabel(item.status);
      if (matched(item.description)) {
        subtitle = matchPreview(item.description, query);
        meta = status;
      } else {
        subtitle = item.due_date ? status + " · " + formatDate(item.due_date) : status;
      }
    } else if (result.type === "lesson") {
      title = result.item.title || "无标题复盘";
      const content = noteSearchText(result.item.content);
      if (matched(content)) subtitle = matchPreview(content, query);
      meta = getLessonTypeLabel(result.item.lesson_type);
    } else if (result.type === "tag") {
      title = result.item.name;
      path = "/tags?tag=" + result.item.id;
    } else if (result.type === "memo") {
      const { content } = result.item;
      title = content.split("\n", 1)[0] || "无标题速记";
      subtitle = matchPreview(content, query);
    }

    return (
      <CommandItem
        key={`${result.type}-${result.item.id}`}
        value={contentResultValue(result.type, result.item.id)}
        onSelect={() => handleSelect(path)}
        className="flex items-start gap-2 py-3"
      >
        <Icon className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate flex items-center gap-2">
            <span className="min-w-0 truncate">{highlightMatch(title, query)}</span>
            {meta && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                {meta}
              </span>
            )}
          </div>
          {subtitle && (
            <div className="text-xs text-muted-foreground truncate mt-0.5">
              {highlightMatch(subtitle, query)}
            </div>
          )}
        </div>
        <span className="text-xs text-muted-foreground shrink-0 ml-2">
          {getTypeLabel(result.type)}
        </span>
      </CommandItem>
    );
  };

  const renderMoreIndicator = (type: SearchResult["type"], total: number) => {
    if (total <= SEARCH_LIMIT) return null;
    return (
      <div className="text-xs text-muted-foreground px-2 py-1 pl-8">
        还有 {total - SEARCH_LIMIT} 条...
      </div>
    );
  };

  const groupedResults = {
    reading: results.filter((r) => r.type === "reading"),
    note: results.filter((r) => r.type === "note"),
    task: results.filter((r) => r.type === "task"),
    lesson: results.filter((r) => r.type === "lesson"),
    tag: results.filter((r) => r.type === "tag"),
    memo: results.filter((r) => r.type === "memo"),
  };

  const hasResults = results.length > 0;
  const showRecentSearches = !showSearch && !linkInputOpen && recentSearches.length > 0;

  return (
    <>
      <CommandDialog commandFilter={paletteFilter} open={open} onOpenChange={setOpen} onCloseAutoFocus={(event) => {
        const target = returnFocusRef.current;
        returnFocusRef.current = null;
        if (target?.isConnected) {
          event.preventDefault();
          target.focus();
        }
      }}>
        <CommandInput
          placeholder="搜索或输入命令..."
          value={searchQuery}
          onValueChange={setSearchQuery}
          autoFocus
        />
        <CommandList>
          {!linkInputOpen && !loading && !loadError && !hasResults && (
            <CommandEmpty>
              <SearchIcon className="mx-auto mb-2 h-6 w-6 opacity-50" />
              <p>{showSearch ? "未找到相关内容" : "未找到相关命令"}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {showSearch ? "尝试其他关键词或检查拼写" : "输入两个字符或一个汉字搜索内容"}
              </p>
            </CommandEmpty>
          )}

          {linkInputOpen ? (
            <div className="p-3 space-y-3">
              <div className="flex items-center gap-2">
                <LinkIcon className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">粘贴链接到稍后读</span>
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="输入 URL..."
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handlePasteLink();
                    } else if (e.key === "Escape") {
                      setLinkInputOpen(false);
                      setLinkUrl("");
                    }
                  }}
                  autoFocus
                />
                <Button
                  size="sm"
                  onClick={handlePasteLink}
                  disabled={!linkUrl.trim() || submittingLink}
                >
                  {submittingLink ? "添加中..." : "添加"}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {showRecentSearches && (
                <>
                  <CommandGroup heading="最近搜索">
                    {recentSearches.map((query, idx) => (
                      <CommandItem
                        key={`${query}-${idx}`}
                        value={query}
                        onSelect={() => handleRecentSearchClick(query)}
                      >
                        <Clock className="mr-2 h-4 w-4 text-muted-foreground" />
                        <span className="flex-1">{query}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  <div className="px-2 py-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs text-muted-foreground h-8"
                      onClick={handleClearRecentSearches}
                    >
                      <X className="mr-1.5 h-3 w-3" />
                      清除最近搜索
                    </Button>
                  </div>
                  <CommandSeparator />
                </>
              )}

              {showSearch && loading && (
                <div role="status" className="px-4 py-5 text-center text-sm text-muted-foreground">
                  搜索中...
                </div>
              )}

              {showSearch && !loading && loadError && (
                <div role="alert" className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-sm text-destructive">{COMMAND_PALETTE_SEARCH_ERROR_MESSAGE}</span>
                  <Button variant="outline" size="sm" onClick={() => { setSnapshot(null); setAttempt((n) => n + 1); }}>
                    重试
                  </Button>
                </div>
              )}

              {showSearch && !loading && hasResults && (
                <>
                  {groupedResults.tag.length > 0 && (
                    <CommandGroup heading="标签">
                      {groupedResults.tag.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("tag", counts.tag)}
                  {groupedResults.reading.length > 0 && (
                    <CommandGroup heading="阅读">
                      {groupedResults.reading.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("reading", counts.reading)}
                  {groupedResults.note.length > 0 && (
                    <CommandGroup heading="笔记">
                      {groupedResults.note.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("note", counts.note)}
                  {groupedResults.task.length > 0 && (
                    <CommandGroup heading="任务">
                      {groupedResults.task.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("task", counts.task)}
                  {groupedResults.lesson.length > 0 && (
                    <CommandGroup heading="复盘">
                      {groupedResults.lesson.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("lesson", counts.lesson)}
                  {groupedResults.memo.length > 0 && (
                    <CommandGroup heading="速记">
                      {groupedResults.memo.map((r) => renderSearchResultItem(r, term))}
                    </CommandGroup>
                  )}
                  {renderMoreIndicator("memo", counts.memo)}
                </>
              )}

              <CommandGroup heading="导航">
                {navCommands.map(renderRegistryCommand)}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="快速新建">
                <CommandItem onSelect={() => setLinkInputOpen(true)}>
                  <LinkIcon className="mr-2 h-4 w-4" />
                  <span>粘贴链接到稍后读</span>
                </CommandItem>
                <CommandItem onSelect={handleCreateNote}>
                  <FilePlus className="mr-2 h-4 w-4" />
                  <span>新建笔记</span>
                </CommandItem>
                <CommandItem onSelect={handleCreateCanvas}>
                  <LayoutGrid className="mr-2 h-4 w-4" />
                  <span>新建构思画布</span>
                </CommandItem>
              </CommandGroup>
              {pluginCommandSections.size > 0 && <CommandSeparator />}
              {Array.from(pluginCommandSections.entries()).map(([section, commands]) => (
                <CommandGroup heading={section} key={section}>
                  {commands.map(renderRegistryCommand)}
                </CommandGroup>
              ))}
              <CommandSeparator />
              <CommandGroup heading="帮助">
                <CommandItem onSelect={() => { resetOnboarding(); }}>
                  <HelpCircle className="mr-2 h-4 w-4" />
                  <span>重新查看引导</span>
                </CommandItem>
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>

    </>
  );
}
