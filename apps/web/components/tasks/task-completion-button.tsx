"use client";

import { Check } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { Task } from "@organize/shared";

/** 勾选图标保持 20px，触屏扩大真实按钮，避免覆盖旁边的批量选择或详情按钮。 */
export function TaskCompletionButton({
  task, onToggle, className, round,
}: {
  task: Pick<Task, "title" | "status">;
  onToggle: () => void;
  className?: string;
  round?: boolean;
}) {
  const done = task.status === "done";
  return (
    <button
      type="button"
      role="checkbox"
      aria-label={`完成任务：${task.title}`}
      aria-checked={done}
      className={cn("task-completion group/mark grid size-5 shrink-0 place-items-center rounded-md", className)}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
    >
      <span
        aria-hidden
        data-task-mark=""
        className={cn(
          "grid size-5 place-items-center border transition-colors",
          round ? "rounded-full border-2" : "rounded-md",
          done ? "border-primary bg-primary text-primary-foreground" : "border-control-border group-hover/mark:border-primary"
        )}
      >
        {done && <Check className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}
