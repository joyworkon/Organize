import type { SupabaseClient } from "@supabase/supabase-js";
import type { SidebarNoteRow } from "@/lib/layout/sidebar-note-tree-load";

import { collectRows as collectNoteRows } from "@/lib/supabase/checked-pages";
export { checkedPages, collectRows as collectNoteRows } from "@/lib/supabase/checked-pages";

export async function readNoteTree(supabase: SupabaseClient, userId: string) {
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
