import { Button } from "@/components/ui/button";

export function TaskLinkNotice({ failed, stale, deleted, issue, onClose, onRetry, returnLabel }: {
  failed: boolean;
  stale: boolean;
  deleted: boolean;
  issue?: string | null;
  onClose: () => void;
  onRetry: () => void;
  returnLabel: string;
}) {
  const message = failed
    ? stale ? "任务加载失败，当前显示的是上次内容" : "任务加载失败"
    : issue ? `${issue}，请重试后查看此链接`
    : deleted ? "此任务已移入垃圾箱" : "未找到此任务，可能已删除或无权查看";
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 rounded-lg border bg-muted/40 px-3 text-sm">
      <span className="py-2">{message}</span>
      <div className="flex gap-1">
        <Button type="button" variant="ghost" className="min-h-11 px-2" onClick={onClose}>{returnLabel}</Button>
        <Button type="button" variant="ghost" className="min-h-11 px-2" onClick={onRetry}>重试</Button>
      </div>
    </div>
  );
}
