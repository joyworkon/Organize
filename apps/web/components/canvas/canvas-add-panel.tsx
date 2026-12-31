"use client";

/**
 * 左侧添加面板（阶段 B2）：带文字的分组面板，替代孤立的自由文本/自由图片图标。
 *
 * - 「添加」组：标题/正文/图片/列表/分隔线/行动按钮/链接视频七项直接可见
 *  （图标 + 文字，title 悬停提示，button + aria-label 可 Tab 聚焦，
 *   点击后插入并更新目标提示）；
 * - 「页面」组：新建空白页面 / 宣传落地页骨架（B1 入口保留）；
 * - 「自由放置」次级折叠区：自由文本 / 自由图片 / 便签 / 矩形 / 椭圆，标注「自由定位，不随页面排版」
 *  （默认添加**不**创建脱离页面的自由内容）；
 * - 「结构」「模板」折叠区：复用 B1 大纲树与四项模板；
 * - 「资料」折叠区（E 阶段）：由工作区注入资料搜索面板（引用卡片/摘录/图片）；
 * - 窄空间可折叠（默认展开）；手机只读模式由工作区整体隐藏本面板。
 */

import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  GitGraph,
  Library,
  Layers,
  LayoutGrid,
  Text,
  PlaySquare,
  ChevronRight,
  Heading1,
  Image as ImageIcon,
  FilePlus,
  Link2,
  List,
  Minus,
  MousePointerClick,
  Rows3,
  StickyNote,
  Pencil,
  Type as TypeIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { CanvasTemplateKind } from "@/lib/canvas/commands";
import { useCanvasSelector } from "./use-canvas-selector";
import type { CanvasStore } from "./canvas-store";
import { CanvasOutlineTree, CanvasTemplateList } from "./canvas-outline-panel";

/** 「添加」组七项（图片走文件选择；链接 / 视频走 URL 输入）。 */
export type AddBlockKind = "title" | "body" | "image" | "list" | "divider" | "button" | "embed";

const ADD_ITEMS: Array<{ kind: AddBlockKind; label: string; hint: string; icon: typeof TypeIcon }> = [
  { kind: "title", label: "标题", hint: "插入标题块（点击即改目标区块）", icon: Heading1 },
  { kind: "body", label: "正文", hint: "插入正文块", icon: Text },
  { kind: "image", label: "图片", hint: "选择图片插入目标位置（上传期间可继续编辑）", icon: ImageIcon },
  { kind: "list", label: "列表", hint: "插入列表块，每行一条", icon: List },
  { kind: "divider", label: "分隔线", hint: "插入细分隔线", icon: Minus },
  { kind: "button", label: "行动按钮", hint: "插入行动按钮（纯链接，属性栏改文案与链接）", icon: MousePointerClick },
  { kind: "embed", label: "链接 / 视频", hint: "粘贴 URL 生成链接卡片或视频嵌入（支持 YouTube / Bilibili 等）", icon: PlaySquare },
];

export interface CanvasAddPanelProps {
  store: CanvasStore;
  /** 统一插入目标提示（添加到：区块名 / 新页面）。 */
  hint: string;
  narrow: boolean;
  onAddBlock: (kind: AddBlockKind) => void;
  onOutline?: () => void;
  onCollectLink?: () => void;
  onAddBlankBoard: () => void;
  onAddLandingBoard: () => void;
  onAddFreeText: () => void;
  onAddFreeSticky: () => void;
  onAddFreeShape: (kind: "rect" | "ellipse") => void;
  onAddFreeImage: () => void;
  onApplyTemplate: (template: CanvasTemplateKind) => void;
  /** 资料面板（E 阶段接入）：由工作区提供，渲染在「资料」折叠组。 */
  material?: ReactNode;
  onFit?: (target: { kind: "board"; boardId: string }) => void;
  onReveal: (
    target:
      | { kind: "board"; boardId: string }
      | { kind: "region"; boardId: string; regionId: string },
  ) => void;
  /** 「导出 PNG」大纲入口（透传给结构树页面行）。 */
  onExportBoard?: (boardId: string) => void;
  /** 导出进行中。 */
  exporting?: boolean;
}

/** 折叠分组（默认收起；窄屏下结构/模板也收起）。 */
function DetailsGroup({
  title,
  defaultOpen = false,
  icon: Icon,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  icon: typeof TypeIcon;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="canvas-add-group">
      <button
        type="button"
        className="canvas-add-group-title"
        aria-expanded={open}
        onClick={(event) => {
          const group = event.currentTarget.parentElement;
          setOpen(!open);
          // 只滚动工具面板，让刚展开的选项在小屏幕上也能直接看到。
          if (!open && group) requestAnimationFrame(() => {
            const panel = group.closest(".canvas-add-panel");
            if (!panel) return;
            const { top, bottom } = group.getBoundingClientRect();
            const frame = panel.getBoundingClientRect();
            panel.scrollTop += Math.max(0, Math.min(bottom - frame.bottom + 8, top - frame.top - 8));
          });
        }}
      >
        <Icon className="canvas-section-icon h-4 w-4" />
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        {title}
      </button>
      {open && <div className="canvas-add-group-body">{children}</div>}
    </div>
  );
}

