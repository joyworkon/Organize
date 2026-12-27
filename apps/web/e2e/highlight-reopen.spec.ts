import { expect, test, type Page } from "@playwright/test";
import { lines, quote, selectPassage, title } from "./highlight-fixture";

async function openArticle(page: Page) {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/library");
  const input = page.getByLabel("资料库统一输入");
  await input.fill([title, ...lines].join("\n\n"));
  await input.press("Enter");
  await page.getByRole("heading", { name: title, exact: true }).first().click();
  await expect(page.locator(".reader-content p").filter({ hasText: quote })).toHaveCount(2);
}

test("第二处重复句的高亮在列表重入、专注阅读与清单回跳后保持原位", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  await openArticle(page);
  await selectPassage(page, 1);
  await page.getByTitle("yellow高亮").click();
  const mark = page.locator(".reader-content mark[data-highlight-id]");
  await expect(mark).toHaveText(quote);
  const id = await mark.getAttribute("data-highlight-id");
  await page.getByRole("link", { name: "返回阅读列表" }).click();
  await page.getByRole("heading", { name: title, exact: true }).first().click();
  await expect(mark).toHaveAttribute("data-highlight-id", id!);
  const paragraphs = page.locator(".reader-content p").filter({ hasText: quote });
  await expect(paragraphs.nth(0).locator("mark")).toHaveCount(0);
  await expect(paragraphs.nth(1).locator("mark")).toHaveText(quote);
  await page.getByTitle("专注", { exact: true }).click();
  await expect(page.locator(".reader-content").last().locator("mark")).toHaveText(quote);
  await page.keyboard.press("Escape");
  await expect(page.locator(".reader-content")).toHaveCount(1);
  await page.getByTitle("高亮", { exact: true }).click();
  await page.getByRole("button", { name: quote, exact: true }).click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveAttribute("data-highlight-id", id!);
});

test("窄屏选区菜单完整可点，开关速读和清单删除不改变原文", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openArticle(page);
  const initial = await page.locator(".reader-content").textContent();
  await selectPassage(page, 1);
  const add = page.getByTitle("green高亮");
  await expect(add).toBeInViewport({ ratio: 1 });
  await expect(page.getByTitle("复制", { exact: true }).filter({ visible: true })).toBeInViewport({ ratio: 1 });
  // 模拟图片加载或字号变化导致的上文重排，菜单不能挡住选中的那一行。
  await page.locator(".reader-content").evaluate((root) => {
    root.querySelector("p")!.style.marginBottom = "90px";
  });
  const distance = () => add.evaluate((button) => {
    const selection = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    const menu = button.parentElement!.parentElement!.getBoundingClientRect();
    return Math.round(selection.top - menu.bottom);
  });
  await expect.poll(distance).toBe(12);
  // 祖先容器位移不改变选区自身的宽高，ResizeObserver 不一定收到通知。
  await page.locator(".reader-content").evaluate(async (root) => {
    const wrapper = root.parentElement!;
    wrapper.style.transition = "padding-top 150ms";
    wrapper.style.paddingTop = "48px";
    await Promise.all(wrapper.getAnimations().map((animation) => animation.finished));
  });
  await expect.poll(distance).toBe(12);
  await add.click();
  const mark = page.locator(".reader-content mark.hl-green");
  await expect(mark).toHaveText(quote);
  const tools = page.getByRole("button", { name: "阅读工具", exact: true });
  for (const name of ["开启速读", "关闭速读"]) {
    await tools.click();
    await page.getByRole("menuitem", { name }).click();
    await expect(mark).toHaveText(quote);
  }
  await tools.click();
  await page.getByRole("menuitem", { name: /高亮与摘记/ }).click();
  await page.getByTitle("删除高亮").filter({ visible: true }).click();
  await expect(mark).toHaveCount(0);
  await expect(page.locator(".reader-content")).toHaveText(initial!);
});
