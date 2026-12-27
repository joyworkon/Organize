"use client";

import { createContext, useContext, useEffect, type Dispatch, type SetStateAction } from "react";

/** ?task= 只是打开意图。详情真正挂载后才允许它接管手机导航，切换任务时按 ID 清理。 */
export const TaskDetailPresence = createContext<Dispatch<SetStateAction<string | null>> | null>(null);

export function useTaskDetailPresence(id: string) {
  const report = useContext(TaskDetailPresence);
  useEffect(() => {
    if (!report) return;
    report(id);
    return () => report((current) => current === id ? null : current);
  }, [id, report]);
}
