// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  collect: vi.fn(),
  copy: vi.fn(),
  submitMemo: vi.fn(),
  toast: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: "user-a" } } } }) },
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ toast: mocks.toast, dismiss: mocks.dismiss }));
vi.mock("@/lib/memos/save-memo", () => ({ submitMemo: mocks.submitMemo }));
vi.mock("@/lib/reading/copy-pictures", async (original) => ({
  ...await original<typeof import("@/lib/reading/copy-pictures")>(),
  copyPictures: mocks.copy,
}));
vi.mock("@/lib/reading/collect", () => ({
  collectReadingItem: mocks.collect,
  collectResultToast: (r: { status: string }) => ({ title: r.status }),
}));

import { UnifiedCapture } from "./unified-capture";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(UnifiedCapture)));
});
afterEach(() => {
  try { act(() => root.unmount()); } catch { /* already unmounted */ }
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

async function type(value: string) {
  const textarea = container.querySelector("textarea")!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return textarea;
}
async function submit(textarea: HTMLTextAreaElement) {
  await act(async () => {
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

async function paste(text: string, files: File[] = []) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { files, getData: () => text } });
  await act(async () => { container.querySelector("textarea")!.dispatchEvent(event); });
  return event.defaultPrevented;
}

it("即时收录需要主动开启，失败保留原稿，不读取文件或已存在的输入，不自动上传图片", async () => {
  const field = container.querySelector("textarea")!;
  await act(async () => field.focus());
  const toggle = container.querySelector<HTMLButtonElement>('[aria-label="粘贴即收录"]')!;
  const url = "https://mp.weixin.qq.com/s/sample";
  expect(await paste(url)).toBe(false);
  await act(async () => toggle.click());
  expect(await paste(url, [new File(["a"], "example.png")])).toBe(false);
  expect(await paste("待看 " + url)).toBe(false);
  expect(mocks.collect).not.toHaveBeenCalled();
  mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "saved", imageCount: 3 })
    .mockResolvedValueOnce({ status: "error", message: "请重试" });
  const raw = url + "\nhttps://example.com/2";
  expect(await paste(raw)).toBe(true);
  expect(mocks.collect).toHaveBeenCalledTimes(2);
  expect(mocks.collect).toHaveBeenCalledWith(url, { expectedUserId: "user-a" });
  expect(mocks.copy).not.toHaveBeenCalled();
  expect(field.value).toBe(raw);
  expect(await paste(url)).toBe(false);
  expect(mocks.collect).toHaveBeenCalledTimes(2);
});

it("即时收录过程中不重复提交，也不会在收到确认时清空新增文字", async () => {
  const field = container.querySelector("textarea")!;
  await act(async () => field.focus());
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="粘贴即收录"]')!.click());
  let resolve!: (value: unknown) => void;
  mocks.collect.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  expect(await paste("https://example.org/1")).toBe(true);
  await submit(field);
  await type("");
  expect(await paste("https://example.org/2")).toBe(false);
  await type("刚记下的灵感");
  await act(async () => resolve({ status: "saved", itemId: "1" }));
  expect(mocks.collect).toHaveBeenCalledTimes(1);
  expect(field.value).toBe("刚记下的灵感");
});

