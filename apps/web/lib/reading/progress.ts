import type { ReadingStatus } from "@organize/shared";

/**
 * 阅读进度 → 持久化补丁（纯函数）。进度只前进不后退，进度与状态都无需变化时返回 null。
 * 已确认正文可见时允许仅推进状态；未确认时保留原来的滚动阈值。
 * ≥95% 视为读完（read）；>5% 且原为 unread 时转为 reading；其余保持原状态。
 */
export function nextReadingProgress(
  progressPercent: number,
  savedProgress: number,
  currentStatus: ReadingStatus,
  options: { bodyVisible?: boolean } = {},
): { progress: number; status: ReadingStatus } | null {
  const progress = Math.round(Math.min(Math.max(progressPercent, 0), 100)) / 100;
  if (!options.bodyVisible && progress <= savedProgress) return null;
  let status = currentStatus;
  if (progressPercent >= 95) status = "read";
  else if ((options.bodyVisible || progressPercent > 5) && status === "unread") status = "reading";
  if (progress <= savedProgress && status === currentStatus) return null;
  return { progress: Math.max(progress, savedProgress), status };
}

/**
 * ?hl= 深链等待正文容器挂载和高亮加载。确认没有正文时，仍可打开摘录清单。
 * 过早消费会导致正文挂载后永远不再定位。返回要定位的高亮 id，或 null（暂不消费）。
 */
export function readyHighlightDeepLink(
  pendingId: string | null,
  state: { loading: boolean; hasContainer: boolean; bodyUnavailable?: boolean; highlightCount: number },
): string | null {
  if (!pendingId) return null;
  if (state.loading || (!state.hasContainer && !state.bodyUnavailable) || state.highlightCount === 0) return null;
  return pendingId;
}

/** 阅读状态/进度是属主私有数据：只有条目属主可写；分享来的条目（含只读）一律不回写 */
export function canWriteReadingState(itemUserId: string | null | undefined, currentUserId: string | null | undefined): boolean {
  return Boolean(itemUserId && currentUserId && itemUserId === currentUserId);
}

/** 按高亮 id 精确找到正文中的 mark（重复文本不会误中其他段落） */
export function findHighlightMarks(root: ParentNode, highlightId: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("mark[data-highlight-id]")).filter(
    (mark) => mark.dataset.highlightId === highlightId,
  );
}

/** 去掉 mark 外壳、保留其中文本 */
export function unwrapMark(mark: HTMLElement): void {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
  (parent as Element).normalize?.();
}
