import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteDraft, loadDraft, saveDraft, putBlob, getBlob, deleteBlob, type CanvasDraft } from "./draft";
import { emptyDoc } from "./model";

// Node 环境无 IndexedDB → 走内存 Map 回退路径（浏览器走 IndexedDB，行为契约一致）
function draft(seq: number): CanvasDraft {
  return {
    docId: "doc-1",
    userId: "user-1",
    title: `草稿${seq}`,
    doc: emptyDoc(),
    savedRevision: 1,
    localSeq: seq,
    updatedAt: Date.now(),
  };
}

describe("canvas draft store（IndexedDB 不可用时内存回退）", () => {
  it("保存后可读取，更新取最新", async () => {
    await saveDraft(draft(1));
    const loaded = await loadDraft("user-1", "doc-1");
    expect(loaded?.title).toBe("草稿1");
    await saveDraft(draft(2));
    expect((await loadDraft("user-1", "doc-1"))?.localSeq).toBe(2);
  });

  it("按用户与文档隔离：不同账号互不可见", async () => {
    await saveDraft(draft(3));
    expect(await loadDraft("user-2", "doc-1")).toBeNull();
    expect(await loadDraft("user-1", "doc-2")).toBeNull();
  });

  it("删除后不可读", async () => {
    await saveDraft(draft(4));
    await deleteDraft("user-1", "doc-1");
    expect(await loadDraft("user-1", "doc-1")).toBeNull();
  });
});

describe("canvas blob store（mock 图片 / 待重试上传）", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  // IndexedDB 可打开、普通读写正常，但写 Blob 的事务在提交阶段中止。
  function simulateBlobFailure(allowBytes: boolean) {
    const stored = new Map<string, unknown>();
    const done = (result: unknown) => {
      const req = { result, onsuccess: () => {} };
      queueMicrotask(() => req.onsuccess());
      return req;
    };
    const db = {
      transaction() {
        const tx = {
          onabort: () => {}, oncomplete: () => {},
          objectStore: () => ({
            put: (value: unknown, key: string) => {
              queueMicrotask(() => {
                if (value instanceof Blob || !allowBytes) return tx.onabort();
                stored.set(key, value);
                tx.oncomplete();
              });
            },
            get: (key: string) => done(stored.get(key)),
            delete: (key: string) => done(stored.delete(key)),
          }),
        };
        return tx;
      },
      close: vi.fn(),
    };
    vi.stubGlobal("indexedDB", { open: () => done(db) });
    return stored;
  }

  it("拒绝 Blob 时仍可用原键持久化图片字节，兼容原有记录", async () => {
    const disk = simulateBlobFailure(true);
    const file = new Blob(["photo"], { type: "image/png" });
    disk.set("user-1:old", file);
    await putBlob("user-1", "new", file);
    expect(disk.get("user-1:new")).toMatchObject({ type: "image/png", bytes: expect.any(ArrayBuffer) });
    expect(await getBlob("user-1", "old")).toBe(file);
    const saved = await getBlob("user-1", "new");
    expect(saved?.type).toBe(file.type);
    expect(await saved?.text()).toBe("photo");
    expect(await getBlob("user-2", "new")).toBeNull();
    await deleteBlob("user-1", "new");
    expect(await getBlob("user-1", "new")).toBeNull();
  });

  it("磁盘可读但两种写法都失败时，仍能读取和移除当前账号的内存副本", async () => {
    const disk = simulateBlobFailure(false);
    const file = new Blob(["local"], { type: "image/png" });
    await putBlob("user-1", "temp", file);
    expect(disk.size).toBe(0);
    expect(await getBlob("user-1", "temp")).toBe(file);
    expect(await getBlob("user-2", "temp")).toBeNull();
    await deleteBlob("user-1", "temp");
    expect(await getBlob("user-1", "temp")).toBeNull();
  });

  it("blob 存取删除，按账号隔离", async () => {
    const blob = new Blob(["hello"], { type: "text/plain" });
    await putBlob("user-1", "img-1", blob);
    expect((await getBlob("user-1", "img-1"))?.size).toBe(5);
    expect(await getBlob("user-2", "img-1")).toBeNull();
    await deleteBlob("user-1", "img-1");
    expect(await getBlob("user-1", "img-1")).toBeNull();
  });
});
