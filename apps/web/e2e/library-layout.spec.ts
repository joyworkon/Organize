import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
});

test("手机稍后读首屏显示两条完整文章，展开导入和筛选不挤压说明", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/library?view=reading");
  const articles = page.locator('#library-panel a[href^="/library/"]');
  await expect(articles.nth(1)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const imports = page.getByRole("button", { name: "导入文件或识别整理" });
  for (const width of [390, 320, 360, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => (await articles.first().boundingBox())?.y).toBeLessThanOrEqual(300);
    await expect(articles.nth(1)).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#library-panel .reading-list-row").nth(1)).toBeInViewport({ ratio: 1 });
    await expect(imports).toHaveAttribute("aria-expanded", "false");
    await imports.click();
    for (const name of ["文件导入", "稍后读物料整理"]) {
      const section = page.getByRole("region", { name });
      await expect(section).toBeVisible();
      expect((await section.locator("p").first().boundingBox())!.width).toBeGreaterThanOrEqual(220);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await imports.click();
  }
  const more = page.getByRole("button", { name: /筛选、排序与多选/ });
  await more.click();
  await expect(page.getByRole("combobox", { name: "排序方式" })).toBeVisible();
  await page.getByRole("button", { name: "多选", exact: true }).click();
  await expect(page.getByRole("button", { name: "退出多选" })).toBeVisible();
  await page.getByRole("button", { name: "退出多选" }).click();
  await more.click();
  await page.getByRole("group", { name: "阅读状态" }).getByRole("button", { name: /^在读/ }).click();
  await expect(page).toHaveURL(/status=reading/);
});

test("大字号展开文件导入和处理选项不会撑宽页面，切换方式后保留文字", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/library?view=reading");
  const imports = page.getByRole("button", { name: "导入文件或识别整理" });
  await imports.click();
  const panel = page.locator("#library-imports");
  const checkWidth = async () => {
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  };
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  await checkWidth();
  await panel.getByRole("button", { name: "粘贴文字与处理选项" }).click();
  await checkWidth();
  const input = panel.getByLabel("待整理的文字");
  const mode = panel.getByRole("combobox", { name: "物料处理方式" });
  await input.fill("只保留我的原文");
  await mode.selectOption("extract");
  await expect(panel.getByText("提取并排版（保留原文）", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await checkWidth();
  await imports.click();
  await imports.click();
  await expect(input).toHaveValue("只保留我的原文");
  await expect(mode).toHaveValue("extract");
  await checkWidth();
});

test("速记只留一个输入框，两份旧草稿均能继续且各自清除", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const prefix = "organize:memo-draft:v1:mock-user-0001:";
  await page.addInitScript((key) => {
    localStorage.setItem(key + "library", "待办 #先存");
    localStorage.setItem(key + "main", "https://example.com/keep-as-memo");
  }, prefix);
  await page.goto("/memos?compose=1");
  const input = page.getByLabel("资料库统一输入", { exact: true });
  await expect(input).toBeFocused();
  await expect(page.locator("main textarea:visible")).toHaveCount(1);
  await expect(input).toHaveValue("待办 #先存");
  await page.getByRole("button", { name: "切换到原速记草稿" }).click();
  const url = "https://example.com/keep-as-memo";
  await expect(input).toHaveValue(url);
  await input.press("Enter");
  await expect(page.locator('[data-library-card="memo"]').filter({ hasText: url })).toHaveCount(1);
  await expect(input).toHaveValue("待办 #先存");
  expect(await page.evaluate((key) => localStorage.getItem(key + "main"), prefix)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key + "library"), prefix)).toBe("待办 #先存");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(page.locator('[data-library-card="memo"]').filter({ hasText: "待办 #先存" })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("收起导入仍接收拖放，展开后能看见结果，再次收起不丢失", async ({ page }) => {
  await page.goto("/library");
  const input = page.getByLabel("资料库统一输入");
  await expect(input).toBeVisible();
  const dataTransfer = await page.evaluateHandle(() => {
    const files = new DataTransfer();
    files.items.add(new File(["# 拖入文章"], "drag.md", { type: "text/markdown" }));
    return files;
  });
  await input.dispatchEvent("drop", { dataTransfer });
  const toggle = page.getByRole("button", { name: "导入文件或识别整理" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const result = page.getByRole("region", { name: "文件导入" }).getByRole("link", { name: "打开条目" });
  await expect(result).toBeVisible();
  await toggle.click();
  await expect(result).toBeHidden();
  await toggle.click();
  await expect(result).toBeVisible();
});

test.describe("触屏速记", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("Enter 换行，离线保存有待同步提示，确认后只出现一条", async ({ page, context }) => {
    await page.goto("/library?view=memos");
    const input = page.getByLabel("资料库统一输入");
    await input.tap();
    await input.fill("触屏速记第一行");
    await input.press("Enter");
    await page.keyboard.insertText("第二行 #测试");
    await expect(input).toHaveValue("触屏速记第一行\n第二行 #测试");
    await context.setOffline(true);
    await page.getByRole("button", { name: "保存", exact: true }).tap();
    await expect(input).toHaveValue("");
    const pending = page.getByRole("region", { name: "待同步速记" });
    await expect(pending).toContainText("触屏速记第一行");
    await context.setOffline(false);
    await expect(pending).toBeHidden();
    await expect(page.locator('[data-library-card="memo"]').filter({ hasText: "触屏速记第一行" })).toHaveCount(1);
  });
});

test("焦点仍在输入框时，第一次点击标签或新收文章即可跳转", async ({ page }) => {
  await page.goto("/library");
  const input = page.getByLabel("资料库统一输入");
  await input.focus();
  await page.getByRole("tab", { name: "稍后读" }).click();
  await expect(page).toHaveURL(/view=reading/);
  await input.fill("https://example.com/focus-on-click");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await page.getByText("Focus on click", { exact: true }).first().click();
  await expect(page).toHaveURL(/\/library\/[^/?#]+$/);
});

test("纯网址可作为速记保存，不触发稍后读的网页抓取", async ({ page }) => {
  await page.goto("/library?view=memos");
  const url = "https://example.com/link-only-memo";
  const input = page.getByLabel("资料库统一输入", { exact: true });
  await input.fill(url);
  await page.getByRole("button", { name: "仅存为速记" }).click();
  await expect(page.locator('[data-library-card="memo"]').filter({ hasText: url })).toHaveCount(1);
  await page.getByRole("tab", { name: "稍后读" }).click();
  await expect(page.locator('#library-panel a[href^="/library/"]').first()).toBeVisible();
  await expect(page.getByText("Link only memo", { exact: true })).toHaveCount(0);
});
