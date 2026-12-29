import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { showConfirm } from "@/components/ui/prompt-dialog";
import type { Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/**
 * 拖拽块多选：在编辑器空白区 / 块间隙按下并拖动，框选一整排顶层块
 * （Notion 的 block selection）。选中的块用 .organize-block-selected 高亮。
 *
 * - 插件状态保存选中块的位置集合（顶层列表自身没有块 id，用 id 会漏选列表；
 *   任何文档/选区变化都会清空集合，所以位置不会在使用期间过期）
 * - Escape 清空选择；Backspace/Delete 删除所有选中块（一个事务，从下往上删）
 * - 交互（按下/拖动/松开的命中计算）在 tiptap-editor.tsx 的 React 层
 */

const multiSelectKey = new PluginKey<Set<number>>("organizeBlockMultiSelect");

// 框选拖动进行中：此期间的光标同步（浏览器原生选区变化）不清空多选，
// 否则从文字上起拖时浏览器一边选文字、插件一边把块多选清掉
let selectDragInProgress = false;

export interface BlockSelectionRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function calculateBlockSelectionBounds(
  editorRect: BlockSelectionRect,
  surfaceRect: BlockSelectionRect = editorRect,
  surfacePaddingLeft = 0,
  surfacePaddingRight = surfacePaddingLeft
): BlockSelectionRect {
  const safeLeftPadding = Number.isFinite(surfacePaddingLeft)
    ? Math.max(0, surfacePaddingLeft)
    : 0;
  const safeRightPadding = Number.isFinite(surfacePaddingRight)
    ? Math.max(0, surfacePaddingRight)
    : 0;
  const surfaceLeft = Math.min(
    surfaceRect.right,
    surfaceRect.left + safeLeftPadding
  );
  const surfaceRight = Math.max(
    surfaceRect.left,
    surfaceRect.right - safeRightPadding
  );
  return {
    left: Math.min(editorRect.left, surfaceLeft),
    right: Math.max(editorRect.right, surfaceRight),
    top: editorRect.top,
    bottom: editorRect.bottom,
  };
}

export function pointIsInsideBlockSelectionBounds(
  bounds: BlockSelectionRect,
  clientX: number,
  clientY: number
): boolean {
  return (
    clientX >= bounds.left
    && clientX <= bounds.right
    && clientY >= bounds.top
    && clientY <= bounds.bottom
  );
}

export function blockSelectionBoundsForElement(editorDom: HTMLElement): BlockSelectionRect {
  const editorRect = editorDom.getBoundingClientRect();
  const surface = editorDom.closest(".container");
  if (!(surface instanceof HTMLElement)) {
    return calculateBlockSelectionBounds(editorRect);
  }

  const surfaceStyle = window.getComputedStyle(surface);
  const surfacePaddingLeft = Number.parseFloat(surfaceStyle.paddingLeft) || 0;
  const surfacePaddingRight = Number.parseFloat(surfaceStyle.paddingRight) || 0;
  return calculateBlockSelectionBounds(
    editorRect,
    surface.getBoundingClientRect(),
    surfacePaddingLeft,
    surfacePaddingRight
  );
}

export function setMultiSelectDragInProgress(value: boolean) {
  selectDragInProgress = value;
}

export function getMultiSelectedBlocks(editor: Editor): number[] {
  return Array.from(multiSelectKey.getState(editor.state) ?? []);
}

export function setMultiSelectedBlocks(editor: Editor, positions: number[]) {
  if (!positions.length && !multiSelectKey.getState(editor.state)?.size) return;
  editor.view.dispatch(editor.state.tr.setMeta(multiSelectKey, new Set(positions)));
}

export function deleteMultiSelectedBlocks(editor: Editor): boolean {
  if (!editor.isEditable) return false;
  const positions = multiSelectKey.getState(editor.state);
  if (!positions || positions.size === 0) return false;
  const ranges: { from: number; to: number }[] = [];
  for (const pos of Array.from(positions)) {
    const node = editor.state.doc.nodeAt(pos);
    if (node) ranges.push({ from: pos, to: pos + node.nodeSize });
  }
  if (!ranges.length) return false;
  const tr = editor.state.tr;
  // 从下往上删：前面的删除不影响后面（更小位置）的范围
  ranges.sort((a, b) => b.from - a.from);
  for (const range of ranges) tr.delete(range.from, range.to);
  if (tr.doc.childCount === 0) tr.insert(0, editor.schema.nodes.paragraph.create());
  tr.setMeta(multiSelectKey, new Set<number>());
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

export function selectionNeedsDeleteConfirmation(doc: ProseMirrorNode, positions: number[]) {
  const complex = new Set(["table", "image", "columns", "details", "htmlEmbed", "fileAttachment", "databaseBlock", "syncedBlock", "tabs"]);
  const blocks = [...new Set(positions)].flatMap((pos) => {
    if (!Number.isInteger(pos) || pos < 0 || pos >= doc.content.size) return [];
    const node = doc.nodeAt(pos);
    return node?.isBlock ? [{ node }] : [];
  });
  return blocks.length >= 10 || blocks.reduce((size, { node }) => size + node.content.size, 0) > 500
    || blocks.some(({ node }) => {
      if (complex.has(node.type.name)) return true;
      let found = false;
      node.descendants((child) => { if (complex.has(child.type.name)) found = true; return !found; });
      return found;
    });
}

export async function deleteSelectedBlocksWithConfirmation(editor: Editor) {
  if (editor.isDestroyed || !editor.isEditable) return false;
  const positions = getMultiSelectedBlocks(editor);
  const doc = editor.state.doc;
  if (selectionNeedsDeleteConfirmation(doc, positions)) {
    const confirmed = await showConfirm({
      title: `删除选中的 ${positions.length} 个块？`,
      description: "选区含复杂区块或较多内容。删除后可通过撤销恢复。",
      confirmText: "删除", destructive: true,
    });
    if (!confirmed || editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc) return false;
    // Dialog focus may clear the selection. Restore the reviewed selection only if the doc is unchanged.
    setMultiSelectedBlocks(editor, positions);
  }
  return deleteMultiSelectedBlocks(editor);
}

function handleDeleteKey(editor: Editor): boolean {
  if (!editor.isEditable || getMultiSelectedBlocks(editor).length === 0) return false;
  if (selectionNeedsDeleteConfirmation(editor.state.doc, getMultiSelectedBlocks(editor))) {
    void deleteSelectedBlocksWithConfirmation(editor);
    return true;
  }
  return deleteMultiSelectedBlocks(editor);
}

export const BlockMultiSelect = Extension.create({
  name: "organizeBlockMultiSelect",
  // 高于 ListBackspaceFix：多选存在时 Backspace 必须删选中块而不是处理块首退格
  priority: 200,

  addProseMirrorPlugins() {
    return [
      new Plugin<Set<number>>({
        key: multiSelectKey,
        state: {
          init: () => new Set<number>(),
          apply(transaction, value) {
            const next = transaction.getMeta(multiSelectKey);
            if (next !== undefined) return next;
            // 其它编辑 / 光标移动发生时兜底清空（删除命令会显式再清一次）；
            // 框选拖动中的光标同步不清（从文字上起拖时会先产生文本选区再切换）
            if (transaction.docChanged) return new Set<number>();
            if (transaction.selectionSet && !selectDragInProgress) return new Set<number>();
            return value;
          },
        },
        props: {
          decorations(state) {
            const positions = multiSelectKey.getState(state);
            if (!positions || positions.size === 0) return null;
            const decorations: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (positions.has(pos)) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    class: "organize-block-selected",
                  })
                );
                return false;
              }
              return true;
            });
            return decorations.length ? DecorationSet.create(state.doc, decorations) : null;
          },
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => {
        const positions = multiSelectKey.getState(editor.state);
        if (!positions || positions.size === 0) return false;
        editor.view.dispatch(editor.state.tr.setMeta(multiSelectKey, new Set<number>()));
        return true;
      },
      Backspace: ({ editor }) => handleDeleteKey(editor),
      Delete: ({ editor }) => handleDeleteKey(editor),
    };
  },
});
