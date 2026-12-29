/**
 * 画布草稿与本机图片存储（docs/idea-canvas-plan.md §6.4）。
 *
 * IndexedDB（库 organize-canvas）：
 * - drafts：按 `${userId}:${docId}` 隔离的草稿（文档 + 基础修订号 + 本地序号）
 * - blobs：按 `${userId}:${key}` 隔离的图片 Blob（mock 图片与真实待重试上传）
 *
 * 登出/切账号不混用草稿（key 含 userId）。IndexedDB 不可用时退化为内存
 * Map（仅会话内有效，用于测试与 SSR 保护）。
 */

import type { CanvasDoc } from "./model";

const DB_NAME = "organize-canvas";
const DB_VERSION = 1;
const DRAFT_STORE = "drafts";
const BLOB_STORE = "blobs";

export interface CanvasDraft {
  docId: string;
  userId: string;
  title: string;
  doc: CanvasDoc;
  /** 保存成功时的服务端修订号；草稿领先它的部分即未同步更改。 */
  savedRevision: number;
  /** 本地更改序号（每次结构/文本变更 +1），用于判断草稿是否领先远端。 */
  localSeq: number;
  updatedAt: number;
}

function draftKey(userId: string, docId: string): string {
  return `${userId}:${docId}`;
}

// 仅内存续写时保留它实际替代的磁盘快照，不能在清理时猜测另一标签页写了什么。
type MemoryDraft = { draft: CanvasDraft; previous?: CanvasDraft | null };
let memoryDrafts: Map<string, MemoryDraft> | null = null;
let memoryBlobs: Map<string, Blob> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DRAFT_STORE)) db.createObjectStore(DRAFT_STORE);
        if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function reqAsPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB 请求失败"));
  });
}

/** true 表示写盘事务已提交。仅内存可用时不能把草稿当作刷新后仍在。 */
export async function saveDraft(draft: CanvasDraft, previous?: CanvasDraft | null): Promise<boolean> {
  const key = draftKey(draft.userId, draft.docId);
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(DRAFT_STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore(DRAFT_STORE).put(draft, key);
      });
      if ((memoryDrafts?.get(key)?.draft.updatedAt ?? 0) <= draft.updatedAt) memoryDrafts?.delete(key);
      return true;
    } catch (error) {
      console.warn("[canvas] 草稿写入 IndexedDB 失败，回退内存", error);
    } finally {
      db.close();
    }
  }
  memoryDrafts ??= new Map();
  const pending = memoryDrafts.get(key);
  memoryDrafts.set(key, { draft, previous: pending && pending.draft === previous ? pending.previous : previous });
  return false;
}

/** 仅用于 loadDraft 返回的原始快照。 */
export function isVolatileDraft(draft: CanvasDraft): boolean {
  return memoryDrafts?.get(draftKey(draft.userId, draft.docId))?.draft === draft;
}

export async function loadDraft(userId: string, docId: string): Promise<CanvasDraft | null> {
  const key = draftKey(userId, docId);
  const db = await openDb();
  if (!db) return memoryDrafts?.get(key)?.draft ?? null;
  try {
    const tx = db.transaction(DRAFT_STORE, "readonly");
    const draft: CanvasDraft | undefined = await reqAsPromise(tx.objectStore(DRAFT_STORE).get(key));
    const memory = memoryDrafts?.get(key)?.draft;
    if (memory && (!draft || memory.updatedAt >= draft.updatedAt)) return memory;
    return draft ?? null;
  } catch {
    return memoryDrafts?.get(key)?.draft ?? null;
  } finally {
    db.close();
  }
}

/** 只清除当前编辑器确认过的快照，避免迟到的响应删掉另一标签页的新草稿。 */
export async function deleteDraft(userId: string, docId: string, expected?: CanvasDraft): Promise<void> {
  const key = draftKey(userId, docId);
  const matches = (current: CanvasDraft | undefined, target: CanvasDraft) =>
    current?.updatedAt === target.updatedAt && current.localSeq === target.localSeq
    && current.savedRevision === target.savedRevision && current.title === target.title
    && JSON.stringify(current.doc) === JSON.stringify(target.doc);
  const pending = memoryDrafts?.get(key);
  const clearMemory = !expected || matches(pending?.draft, expected);
  const previous = clearMemory && pending?.previous;
  if (clearMemory) memoryDrafts?.delete(key);
  const db = await openDb();
  if (!db) return;
  try {
    const store = db.transaction(DRAFT_STORE, "readwrite").objectStore(DRAFT_STORE);
    const current = expected ? await reqAsPromise(store.get(key)) : undefined;
    if (!expected || matches(current, expected) || (previous && matches(current, previous))) {
      await reqAsPromise(store.delete(key));
    }
  } catch (error) {
    console.warn("[canvas] 无法清除本机草稿", error);
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// 本机图片 Blob（mock 图片 / 真实待重试上传）
// ---------------------------------------------------------------------------

// 有些 WebKit 环境允许打开 IndexedDB，却在事务提交时拒绝 Blob/File。
// 仍优先保留原格式，必要时以相同的键保存字节和 MIME。两种写法均失败才退回会话内存。
type ImageBytes = { bytes: ArrayBuffer; type: string };

function storeImage(db: IDBDatabase, key: string, image: Blob | ImageBytes): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(BLOB_STORE).put(image, key);
  });
}

export async function putBlob(userId: string, key: string, blob: Blob): Promise<void> {
  const id = draftKey(userId, key);
  const db = await openDb();
  if (db) {
    try {
      try {
        await storeImage(db, id, blob);
      } catch {
        await storeImage(db, id, { bytes: await blob.arrayBuffer(), type: blob.type });
      }
      memoryBlobs?.delete(id);
      return;
    } catch { /* 存储不可用时，本次会话仍可显示和重试。 */ }
    finally { db.close(); }
  }
  memoryBlobs ??= new Map();
  memoryBlobs.set(id, blob);
}

export async function getBlob(userId: string, key: string): Promise<Blob | null> {
  const id = draftKey(userId, key);
  const temporary = memoryBlobs?.get(id);
  if (temporary) return temporary;
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(BLOB_STORE, "readonly");
    const image = await reqAsPromise<Blob | ImageBytes | undefined>(tx.objectStore(BLOB_STORE).get(id));
    if (image instanceof Blob) return image;
    return image?.bytes instanceof ArrayBuffer && typeof image.type === "string"
      ? new Blob([image.bytes], { type: image.type }) : null;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function deleteBlob(userId: string, key: string): Promise<void> {
  const id = draftKey(userId, key);
  memoryBlobs?.delete(id);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(BLOB_STORE, "readwrite");
    await reqAsPromise(tx.objectStore(BLOB_STORE).delete(id));
  } catch { /* 本机会话的副本已清除。 */ }
  finally { db.close(); }
}
