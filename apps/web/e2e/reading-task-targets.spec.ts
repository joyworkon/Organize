import { expect, test, type Locator } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
});

test("有无封面标题齐头，行内菜单与整行链接分开", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto("/library?view=reading");
  const rows = page.locator("#library-panel .reading-list-row");
  const covered = rows.filter({ has: page.locator("img") }).first();
  const plain = rows.filter({ hasNot: page.locator("img") }).first();
  await expect(covered.locator("img")).toBeVisible();
  await expect(plain.getByRole("heading")).toBeVisible();
  const heading = (row: Locator) => row.getByRole("heading").boundingBox();
  const title = (await heading(covered))!;
  expect(title.x).toBe((await heading(plain))!.x);
  expect((await covered.locator("img").boundingBox())!.x).toBeGreaterThanOrEqual(title.x + title.width);
  const link = covered.getByRole("link");
  await expect(link).toHaveAccessibleName((await covered.getByRole("heading").innerText()).trim());
  await expect(link.locator("button")).toHaveCount(0);
  const href = await link.getAttribute("href");
  await link.press("Enter");
  await expect.poll(() => new URL(page.url()).pathname).toBe(href);
});

async function checkTarget(target: Locator) {
  await expect(target).toBeVisible();
  await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect.poll(() => target.evaluate((el) => {
    const { x, y, width: w, height: h } = el.getBoundingClientRect();
    if (w < 44 || h < 44) return false;
    // 逐条验证四边与中心点的实际归属，防止透明热区压在相邻按钮上。
    return [[2, h / 2], [w - 2, h / 2], [w / 2, 2], [w / 2, h - 2], [w / 2, h / 2]]
      .every(([dx, dy]) => el.contains(document.elementFromPoint(x + dx, y + dy)));
  })).toBe(true);
}

// 使用实测样式逐层合成，半透明边框不能按不透明原色通过。
async function checkContrast(target: Locator, property: "color" | "borderLeftColor") {
  await expect.poll(() => target.evaluate((el, key) => {
    const rgba = (value: string) => value.match(/[\d.]+/g)!.map(Number);
    const mix = (fg: number[], bg: number[]) => {
      const alpha = fg[3] ?? 1;
      return fg.slice(0, 3).map((c, i) => c * alpha + bg[i] * (1 - alpha));
    };
    function background(element: Element): number[] {
      const fill = rgba(getComputedStyle(element).backgroundColor);
      return fill.length === 3 ? fill : mix(fill, element.parentElement ? background(element.parentElement) : [255, 255, 255]);
    }
    const luminance = (rgb: number[]) => rgb.reduce((sum, channel, i) => {
      const c = channel / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
    const bg = background(el);
    const text = luminance(mix(rgba(getComputedStyle(el)[key]), bg));
    const surface = luminance(bg);
    return (Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05);
  }, property)).toBeGreaterThanOrEqual(3);
}

test.describe("触屏独立操作", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("文章状态、更多和标签按钮在手机与触屏平板上能独立点到", async ({ page }) => {
    await page.goto("/library?view=reading");
    const row = page.locator(".reading-list-row").filter({ hasText: "useEffect 完全指南" });
    const state = row.getByTitle("点击切换状态");
    for (const width of [1024, 320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await checkTarget(row.getByRole("button", { name: /文章操作/ }));
      if (width === 1024) {
        const favorite = row.getByRole("button", { name: "取消收藏" });
        await checkTarget(favorite);
        await expect(favorite).toHaveAttribute("aria-pressed", "true");
        await checkContrast(favorite, "color");
      }
      await checkTarget(state);
    }
    await expect(state).toHaveText("在读");
    await state.tap({ position: { x: 22, y: 3 } });
    await expect(state).toHaveText("已读");
    expect(new URL(page.url()).pathname).toBe("/library");
    // 点摘要也能打开整行链接，不要求瞄准标题。
    const excerpt = (await row.locator("p").boundingBox())!;
    await page.touchscreen.tap(excerpt.x + 10, excerpt.y + 8);
    const remove = page.getByRole("button", { name: /^移除标签 / }).first();
    const add = page.getByRole("button", { name: "标签", exact: true });
    await checkTarget(remove);
    await checkContrast(remove, "color");
    await checkTarget(add);
    await remove.tap({ position: { x: 41, y: 22 } });
    await expect(remove).toHaveCount(0);
    await expect(add).toHaveAttribute("aria-expanded", "false");
  });

  test("任务的批量选择、完成、标题、日期与关联笔记在窄屏也互不遮挡", async ({ page }) => {
    await page.goto("/tasks?scope=all");
    const main = page.locator("main");
    const title = "统一图标资产到设计系统";
    const done = main.getByRole("checkbox", { name: "完成任务：" + title });
    await expect(done).toHaveAttribute("aria-checked", "false");
    await checkContrast(done.locator("[data-task-mark]"), "borderLeftColor");
    await main.getByRole("button", { name: "多选批量操作" }).tap();
    const select = page.getByRole("checkbox", { name: "选择任务 " + title });
    const row = main.locator(".task-list-row").filter({ has: select });
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await checkTarget(done);
      await checkTarget(row.getByRole("button", { name: title }));
      await checkTarget(row.getByRole("button", { name: "打开关联便签" }));
      await checkTarget(row.locator('.task-row-tools button[aria-haspopup="dialog"]'));
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await select.tap();
    await expect(select).toHaveAttribute("aria-checked", "true");
    await expect(done).toHaveAttribute("aria-checked", "false");
    await done.tap({ position: { x: 2, y: 22 } });
    await expect(done).toHaveAttribute("aria-checked", "true");
    await expect(main.locator(".organize-task-detail")).toHaveCount(0);
  });
});
