export function focusHighlight(el: HTMLElement): void {
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("ring-2", "ring-primary", "ring-offset-1");
  // 图片懒加载等因素会撑动布局使位置漂移，延迟补一次定位
  window.setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 600);
  window.setTimeout(() => el.classList.remove("ring-2", "ring-primary", "ring-offset-1"), 1500);
}
