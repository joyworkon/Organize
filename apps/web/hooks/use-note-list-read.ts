import { useEffect, useRef, useState } from "react";

/** 只有同一次检索展开更多结果时才复用已加载的片段。新查询、刷新或失败都不能显示旧响应。 */
export function useNoteListRead<T>(
  read: ((signal: AbortSignal, previous?: T) => Promise<T>) | null,
  scope?: object
) {
  const [state, setState] = useState<{ read: typeof read; scope?: object; data?: T; error?: string } | null>(null);
  const previous = useRef<{ scope: object; data: T } | null>(null);
  useEffect(() => {
    if (!read) {
      previous.current = null;
      setState(null);
      return;
    }
    const ctrl = new AbortController();
    const cached = scope && previous.current?.scope === scope ? previous.current.data : undefined;
    read(ctrl.signal, cached).then((data) => {
      if (ctrl.signal.aborted) return;
      previous.current = scope ? { scope, data } : null;
      setState({ read, scope, data });
    }, (error) => {
      if (ctrl.signal.aborted) return;
      previous.current = null;
      setState({ read, error: error?.message || "笔记搜索失败，请重试" });
    });
    return () => ctrl.abort();
  }, [read, scope]);
  const current = read && state?.read === read ? state : null;
  const cached = read && scope && state?.scope === scope ? state.data : undefined;
  return { data: current?.data ?? cached, loading: !!read && !current, error: current?.error ?? null };
}
