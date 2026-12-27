import { describe, expect, it } from "vitest";
import { transferConstraintMessage } from "./transfer-constraint";

const failure = (key: string) => ({
  code: "23503",
  message: `update or delete on table "notes" violates foreign key constraint "${key}"`,
});
const group = failure("note_group_members_note_fkey");
const collection = failure("collection_items_reading_item_id_user_id_fkey");

describe("移交未完成时的个人归类提示", () => {
  it("按资源和约束指出本人可以操作的入口，不显示外键原文", () => {
    const note = transferConstraintMessage("note", group);
    const reading = transferConstraintMessage("reading_item", collection);
    expect(note).toContain("未分组");
    expect(reading).toContain("移出集合");
    expect(note).not.toContain("fkey");
    expect(reading).not.toContain("fkey");
  });

  it("其他关联或信息不足时不引导用户解除错误的关系", () => {
    for (const message of [
      transferConstraintMessage("note", collection),
      transferConstraintMessage("reading_item", group),
      transferConstraintMessage("note", failure("note_group_members_note_fkey_extra")),
      transferConstraintMessage("note", { code: "23503" }),
    ]) {
      expect(message).toContain("移交未完成");
      expect(message).not.toMatch(/未分组|移出集合|fkey/);
    }
  });

  it("授权、网络和业务层错误沿用原提示", () => {
    expect(transferConstraintMessage("note", { ...group, code: "42501" })).toBeNull();
    expect(transferConstraintMessage("reading_item", { message: "recipient must have editor access" })).toBeNull();
    expect(transferConstraintMessage("note", { message: "Failed to fetch" })).toBeNull();
  });
});
