import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true });

async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/canvas");
  const create = page.getByRole("button", { name: "新建构思画布" });
  await expect(create).toHaveCount(1);
  await create.tap();
  await expect(page.getByRole("region", { name: "开始构思" })).toBeInViewport();
  await expect(page.getByLabel("画布名称")).toBeInViewport();
  const layout = await page.evaluate(() => {
    const header = document.querySelector(".canvas-header")!;
    const zoom = document.querySelector(".canvas-zoom")!;
    return { title: document.querySelector(".canvas-title-input")!.clientWidth,
      overflow: header.scrollWidth - header.clientWidth, zoom: zoom.clientHeight };
  });
  expect(layout.title).toBeGreaterThanOrEqual(100);
  expect(layout.overflow).toBe(0);
  expect(layout.zoom).toBeLessThan(60);
}

test("320px 空库可写便签，保留未提交文字，支持撤销、预览与桌面接续", async ({ page }) => {
  await start(page, 320, 690);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "写便签" }).tap();
  const field = dialog.getByLabel("便签内容");
  await expect(field).toBeFocused();
  await expect(dialog.getByRole("button", { name: "添加便签" })).toBeDisabled();
  await field.fill("离线阅读计划");
  await dialog.getByRole("button", { name: "关闭" }).tap();
  await page.getByRole("button", { name: "继续写便签" }).tap();
  await expect(field).toHaveValue("离线阅读计划");
  await dialog.getByRole("button", { name: "添加便签" }).tap();
  const item = page.locator(".canvas-free-item");
  await expect(item).toContainText("离线阅读计划");
  await item.tap();
  await expect(page.getByRole("button", { name: "连接到另一个元素" })).toHaveCount(0);
  await page.getByRole("button", { name: "撤销", exact: true }).tap();
  await expect(page.getByRole("button", { name: "写便签" })).toBeVisible();
  await page.getByRole("button", { name: "重做", exact: true }).tap();
  await expect(item).toHaveCount(1);
  await page.getByRole("button", { name: "预览", exact: true }).tap();
  await expect(page.locator(".canvas-mobile-tools")).toHaveCount(0);
  await page.getByRole("button", { name: "退出预览", exact: true }).tap();
  await page.getByRole("button", { name: "放大", exact: true }).tap();
  await page.getByRole("button", { name: "重置为 100%" }).tap();
  await expect(page.locator(".canvas-zoom-value")).toHaveText("100%");
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator(".canvas-mobile-tools")).toHaveCount(0);
  await expect(page.getByLabel("画布名称")).toBeEditable();
  await expect(item).toContainText("离线阅读计划");
});

for (const [width, height] of [[390, 844], [767, 390]]) {
  test(`手机 ${width}×${height} 从资料起步、连线、打开原文`, async ({ page }) => {
    await start(page, width, height);
    const dialog = page.getByRole("dialog");
    await page.getByRole("button", { name: "从资料库添加" }).tap();
    await dialog.getByLabel("搜索资料").fill("useEffect");
    await dialog.getByLabel(/预览资料：useEffect 完全指南/).tap();
    await dialog.getByRole("button", { name: "添加资料摘录" }).tap();
    const items = page.locator(".canvas-free-item");
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText("useEffect 完全指南");
    await page.getByRole("button", { name: "添加", exact: true }).tap();
    await dialog.getByRole("button", { name: "写便签" }).tap();
    await dialog.getByLabel("便签内容").fill("读完文章再试一下");
    await dialog.getByRole("button", { name: "添加便签" }).tap();
    await expect(items).toHaveCount(2);
    await expect(items.first()).toBeInViewport({ ratio: 0.95 });
    await expect(items.last()).toBeInViewport({ ratio: 0.95 });
    await items.first().tap();
    await page.getByRole("button", { name: "连接到另一个元素" }).tap();
    await items.last().tap();
    await expect(page.locator("[data-connector-id]")).toHaveCount(1);
    await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
    await page.getByRole("button", { name: "浏览便签 2" }).tap();
    await dialog.getByRole("button", { name: "读完文章再试一下" }).tap();
    await expect(items.last()).toBeInViewport({ ratio: 0.95 });
    await page.getByRole("button", { name: "来源 1" }).tap();
    const link = dialog.getByRole("link", { name: /useEffect 完全指南/ });
    await expect(link).toHaveAttribute("href", /^\/library\/[^?]+$/);
    await link.tap();
    await expect(page).toHaveURL(/\/library\//);
    await expect(page.getByRole("heading", { name: "useEffect 完全指南" }).first()).toBeVisible();
  });
}

test("资料读取失败后能在同一弹窗重试，不写入空摘录", async ({ page }) => {
  await start(page, 390, 844);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      if (String(input).includes("/api/library/items?")) {
        window.fetch = original;
        return new Response("unavailable", { status: 503 });
      }
      return original(input, init);
    };
  });
  await page.getByRole("button", { name: "从资料库添加" }).tap();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "重试" }).tap();
  await expect(dialog.getByLabel(/预览速记：/).first()).toBeVisible();
  await dialog.getByRole("button", { name: "关闭" }).tap();
  await expect(page.locator(".canvas-free-item")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "写便签" })).toBeVisible();
});
