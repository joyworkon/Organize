import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
});

async function openSearch(page: Page) {
  await page.getByRole("button", { name: "搜索全部内容", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "搜索与快捷操作" });
  await expect(dialog.getByRole("combobox")).toBeFocused();
  return dialog;
}

test("正文、摘要、任务描述都能命中，命令继续独立匹配，空提示唯一", async ({ page }) => {
  await page.goto("/notes");
  const dialog = await openSearch(page);
  const input = dialog.getByRole("combobox");
  for (const [word, title] of [
    ["示例正文", "Cairn 设计系统落地清单"],
    ["心智模型", "useEffect 完全指南"],
    ["整理关键知识点", "阅读 useEffect 完全指南并做笔记"],
  ]) {
    await input.fill(word);
    const row = dialog.getByRole("option").filter({ hasText: title }).first();
    // 根容器被误设为输入框高度时，option 仍有尺寸，但列表会被完全裁掉。
    await expect(row).toBeInViewport({ ratio: 0.9 });
    await expect(row).toBeVisible();
    await expect(row.locator("mark").first()).toHaveText(word);
    await expect(dialog.getByText("工作台", { exact: true })).toHaveCount(0);
    await expect(dialog.getByText(/未找到|没有找到/)).toHaveCount(0);
  }
  await input.fill("资料库");
  await expect(dialog.getByRole("option").filter({ hasText: "资料库" }).first()).toBeVisible();
  await expect(dialog.getByText("未找到相关内容")).toHaveCount(0);
  await input.fill("写错的一条速记");
  await expect(dialog.getByText("未找到相关内容")).toBeVisible();
  await expect(dialog.getByText(/未找到|没有找到/)).toHaveCount(1);
  await input.fill(" 整理关键知识点 ");
  await expect(dialog.getByRole("option")).toHaveCount(1);
  await dialog.getByRole("option").click();
  await expect(page).toHaveURL(/\/tasks\?task=task-2/);
});

test("笔记页同时搜正文和标签，清空后恢复列表", async ({ page }) => {
  await page.goto("/notes");
  const main = page.locator("main");
  const input = main.getByRole("searchbox", { name: "搜索笔记（标题 / 正文 / 标签）" });
  const result = main.getByText("Cairn 设计系统落地清单", { exact: true }).first();
  await expect(result).toBeVisible();
  await input.fill("示例正文");
  await expect(main.locator("mark").filter({ hasText: "示例正文" }).first()).toBeVisible();
  await expect(result).toBeVisible();
  await input.fill("产品 色板");
  await expect(main.locator("mark").filter({ hasText: "色板" }).first()).toBeVisible();
  await expect(result).toBeVisible();
  await input.fill("匹配不到的词条");
  await expect(main.getByText("没有找到匹配的笔记")).toBeVisible();
  await main.getByRole("button", { name: "清空搜索" }).click();
  await expect(result).toBeVisible();
});

test("手机按速记后半段检索，点击后打开正确速记", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/library");
  await page.getByLabel("资料库统一输入").fill("周六的记录\n" + "另一段内容。".repeat(24) + "展览的最后一幅画");
  await page.keyboard.press("Enter");
  await expect(page.getByText("已保存为速记").first()).toBeVisible();
  await page.getByRole("button", { name: "打开导航", exact: true }).click();
  const dialog = await openSearch(page);
  await dialog.getByRole("combobox").fill("最后一幅画");
  const option = dialog.getByRole("option").filter({ hasText: "周六的记录" });
  await expect(option.locator("mark")).toHaveText("最后一幅画");
  await option.click();
  await expect(page).toHaveURL(/\/library\?view=memos&memo=.+/);
  await expect(page.locator("main").getByText(/展览的最后一幅画/).first()).toBeVisible();
});

test("横屏窄窗的搜索框与控件不溢出，深色模式高亮沿用前景色", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize-theme", "dark"));
  await page.setViewportSize({ width: 720, height: 386 });
  await page.goto("/notes");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator("main").getByText("Cairn 设计系统落地清单", { exact: true }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(720);
  await page.getByRole("button", { name: "打开导航", exact: true }).click();
  const dialog = await openSearch(page);
  await dialog.getByRole("combobox").fill("示例正文");
  const hit = dialog.locator("mark").first();
  await expect(hit).toBeInViewport();
  const colors = await hit.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(document.body).color]);
  expect(colors[0]).toBe(colors[1]);
});

test("按正文筛选时多选只作用于当前结果，换词清除不可见选项", async ({ page }) => {
  await page.goto("/notes");
  const main = page.locator("main");
  const input = main.getByRole("searchbox", { name: "搜索笔记（标题 / 正文 / 标签）" });
  const result = main.getByText("Cairn 设计系统落地清单", { exact: true }).first();
  await expect(result).toBeVisible();
  await main.getByRole("button", { name: "多选", exact: true }).click();
  await result.click();
  await expect(main.getByText(/已选 1\//)).toBeVisible();
  await input.fill("产品");
  await expect(main.getByText(/已选 1\/2 /)).toBeVisible();
  await main.getByRole("checkbox").first().click();
  await expect(main.getByText(/已选 2\/2 /)).toBeVisible();
  await input.fill("产品 色板");
  await expect(main.locator("mark").filter({ hasText: "色板" }).first()).toBeVisible();
  await expect(main.getByText(/已选 1\/1 /)).toBeVisible();
  await main.getByTitle("删除", { exact: true }).first().click();
  await expect(page.getByText("将选中的 1 篇笔记移入垃圾箱？")).toBeVisible();
  await page.getByRole("button", { name: "取消", exact: true }).last().click();
  await input.fill("产品灵感碎片");
  await expect(main.getByText("产品灵感碎片", { exact: true }).first()).toBeVisible();
  await expect(main.getByText(/已选 \d+\//)).toHaveCount(0);
});
