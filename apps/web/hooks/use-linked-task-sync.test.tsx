// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appEvents } from "@/lib/plugin/events";
import { useLinkedTaskSync } from "./use-linked-task-sync";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Row = { task_id: string; tasks: { status: string } };
const done = (task_id: string): Row => ({ task_id, tasks: { status: "done" } });

describe("useLinkedTaskSync", () => {
  let root: Root;
  const read = vi.fn<() => Promise<{ data: Row[] }>>();
  const supabase = { from: () => ({ select: () => ({ eq: read }) }) };

  function Note({ id, editor }: { id: string; editor?: Editor }) {
    // 和笔记页一样，每次输入、光标更新、保存状态变化都会重新渲染。
    useLinkedTaskSync({ noteId: id, enabled: true, getEditor: () => editor ?? null, supabase });
    return null;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    root = createRoot(document.createElement("div"));
    read.mockReset().mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it("无引用笔记只探测一次，重复渲染不重新发请求，保存后才复查", async () => {
    for (let i = 0; i < 8; i++) await act(async () => root.render(<Note id="a" />));
    await vi.advanceTimersByTimeAsync(12_000);
    expect(read).toHaveBeenCalledTimes(1);
    appEvents.emit("note:saved", { noteId: "other", title: "" });
    expect(read).toHaveBeenCalledTimes(1);
    appEvents.emit("note:saved", { noteId: "a", title: "" });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("同一轮只遍历和派发一次，不逐项重绘；引用清空后停止轮询", async () => {
    const tr = { docChanged: true, setNodeMarkup: vi.fn(), setMeta: vi.fn() };
    const descendants = vi.fn((visit) => {
      for (const [pos, id] of ["a", "b", "c"].entries()) {
        visit({ type: { name: "taskItem" }, attrs: { taskId: id, checked: false } }, pos);
      }
    });
    const dispatch = vi.fn();
    const editor = { state: { tr, doc: { descendants } }, view: { dispatch } } as unknown as Editor;
    read.mockResolvedValueOnce({ data: [done("a"), done("b")] });
    await act(async () => root.render(<Note id="a" editor={editor} />));
    expect(descendants).toHaveBeenCalledTimes(1);
    expect(tr.setNodeMarkup).toHaveBeenCalledTimes(2);
    expect(tr.setMeta).toHaveBeenCalledWith("transactionSource", "remote-sync");
    expect(tr.setMeta).toHaveBeenCalledWith("addToHistory", false);
    expect(dispatch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("保存发生在探测期间只补一次复查，并能在网络失败后恢复", async () => {
    let finish!: (data: { data: Row[] }) => void;
    read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockRejectedValueOnce(new Error("断网"));
    await act(async () => root.render(<Note id="a" />));
    for (let i = 0; i < 5; i++) appEvents.emit("note:saved", { noteId: "a", title: "" });
    expect(read).toHaveBeenCalledTimes(1);
    finish({ data: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("切页时旧探测仍在途中，不得拦住新笔记或在卸载后新开定时器", async () => {
    let finish!: (data: { data: Row[] }) => void;
    read.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await act(async () => root.render(<Note id="a" />));
    await act(async () => root.render(<Note id="b" />));
    finish({ data: [done("a")] });
    await vi.advanceTimersByTimeAsync(12_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith("note_id", "b");
    expect(vi.getTimerCount()).toBe(0);
  });
});