describe("UnifiedCapture save failures keep the draft", () => {
  it("明确勾选后只为本批新增的支持平台备份图片，换链接需重新选择", async () => {
    vi.stubEnv("NEXT_PUBLIC_MOCK_BACKEND", "false");
    mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "wechat", imageCount: 2 })
      .mockResolvedValueOnce({ status: "saved", itemId: "web", imageCount: 1 })
      .mockResolvedValueOnce({ status: "duplicate", itemId: "xhs", imageCount: 1 })
      .mockResolvedValueOnce({ status: "saved", itemId: "x", imageCount: 1 });
    mocks.copy.mockResolvedValueOnce({ saved: 2, remaining: 0 });
    const textarea = await type("https://mp.weixin.qq.com/s/sample\nhttps://example.com/test\nhttps://xhslink.cn/o/example");
    const check = () => container.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
    expect(check().getAttribute("aria-checked")).toBe("false");
    await act(async () => check().click());
    expect(container.textContent).toContain("持有副本地址");
    await submit(textarea);
    expect(mocks.copy).toHaveBeenCalledExactlyOnceWith("wechat");
    expect(container.textContent).toContain("已备份 2 张图");
    await type("https://x.com/author/status/4321");
    expect(check().getAttribute("aria-checked")).toBe("false");
    await submit(textarea);
    expect(mocks.copy).toHaveBeenCalledTimes(1);
  });

  it("keeps the whole input when one of several links fails", async () => {
    mocks.collect
      .mockResolvedValueOnce({ status: "saved" })
      .mockResolvedValueOnce({ status: "error", message: "boom" });
    const raw = "https://a.example/1\nhttps://b.example/2";
    const textarea = await type(raw);
    await submit(textarea);
    expect(mocks.collect).toHaveBeenCalledTimes(2);
    expect(mocks.collect).toHaveBeenCalledWith("https://a.example/1", { expectedUserId: "user-a" });
    expect(textarea.value).toBe(raw);
  });

  it("clears the input when all links succeed or are duplicates", async () => {
    mocks.collect.mockResolvedValueOnce({ status: "saved" }).mockResolvedValueOnce({ status: "duplicate" });
    const textarea = await type("https://a.example/1\nhttps://b.example/2");
    await submit(textarea);
    expect(textarea.value).toBe("");
  });

  it("keeps the input and reports failure when an offline memo is not persisted", async () => {
    mocks.submitMemo.mockResolvedValueOnce({ status: "queued", persisted: false });
    const onCaptured = vi.fn();
    await act(async () => root.render(createElement(UnifiedCapture, { onCaptured })));
    const textarea = await type("just a short memo");
    await submit(textarea);
    expect(textarea.value).toBe("just a short memo");
    expect(onCaptured).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("写入本地队列后可清空，等实际回放成功再通知列表刷新", async () => {
    const synced = vi.fn();
    const onCaptured = vi.fn();
    window.addEventListener("organize:memos-synced", synced);
    try {
      await act(async () => root.render(createElement(UnifiedCapture, { onCaptured })));
      mocks.submitMemo.mockResolvedValueOnce({ status: "queued", persisted: true });
      const textarea = await type("本机待同步");
      await submit(textarea);
      expect(textarea.value).toBe("");
      expect(onCaptured).not.toHaveBeenCalled();
      expect(synced).not.toHaveBeenCalled();
      mocks.submitMemo.mockResolvedValueOnce({ status: "saved" });
      await submit(await type("在线保存"));
      expect(synced).toHaveBeenCalledTimes(1);
      expect(onCaptured).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("organize:memos-synced", synced);
    }
  });

  it("重试不复用其他内容或已成功提交的 ID，迟到的确认不会清空续写", async () => {
    let finish!: (result: unknown) => void;
    mocks.submitMemo
      .mockResolvedValueOnce({ status: "queued", persisted: false })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce({ status: "saved" })
      .mockResolvedValueOnce({ status: "saved" });
    const textarea = await type("原文");
    await submit(textarea);
    await submit(textarea);
    await type("原文与续写");
    await act(async () => finish({ status: "saved" }));
    expect(textarea.value).toBe("原文与续写");
    expect(localStorage.getItem("organize:memo-draft:v1:user-a:library")).toBe("原文与续写");
    await submit(textarea);
    await type("原文与续写");
    await submit(textarea);
    const ids = mocks.submitMemo.mock.calls.map(([attempt]) => attempt.memoId);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[1]);
    expect(ids[3]).not.toBe(ids[2]);
  });

  it("草稿落盘失败时立即提示可复制，保留本机上一份草稿", async () => {
    const key = "organize:memo-draft:v1:user-a:library";
    localStorage.setItem(key, "上一版");
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    try {
      const textarea = await type("继续书写但本机写满了");
      expect(container.textContent).toContain("草稿未能写入本机");
      expect(container.textContent).toContain("复制原文");
      mocks.submitMemo.mockResolvedValueOnce({ status: "queued", persisted: false });
      await submit(textarea);
      expect(textarea.value).toBe("继续书写但本机写满了");
      expect(localStorage.getItem(key)).toBe("上一版");
    } finally {
      write.mockRestore();
    }
  });

  it("本页保存成功也不删除另一标签页的更新", async () => {
    const key = "organize:memo-draft:v1:user-a:library";
    const textarea = await type("本页内容");
    localStorage.setItem(key, "别的标签页刚写的内容");
    mocks.submitMemo.mockResolvedValueOnce({ status: "saved" });
    await submit(textarea);
    expect(textarea.value).toBe("");
    expect(localStorage.getItem(key)).toBe("别的标签页刚写的内容");
  });

  it("passes the boundary userId to collect without reading the session itself", async () => {
    act(() => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(createElement(UnifiedCapture, { userId: "user-b" })));
    mocks.collect.mockResolvedValueOnce({ status: "saved" });
    const textarea = await type("https://a.example/1");
    await submit(textarea);
    expect(mocks.collect).toHaveBeenCalledWith("https://a.example/1", { expectedUserId: "user-b" });
  });
});

