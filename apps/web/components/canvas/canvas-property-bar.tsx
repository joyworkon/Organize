"use client";

/**
 * 右侧属性栏（docs/idea-canvas-plan.md §5）：按选中对象显示紧凑属性。
 * 文本：角色/字号档/加粗/颜色/对齐/背景/圆角；图片：完整显示 vs 铺满裁切；
 * 版面（页面）：页面名/宽度/背景/圆角；区块在左侧结构面板操作；
 * 自由容器：文本样式/图片显示与容器比例/图层/圆角/移入区块；
 * 多选自由元素：对齐、分布、图层、复制、删除。
 * 不含无效占位控件。
 */

import { useCallback, useRef, useState } from "react";
import { commitBoardDuplicate } from "./canvas-board-actions";
import { canDetachSelection, commitDetachSelection } from "./canvas-detach-actions";
import type { Scene } from "@/lib/canvas/layout";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Copy, Download, ExternalLink, BookOpen, RefreshCw, LockKeyhole as Lock, Trash2 } from "@/components/icons";
import { allFreeItemsLocked, hasLockedFreeItems } from "@/lib/canvas/free-lock";
import {
  attachFreeItemToRegion,
  deleteBlock,
  deleteBoard,
  deleteFreeItem,
  duplicateBlock,
  insertColumn,
  moveBlock,
  removeColumn,
  renameBoard,
  renameRegion,
  resizeBoard,
  setColumnWeights,
  setImageFit,
  updateBlockStyle,
  updateBoardPadding,
  updateBoardStyle,
  updateButtonBlock,
  updateFreeItemBlock,
  updateImageBlock,
  updateRegionStyle,
  updateSectionLayout,
  updateTextRole,
  setSectionWidthMode,
  applySmartWeights,
  detachSourceRef,
  updateMaterialCard,
  updateEmbedBlock,
} from "@/lib/canvas/commands";
import {
  findBlockLocation,
  findFreeItem,
  findRegion,
  isSafeEmbedUrl,
  isSafeButtonHref,
  type CanvasFontSizeTier,
  type CanvasDoc,
  type CanvasImageRatio,
  type CanvasSectionVerticalAlign,
} from "@/lib/canvas/model";
import { resolveEmbedBlock } from "@/lib/canvas/embed-insert";
import { BLOCK_CHROME, canAddColumnAt, computeSmartWeights, regionGap, regionInnerWidth } from "@/lib/canvas/layout";
import {
  CANVAS_BG_KEYS,
  CANVAS_COLOR_KEYS,
  COLOR_LABELS,
  FONT_SIZE_LABELS,
  resolveTextStyle,
  textStyleKey,
  type ResolvedTextStyle,
} from "@/lib/canvas/text-styles";
import { canSmartRecompute } from "@/lib/canvas/layout";
import type { CanvasStore } from "./canvas-store";
import { FreeArrangeToolbar } from "./canvas-arrange";
import { commitCanvasDuplicate } from "./canvas-shortcuts";
import { applyDeleteFreeItems, toggleSelectedFreeItemsLocked, type FreeArrangeBox } from "./free-item-actions";
import { useCanvasSelector } from "./use-canvas-selector";
import type { SourceStatusMap } from "./use-source-status";
import Link from "next/link";
import { canvasSourceHref } from "@/lib/canvas/mobile-capture";
import { statusOf } from "./use-source-status";
import { blockSourceRef } from "@/lib/canvas/source-ref";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface MeasurerLike {
  measure: (text: string, key: string, style: ResolvedTextStyle, width: number) => number;
}

function SourceControls({ block, store, statuses, refresh }: {
  block: Parameters<typeof blockSourceRef>[0];
  store: CanvasStore;
  statuses?: SourceStatusMap;
  refresh?: (blockId: string) => void;
}) {
  const ref = blockSourceRef(block);
  if (!ref) return null;
  const missing = statuses && statusOf(statuses, ref) === "missing";
  const external = ref.kind === "reading" && ref.url && /^https?:\/\//i.test(ref.url) ? ref.url : null;
  return <>
    <h3 className="canvas-prop-subtitle">来源</h3>
    <p className="canvas-prop-note break-words [overflow-wrap:anywhere]" title={ref.title}>
      {ref.kind === "memo" ? "速记" : "资料"} · {ref.title}
      {missing && <span className="canvas-source-missing-inline">（来源已删除或无权限，快照仍保留）</span>}
    </p>
    <div className="canvas-source-actions grid grid-cols-2 gap-1">
      <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 px-1 text-xs")}
        href={canvasSourceHref(ref)} prefetch={false}><BookOpen />打开来源</Link>
      {external && <a className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 px-1 text-xs")}
        href={external} target="_blank" rel="noopener noreferrer"><ExternalLink />访问原网页</a>}
      <Button type="button" variant="outline" size="sm" className="min-w-0 px-1 text-xs" disabled={!refresh || missing}
        title={missing ? "来源不可用，无法更新" : "按资料库当前内容重建快照，可撤销"} onClick={() => refresh?.(block.id)}>
        <RefreshCw />更新快照
      </Button>
      {block.type !== "materialCard" && <Button type="button" variant="ghost" size="sm" className="min-w-0 px-1 text-xs"
        title="移除来源引用，保留当前内容"
        onClick={() => store.getState().apply("移除来源引用", (d) => detachSourceRef(d, { blockId: block.id }))}>
        移除引用
      </Button>}
    </div>
  </>;
}

