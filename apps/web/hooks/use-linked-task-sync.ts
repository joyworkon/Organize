"use client";

import type { Editor } from "@tiptap/core";
import { useEffect, useRef } from "react";
import { appEvents } from "@/lib/plugin/events";

/**
 * 任务→笔记反向同步（G2，R08 抽离自笔记页）：
 * - 轮询该笔记的 task_item_refs，把任务状态回勾到编辑器里同 taskId 的块。
 * - 回写是系统事务：标 remote-sync、不进 Undo、不激活任务（与手改来源区分）。
 * - 轮询纪律（R08.4）：
 *   · 无引用笔记不产生 3 秒轮询——先探测一次，无引用则不启动；
 *     本笔记保存成功（note:saved 事件）后再探测一次，出现引用才升级为轮询
 *   · 页面不可见时暂停 tick；重新可见 / 窗口聚焦立即同步一次
 *   · 请求不重叠（in-flight 门），上一次未返回不发起下一次
 * 本地 dev 的 Realtime 有 signature_error 已知问题，故用轮询保证 dev/生产一致。
 */
export function useLinkedTaskSync(options: {
  noteId: string;
  /** 双链开关（isTaskNoteLinkEnabled） */
  enabled: boolean;
  /** 编辑器就绪晚于本 effect，动态读取 */
  getEditor: () => Editor | null;
  /** supabase 客户端（由页面注入，保持单一来源） */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
}): void {
  const { noteId, enabled, getEditor, supabase } = options;
  // 编辑器会异步挂载/在协作降级后替换。新闭包只更新读取入口，不能重启探测或轮询。
  const getEditorRef = useRef(getEditor);
  useEffect(() => { getEditorRef.current = getEditor; }, [getEditor]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let inFlight = false;
    let savedDuringRead = false;
    let hasRefs = false;
    let retryOnFocus = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const readReferences = async () => {
      try {
        const { data, error } = await supabase
          .from("task_item_refs")
          .select("task_id, tasks!inner(status)")
          .eq("note_id", noteId);
        return error ? null : data as Array<{ task_id: string; tasks?: { status?: string } }> | null;
      } catch {
        return null;
      }
    };

    const syncFromTasks = async () => {
      if (!active || inFlight) return;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      inFlight = true;
      try {
        // 读失败保留上一次状态，首次探测失败也能在下次聚焦时恢复。
        const refs = await readReferences();
        if (!active) return;
        retryOnFocus = !refs;
        if (!refs) return;
        hasRefs = refs.length > 0;
        const editor = getEditorRef.current();
        if (!hasRefs || !editor || editor.isDestroyed) return;

        // 一轮只遍历一次文档。改 checked 不改变节点大小，可共用原始位置。
        const checkedByTask = new Map<string, boolean>();
        for (const ref of refs) {
          if (ref.tasks?.status) checkedByTask.set(ref.task_id, ref.tasks.status === "done");
        }
        const tr = editor.state.tr;
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name !== "taskItem") return;
          const checked = checkedByTask.get(node.attrs.taskId);
          if (checked !== undefined && node.attrs.checked !== checked) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked });
          }
        });
        if (tr.docChanged) {
          tr.setMeta("transactionSource", "remote-sync");
          tr.setMeta("addToHistory", false);
          editor.view.dispatch(tr);
        }
      } finally {
        inFlight = false;
        if (active && savedDuringRead) {
          savedDuringRead = false;
          void syncFromTasks();
        } else if (active && hasRefs && document.visibilityState === "visible") {
          timer = setTimeout(onWake, 3000);
        }
      }
    };

    function onWake() {
      if (document.visibilityState === "visible" && (hasRefs || retryOnFocus)) void syncFromTasks();
    }

    const offSaved = appEvents.on("note:saved", (payload) => {
      if (payload.noteId !== noteId) return;
      // 在途请求可能早于保存，不能因去重而漏掉刚创建的引用。
      if (inFlight) savedDuringRead = true;
      else void syncFromTasks();
    });
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    void syncFromTasks();

    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      offSaved();
    };
  }, [noteId, enabled, supabase]);
}