export function CanvasAddPanel({
  store,
  hint,
  narrow,
  onAddBlock,
  onOutline,
  onCollectLink,
  onAddBlankBoard,
  onAddLandingBoard,
  onAddFreeText,
  onAddFreeSticky,
  onAddFreeShape,
  onAddFreeImage,
  onApplyTemplate,
  material,
  onReveal,
  onFit,
  onExportBoard,
  exporting,
}: CanvasAddPanelProps) {
  const tool = useCanvasSelector(store, (s) => s.tool);
  return (
    <div className="canvas-add-panel" role="toolbar" aria-label="画布添加面板" data-testid="canvas-add-panel">
      <div className="canvas-add-grid canvas-add-imports">
        <button type="button" className="canvas-add-item" aria-label="批量创建便签" title="从清单或大纲生成便签、分支图" onClick={onOutline}>
          <GitGraph className="h-5 w-5 shrink-0" />批量便签
        </button>
        <button type="button" className="canvas-add-item" aria-label="收录链接到画布" title="存入稍后读，并把摘要放到画布" onClick={onCollectLink}>
          <Link2 className="h-5 w-5 shrink-0" />收录链接
        </button>
      </div>
      <div className="canvas-add-group">
        <div className="canvas-add-heading">
          <h3 className="canvas-add-group-title is-static">内容</h3>
          <p className="canvas-add-hint" data-testid="canvas-insert-hint" aria-live="polite" title={hint}>{hint}</p>
        </div>
        <div className="canvas-add-grid">
          {ADD_ITEMS.map((item) => (
            <button
              key={item.kind}
              type="button"
              className="canvas-add-item"
              title={item.hint}
              aria-label={`添加${item.label}`}
              onClick={() => onAddBlock(item.kind)}
            >
              <item.icon className="h-4 w-4 flex-shrink-0" />
              <span>{item.kind === "embed" ? "链接与视频" : item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="canvas-add-group">
        <h3 className="canvas-add-group-title is-static">页面</h3>
        <div className="canvas-add-grid">
          <button
            type="button"
            className="canvas-add-item"
            title="新建空白页面：一个默认区块 + 标题块"
            aria-label="新建空白页面"
            onClick={onAddBlankBoard}
          >
            <FilePlus className="h-4 w-4 flex-shrink-0" />
            <span>空白页面</span>
          </button>
          <button
            type="button"
            className="canvas-add-item"
            title="新建宣传落地页骨架：头部 / 中部 / 底部三个区块"
            aria-label="新建宣传落地页骨架"
            onClick={onAddLandingBoard}
          >
            <Rows3 className="h-4 w-4 flex-shrink-0" />
            <span>落地页</span>
          </button>
        </div>
      </div>

      <DetailsGroup title="自由放置" icon={StickyNote}>
        <p className="canvas-add-note">可在画布上自由移动和连线。</p>
        <div className="canvas-add-grid">
          <button
            type="button"
            className="canvas-add-item"
            title="自由文本：Enter 只换行，不参与自动排版"
            aria-label="新建自由文本"
            onClick={onAddFreeText}
          >
            <TypeIcon className="h-4 w-4 flex-shrink-0" />
            <span>自由文本</span>
          </button>
          <button
            type="button"
            className="canvas-add-item"
            title="自由图片：选择文件后自由定位，可用属性栏「移入区块…」归位"
            aria-label="新建自由图片"
            onClick={onAddFreeImage}
          >
            <ImageIcon className="h-4 w-4 flex-shrink-0" />
            <span>自由图片</span>
          </button>
          <Button
            type="button"
            variant="ghost"
            className="canvas-add-item"
            title="新建黄色便签：自由定位，背景可在属性栏更改"
            aria-label="新建便签"
            onClick={onAddFreeSticky}
          >
            <StickyNote className="h-4 w-4 flex-shrink-0" />
            <span>便签</span>
          </Button>
          <Button type="button" variant={tool === "pen" ? "secondary" : "ghost"} className="canvas-add-item"
            aria-label="画笔" aria-pressed={tool === "pen"} title="画笔（P）；Esc 退出"
            onClick={() => store.getState().setTool(tool === "pen" ? "select" : "pen")}>
            <Pencil className="h-4 w-4 flex-shrink-0" /><span>画笔</span>
          </Button>
          {(["rect", "ellipse"] as const).map((kind) => {
            const label = kind === "rect" ? "矩形" : "椭圆";
            return <Button key={kind} type="button" variant="ghost" className="canvas-add-item"
              aria-label={`新建${label}`} title={`新建${label}：自由定位，可调整宽高和背景`}
              onClick={() => onAddFreeShape(kind)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
                {kind === "rect" ? <rect x="1.5" y="3" width="13" height="10" rx="2" /> : <ellipse cx="8" cy="8" rx="6.5" ry="5" />}
              </svg>
              <span>{label}</span>
            </Button>;
          })}
        </div>
      </DetailsGroup>

      <DetailsGroup title="模板" icon={LayoutGrid} defaultOpen={!narrow}>
        <CanvasTemplateList onApplyTemplate={onApplyTemplate} />
      </DetailsGroup>

      {material && (
        <DetailsGroup title="资料" icon={Library}>
          {material}
        </DetailsGroup>
      )}

      <DetailsGroup title="结构" icon={Layers}>
        <CanvasOutlineTree store={store} onReveal={onReveal} onFit={onFit} onExportBoard={onExportBoard} exporting={exporting} />
      </DetailsGroup>
    </div>
  );
}
