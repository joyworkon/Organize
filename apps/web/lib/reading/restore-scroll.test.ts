// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoreReadingScroll } from "./restore-scroll";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.runOnlyPendingTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("恢复后用户选择别段文字，图片加载与 600ms 校正都不能把菜单滚走", () => {
  restoreReadingScroll(() => 700, () => false);
  vi.advanceTimersByTime(64);
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 700, behavior: "auto" });
  document.body.textContent = "另一个段落";
  window.getSelection()?.selectAllChildren(document.body);
  document.dispatchEvent(new Event("selectionchange"));
  window.getSelection()?.removeAllRanges();
  window.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(600);
  expect(window.scrollTo).toHaveBeenCalledTimes(1);
});

it.each(["wheel", "touchstart", "pointerdown", "keydown", "mouseup"])("主动 %s 后不再补滚", (event) => {
  restoreReadingScroll(() => 600, () => false);
  vi.advanceTimersByTime(17);
  window.dispatchEvent(new Event(event));
  vi.advanceTimersByTime(700);
  window.dispatchEvent(new Event("load"));
  expect(window.scrollTo).not.toHaveBeenCalled();
});

it("退出文章和高亮定位都能取消恢复，正常进入仍按布局校正", () => {
  restoreReadingScroll(() => 900, () => false)();
  restoreReadingScroll(() => 200, () => true);
  const stop = restoreReadingScroll(() => 300, () => false);
  vi.advanceTimersByTime(620);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 300, behavior: "auto" });
  stop();
});

it("load 早于正文挂载时仍能在下一次布局后恢复进度", () => {
  const target = vi.fn<() => number | null>().mockReturnValueOnce(null).mockReturnValue(400);
  const stop = restoreReadingScroll(target, () => false);
  window.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(64);
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "auto" });
  stop();
});
