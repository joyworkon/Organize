"use client";

import { useState } from "react";
import type { TaskWithTags } from "@organize/shared";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { mutateTrash } from "@/lib/trash/client";

export function DeletedTaskList({ tasks }: { tasks: TaskWithTags[] }) {
  const [pending, setPending] = useState<string | null>(null);
  const restore = async (task: TaskWithTags) => {
    setPending(task.id);
    try {
      // mutateTrash 广播变更，列表、日历与侧栏各自重新核对整棵任务树。
      const affected = await mutateTrash("task", [task.id], "restore");
      toast({ title: affected ? "已恢复任务" : "任务已变更，正在重新读取" });
    } catch {
      toast({ title: "恢复失败，请重试", variant: "destructive" });
    } finally {
      setPending(null);
    }
  };
  return (
    <ul aria-label="已删除任务" className="divide-y border-y">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="break-words text-[15px] font-medium">{task.title}</p>
            {task.description && <p className="truncate text-sm text-muted-foreground">{task.description}</p>}
            {!!task.tags?.length && <p className="truncate text-sm text-muted-foreground">{task.tags.map((t) => "#" + t.name).join(" ")}</p>}
          </div>
          <Button type="button" className="min-h-11 shrink-0" variant="outline" disabled={!!pending}
            aria-label={`恢复任务：${task.title}`} onClick={() => void restore(task)}>
            {pending === task.id ? "恢复中…" : "恢复"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
