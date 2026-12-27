// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readingBodyKind, readingPosition, readingResumeY, watchReadingLayout } from "./reading-layout";

describe("有效正文", () => {
  it.each([null, "", "  ", "<div><p>&nbsp;&#8203;<br></p></div>",
    "<script>代码</script><style>p{}</style><!-- 注释 --><p hidden>隐藏</p>"])("占位不算正文 %s", (html) => {
    expect(readingBodyKind(html)).toBe("empty");
  });

  it("保留只有媒体的页面，实际文字才启动进度", () => {
    expect(readingBodyKind('<img src="cover.png">')).toBe("media");
    expect(readingBodyKind("<video></video>")).toBe("media");
    expect(readingBodyKind('<img src="cover.png"><p>说明</p>')).toBe("text");
    expect(readingBodyKind("<strong>字</strong>")).toBe("text");
  });

  it("按工具栏之间的实际可见范围计算，不把未进入屏幕或被挡住的末段判成已读", () => {
    expect(readingPosition({ top: 200, bottom: 200, width: 320 }, 40, 700)).toBeNull();
    expect(readingPosition({ top: 701, bottom: 790, width: 320 }, 40, 700)).toBeNull();
    expect(readingPosition({ top: 100, bottom: 300, width: 0 }, 40, 700)).toBeNull();
    expect(readingPosition({ top: 200, bottom: 730, width: 320 }, 40, 700)).toBe(0);
    expect(readingPosition({ top: 100, bottom: 390, width: 320 }, 40, 700)).toBe(100);
    expect(readingPosition({ top: -290, bottom: 1030, width: 320 }, 40, 700)).toBe(50);
  });
});

it("恢复 70% 时只用正文可滚动范围，重新测量不能计入推荐卡片或重复加上当前滚动", () => {
  const content = document.createElement("article");
  const bar = document.createElement("header");
  const footer = document.createElement("footer");
  document.body.append(content, bar, footer);
  try {
    vi.spyOn(window, "scrollY", "get").mockReturnValue(180);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(900);
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 320, 40));
    vi.spyOn(footer, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 840, 320, 60));
    const rect = vi.spyOn(content, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 28, 320, 1100));
    const y = readingResumeY(0.7, content, bar, footer);
    expect(y).toBe(378);
    expect(readingPosition(new DOMRect(0, 208 - y!, 320, 1100), 40, 840)).toBe(70);
    rect.mockReturnValue(new DOMRect(0, 28, 320, 200));
    expect(readingResumeY(0.7, content, bar, footer)).toBeNull();
    expect(readingResumeY(0.7, null, bar, footer)).toBeNull();
  } finally {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  }
});

describe("稳定布局后保存", () => {
  let stop: () => void;
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  function setup(html: string) {
    const content = document.createElement("div");
    document.body.appendChild(content);
    content.innerHTML = html;
    const size = vi.spyOn(content, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 100, 320, 60));
    const onStable = vi.fn();
    const onProgress = vi.fn();
    stop = watchReadingLayout({ content, header: null, footer: null, scroller: null, onProgress, onStable });
    return { content, size, onStable, onProgress };
  }

  it("短文在两帧之间展开成长文时，旧的一屏结论不能落库", () => {
    const { size, onStable } = setup("内容");
    vi.advanceTimersByTime(100);
    size.mockReturnValue(new DOMRect(0, 100, 320, 2200));
    vi.advanceTimersByTime(800);
    expect(onStable).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("图片未到时不自动读完，加载完成后重新计算", () => {
    const { content, onStable } = setup('<p>图文</p><img src="image.png">');
    const img = content.querySelector("img")!;
    const complete = vi.spyOn(img, "complete", "get").mockReturnValue(false);
    vi.advanceTimersByTime(800);
    expect(onStable).not.toHaveBeenCalled();
    complete.mockReturnValue(true);
    img.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(onStable).toHaveBeenCalledExactlyOnceWith(100);
  });

  it("隐藏的标签页不写进度，恢复可见后再测，离开时取消延迟回写", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const { onStable } = setup("短文");
    vi.advanceTimersByTime(500);
    expect(onStable).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(500);
    expect(onStable).toHaveBeenCalledExactlyOnceWith(100);
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(100);
    stop();
    vi.advanceTimersByTime(800);
    expect(onStable).toHaveBeenCalledTimes(1);
  });
});