export function CanvasPropertyBar({
  store,
  measurer,
  onReplaceImage,
  sourceStatuses,
  onRefreshSource,
  onCollectLink,
  freeBoxes = [],
  scene,
  onExportBoard,
  exporting = false,
}: {
  store: CanvasStore;
  measurer: MeasurerLike;
  /** 图片「替换图片」（B2 统一上传入口）：块原位更新，失败保留旧图。 */
  onReplaceImage?: (blockId: string, file: File) => void;
  /** 资料来源可达性（E）。 */
  sourceStatuses?: SourceStatusMap;
  /** 「更新快照」（E）：按来源当前内容重建块内副本（一次可撤销事务）。 */
  onRefreshSource?: (blockId: string) => void;
  /** 复用卡片网址收录原文，原有的链接标题、描述与布局保持不变。 */
  onCollectLink?: (url: string) => void;
  /** 场景里已测的自由元素高度。对齐/分布用它，不用固定高。 */
  freeBoxes?: readonly FreeArrangeBox[];
  scene?: Scene;
  /** 「导出 PNG」（页面属性栏主入口）：导出该页面为 PNG（只读副作用）。 */
  onExportBoard?: (boardId: string) => void;
  /** 导出进行中：按钮禁用并显示「正在导出…」。 */
  exporting?: boolean;
}) {
  const doc = useCanvasSelector(store, useCallback((s: ReturnType<CanvasStore["getState"]>) => s.doc, []));
  const selection = useCanvasSelector(store, useCallback((s: ReturnType<CanvasStore["getState"]>) => s.selection, []));
  // 「移入区块…」对话框开关（hooks 必须无条件执行，放最顶层）
  const [moveTargetOpen, setMoveTargetOpen] = useState(false);

  const target = (() => {
    if (!selection || selection.kind === "blocks" || selection.kind === "frees" || selection.kind === "connector") return null;
    if (selection.kind === "block") {
      const loc = findBlockLocation(doc, selection.blockId);
      return loc ? { kind: "block" as const, ...loc } : null;
    }
    if (selection.kind === "free") {
      const item = findFreeItem(doc, selection.itemId);
      return item ? { kind: "free" as const, item } : null;
    }
    if (selection.kind === "region") {
      const found = findRegion(doc, selection.regionId);
      return found && found.board.id === selection.boardId
        ? { kind: "region" as const, board: found.board, region: found.region }
        : null;
    }
    const board = doc.boards.find((b) => b.id === selection.boardId);
    return board ? { kind: "board" as const, board } : null;
  })();

  if (selection?.kind === "blocks") {
    return <div className="canvas-property-bar" aria-label="多个模块属性">
      <h3 className="canvas-prop-title">已选中 {selection.blockIds.length} 个模块</h3>
      <p className="text-xs text-muted-foreground">拖动任一选中模块可一起移动；Shift 点击可增减选区。</p>
      {canDetachSelection(doc, selection) && (
        <Button type="button" variant="outline" size="sm" className="text-xs"
          onClick={() => commitDetachSelection(store, scene)}>
          转为自由定位（{new Set(selection.blockIds).size}）
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => {
          store.getState().apply("删除多个模块", (d) => ({ doc: selection.blockIds.reduce((next, blockId) => deleteBlock(next, { blockId }).doc, d) }));
          store.getState().select(null);
        }}
      >
        删除选中模块
      </Button>
    </div>;
  }

  if (selection?.kind === "frees") {
    const count = selection.itemIds.length;
    return (
      <div className="canvas-property-bar" aria-label="多个自由元素属性">
        <h3 className="canvas-prop-title">已选 {count} 个自由元素</h3>
        <p className="text-xs text-muted-foreground">{hasLockedFreeItems(doc, selection.itemIds)
          ? "选区含锁定元素，先解锁再整组移动或缩放。"
          : "拖动任一选中元素可一起移动；Shift 点击可增减选区。样式请单独选中后调整。"}</p>
        <FreeLockButton store={store} doc={doc} itemIds={selection.itemIds} multiple />
        <FreeArrangeToolbar
          store={store}
          doc={doc}
          itemIds={selection.itemIds}
          boxes={freeBoxes}
          showAlign
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1 text-xs"
          onClick={() => commitCanvasDuplicate(store)}
        >
          <Copy className="h-3.5 w-3.5" /> 复制
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => applyDeleteFreeItems(store, selection.itemIds)}
        >
          <Trash2 className="h-3.5 w-3.5" /> 删除
        </Button>
      </div>
    );
  }

  if (!target) {
    return (
      <div className="canvas-property-bar is-idle" aria-hidden="true" />
    );
  }

  if (target.kind === "board") {
    const board = target.board;
    return (
      <div className="canvas-property-bar" aria-label="页面属性">
        <h3 className="canvas-prop-title">页面</h3>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">页面名</span>
          <input
            className="canvas-prop-input"
            style={{ width: 132 }}
            value={board.name ?? ""}
            placeholder="未命名页面"
            aria-label="页面名"
            onChange={(e) =>
              store.getState().apply("页面改名", (d) =>
                renameBoard(d, { boardId: board.id, name: e.target.value }),
              )
            }
          />
        </label>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">宽度</span>
          <input
            type="number"
            min={320}
            max={2000}
            step={10}
            value={board.width}
            onChange={(e) =>
              store.getState().apply("调整版面宽度", (d) =>
                resizeBoard(d, { boardId: board.id, width: Number(e.target.value) || board.width }),
              )
            }
            className="canvas-prop-input"
          />
        </label>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">内边距</span>
          <input
            type="number"
            min={0}
            max={128}
            step={4}
            value={board.padding}
            aria-label="页面内边距"
            onChange={(e) =>
              store.getState().apply("页面内边距", (d) =>
                updateBoardPadding(d, { boardId: board.id, padding: Number(e.target.value) || 0 }),
              )
            }
            className="canvas-prop-input"
          />
        </label>
        <SwatchRow
          label="背景"
          keys={CANVAS_BG_KEYS}
          value={board.style?.background ?? ""}
          onPick={(key) =>
            store.getState().apply("版面背景", (d) =>
              updateBoardStyle(d, { boardId: board.id, style: { background: key || null } }),
            )
          }
        />
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">圆角</span>
          <input
            type="range"
            min={0}
            max={32}
            value={board.style?.radius ?? 12}
            onChange={(e) =>
              store.getState().apply("版面圆角", (d) =>
                updateBoardStyle(d, { boardId: board.id, style: { radius: Number(e.target.value) } }),
              )
            }
          />
        </label>
        {onExportBoard && (
          <Button type="button" variant="outline" size="sm" className="gap-1 text-xs"
            aria-label="导出页面为 PNG"
            title={exporting ? "正在导出…" : "导出页面为 PNG（含压在页面上的自由元素）"}
            disabled={exporting}
            onClick={() => onExportBoard(board.id)}>
            <Download className="h-3.5 w-3.5" /> {exporting ? "正在导出…" : "导出 PNG"}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" className="gap-1 text-xs"
          aria-label="复制页面" title="复制页面" onClick={() => commitBoardDuplicate(store, board.id)}>
          <Copy className="h-3.5 w-3.5" /> 复制页面
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => store.getState().apply("删除页面", (d) => deleteBoard(d, { boardId: board.id }))}
        >
          <Trash2 className="h-3.5 w-3.5" /> 删除页面
        </Button>
      </div>
    );
  }

  // 选中区块（B2）：名称/背景/内边距/行间距/边框
  if (target.kind === "region") {
    const { board, region } = target;
    return (
      <div className="canvas-property-bar" aria-label="区块属性">
        <h3 className="canvas-prop-title">区块</h3>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">名称</span>
          <input
            className="canvas-prop-input"
            style={{ width: 132 }}
            value={region.name}
            aria-label="区块名"
            onChange={(e) =>
              store.getState().apply("重命名区块", (d) =>
                renameRegion(d, { boardId: board.id, regionId: region.id, name: e.target.value }),
              )
            }
          />
        </label>
        <SwatchRow
          label="背景"
          keys={CANVAS_BG_KEYS}
          value={region.style?.background ?? ""}
          onPick={(key) =>
            store.getState().apply("区块背景", (d) =>
              updateRegionStyle(d, { boardId: board.id, regionId: region.id, style: { background: key || null } }),
            )
          }
        />
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">内边距</span>
          <input
            type="number"
            min={0}
            max={128}
            step={2}
            value={region.style?.padding ?? 16}
            aria-label="区块内边距"
            onChange={(e) =>
              store.getState().apply("区块内边距", (d) =>
                updateRegionStyle(d, {
                  boardId: board.id,
                  regionId: region.id,
                  style: { padding: Math.min(128, Math.max(0, Number(e.target.value) || 0)) },
                }),
              )
            }
            className="canvas-prop-input"
          />
        </label>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">行间距</span>
          <input
            type="number"
            min={0}
            max={128}
            step={2}
            value={region.style?.rowGap ?? board.gap}
            aria-label="区块行间距"
            onChange={(e) =>
              store.getState().apply("区块行间距", (d) =>
                updateRegionStyle(d, {
                  boardId: board.id,
                  regionId: region.id,
                  style: { rowGap: Math.min(128, Math.max(0, Number(e.target.value) || 0)) },
                }),
              )
            }
            className="canvas-prop-input"
          />
        </label>
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">边框</span>
          <input
            type="checkbox"
            checked={region.style?.border === true}
            aria-label="区块装饰边框"
            onChange={(e) =>
              store.getState().apply("区块边框", (d) =>
                updateRegionStyle(d, {
                  boardId: board.id,
                  regionId: region.id,
                  style: { border: e.target.checked },
                }),
              )
            }
          />
          <span className="text-xs text-muted-foreground">装饰边框</span>
        </label>
        <p className="text-xs text-muted-foreground">区块的上移/下移/复制/删除在左侧「结构」分组。</p>
      </div>
    );
  }

  if (target.kind === "free") {
    const item = target.item;
    const freeText = item.block.type === "text" ? item.block : null;
    const freeImage = item.block.type === "image" ? item.block : null;
    const ink = item.block.type === "ink" ? item.block : null;
    const shape = item.block.type === "shape" ? item.block : null;
    return (
      <div className="canvas-property-bar" aria-label="自由容器属性">
        <h3 className="canvas-prop-title">{ink ? "笔迹" : shape ? "自由形状" : freeText ? "自由文本" : "自由图片"}</h3>
        {blockSourceRef(item.block)
          ? <SourceControls block={item.block} store={store} statuses={sourceStatuses} refresh={onRefreshSource} />
          : <p className="text-xs text-muted-foreground">自由定位，不参与自动排版。</p>}
        <FreeLockButton store={store} doc={doc} itemIds={[item.id]} />
        {item.locked && <p className="text-xs text-muted-foreground">已锁定位置和尺寸，仍可编辑内容、样式、图层或删除。</p>}
        {ink && <>
          <SwatchRow label="颜色" palette="text" keys={CANVAS_COLOR_KEYS} value={ink.color ?? ""}
            onPick={(color) => store.getState().apply("笔迹颜色", (d) => updateFreeItemBlock(d, { itemId: item.id, color }))} />
          <span className="canvas-prop-label">线宽</span>
          <ModeRow value={String(ink.strokeWidth)} options={[{ value: "2", label: "细" }, { value: "4", label: "中" }, { value: "8", label: "粗" }]}
            onChange={(width) => store.getState().apply("笔迹线宽", (d) => updateFreeItemBlock(d, { itemId: item.id, strokeWidth: Number(width) as 2 | 4 | 8 }))} />
        </>}
        {shape && <>
          <ModeRow value={shape.kind} options={[{ value: "rect", label: "矩形" }, { value: "ellipse", label: "椭圆" }]}
            onChange={(kind) => store.getState().apply("切换形状", (d) =>
              updateFreeItemBlock(d, { itemId: item.id, kind: kind as "rect" | "ellipse" }))} />
          <SwatchRow label="背景" keys={CANVAS_BG_KEYS} value={shape.style?.background ?? ""}
            onPick={(key) => store.getState().apply("形状背景", (d) =>
              updateFreeItemBlock(d, { itemId: item.id, style: { background: key || null } }))} />
        </>}
        {freeText && (
          <>
            <ModeRow
              value={freeText.role}
              options={[
                { value: "title", label: "标题" },
                { value: "body", label: "正文" },
              ]}
              onChange={(role) =>
                store.getState().apply("切换角色", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, role: role as "title" | "body" }),
                )
              }
            />
            <ModeRow
              value={(freeText.style?.fontSize ?? (freeText.role === "title" ? "lg" : "md")) as CanvasFontSizeTier}
              options={(Object.keys(FONT_SIZE_LABELS) as CanvasFontSizeTier[]).map((tier) => ({
                value: tier,
                label: FONT_SIZE_LABELS[tier],
              }))}
              onChange={(tier) =>
                store.getState().apply("字号", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, style: { fontSize: tier } }),
                )
              }
            />
            <ModeRow
              value={freeText.style?.align ?? "left"}
              options={[
                { value: "left", label: "左对齐" },
                { value: "center", label: "居中" },
                { value: "right", label: "右对齐" },
              ]}
              onChange={(align) =>
                store.getState().apply("对齐", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, style: { align: align as "left" | "center" | "right" } }),
                )
              }
            />
            <label className="canvas-prop-row">
              <span className="canvas-prop-label">加粗</span>
              <input
                type="checkbox"
                checked={freeText.style?.bold ?? freeText.role === "title"}
                onChange={(e) =>
                  store.getState().apply("加粗", (d) =>
                    updateFreeItemBlock(d, { itemId: item.id, style: { bold: e.target.checked } }),
                  )
                }
              />
            </label>
            <SwatchRow
              label="文字色"
              palette="text"
              keys={CANVAS_COLOR_KEYS}
              value={freeText.style?.color ?? ""}
              onPick={(key) =>
                store.getState().apply("文字颜色", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, style: { color: key } }),
                )
              }
            />
            <SwatchRow
              label="背景"
              keys={CANVAS_BG_KEYS}
              value={freeText.style?.background ?? ""}
              onPick={(key) =>
                store.getState().apply("自由文本背景", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, style: { background: key || null } }),
                )
              }
            />
          </>
        )}
        {freeImage && (
          <>
            <ModeRow
              value={freeImage.fit}
              options={[
                { value: "contain", label: "完整显示" },
                { value: "cover", label: "铺满裁切" },
              ]}
              onChange={(fit) =>
                store.getState().apply("切换图片显示", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, fit: fit as "contain" | "cover" }),
                )
              }
            />
            <ModeRow
              value={freeImage.ratio ?? "auto"}
              options={[
                { value: "auto", label: "原始比例" },
                { value: "1:1", label: "1:1" },
                { value: "4:3", label: "4:3" },
                { value: "16:9", label: "16:9" },
              ]}
              onChange={(ratio) =>
                store.getState().apply("容器比例", (d) =>
                  updateFreeItemBlock(d, { itemId: item.id, ratio: ratio as CanvasImageRatio }),
                )
              }
            />
          </>
        )}
        <FreeArrangeToolbar
          store={store}
          doc={doc}
          itemIds={[item.id]}
          boxes={freeBoxes}
          showAlign={false}
        />
        {!shape && !ink && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-w-0 flex-1 px-1 text-xs"
              disabled={item.locked === true}
              title={item.locked ? "先解锁再移入区块" : "移入区块"}
              onClick={() => setMoveTargetOpen(true)}
            >
              移入区块…
            </Button>
            <MoveFreeItemDialog
              store={store}
              doc={doc}
              itemId={item.id}
              open={moveTargetOpen}
              onOpenChange={setMoveTargetOpen}
            />
          </>
        )}
        {shape && <p className="text-xs text-muted-foreground">形状仅支持自由定位。</p>}
        {!ink && shape?.kind !== "ellipse" && <RadiusControl store={store} blockId={item.block.id} itemId={item.id} />}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => store.getState().apply("删除自由容器", (d) => deleteFreeItem(d, { itemId: item.id }))}
        >
          <Trash2 className="h-3.5 w-3.5" /> 删除
        </Button>
      </div>
    );
  }

  // 选中模块
  const { block, section, board, region, column } = target;
  const blockTitle =
    block.type === "text"
      ? block.role === "title"
        ? "标题模块"
        : block.role === "list"
          ? "列表模块"
          : "文本模块"
      : block.type === "image"
        ? "图片模块"
        : block.type === "divider"
          ? "分隔线"
          : block.type === "materialCard"
            ? "资料卡片"
            : block.type === "embed"
              ? "链接 / 视频"
              : "行动按钮";
  const ratio = block.type === "image" ? (block.ratio ?? "auto") : "auto";
  const blockIndex = column.blocks.findIndex((b) => b.id === block.id);
  const canRemoveColumn =
    section.columns.length > 1 && section.columns[section.columns.length - 1].blocks.length === 0;
  const isTwoCols = section.columns.length === 2;
  const leftShare = isTwoCols
    ? Math.round((section.columnWeights[0] / (section.columnWeights[0] + section.columnWeights[1])) * 100)
    : 50;

  return (
    <div className="canvas-property-bar" aria-label="模块属性">
      <h3 className="canvas-prop-title">{blockTitle}</h3>
      {block.type === "text" && (
        <>
          <ModeRow
            value={block.role}
            options={[
              { value: "title", label: "标题" },
              { value: "body", label: "正文" },
              { value: "list", label: "列表" },
            ]}
            onChange={(role) =>
              store.getState().apply("切换角色", (d) =>
                updateTextRole(d, { blockId: block.id, role: role as "title" | "body" | "list" }),
              )
            }
          />
          <ModeRow
            value={(block.style?.fontSize ?? (block.role === "title" ? "lg" : "md")) as CanvasFontSizeTier}
            options={(Object.keys(FONT_SIZE_LABELS) as CanvasFontSizeTier[]).map((tier) => ({
              value: tier,
              label: FONT_SIZE_LABELS[tier],
            }))}
            onChange={(tier) =>
              store.getState().apply("字号", (d) =>
                updateBlockStyle(d, { blockId: block.id, style: { fontSize: tier } }),
              )
            }
          />
          <ModeRow
            value={block.style?.align ?? "left"}
            options={[
              { value: "left", label: "左对齐" },
              { value: "center", label: "居中" },
              { value: "right", label: "右对齐" },
            ]}
            onChange={(align) =>
              store.getState().apply("对齐", (d) =>
                updateBlockStyle(d, { blockId: block.id, style: { align: align as "left" | "center" | "right" } }),
              )
            }
          />
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">加粗</span>
            <input
              type="checkbox"
              checked={block.style?.bold ?? block.role === "title"}
              onChange={(e) =>
                store.getState().apply("加粗", (d) => updateBlockStyle(d, { blockId: block.id, style: { bold: e.target.checked } }))
              }
            />
          </label>
          <SwatchRow
            label="文字色"
            palette="text"
            keys={CANVAS_COLOR_KEYS}
            value={block.style?.color ?? ""}
            onPick={(key) =>
              store.getState().apply("文字颜色", (d) => updateBlockStyle(d, { blockId: block.id, style: { color: key } }))
            }
          />
        </>
      )}
      {block.type === "materialCard" && (
        <>
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">标题</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.title}
              aria-label="卡片标题"
              onChange={(e) =>
                store.getState().apply("卡片标题", (d) =>
                  updateMaterialCard(d, { blockId: block.id, title: e.target.value }),
                )
              }
            />
          </label>
          <label className="canvas-prop-row canvas-prop-row-top">
            <span className="canvas-prop-label">摘录</span>
            <textarea
              className="canvas-prop-input canvas-prop-textarea"
              style={{ width: 132 }}
              rows={4}
              value={block.text}
              aria-label="卡片摘录"
              onChange={(e) =>
                store.getState().apply("卡片摘录", (d) =>
                  updateMaterialCard(d, { blockId: block.id, text: e.target.value }),
                )
              }
            />
          </label>
          <p className="canvas-prop-note">修改的是画布内的快照副本，不影响原资料。</p>
        </>
      )}
      {block.type === "image" && (
        <>
          <ModeRow
            value={ratio}
            options={[
              { value: "auto", label: "原始比例" },
              { value: "1:1", label: "1:1" },
              { value: "4:3", label: "4:3" },
              { value: "16:9", label: "16:9" },
            ]}
            onChange={(next) =>
              store.getState().apply("容器比例", (d) =>
                updateImageBlock(d, { blockId: block.id, ratio: next as CanvasImageRatio }),
              )
            }
          />
          {/* 定比例容器才显示 fit：auto 时块高随原比例，cover 视觉等价 contain，
              显示该控件会让用户误以为「没作用」（B2） */}
          {ratio !== "auto" && (
            <ModeRow
              value={block.fit}
              options={[
                { value: "contain", label: "完整显示" },
                { value: "cover", label: "铺满裁切" },
              ]}
              onChange={(fit) =>
                store.getState().apply("切换图片显示", (d) => setImageFit(d, { blockId: block.id, fit: fit as "contain" | "cover" }))
              }
            />
          )}
          <ReplaceImageRow onReplaceImage={onReplaceImage} blockId={block.id} />
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">说明</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.alt ?? ""}
              placeholder="图片说明（alt）"
              aria-label="图片说明"
              onChange={(e) =>
                store.getState().apply("图片说明", (d) =>
                  updateImageBlock(d, { blockId: block.id, alt: e.target.value }),
                )
              }
            />
          </label>
        </>
      )}
      {block.type === "divider" && (
        <ModeRow
          value={block.style?.align ?? "left"}
          options={[
            { value: "left", label: "左对齐" },
            { value: "center", label: "居中" },
            { value: "right", label: "右对齐" },
          ]}
          onChange={(align) =>
            store.getState().apply("对齐", (d) =>
              updateBlockStyle(d, { blockId: block.id, style: { align: align as "left" | "center" | "right" } }),
            )
          }
        />
      )}
      {block.type === "embed" && (
        <>
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">标题</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.title}
              aria-label="链接标题"
              onChange={(e) =>
                store.getState().apply("链接标题", (d) =>
                  updateEmbedBlock(d, { blockId: block.id, title: e.target.value }),
                )
              }
            />
          </label>
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">链接</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.url}
              placeholder="https://…"
              aria-label="链接地址"
              onChange={(e) =>
                store.getState().apply(
                  "链接地址",
                  (d) => updateEmbedBlock(d, { blockId: block.id, url: e.target.value }),
                  { coalesceKey: `embed-url:${block.id}` },
                )
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" && isSafeEmbedUrl(block.url)) {
                  e.preventDefault();
                  void resolveEmbedBlock({ store, blockId: block.id, historyLabel: "重新解析链接", force: true });
                }
              }}
            />
          </label>
          <label className="canvas-prop-row canvas-prop-row-top">
            <span className="canvas-prop-label">描述</span>
            <textarea
              className="canvas-prop-input canvas-prop-textarea"
              style={{ width: 132 }}
              rows={4}
              value={block.description ?? ""}
              aria-label="链接描述"
              onChange={(e) =>
                store.getState().apply(
                  "链接描述",
                  (d) => updateEmbedBlock(d, { blockId: block.id, description: e.target.value }),
                  { coalesceKey: `embed-desc:${block.id}` },
                )
              }
            />
          </label>
          <p className="canvas-prop-note">
            标题 / 描述是画布内快照副本，改链接后点「重新解析」更新（Enter 亦可）。
          </p>
          <div className="canvas-prop-row canvas-prop-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-w-0 flex-1 px-1 text-xs"
              disabled={!isSafeEmbedUrl(block.url) || block.status === "loading"}
              title={isSafeEmbedUrl(block.url) ? "重新解析链接（覆盖本地标题 / 描述快照，可撤销）" : "链接非法：仅支持 http/https"}
              onClick={() =>
                void resolveEmbedBlock({ store, blockId: block.id, historyLabel: "重新解析链接", force: true })
              }
            >
              重新解析
            </Button>
            <a
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-0 flex-1 px-1 text-xs")}
              href={isSafeEmbedUrl(block.url) ? block.url : undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!isSafeEmbedUrl(block.url)}
              aria-label="打开链接"
            >
              打开链接
            </a>
          </div>
          {onCollectLink && (
            <Button type="button" variant="secondary" size="sm" className="w-full text-xs"
              disabled={!isSafeEmbedUrl(block.url)} onClick={() => onCollectLink(block.url)}
              title="保留原链接卡片，另存文章并生成一张有来源的便签">
              收录为资料便签
            </Button>
          )}
        </>
      )}
      {block.type === "button" && (
        <>
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">文案</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.label}
              aria-label="按钮文案"
              onChange={(e) =>
                store.getState().apply("按钮文案", (d) =>
                  updateButtonBlock(d, { blockId: block.id, label: e.target.value }),
                )
              }
            />
          </label>
          <label className="canvas-prop-row">
            <span className="canvas-prop-label">链接</span>
            <input
              className="canvas-prop-input"
              style={{ width: 132 }}
              value={block.href}
              placeholder="https://…"
              aria-label="按钮链接"
              onChange={(e) =>
                store.getState().apply("按钮链接", (d) =>
                  updateButtonBlock(d, { blockId: block.id, href: e.target.value }),
                )
              }
            />
          </label>
          <p className="canvas-prop-note">{!block.href ? "填写网址后，可在预览中打开链接。" : isSafeButtonHref(block.href)
            ? "预览时点击按钮会在新标签页打开。" : "请填写 http 或 https 网址。"}</p>
          <ModeRow
            value={block.align}
            options={[
              { value: "left", label: "左对齐" },
              { value: "center", label: "居中" },
              { value: "right", label: "右对齐" },
            ]}
            onChange={(align) =>
              store.getState().apply("对齐", (d) =>
                updateButtonBlock(d, { blockId: block.id, align: align as "left" | "center" | "right" }),
              )
            }
          />
          <ModeRow
            value={block.variant}
            options={[
              { value: "primary", label: "主要" },
              { value: "secondary", label: "次要" },
            ]}
            onChange={(variant) =>
              store.getState().apply("按钮样式", (d) =>
                updateButtonBlock(d, { blockId: block.id, variant: variant as "primary" | "secondary" }),
              )
            }
          />
        </>
      )}
      <SourceControls block={block} store={store} statuses={sourceStatuses} refresh={onRefreshSource} />
      <SwatchRow
        label="背景"
        keys={CANVAS_BG_KEYS}
        value={block.style?.background ?? ""}
        onPick={(key) =>
          store.getState().apply("模块背景", (d) => updateBlockStyle(d, { blockId: block.id, style: { background: key || null } }))
        }
      />
      <RadiusControl store={store} blockId={block.id} />
      <h3 className="canvas-prop-subtitle">所在行</h3>
      <div className="canvas-prop-row canvas-prop-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={section.columns.length >= 6 || !canAddColumnAt(regionInnerWidth(board, region), section.gap ?? regionGap(board, region), section.columns.length)}
          title={section.columns.length >= 6 ? "每行最多六列" : canAddColumnAt(regionInnerWidth(board, region), section.gap ?? regionGap(board, region), section.columns.length) ? "在右侧添加一列" : "当前宽度不足，请先加宽页面"}
          onClick={() =>
            store.getState().apply("添加列", (d) =>
              insertColumn(d, {
                boardId: board.id,
                sectionId: section.id,
                columnId: section.columns[section.columns.length - 1].id,
                side: "right",
              }),
            )
          }
        >
          加列
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs gap-1 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={!canRemoveColumn}
          title={canRemoveColumn ? "删除最后一列（仅空列）" : "仅可删除空列，且至少保留一列"}
          onClick={() =>
            store.getState().apply("减列", (d) =>
              removeColumn(d, {
                boardId: board.id,
                sectionId: section.id,
                columnId: section.columns[section.columns.length - 1].id,
              }),
            )
          }
        >
          减列
        </Button>
      </div>
      <div className="canvas-prop-row canvas-prop-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={section.columns.length < 2}
          title={section.columns.length < 2 ? "等分需要至少两列" : "将当前行所有列恢复为等宽"}
          onClick={() =>
            store.getState().apply("等分列宽", (d) =>
              setSectionWidthMode(d, { boardId: board.id, sectionId: section.id, mode: "equal" }),
            )
          }
        >
          等分
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={!isTwoCols}
          title={isTwoCols ? "左列占 1/3" : "仅两列可用"}
          onClick={() =>
            store.getState().apply("列宽 1:2", (d) =>
              setColumnWeights(d, { boardId: board.id, sectionId: section.id, weights: [1, 2] }),
            )
          }
        >
          1:2
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={!isTwoCols}
          title={isTwoCols ? "左列占 2/3" : "仅两列可用"}
          onClick={() =>
            store.getState().apply("列宽 2:1", (d) =>
              setColumnWeights(d, { boardId: board.id, sectionId: section.id, weights: [2, 1] }),
            )
          }
        >
          2:1
        </Button>
        {canSmartRecompute(section) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-w-0 flex-1 px-1 text-xs"
            title="一文一图智能比例"
            onClick={() => {
              store.getState().apply("智能比例", (d) =>
                setSectionWidthMode(d, { boardId: board.id, sectionId: section.id, mode: "smart" }),
              );
              recomputeSmartSection(store, measurer, section.id);
            }}
          >
            智能
          </Button>
        )}
      </div>
      {isTwoCols && (
        <label className="canvas-prop-row">
          <span className="canvas-prop-label">列宽</span>
          <input
            type="range"
            min={20}
            max={80}
            value={leftShare}
            aria-label="左列宽度占比"
            onChange={(e) => {
              const share = Number(e.target.value);
              store.getState().apply(
                "自定义列宽",
                (d) => setColumnWeights(d, { boardId: board.id, sectionId: section.id, weights: [share, 100 - share] }),
                { coalesceKey: `colw:${section.id}` },
              );
            }}
          />
          <span className="text-xs text-muted-foreground">{leftShare}%</span>
        </label>
      )}
      <ModeRow
        value={section.verticalAlign ?? "stretch"}
        options={[
          { value: "stretch", label: "拉伸" },
          { value: "top", label: "顶对齐" },
          { value: "middle", label: "居中" },
          { value: "bottom", label: "底对齐" },
        ]}
        onChange={(align) =>
          store.getState().apply("垂直对齐", (d) =>
            updateSectionLayout(d, {
              boardId: board.id,
              sectionId: section.id,
              verticalAlign: align as CanvasSectionVerticalAlign,
            }),
          )
        }
      />
      <label className="canvas-prop-row">
        <span className="canvas-prop-label">间距</span>
        <input
          type="range"
          min={0}
          max={64}
          value={section.gap ?? board.gap}
          aria-label="行内间距"
          onChange={(e) =>
            store.getState().apply(
              "行内间距",
              (d) =>
                updateSectionLayout(d, {
                  boardId: board.id,
                  sectionId: section.id,
                  gap: Number(e.target.value),
                }),
              { coalesceKey: `secgap:${section.id}` },
            )
          }
        />
        <span className="text-xs text-muted-foreground">{section.gap ?? board.gap}px</span>
      </label>
      <div className="canvas-prop-row canvas-prop-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          onClick={() => store.getState().apply("复制模块", (d) => duplicateBlock(d, { blockId: block.id }))}
        >
          复制
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={blockIndex === 0}
          title={blockIndex === 0 ? "已经是本列第一个模块" : "在本列上移"}
          onClick={() => store.getState().apply("模块上移", (d) => moveBlock(d, { blockId: block.id, direction: "up" }))}
        >
          上移
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          disabled={blockIndex === column.blocks.length - 1}
          title={blockIndex === column.blocks.length - 1 ? "已经是本列最后一个模块" : "在本列下移"}
          onClick={() =>
            store.getState().apply("模块下移", (d) => moveBlock(d, { blockId: block.id, direction: "down" }))
          }
        >
          下移
        </Button>
      </div>
      {canDetachSelection(doc, selection) && (
        <Button type="button" variant="outline" size="sm" className="text-xs"
          onClick={() => commitDetachSelection(store, scene)}>
          转为自由定位
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => store.getState().apply("删除模块", (d) => deleteBlock(d, { blockId: block.id }))}
      >
        <Trash2 className="h-3.5 w-3.5" /> 删除模块
      </Button>
    </div>
  );
}

