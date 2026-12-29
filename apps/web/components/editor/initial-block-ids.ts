import type { Editor, JSONContent } from "@tiptap/core";
import UniqueID from "@tiptap/extension-unique-id";
import { BLOCK_ID_TYPES } from "./block-utils";

const blockTypes = new Set(BLOCK_ID_TYPES);
const upgradedEditors = new WeakSet<Editor>();
const SEED_WITH_IDS = "organize:seed-with-block-ids";

function newId() {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `block-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * 在构建 ProseMirror 文档之前补 ID。长列表逐个 setNodeMarkup 会反复复制父列表并
 * 映射所有步骤。只复制缺 ID 的节点及其祖先，DB 快照、已有锚点和任务引用均不变。
 */
export function withInitialBlockIds(content: JSONContent): JSONContent {
  const seen = new Set<string>();
  function visit(node: JSONContent): JSONContent {
    let next = node;
    if (node.type && blockTypes.has(node.type)) {
      let id = node.attrs?.id;
      if (!id || seen.has(id)) {
        id = newId();
        next = { ...node, attrs: { ...node.attrs, id } };
      }
      seen.add(id);
    }
    if (Array.isArray(node.content)) {
      let children: JSONContent[] | undefined;
      for (const [index, child] of node.content.entries()) {
        const updated = visit(child);
        if (child !== updated) {
          children ??= node.content.slice();
          children[index] = updated;
        }
      }
      if (children) next = { ...next, content: children };
    }
    return next;
  }
  // ProseMirror 的空文档实际有一个空段落。让它也拥有稳定编号，并能被 Yjs 识别为已播种。
  return visit(content.type === "doc" && !content.content?.length
    ? { ...content, content: [{ type: "paragraph" }] }
    : content);
}

export function upgradedInitialIds(editor: Editor) {
  return upgradedEditors.has(editor);
}

export function initialBlockIdExtension(collaborative: boolean) {
  return UniqueID.extend({
    onBeforeCreate() {
      // 协作由获得租约的一端生成，其他客户端只接收 Yjs 同步的编号。
      if (collaborative) return;
      const { content } = this.editor.options;
      if (content && typeof content === "object" && !Array.isArray(content)) {
        const prepared = withInitialBlockIds(content);
        if (prepared !== content) {
          upgradedEditors.add(this.editor);
          this.editor.setOptions({ content: prepared });
        }
      }
    },
    // 不在 create/synced 对空房间写入。后续用户的粘贴、拆分等仍走 UniqueID。
    onCreate() {},
  }).configure({
    types: BLOCK_ID_TYPES,
    filterTransaction: (tr) => !tr.getMeta("y-sync$") && !tr.getMeta(SEED_WITH_IDS),
  });
}

/** 仅在 seed-grant 后调用。已一次性检查过整篇的 ID，跳过逐节点的重复 ID 扫描。 */
export function seedEditorContent(editor: Editor, content: JSONContent) {
  const prepared = withInitialBlockIds(content);
  editor.chain()
    .setMeta(SEED_WITH_IDS, true)
    .setMeta("addToHistory", false)
    .setContent(prepared, false)
    .run();
  return prepared !== content;
}
