/**
 * 保留首屏渲染、图片加载后的进度恢复机会。用户一旦主动浏览、选字或跳转就让出滚动权。
 * 仅监听输入，避免程序自己的 scroll 事件取消后续布局校正。
 */
export function restoreReadingScroll(progress: number, hasLocated: () => boolean) {
  let frame: number;
  let cancelled = false;
  const inputs = ["pointerdown", "touchstart", "wheel", "keydown", "mouseup"];
  function cancel() {
    if (cancelled) return;
    cancelled = true;
    cancelAnimationFrame(frame);
    clearTimeout(early);
    clearTimeout(expire);
    inputs.forEach((name) => window.removeEventListener(name, cancel, true));
    window.removeEventListener("load", onLoad);
    document.removeEventListener("selectionchange", onSelect);
  }
  function onSelect() {
    if (window.getSelection()?.toString()) cancel();
  }
  function restore() {
    if (cancelled || hasLocated() || window.getSelection()?.toString()) return cancel();
    const height = document.documentElement.scrollHeight - window.innerHeight;
    if (height > 0) window.scrollTo({ top: height * progress, behavior: "auto" });
  }
  function onLoad() {
    restore();
    cancel();
  }
  frame = requestAnimationFrame(() => { frame = requestAnimationFrame(restore); });
  const early = setTimeout(restore, 600);
  const expire = setTimeout(cancel, 5000);
  inputs.forEach((name) => window.addEventListener(name, cancel, { capture: true, passive: true }));
  window.addEventListener("load", onLoad);
  document.addEventListener("selectionchange", onSelect);
  return cancel;
}
