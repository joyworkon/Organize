import type { ShareResourceType } from "@organize/shared";

/** 个人分组和集合不会随资源移交。只有数据库确认对应约束时才提示移出。 */
export function transferConstraintMessage(
  type: ShareResourceType,
  error: { code?: string; message?: string },
): string | null {
  if (error.code !== "23503") return null;
  if (type === "note" && error.message?.includes('"note_group_members_note_fkey"')) {
    return "笔记未移交，原分组已保留。如需继续，请先在笔记列表将它移到「未分组」，再重试。";
  }
  if (type === "reading_item" && error.message?.includes('"collection_items_reading_item_id_user_id_fkey"')) {
    return "文章未移交，原集合已保留。如需继续，请先在资料库的每个相关集合中选择「移出集合」，再重试。";
  }
  return "移交未完成。请刷新后检查资料关联和协作者，再重试。";
}
