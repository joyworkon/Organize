import { isMockBackend } from "@/lib/canvas/assets";
import { AutosaveController } from "@/lib/canvas/autosave";
import { deleteDraft, isVolatileDraft, saveDraft, type CanvasDraft } from "@/lib/canvas/draft";
import type { CanvasDoc } from "@/lib/canvas/model";
import { patchCanvas, type CanvasRow } from "@/lib/canvas/repository";
import { validateCanvasContent } from "@/lib/canvas/validation";
import type { CanvasStore } from "./canvas-store";

/** 保存用序列化：pending 资产不带临时地址（占位）；已保存资产不带本机键。 */
export function serializeDocForSave(doc: CanvasDoc): CanvasDoc {
  const clone: CanvasDoc = structuredClone(doc);
  const clean = (asset: { url: string; localKey?: string; uploadStatus?: string } | null) => {
    if (!asset) return;
    if (asset.uploadStatus !== "saved") {
      asset.url = "";
    } else {
      delete asset.localKey;
    }
  };
  for (const board of clone.boards) {
    for (const region of board.regions) {
      for (const section of region.sections) {
        for (const column of section.columns) {
          for (const block of column.blocks) {
            if (block.type === "image") clean(block.asset);
          }
        }
      }
    }
  }
  for (const item of clone.freeItems) {
    if (item.block.type === "image") clean(item.block.asset);
  }
  return clone;
}

/** 只把草稿与它自己的修订号一起恢复。恢复确认和冲突处理期间仅更新本机。 */
export function bindCanvasPersistence(
  store: CanvasStore,
  userId: string,
  remote: CanvasRow,
  draft: CanvasDraft | null,
  readOnly: boolean,
) {
  const docId = remote.id;
  const valid = !readOnly && draft && draft.docId === docId && draft.userId === userId
    && draft.localSeq > 0 && typeof draft.title === "string"
    ? validateCanvasContent(draft.doc, { allowMockImages: isMockBackend() })
    : null;
  const restored = draft && valid?.ok && valid.doc ? { ...draft, doc: valid.doc } : null;
  const initRemote = (row: CanvasRow) => store.getState().init({
    doc: row.content, title: row.title, revision: row.revision, readOnly,
  });
  if (restored) {
    store.getState().init({
      doc: restored.doc,
      title: restored.title,
      revision: restored.savedRevision,
      localSeq: restored.localSeq,
      recoveredFromDraft: true,
      conflictRevision: restored.savedRevision === remote.revision ? undefined : remote.revision,
    });
  } else {
    initRemote(remote);
  }

  if (draft && restored && isVolatileDraft(draft)) store.setState({ draftWriteFailed: true });
  let writing = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let localWrites = Promise.resolve();
  let lastDraft = draft;
  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }
  function persistDraft() {
    clearTimer();
    const state = store.getState();
    const next: CanvasDraft = {
      userId, docId, doc: state.doc, title: state.title, savedRevision: state.revision,
      localSeq: state.localSeq, updatedAt: Date.now(),
    };
    const previous = lastDraft;
    lastDraft = next;
    writing = true;
    localWrites = localWrites.then(async () => {
      const persisted = await saveDraft(next, previous);
      if (lastDraft !== next || disposed) return;
      writing = false;
      store.setState({ draftWriteFailed: !persisted });
    });
  }
  function discardDraft() {
    clearTimer();
    const previous = lastDraft;
    if (previous) localWrites = localWrites.then(() => deleteDraft(userId, docId, previous));
    lastDraft = null;
    writing = false;
    store.setState({ draftWriteFailed: false });
  }

  const controller = new AutosaveController(
    async (snapshot) => {
      const result = await patchCanvas(docId, {
        title: snapshot.title, content: snapshot.docJson as CanvasDoc, expectedRevision: snapshot.expectedRevision,
      });
      if (result.ok && !disposed) {
        store.getState().markSaved(result.revision, snapshot.localSeq);
        if (store.getState().localSeq === snapshot.localSeq) discardDraft();
        else persistDraft(); // 下一批编辑以这次确认的修订号为基线
      }
      return result;
    },
    (status, detail) => {
      if (status === "conflict") store.getState().setSaveStatus("conflict", detail?.currentRevision);
      if (status === "saving" || status === "pending") store.getState().setSaveStatus("saving");
      if (status === "error") store.getState().setSaveStatus("error");
    },
  );

  function schedule() {
    const state = store.getState();
    if (readOnly || disposed || state.recoveredFromDraft || state.saveStatus === "conflict") return;
    controller.schedule({
      title: state.title, docJson: serializeDocForSave(state.doc),
      expectedRevision: state.revision, localSeq: state.localSeq,
    });
  }
  const unsubscribe = store.subscribe((state, prev) => {
    // init 会重置序号。整体换成云端版不算一次编辑。
    if (readOnly || !state.localSeq || (state.doc === prev.doc && state.title === prev.title)) return;
    clearTimer();
    timer = setTimeout(persistDraft, 400);
    schedule();
  });

  function dispose() {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    controller.destroy();
    if (timer) persistDraft();
    store.setState({ readOnly: true });
  }

  return {
    controller,
    // 冲突或确认恢复期间无云端请求，离页前仍需保护未落盘的编辑。
    flushDraft() {
      if (disposed || readOnly) return false;
      if (timer) persistDraft();
      return writing || store.getState().draftWriteFailed;
    },
    continueDraft() {
      const state = store.getState();
      if (disposed || !state.recoveredFromDraft || state.saveStatus !== "local"
          || state.revision !== remote.revision) return;
      store.setState({ recoveredFromDraft: false });
      schedule();
    },
    discardForCloud(row: CanvasRow) {
      const state = store.getState();
      if (disposed || row.id !== docId || (state.saveStatus !== "conflict" && !state.recoveredFromDraft)) return false;
      // 销毁旧会话。不能在持有旧上传和旧保存快照的 store 上恢复写入。
      controller.discardPending();
      discardDraft();
      dispose();
      return true;
    },
    dispose,
  };
}
