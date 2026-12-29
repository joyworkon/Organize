// @vitest-environment jsdom
import { Editor, type JSONContent } from "@tiptap/core";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { expect, it, vi } from "vitest";
import { buildEditorExtensions } from "./editor-extensions";
import { seedEditorContent, upgradedInitialIds, withInitialBlockIds } from "./initial-block-ids";

const local = { collab: null, disableTaskItemToggle: false, getInternalLinkStates: () => ({}) };
function list(size: number): JSONContent {
  return {
    type: "doc",
    content: [{
      type: "bulletList",
      content: Array.from({ length: size }, (_, index) => ({
        type: "listItem",
        attrs: index ? undefined : { id: "keep", backgroundColor: "#aaa" },
        content: [{ type: "paragraph", content: [{ type: "text", text: "第" + index + "行" }] }],
      })),
    }],
  };
}
function blockIds(editor: Editor) {
  const ids: string[] = [];
  editor.state.doc.descendants((node) => {
    if (["listItem", "paragraph"].includes(node.type.name)) ids.push(node.attrs.id);
  });
  return ids;
}

it("旧清单在创建视图前已补齐块 ID，不派发成百上千次修改，也不污染快照或撤销栈", async () => {
  const content = list(100);
  const before = JSON.stringify(content);
  const onUpdate = vi.fn();
  const editor = new Editor({ extensions: buildEditorExtensions(local), content, onUpdate });
  try {
    const ids = blockIds(editor);
    expect(new Set(ids).size).toBe(200);
    expect(ids.every(Boolean)).toBe(true);
    expect(upgradedInitialIds(editor)).toBe(true);
    expect(ids[0]).toBe("keep");
    expect(editor.state.doc.nodeAt(1)?.attrs.backgroundColor).toBe("#aaa");
    expect(JSON.stringify(content)).toBe(before);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(editor.can().undo()).toBe(false);
    editor.commands.splitListItem("listItem");
    expect(new Set(blockIds(editor)).size).toBe(202);
  } finally {
    editor.destroy();
  }
});

it("重复编号只保留第一次，任务、标记及原文保持不变，再打开不重新分配", () => {
  const doc = { type: "doc", content: [{
    type: "taskList", content: [{
      type: "taskItem", attrs: { id: "task-block", taskId: "task", checked: true },
      content: [{ type: "paragraph", attrs: { id: "task-block" }, content: [
        { type: "text", text: "保留", marks: [{ type: "bold" }] },
      ] }],
    }],
  }] };
  const updated = withInitialBlockIds(doc);
  const item = updated.content![0].content![0];
  expect(item.attrs).toEqual(doc.content[0].content[0].attrs);
  expect(item.content![0].attrs?.id).not.toBe("task-block");
  expect(item.content![0].content).toBe(doc.content[0].content[0].content[0].content);
  expect(withInitialBlockIds(updated)).toBe(updated);
});

it("协作只在 grant 后写入一次，已编号的清单不重编、不进撤销，其他客户端得到相同块", () => {
  const doc = new Y.Doc();
  const replica = new Y.Doc();
  const create = (document: Y.Doc) => {
    const awareness = new Awareness(document);
    const provider = { document, awareness } as unknown as HocuspocusProvider;
    const user = { name: "甲", color: "#333" };
    return new Editor({ extensions: buildEditorExtensions({
      ...local, collab: { provider, user, seedContent: null },
    }) });
  };
  const writer = create(doc);
  const peer = create(replica);
  const updates = vi.fn();
  doc.on("update", updates);
  const onUpdate = vi.fn();
  writer.on("update", onUpdate);
  try {
    expect(doc.getXmlFragment("default").length).toBe(0);
    const content = withInitialBlockIds(list(200));
    expect(seedEditorContent(writer, content)).toBe(false);
    expect(updates).toHaveBeenCalledTimes(1);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(writer.can().undo()).toBe(false);
    Y.applyUpdate(replica, Y.encodeStateAsUpdate(doc));
    expect(blockIds(peer)).toEqual(blockIds(writer));
    expect(peer.getText()).toBe(writer.getText());
    expect(blockIds(peer)).toHaveLength(400);
  } finally {
    writer.destroy();
    peer.destroy();
    doc.destroy();
    replica.destroy();
  }
});

it("已编号的文档即使省略默认属性也不做落库迁移，空白页也只补一次编号", () => {
  const blank = withInitialBlockIds({ type: "doc", content: [] });
  expect(blank.content?.[0].attrs?.id).toBeTruthy();
  for (const content of [blank, withInitialBlockIds(list(3))]) {
    const editor = new Editor({ extensions: buildEditorExtensions(local), content });
    try {
      expect(upgradedInitialIds(editor)).toBe(false);
    } finally {
      editor.destroy();
    }
  }
});
