import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteDraft, loadDraft, saveDraft, type CanvasDraft } from "@/lib/canvas/draft";
import { emptyDoc } from "@/lib/canvas/model";
import { patchCanvas, type CanvasRow, type PatchOutcome } from "@/lib/canvas/repository";
import { bindCanvasPersistence } from "./canvas-persistence";
import { createCanvasStore } from "./canvas-store";

vi.mock("@/lib/canvas/repository", () => ({ patchCanvas: vi.fn() }));

const remote: CanvasRow = {
  id: "doc1", title: "云端", content: emptyDoc(), revision: 6, created_at: "", updated_at: "",
};
const draft: CanvasDraft = {
  userId: "u1", docId: "doc1", savedRevision: 6, title: "本机", doc: emptyDoc(), localSeq: 9, updatedAt: 1,
};
const success = { ok: true, updated_at: "", revision: 7 } as const;
const getLocal = () => loadDraft("u1", "doc1");

describe("画布草稿与云端版本仲裁", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(patchCanvas).mockReset().mockResolvedValue(success);
  });
  afterEach(async () => {
    vi.useRealTimers();
    await deleteDraft("u1", "doc1");
  });

  it.each([5, 7])("基线 %i 不同，不允许同步，切出前立即持久化最后一次编辑", async (savedRevision) => {
    const store = createCanvasStore();
    const binding = bindCanvasPersistence(store, "u1", remote, { ...draft, savedRevision }, false);
    expect(store.getState()).toMatchObject({ revision: savedRevision, saveStatus: "conflict", localSeq: 9 });
    store.getState().applyLayoutOnly((doc) => ({ doc: { ...doc } }));
    binding.continueDraft();
    await vi.advanceTimersByTimeAsync(1500);
    store.getState().setTitle("切走前");
    binding.dispose();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await getLocal()).toMatchObject({ savedRevision, title: "切走前", localSeq: 11 });
    expect(patchCanvas).not.toHaveBeenCalled();
  });

  it("同基线要等确认，收到对应回执才显示已保存并删除草稿", async () => {
    const store = createCanvasStore();
    await saveDraft(draft);
    const binding = bindCanvasPersistence(store, "u1", remote, draft, false);
    store.getState().setTitle("恢复后续写");
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.getState().saveStatus).toBe("local");
    expect(patchCanvas).not.toHaveBeenCalled();
    binding.continueDraft();
    expect(store.getState().saveStatus).toBe("saving");
    expect(await getLocal()).toMatchObject({ title: "恢复后续写", savedRevision: 6 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(patchCanvas).toHaveBeenCalledExactlyOnceWith("doc1", {
      expectedRevision: 6, title: "恢复后续写", content: draft.doc,
    });
    expect(store.getState().saveStatus).toBe("saved");
    expect(await getLocal()).toBeNull();
    binding.dispose();
  });

  it("切回云端不重发冲突快照，之后的修改从所选版本起算", async () => {
    const store = createCanvasStore();
    vi.mocked(patchCanvas).mockResolvedValueOnce({ ok: false, reason: "conflict", currentRevision: 7 });
    const binding = bindCanvasPersistence(store, "u1", remote, null, false);
    store.getState().setTitle("被拒绝");
    await vi.advanceTimersByTimeAsync(1000);
    store.getState().setTitle("待存本机");
    expect(binding.discardForCloud({ ...remote, id: "doc2" })).toBe(false);
    expect(binding.discardForCloud({ ...remote, revision: 7 })).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await getLocal()).toBeNull();
    expect(patchCanvas).toHaveBeenCalledTimes(1);
    expect(store.getState().readOnly).toBe(true);
    const cloudStore = createCanvasStore();
    const current = bindCanvasPersistence(cloudStore, "u1", { ...remote, revision: 7 }, null, false);
    expect(cloudStore.getState()).toMatchObject({ revision: 7, title: "云端", saveStatus: "saved" });
    cloudStore.getState().setTitle("后续");
    await vi.advanceTimersByTimeAsync(1000);
    expect(patchCanvas).toHaveBeenLastCalledWith("doc1", expect.objectContaining({ title: "后续", expectedRevision: 7 }));
    current.dispose();
  });

  it("先前的回执不能清除另一标签页保存的草稿", async () => {
    const store = createCanvasStore();
    const binding = bindCanvasPersistence(store, "u1", remote, null, false);
    store.getState().setTitle("本页");
    await vi.advanceTimersByTimeAsync(500);
    const peer = { ...(await getLocal())!, title: "另一页" };
    await saveDraft(peer);
    await vi.advanceTimersByTimeAsync(500);
    expect(patchCanvas).toHaveBeenCalledTimes(1);
    expect(await getLocal()).toEqual(peer);
    binding.dispose();
  });

  it("较早请求完成时保留排队的修改并推进基线，失败重试仍能恢复", async () => {
    let done!: (result: PatchOutcome) => void;
    vi.mocked(patchCanvas).mockReturnValueOnce(new Promise((resolve) => { done = resolve; }))
      .mockResolvedValueOnce({ ok: false, reason: "network" });
    const store = createCanvasStore();
    const binding = bindCanvasPersistence(store, "u1", remote, null, false);
    store.getState().setTitle("第一版");
    await vi.advanceTimersByTimeAsync(900);
    store.getState().setTitle("续写");
    done(success);
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState().saveStatus).toBe("error");
    expect(await getLocal()).toMatchObject({ title: "续写", savedRevision: 7 });
    expect(patchCanvas).toHaveBeenLastCalledWith("doc1", expect.objectContaining({ expectedRevision: 7 }));
    binding.dispose();
  });

  it("只读预览、另一账户、另一文档都不恢复当前草稿", async () => {
    for (const [item, readOnly] of [[draft, true], [{ ...draft, userId: "u2" }, false], [{ ...draft, docId: "doc2" }, false]] as const) {
      const store = createCanvasStore();
      const binding = bindCanvasPersistence(store, "u1", remote, item, readOnly);
      expect(store.getState()).toMatchObject({ title: "云端", recoveredFromDraft: false, localSeq: 0 });
      expect(binding.discardForCloud(remote)).toBe(false);
      binding.dispose();
    }
    expect(patchCanvas).not.toHaveBeenCalled();
  });
});
