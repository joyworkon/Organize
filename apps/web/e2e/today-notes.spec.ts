import { expect, test } from "@playwright/test";

for (const [width, height] of [[320, 640], [390, 844], [768, 900], [1440, 900]]) {
  test(`工作台首屏有在读文章和最近笔记，笔记工具栏不挤出内容 · ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
    await page.goto("/");
    const main = page.locator("main");
    const reading = main.locator(".dashboard-reading-section a[href^='/library/']").first();
    const note = main.locator(".dashboard-notes-section a[href^='/notes/']").first();
    await expect(reading).toContainText("42%");
    await expect(note).toBeVisible();
    for (const target of [reading, note]) await expect(target).toBeInViewport({ ratio: 1 });
    expect(await main.locator(".dashboard-capture").evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(64);
    const capture = main.getByRole("textbox", { name: "快速记录" });
    await capture.focus();
    await expect(main.getByRole("button", { name: "其它类型…" })).toBeVisible();
    await capture.blur();
    await main.getByRole("link", { name: "全部笔记" }).click();
    const first = main.locator("[draggable=true]").first();
    await expect(first).toBeVisible();
    expect((await first.boundingBox())!.y).toBeLessThan(260);
    expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press("/");
    await expect(main.getByRole("searchbox", { name: /搜索笔记/ })).toBeFocused();
  });
}

test("手机键盘操作切换分组、排序与视图，批量动作只在选择后出现", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/notes");
  const main = page.locator("main");
  const groups = main.getByRole("button", { name: /笔记分组：全部/ });
  await groups.press("Enter");
  await expect(page.getByRole("menuitem", { name: "自动分组" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(groups).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(main.getByRole("button", { name: "按标签筛选" })).toBeFocused();
  await page.keyboard.press("Tab");
  const display = main.getByRole("button", { name: /排序与视图/ });
  await expect(display).toBeFocused();
  await display.press("Enter");
  await page.getByRole("menuitemradio", { name: "卡片视图" }).press("Enter");
  await expect(display).toHaveAccessibleName(/卡片视图/);
  await display.press("Enter");
  await page.getByRole("menuitemradio", { name: "标题" }).press("Enter");
  await expect(display).toHaveAccessibleName(/标题/);
  await main.getByRole("button", { name: "多选", exact: true }).press("Enter");
  const all = main.getByRole("checkbox", { name: "全选当前显示的条目" });
  await expect(all).toHaveCount(0);
  const first = main.getByRole("checkbox", { name: /选择笔记/ }).first();
  await first.press("Space");
  await expect(all).toBeVisible();
  await all.press("Space");
  await expect(main.getByRole("checkbox", { name: /选择笔记/, checked: false })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(first).toHaveCount(0);
  await expect(main.getByRole("button", { name: "多选", exact: true })).toBeVisible();
  const link = main.locator("h3").first().getByRole("link");
  const href = await link.getAttribute("href");
  await link.press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === href);
  await page.goBack();
  await expect(display).toHaveAccessibleName(/标题.*卡片视图/);
  await expect(first).toHaveCount(0);
});
