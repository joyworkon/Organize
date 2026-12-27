import type { SupabaseClient } from "@supabase/supabase-js";
import { checkedPages } from "@/lib/notes/checked-pages";
import { renderMarkdownExport } from "./tiptap-to-md";

type DocumentRow = { id: string; title: string | null; content: Record<string, unknown> | string | null };

/** 只导出可读文本，非账户备份。所有页对账完成后才允许下载。 */
export async function exportNotebookMarkdown(supabase: SupabaseClient, userId: string) {
  const query = supabase.from("notes")
    .select("id, title, content", { count: "exact" })
    .eq("user_id", userId).is("deleted_at", null)
    .order("created_at").order("id");
  let count = 0;
  let degraded = 0;
  const parts = ["# Cairn 笔记导出\n\n导出于 " + new Date().toLocaleString("zh-CN") + "\n\n---\n"];
  for await (const page of checkedPages<DocumentRow>(query, "id", 250)) {
    for (const note of page) {
      const title = note.title?.trim() || "无标题";
      if (typeof note.content === "string") {
        parts.push("# " + title + "\n\n" + note.content);
      } else {
        const result = renderMarkdownExport(note.content, title);
        if (result.warnings.some((warning) => warning.code === "render-failed")) {
          throw new Error("无法转换笔记「" + title + "」，未生成文件。可改用 JSON 备份");
        }
        if (result.warnings.length) degraded++;
        parts.push(result.markdown);
      }
      parts.push("\n\n---\n");
      count++;
    }
  }
  return { markdown: parts.join("\n"), count, degraded };
}
