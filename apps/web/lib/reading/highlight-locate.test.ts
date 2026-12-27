// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusHighlight } from "./highlight-locate";

describe("focusHighlight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("立即与 600ms 各滚动一次，1500ms 后移除闪烁样式", () => {
    const el = document.createElement("mark");
    focusHighlight(el);
    expect(el.classList.contains("ring-2")).toBe(true);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(600);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(900);
    expect(el.classList.contains("ring-2")).toBe(false);
    expect(el.classList.contains("ring-primary")).toBe(false);
    expect(el.classList.contains("ring-offset-1")).toBe(false);
  });
});
