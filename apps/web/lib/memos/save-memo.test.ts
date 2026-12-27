// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readMemoCreates } from "@/lib/offline/memo-queue";
import { browserMemoStorage, loadMemoDraft, saveMemoDraft } from "./draft";
import { submitMemo } from "./save-memo";

const memo = {
  content: "保留原文",
  userId: "user-a",
  memoId: "10000000-0000-4000-8000-000000000001",
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("离线时只写入当前账户，未知账户不允许创建无归属队列", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  expect(await submitMemo({ ...memo, userId: null })).toMatchObject({ status: "error" });
  expect(readMemoCreates(localStorage, "")).toHaveLength(0);
  expect(await submitMemo(memo)).toMatchObject({ status: "queued", persisted: true });
  expect(readMemoCreates(localStorage, memo.userId)).toMatchObject([
    { memo: { id: memo.memoId, content: memo.content } },
  ]);
});

it("浏览器拒绝访问 Storage 时编辑器仍可工作，不能当作已落盘", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("disabled", "SecurityError");
  });
  expect(loadMemoDraft(browserMemoStorage, memo.userId, "main")).toBe("");
  expect(saveMemoDraft(browserMemoStorage, memo.userId, "main", memo.content)).toBe(false);
  expect(await submitMemo(memo)).toMatchObject({ status: "queued", persisted: false });
});

it("真实提交带账户和客户端 ID，返回另一版本时不能清空原文", async () => {
  const row = { id: memo.memoId, user_id: memo.userId, content: memo.content };
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...row, content: "已被修改" }))
    .mockResolvedValueOnce(Response.json({ ...row, user_id: "user-b" }))
    .mockResolvedValueOnce(Response.json(row));
  vi.stubGlobal("fetch", send);
  expect(await submitMemo(memo)).toMatchObject({ status: "error" });
  expect(await submitMemo(memo)).toMatchObject({ status: "error" });
  expect(await submitMemo(memo)).toMatchObject({ status: "saved", memo: row });
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
    content: memo.content, id: memo.memoId, expected_user_id: memo.userId,
  });
});