/** 图片块「替换图片」：走统一上传入口，保留块位置/ratio/fit/样式，失败保留旧图。 */
function ReplaceImageRow({
  onReplaceImage,
  blockId,
}: {
  onReplaceImage?: (blockId: string, file: File) => void;
  blockId: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="canvas-prop-row">
      <span className="canvas-prop-label">图片</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-w-0 flex-1 px-1 text-xs"
        onClick={() => inputRef.current?.click()}
      >
        替换图片…
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
        className="hidden"
        aria-label="选择替换图片"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && onReplaceImage) onReplaceImage(blockId, file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ---------- 小部件 ----------

function FreeLockButton({ store, doc, itemIds, multiple = false }: {
  store: CanvasStore; doc: CanvasDoc; itemIds: readonly string[]; multiple?: boolean;
}) {
  const hidden = useCanvasSelector(store, useCallback((s: ReturnType<CanvasStore["getState"]>) => s.readOnly || s.previewMode, []));
  if (hidden) return null;
  const locked = allFreeItemsLocked(doc, itemIds);
  const action = locked ? "解锁" : "锁定";
  return <Button type="button" variant="outline" size="sm" className="gap-1 text-xs"
    aria-label={`${action}自由元素`} title={locked ? "恢复移动和缩放" : "固定位置和尺寸，防止误拖或误缩放"}
    onClick={() => toggleSelectedFreeItemsLocked(store)}>
    <Lock className="h-3.5 w-3.5" aria-hidden="true" /> {action}{multiple ? "所选" : ""}
  </Button>;
}

function ModeRow({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="canvas-prop-row" role="radiogroup">
      {options.map((opt) => (
        <Button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          variant={value === opt.value ? "secondary" : "outline"}
          size="sm"
          className="min-w-0 flex-1 px-1 text-xs"
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </Button>
      ))}
    </div>
  );
}

function SwatchRow({
  label,
  keys,
  value,
  onPick,
  palette,
}: {
  label: string;
  palette?: "text";
  keys: readonly string[];
  value: string;
  onPick: (key: string) => void;
}) {
  return (
    <div className="canvas-prop-row">
      <span className="canvas-prop-label">{label}</span>
      <div className="canvas-swatch-row" role="radiogroup" aria-label={label}>
        {keys.map((key) => (
          <button
            key={key || "default"}
            type="button"
            role="radio"
            aria-checked={value === key}
            title={COLOR_LABELS[key] ?? key}
            aria-label={`${label}：${COLOR_LABELS[key] ?? key}`}
            style={palette === "text" ? { background: key ? `var(--cv-text-${key})` : "hsl(var(--foreground))" } : undefined}
            className={`canvas-swatch cv-bg-${key || "default"} ${value === key ? "is-active" : ""}`}
            onClick={() => onPick(key)}
          />
        ))}
      </div>
    </div>
  );
}

function RadiusControl({
  store,
  blockId,
  itemId,
}: {
  store: CanvasStore;
  blockId: string;
  /** 自由容器 id：传入时圆角写回自由块（findBlockLocation 只遍历 boards）。 */
  itemId?: string;
}) {
  const doc = useCanvasSelector(store, useCallback((s: ReturnType<CanvasStore["getState"]>) => s.doc, []));
  const located = findBlockLocation(doc, blockId)?.block;
  const free = itemId ? findFreeItem(doc, itemId)?.block : undefined;
  const block = located ?? free;
  if (!block) return null;
  return (
    <label className="canvas-prop-row">
      <span className="canvas-prop-label">圆角</span>
      <input
        type="range"
        min={0}
        max={32}
        value={block.style?.radius ?? 8}
        onChange={(e) =>
          store.getState().apply("圆角", (d) =>
            itemId
              ? updateFreeItemBlock(d, { itemId, style: { radius: Number(e.target.value) } })
              : updateBlockStyle(d, { blockId, style: { radius: Number(e.target.value) } }),
          )
        }
      />
    </label>
  );
}

/** 立即重算一个分区的智能比例（属性栏「智能比例」/触发点共用，B1 区块内宽版）。 */
export function recomputeSmartSection(
  store: CanvasStore,
  measurer: MeasurerLike,
  sectionId: string,
): void {
  const doc: CanvasDoc = store.getState().doc;
  for (const board of doc.boards) {
    for (const region of board.regions) {
      const section = region.sections.find((s) => s.id === sectionId);
      if (!section || section.widthMode !== "smart" || section.columns.length !== 2) continue;
      const textCol = section.columns.find((c) => c.blocks.length === 1 && c.blocks[0].type === "text");
      const imageCol = section.columns.find((c) => c.blocks.length === 1 && c.blocks[0].type === "image");
      if (!textCol || !imageCol) continue;
      const textBlock = textCol.blocks[0];
      const imageBlock = imageCol.blocks[0];
      if (imageBlock.type !== "image" || !imageBlock.asset) continue;
      if (textBlock.type !== "text") continue;
      const style = resolveTextStyle(textBlock);
      const gap = section.gap ?? regionGap(board, region);
      const contentWidth = regionInnerWidth(board, region);
      const refWidth = Math.max(1, (contentWidth - gap) / 2 - BLOCK_CHROME - (textBlock.role === "list" ? 16 : 0));
      const t = measurer.measure(textBlock.text, textStyleKey(textBlock), style, refWidth);
      const ratio = imageBlock.asset.naturalHeight > 0
        ? imageBlock.asset.naturalWidth / imageBlock.asset.naturalHeight
        : 1;
      const weights = computeSmartWeights({
        contentWidth,
        gap,
        textNaturalHeightAtRef: t,
        imageRatio: ratio,
      });
      store.getState().applyLayoutOnly((d) => applySmartWeights(d, { boardId: board.id, sectionId, weights }));
      return;
    }
  }
}

/** 自由容器「移入区块…」：选择目标页面 → 区块，执行 attachFreeItemToRegion（可撤销）。 */
function MoveFreeItemDialog({
  store,
  doc,
  itemId,
  open,
  onOpenChange,
}: {
  store: CanvasStore;
  doc: CanvasDoc;
  itemId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [boardId, setBoardId] = useState("");
  const [regionId, setRegionId] = useState("");
  const boards = doc.boards;
  const effectiveBoardId = boards.some((b) => b.id === boardId) ? boardId : (boards[0]?.id ?? "");
  const regions = boards.find((b) => b.id === effectiveBoardId)?.regions ?? [];
  const effectiveRegionId = regions.some((r) => r.id === regionId)
    ? regionId
    : (regions[0]?.id ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>移入区块</DialogTitle>
          <DialogDescription>自由对象将移动到所选区块末尾（新建一行），可用 ⌘Z 撤销。</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">目标页面</span>
            <select
              className="rounded-md border border-border bg-background px-2 py-1.5"
              aria-label="目标页面"
              value={effectiveBoardId}
              onChange={(e) => {
                setBoardId(e.target.value);
                setRegionId("");
              }}
            >
              {boards.map((b, i) => (
                <option key={b.id} value={b.id}>
                  {b.name || `页面 ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">目标区块</span>
            <select
              className="rounded-md border border-border bg-background px-2 py-1.5"
              aria-label="目标区块"
              value={effectiveRegionId}
              onChange={(e) => setRegionId(e.target.value)}
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={!effectiveBoardId || !effectiveRegionId}
            onClick={() => {
              store.getState().apply("移入区块", (d) =>
                attachFreeItemToRegion(d, {
                  freeItemId: itemId,
                  boardId: effectiveBoardId,
                  regionId: effectiveRegionId,
                }),
              );
              onOpenChange(false);
            }}
          >
            移入
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
