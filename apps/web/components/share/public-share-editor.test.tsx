// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TransactionSource } from "@/lib/collab/transaction-source";
import PublicShareEditor from "./public-share-editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Content = Record<string, unknown>;
type Binding = { editable: boolean; onUpdate: (content: Content, source: TransactionSource) => void };
const { session, view } = vi.hoisted(() => ({
  session: { provider: { document: { clientID: 1 } }, synced: true, connectionSynced: true, readOnly: false, hasRoomContent: true },
  view: {} as Binding,
}));
vi.mock("@/hooks/use-note-collab", () => ({ useNoteCollab: () => session }));
vi.mock("@/components/editor/tiptap-editor", () => ({
  TipTapEditor: (props: Binding) => { Object.assign(view, props); return null; },
}));

let root: Root;
const fetchSave = vi.fn<typeof fetch>();
const render = () => act(() => root.render(
  <PublicShareEditor noteId="note" token="test" seedContent={{ type: "doc" }} sessionId={null} />
));
const update = (text: string, source: TransactionSource = "user") =>
  act(() => view.onUpdate({ text }, source));
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(3000); });
const hide = () => act(() => { window.dispatchEvent(new Event("pagehide")); });
const sent = (index: number) => JSON.parse(String(fetchSave.mock.calls[index][1]?.body)).content;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NEXT_PUBLIC_MOCK_BACKEND", "false");
  vi.stubEnv("NEXT_PUBLIC_COLLAB_WS_URL", "ws://127.0.0.1:1420");
  vi.stubGlobal("fetch", fetchSave.mockReset().mockImplementation(async () => Response.json({ status: "ok" })));
  session.hasRoomContent = true;
  session.connectionSynced = true;
  session.readOnly = false;
  root = createRoot(document.createElement("div"));
  render();
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("播种前、纯远端同步与已成功保存后的关页都不重复写入", async () => {
  session.hasRoomContent = false;
  render();
  expect(view.editable).toBe(false);
  update("播种中");
  session.hasRoomContent = true;
  render();
  update("初始化", "hydrate");
  update("对方输入", "remote-sync");
  await tick();
  expect(fetchSave).not.toHaveBeenCalled();
  update("本地改写");
  update("双方合并", "remote-sync");
  await tick();
  expect(sent(0)).toEqual({ text: "双方合并" });
  update("对方继续", "remote-sync");
  hide();
  expect(fetchSave).toHaveBeenCalledTimes(1);
});

it("慢请求期间的后续编辑在上一轮完成后保存，不重叠、不丢最后一笔", async () => {
  const pending = Promise.withResolvers<Response>();
  fetchSave.mockReturnValueOnce(pending.promise);
  update("第一版");
  await tick();
  update("新版");
  await tick();
  expect(fetchSave).toHaveBeenCalledTimes(1);
  await act(async () => { pending.resolve(Response.json({ status: "ok" })); });
  await tick();
  expect(sent(1)).toEqual({ text: "新版" });
  expect(fetchSave).toHaveBeenCalledTimes(2);
});

it("网络先恢复但房间未同步时，不提交离线单方快照，重连后保存合并版", async () => {
  session.connectionSynced = false;
  render();
  expect(view.editable).toBe(true);
  update("离线期间的编辑");
  act(() => { window.dispatchEvent(new Event("online")); });
  await tick();
  const canLeave = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  expect(canLeave()).toBe(false);
  hide();
  expect(fetchSave).not.toHaveBeenCalled();
  update("合并双方修改", "remote-sync");
  session.connectionSynced = true;
  render();
  await tick();
  expect(fetchSave).toHaveBeenCalledTimes(1);
  expect(sent(0)).toEqual({ text: "合并双方修改" });
  expect(canLeave()).toBe(true);
});

it("临时断网后有限重试，重试期间合并远端更新", async () => {
  fetchSave.mockRejectedValue(new TypeError("offline"));
  update("修改");
  await tick();
  update("双方合并", "remote-sync");
  await tick();
  expect(sent(1)).toEqual({ text: "双方合并" });
  for (let i = 0; i < 6; i++) await tick();
  expect(fetchSave).toHaveBeenCalledTimes(3);
  fetchSave.mockResolvedValueOnce(Response.json({ status: "ok" }));
  act(() => { window.dispatchEvent(new Event("online")); });
  await tick();
  expect(fetchSave).toHaveBeenCalledTimes(4);
  hide();
  expect(fetchSave).toHaveBeenCalledTimes(4);
});

it.each(["quota_exceeded", "forbidden"])("%s 后停写，配额用尽仍可在会话内编辑", async (status) => {
  fetchSave.mockResolvedValueOnce(Response.json({ status }));
  update("改写");
  await tick();
  expect(view.editable).toBe(status === "quota_exceeded");
  update("再次改写");
  await tick();
  hide();
  expect(fetchSave).toHaveBeenCalledTimes(1);
});

it("关闭前只补交一次未发出的最新快照", async () => {
  update("一");
  update("二");
  hide();
  hide();
  await tick();
  expect(fetchSave).toHaveBeenCalledTimes(1);
  expect(fetchSave.mock.calls[0][1]?.keepalive).toBe(true);
  expect(sent(0)).toEqual({ text: "二" });
});
