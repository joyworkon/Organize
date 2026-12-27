"use client";

import { cn } from "@/lib/utils";
import { READING_STATUS_CONFIG, type ReadingStatus } from "@organize/shared";
import { Clock, BookOpen, CheckCircle2 } from "@/components/icons";
import type { MouseEvent } from "react";

interface StatusBadgeProps {
  status: ReadingStatus;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  className?: string;
}

const statusIcons: Record<ReadingStatus, React.ElementType> = {
  unread: Clock,
  reading: BookOpen,
  read: CheckCircle2,
};

export function StatusBadge({ status, onClick, className }: StatusBadgeProps) {
  const Icon = statusIcons[status];
  const config = READING_STATUS_CONFIG[status];

  const label = (
    <span className={cn(
      "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
      config.color,
      !onClick && className
    )}>
      <Icon className="h-3.5 w-3.5" />
      {config.label}
    </span>
  );

  if (!onClick) return label;
  return (
    <button
      type="button"
      className={cn("reading-status-trigger inline-flex shrink-0 items-center rounded-md", className)}
      onClick={(event) => { event.stopPropagation(); onClick(event); }}
      title="点击切换状态"
    >
      {label}
    </button>
  );
}
