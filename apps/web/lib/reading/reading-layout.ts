import { hasBodyText } from "@/lib/tiptap-utils";

/** 媒体单独展示，不把图片占位符或空标签当作已经读完的短文。 */
export function readingBodyKind(html: string | null | undefined) {
  if (!html || typeof document === "undefined") return "empty";
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  root.querySelectorAll("script,style,template,noscript,title,head,[hidden]").forEach((el) => el.remove());
  if (hasBodyText(root.textContent || "")) return "text";
  return root.querySelector("img[src],video,audio,iframe,svg") ? "media" : "empty";
}

type Box = { top: number; bottom: number; width: number };

export function readingPosition(body: Box, top: number, bottom: number) {
  const height = body.bottom - body.top;
  const viewport = bottom - top;
  if (body.width <= 0 || height <= 0 || viewport <= 0 || body.top >= bottom) return null;
  if (body.bottom <= bottom + 1) return 100;
  // 标题、工具栏会占据首屏，正文自身很短也可能尚未显示到结尾。
  if (height <= viewport) return 0;
  return Math.min(100, Math.max(0, (top - body.top) * 100 / (height - viewport)));
}

function readingViewport(scroller: HTMLElement | null, header: HTMLElement | null, footer: HTMLElement | null) {
  const viewport = scroller?.getBoundingClientRect();
  const top = viewport?.top ?? Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
  const bottom = viewport?.bottom ?? Math.min(window.innerHeight, footer?.getBoundingClientRect().top ?? window.innerHeight);
  return { top, bottom };
}

/** readingPosition 的逆运算。不能把标题、文末推荐和留白也乘以进度，否则每次重开都会多读一段。 */
export function readingResumeY(
  progress: number, content: HTMLElement | null, header: HTMLElement | null, footer: HTMLElement | null,
) {
  if (!content?.isConnected) return null;
  const { top, bottom } = readingViewport(null, header, footer);
  const box = content.getBoundingClientRect();
  const range = box.height - (bottom - top);
  if (bottom <= top || !box.width || range <= 0) return null;
  return Math.max(0, Math.floor(window.scrollY + box.top - top + Math.min(1, Math.max(0, progress)) * range));
}

interface ObserverOptions {
  content: HTMLElement;
  scroller: HTMLElement | null;
  header: HTMLElement | null;
  footer: HTMLElement | null;
  onProgress: (percent: number | null) => void;
  onStable: (percent: number) => void;
}

/** 普通与专注模式共用真实可视区域，连续两次测量一致才允许写回。 */
export function watchReadingLayout({ content, scroller, header, footer, onProgress, onStable }: ObserverOptions) {
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true;
  const target = scroller || window;
  const measure = () => {
    if (!content.isConnected || document.hidden) return null;
    const { top, bottom } = readingViewport(scroller, header, footer);
    const box = content.getBoundingClientRect();
    const percent = readingPosition(box, top, bottom);
    if (percent === null) return null;
    // 图片尚未展开时不要把暂时只有一屏的文章判为读完。加载成功或失败都会触发复测。
    if (percent >= 95 && Array.from(content.querySelectorAll("img")).some((img) => !img.complete)) return null;
    return { percent, shape: [box.top, box.bottom, box.width, top, bottom].join("/") };
  };
  function schedule() {
    if (!active) return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const first = measure();
      onProgress(first?.percent ?? null);
      if (!first) return;
      timer = setTimeout(() => {
        const last = measure();
        if (first.shape !== last?.shape) return schedule();
        if (document.fonts?.status === "loading" || !hasBodyText(content.innerText ?? content.textContent ?? "")) return;
        onStable(last.percent);
      }, 350);
    });
  }
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  for (const el of [content, scroller, header, footer]) if (el) observer?.observe(el);
  target.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  document.addEventListener("visibilitychange", schedule);
  document.fonts?.addEventListener("loadingdone", schedule);
  content.addEventListener("load", schedule, true);
  content.addEventListener("error", schedule, true);
  schedule();
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    observer?.disconnect();
    target.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("visibilitychange", schedule);
    document.fonts?.removeEventListener("loadingdone", schedule);
    content.removeEventListener("load", schedule, true);
    content.removeEventListener("error", schedule, true);
  };
}
