// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { historyFile, historicalVersions } from "@/lib/backup/history-fixture";
import { restoreAccountBackup } from "@/lib/backup/restore-client";
import { toast } from "@/hooks/use-toast";
import { RestoreSection } from "./restore-section";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/backup/restore-client", () => ({ restoreAccountBackup: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  root = createRoot(host);
  act(() => root.render(<RestoreSection />));
  vi.mocked(restoreAccountBackup).mockRejectedValue(new Error("模拟服务器拒绝"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function pick(name: string, read?: () => Promise<string>) {
  const file = new File([""], name);
  const input = host.querySelectorAll("input")[read ? 0 : 1];
  if (read) Object.defineProperty(file, "text", { value: read });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  return act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}

const raw = (version: number) => JSON.stringify(historyFile(historicalVersions.find((s) => s.version === version)!, true));
async function confirmBackup() {
  const button = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("确认恢复"));
  expect(button).toBeDefined();
  await act(async () => button!.click());
  return vi.mocked(restoreAccountBackup).mock.calls.at(-1)!;
}

it.each([true, false])("旧 JSON 晚到时成功或失败均不能影响新文件，成功 %s", async (success) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await pick("旧.json", async () => {
    await wait;
    if (!success) throw new Error("读取失败");
    return raw(2);
  });
  await pick("新.json", async () => raw(9));
  await act(async () => release());
  expect(host.textContent).toContain("新.json");
  expect(host.textContent).not.toContain("旧.json");
  expect(toast).not.toHaveBeenCalled();
  expect((await confirmBackup())[1].version).toBe(9);
});

it("可先选附件，改选另一份 JSON 会解除之前的配对", async () => {
  await pick("匹配.ZIP");
  await pick("一.json", async () => raw(9));
  expect((await confirmBackup())[2]?.name).toBe("匹配.ZIP");
  await pick("二.json", async () => raw(8));
  expect((await confirmBackup())[2]).toBeNull();
});