describe("UnifiedCapture account change / unmount", () => {
  it("stops the remaining batch and dismisses its toasts after unmount", async () => {
    mocks.toast.mockImplementation(() => ({ id: `t-${mocks.toast.mock.calls.length}` }));
    let release!: (v: unknown) => void;
    mocks.collect
      .mockResolvedValueOnce({ status: "saved" })
      .mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const textarea = await type("https://a.example/1\nhttps://b.example/2\nhttps://c.example/3");
    await submit(textarea);
    expect(mocks.collect).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
    expect(mocks.dismiss).toHaveBeenCalledWith("t-1");
    const toastsBefore = mocks.toast.mock.calls.length;
    await act(async () => { release({ status: "saved" }); });
    expect(mocks.collect).toHaveBeenCalledTimes(2); // third link never saved under the old account
    expect(mocks.toast.mock.calls.length).toBe(toastsBefore); // no stale toast after unmount
    mocks.toast.mockReset();
  });
});

describe("统一输入框重试时保留保存意图", () => {
  it("文字夹链接的速记在失败重试后仍可以另存其中链接", async () => {
    mocks.submitMemo
      .mockResolvedValueOnce({ status: "queued", persisted: false })
      .mockResolvedValueOnce({ status: "saved" });
    const textarea = await type("保留这段说明 https://example.com/reading");
    await submit(textarea);
    await submit(textarea);
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({
      title: "已保存为速记",
      action: expect.objectContaining({ props: expect.objectContaining({ children: "另存其中链接" }) }),
    }));
    expect(mocks.collect).not.toHaveBeenCalled();
    expect(textarea.value).toBe("");
  });
});

it("分享文案直接收录，已存、重复与补全分别定位到对应文章", async () => {
  mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "first", imageCount: 4, title: "雨中" });
  const field = await type("小林发布了一篇小红书笔记 https://xhslink.cn/o/abc，复制本条信息");
  await submit(field);
  expect(mocks.collect).toHaveBeenCalledWith("https://xhslink.cn/o/abc", { expectedUserId: "user-a" });
  expect(container.textContent).toContain("4 张图");
  expect(container.querySelector('a[href="/library/first"]')?.textContent).toMatch(/雨中.*去阅读/);
  mocks.collect.mockResolvedValueOnce({ status: "duplicate", itemId: "first" })
    .mockResolvedValueOnce({ status: "saved-link-only", itemId: "second", message: "暂时无法访问" });
  await submit(await type("https://xhslink.cn/o/abc\nhttps://test.org/2"));
  expect(container.querySelector('a[href="/library/first"]')?.textContent).toContain("查看原条目");
  expect(container.querySelector('a[href="/library/second"]')?.textContent).toContain("补全正文");
  expect(container.textContent).toContain("暂时无法访问");
});

it("单独收录链接不会丢掉个人备注", async () => {
  mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "read-1" });
  const raw = "明天写读后感 https://example.org/article";
  const field = await type(raw);
  const button = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "单独收录链接");
  await act(async () => button!.click());
  expect(mocks.collect).toHaveBeenCalledOnce();
  expect(mocks.submitMemo).not.toHaveBeenCalled();
  expect(field.value).toBe(raw);
});

it("批量结果能只看未保存、待补全和预览，下一批不会继承筛选状态", async () => {
  mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "ok" })
    .mockResolvedValueOnce({ status: "saved-link-only", itemId: "link" })
    .mockResolvedValueOnce({ status: "error", message: "网络异常" })
    .mockResolvedValueOnce({ status: "saved", itemId: "preview", previewOnly: true });
  await submit(await type("https://a.org https://b.org https://c.org https://d.org"));
  const results = () => container.querySelector<HTMLElement>('[aria-label="链接导入结果"]')!;
  const filter = () => results().querySelector<HTMLButtonElement>("button[aria-pressed]")!;
  expect(results().textContent).toContain("已收录 1 · 仅存链接 1 · 未保存 1 · 公开预览 1");
  expect(filter().textContent).toBe("只看待处理 3");
  await act(async () => filter().click());
  expect(results().querySelectorAll("li")).toHaveLength(3);
  expect(results().textContent).not.toContain("a.org");
  expect(results().textContent).toContain("网络异常");
  mocks.collect.mockResolvedValueOnce({ status: "saved", itemId: "next" })
    .mockResolvedValueOnce({ status: "duplicate", itemId: "dup" });
  await submit(await type("https://a.org https://b.org"));
  expect(results().querySelectorAll("li")).toHaveLength(2);
  expect(results().textContent).toContain("a.org");
  expect(filter()).toBeNull();
});
