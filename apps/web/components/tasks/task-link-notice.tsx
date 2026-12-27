import { Button } from "@/components/ui/button";

export function TaskLinkNotice({ failed, deleted, onClose, onRetry, returnLabel }: {
  failed: boolean;
  deleted: boolean;
  onClose: () => void;
  onRetry: () => void;
  returnLabel: string;
}) {
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 rounded-lg border bg-muted/40 px-3 text-sm">
      <span className="py-2">{failed ? "任务加载失败" : deleted ? "此任务已移入垃圾箱" : "未找到此任务，可能已删除或无权查看"}</span>
      <div className="flex gap-1">
        <Button type="button" variant="ghost" className="min-h-11 px-2" onClick={onClose}>{returnLabel}</Button>
        <Button type="button" variant="ghost" className="min-h-11 px-2" onClick={onRetry}>重试</Button>
      </div>
    </div>
  );
}
