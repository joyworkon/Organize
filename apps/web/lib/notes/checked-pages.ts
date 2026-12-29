import type { SupabaseClient } from "@supabase/supabase-js";
import type { SidebarNoteRow } from "@/lib/layout/sidebar-note-tree-load";

import { collectRows as collectNoteRows } from "@/lib/supabase/checked-pages";
export { checkedPages, collectRows as collectNoteRows } from "@/lib/supabase/checked-pages";

// 同一事件的侧栏和正文共享在途读取。后续保存有新 Event，必须发起新查询，
// 不能以时间窗口缓存跨过写入、切换账号或主动重试。
const treeReads = new WeakMap<SupabaseClient, {
  userId: string;
  event?: Event;
  promise: ReturnType<typeof fetchNoteTree>;
}>();

export function readNoteTree(supabase: SupabaseClient, userId: string, event?: Event) {
  const current = treeReads.get(supabase);
  if (current?.userId === userId && current.event === event) return current.promise;
  const promise = fetchNoteTree(supabase, userId).finally(() => {
    if (treeReads.get(supabase)?.promise === promise) treeReads.delete(supabase);
  });
  treeReads.set(supabase, { userId, event, promise });
  return promise;
}

async function fetchNoteTree(supabase: SupabaseClient, userId: string) {
  try {
    const query = supabase.from("notes")
      .select("id, title, icon, parent_note_id, updated_at, is_pinned", { count: "exact" })
      .eq("user_id", userId).is("deleted_at", null)
      .order("updated_at", { ascending: false }).order("id", { ascending: false });
    return { data: await collectNoteRows<SidebarNoteRow>(query, "id"), error: null };
  } catch (error) {
    return { data: null, error };
  }
}
