import { retryTaskReads } from "@/lib/tasks/workspace";
import { Button } from "@/components/ui/button";

export function TaskLoadIssue({ issue, loading, stale }: {
  issue: string;
  loading: boolean;
  stale?: boolean;
}) {
  return (
    <div role="alert" className="flex shrink-0 items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 text-sm">
      <span className="min-w-0 py-2">{issue}，{stale ? "当前显示的是上次内容" : "数据可能不完整"}</span>
      <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-2" disabled={loading} onClick={retryTaskReads}>
        {loading ? "重试中…" : "重试"}
      </Button>
    </div>
  );
}
