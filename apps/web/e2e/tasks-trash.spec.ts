import { expect, test } from "@playwright/test";

test("手机已删除任务可恢复，当前范围和菜单数量同步", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/tasks?scope=trash");
  const main = page.locator("main");
  const item = "取消掉的旧版发布计划";
  const restore = main.getByRole("button", { name: "恢复任务：" + item });
  await expect(restore).toBeVisible();
  await expect(main.getByRole("link", { name: "打开垃圾箱" })).toBeVisible();
  await expect(main.getByRole("button", { name: "按日期分组待办任务" })).toHaveCount(0);
  const scope = main.getByRole("button", { name: "选择任务范围：已删除任务" });
  await scope.click();
  const trash = page.getByRole("menu").getByRole("button", { name: /已删除任务/ });
  await expect(trash).toHaveText("已删除任务1");
  await page.keyboard.press("Escape");
  await restore.click();
  await expect(main.getByText("没有已删除的任务")).toBeVisible();
  await expect(restore).toHaveCount(0);
  await scope.click();
  await expect(trash).toHaveText("已删除任务");
  await page.getByRole("menu").getByRole("button", { name: /^全部/ }).click();
  await expect(main.getByRole("button", { name: item, exact: true })).toBeVisible();
});
