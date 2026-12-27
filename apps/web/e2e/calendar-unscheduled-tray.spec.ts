import { expect, test, type Page } from "@playwright/test";

/**
 * 未排期任务托盘：从仪表盘「快速记录」建无日期待办，再经 SPA 导航进日历
 * （mockDb 在浏览器内存里，page.goto 整页刷新会丢数据，全程只能点链接走客户端路由）。
 */

async function createUnscheduledTask(page: Page, title: string) {
  await page.goto("/");
  const capture = page.getByRole("textbox", { name: "快速记录", exact: true });
  await expect(capture).toBeVisible();
  await capture.fill(`待办：${title}`);
  await page.getByRole("button", { name: "保存为待办", exact: true }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
}

async function openCalendar(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date(2026, 9, 21, 12));
  await page.addInitScript(() => {
    localStorage.setItem("organize:onboarded", "1");
    localStorage.setItem("organize-theme", "light");
  });
  await createUnscheduledTask(page, "托盘排期验证");
  await page.getByRole("link", { name: "全部待办", exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?scope=all$/);
  await page.getByRole("tab", { name: "日历", exact: true }).click();
  await expect(page.locator(".organize-calendar-screen .animate-spin")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
}

async function openTray(page: Page) {
  await page.getByRole("button", { name: "未排期任务", exact: true }).click();
  const tray = page.locator("[data-calendar-unscheduled-tray]");
  await expect(tray).toBeVisible();
  return tray;
}

/** 从托盘拖任务到目标点；松手前先等落点预览出现（保证最后一次落点已上报页面）。 */
async function dragTrayRow(page: Page, title: string, to: { x: number; y: number }) {
  const row = page.locator(`[data-unscheduled-task-id]:has-text("${title}")`);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
}

test("托盘拖入月格：任务排到该日全天并从托盘消失；Esc 中途取消不改数据", async ({ page }) => {
  await openCalendar(page);
  const tray = await openTray(page);
  const title = "托盘排期验证";
  await expect(tray.getByText(title, { exact: true })).toBeVisible();

  // 拖到 10月27日 月格：出现同风格落点幽灵条，松手后排成全天任务
  const cell = await page.getByRole("gridcell", { name: "10月27日", exact: true }).boundingBox();
  await dragTrayRow(page, title, { x: cell!.x + cell!.width / 2, y: cell!.y + cell!.height * 0.6 });
  await expect(page.locator('[data-drop-placeholder-source="tray"]')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText("已排到 10月27日", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "撤销", exact: true })).toBeVisible();
  const bar = page.locator('[data-calendar-surface="month"] [data-calendar-task-id]', { hasText: title });
  await expect(bar).toHaveCount(1);
  await expect(tray.getByText(title, { exact: true })).toHaveCount(0);

  // 撤销：任务回到托盘、月格条消失
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(bar).toHaveCount(0);
  await expect(tray.getByText(title, { exact: true })).toBeVisible();

  // 拖到 10月28日 途中按 Esc：预览消失、松手不落盘、托盘里还在
  const escCell = await page.getByRole("gridcell", { name: "10月28日", exact: true }).boundingBox();
  await dragTrayRow(page, title, { x: escCell!.x + escCell!.width / 2, y: escCell!.y + escCell!.height * 0.6 });
  await expect(page.locator('[data-drop-placeholder-source="tray"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-drop-placeholder-source="tray"]')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByText("已排到 10月28日", { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-calendar-surface="month"] [data-calendar-task-id]', { hasText: title })).toHaveCount(0);
  await expect(tray.getByText(title, { exact: true })).toBeVisible();
});

test("托盘拖入周视图时间格：排成 14:00 定时任务，撤销后恢复未排期", async ({ page }) => {
  await openCalendar(page);
  await page.getByRole("button", { name: "周", exact: true }).click();
  await expect(page.getByRole("heading", { name: "10月19日 - 25日", exact: true })).toBeVisible();
  const tray = await openTray(page);
  const title = "托盘排期验证";

  // 时间网格先滚到 07:00，再把任务拖到 10月22日 列的 14:00 槽位（日期键月份 0 起）
  const column = page.locator('[data-time-grid-day="2026-9-22"]');
  await column.evaluate((element) => {
    element.closest(".overflow-y-auto")!.scrollTop = 7 * 56;
  });
  const rect = (await column.boundingBox())!;
  await dragTrayRow(page, title, { x: rect.x + rect.width / 2, y: rect.y + 14 * 56 });
  await expect(page.locator('[data-drop-placeholder-source="tray"]')).toBeVisible();
  await page.mouse.up();

  await expect(page.getByText("已排到 10月22日 14:00", { exact: true })).toBeVisible();
  const block = column.locator("button[data-calendar-task-id]", { hasText: title });
  await expect(block).toHaveCount(1);
  await expect(tray.getByText(title, { exact: true })).toHaveCount(0);

  // 撤销：定时块消失、任务回到托盘
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(block).toHaveCount(0);
  await expect(tray.getByText(title, { exact: true })).toBeVisible();
});

test("托盘与详情按工作区让位，跨断点返回仍保留月份、查询和开关", async ({ page }) => {
  await openCalendar(page);
  const month = page.locator(".organize-task-month-view");
  const detail = page.locator(".organize-task-detail");
  const tray = await openTray(page);
  await page.locator(".task-calendar-header").getByLabel("下一页", { exact: true }).click();
  await expect(page.locator(".task-calendar-header h2")).toContainText("11月");
  await tray.getByPlaceholder("搜索未排期任务").fill("排期验证");
  await tray.getByRole("button", { name: "排期任务：托盘排期验证" }).press("Enter");
  await expect(detail).toBeVisible();
  for (const width of [1440, 1200, 1199, 1024, 768, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => {
      const body = await page.locator(".organize-calendar-screen").evaluate((el) => el.clientWidth);
      const display = (await month.boundingBox())?.width ?? 0;
      const pane = (await detail.boundingBox())?.width ?? 0;
      const docked = await tray.isVisible();
      if (body < 910) return !docked && !display && pane === body;
      return display >= 490 && pane >= 420 && docked === (body >= 1198);
    }).toBe(true);
  }
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(month).toBeHidden();
  // 旧三栏会在重排前短暂把日历挤成 0 宽，需要确认详情已真正用满工作区。
  await expect.poll(() => detail.evaluate((el) => el.clientWidth === el.parentElement?.clientWidth)).toBe(true);
  await page.keyboard.press("y");
  await detail.getByRole("button", { name: "关闭任务详情" }).click();
  await expect(page.locator(".task-calendar-header h2")).toContainText("11月");
  await expect(page.getByRole("button", { name: "月", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "未排期任务", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "未排期任务" });
  await expect(sheet.getByPlaceholder("搜索未排期任务")).toHaveValue("排期验证");
  await sheet.getByText("托盘排期验证", { exact: true }).click();
  await expect(detail).toBeVisible();
  await expect(sheet).toBeHidden();
  await detail.getByRole("button", { name: "关闭任务详情" }).click();
  await expect(sheet.getByPlaceholder("搜索未排期任务")).toHaveValue("排期验证");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(tray.getByPlaceholder("搜索未排期任务")).toHaveValue("排期验证");
  await expect(page.locator(".task-calendar-header h2")).toContainText("11月");
});

test("手机失效链接可返回和重试，只有打开详情才隐藏导航", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  const nav = page.getByRole("button", { name: "打开导航", exact: true });
  for (const [path, bad, label] of [
    ["/tasks/calendar", "missing", "返回日历"],
    ["/tasks/calendar", "task-deleted-1", "返回日历"],
    ["/tasks", "missing", "返回任务列表"],
  ]) {
    const base = path + "?scope=all";
    await page.goto(base + "&task=" + bad);
    const warning = page.locator("main").getByRole("alert").filter({ hasText: label });
    await expect(warning).toBeVisible();
    await expect(nav).toBeVisible();
    if (bad === "missing" && path === "/tasks/calendar") {
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expect.poll(() => page.locator(".task-calendar-header").evaluate((header) => {
          const { left, right } = header.getBoundingClientRect();
          return Array.from(header.querySelectorAll("button")).every((button) => {
            const rect = button.getBoundingClientRect();
            return rect.left >= left - 1 && rect.right <= right + 1 && rect.height >= 44;
          });
        })).toBe(true);
      }
    }
    await warning.getByRole("button", { name: "重试" }).click();
    await expect(warning).toBeVisible();
    await warning.getByRole("button", { name: label }).click();
    await expect(page).toHaveURL(base);
    await expect(warning).toBeHidden();
    await expect(nav).toBeVisible();
  }
  await page.goto("/tasks/calendar?scope=all&task=task-1");
  await expect(page.locator(".organize-task-detail")).toBeVisible();
  await expect(nav).toBeHidden();
  await page.setViewportSize({ width: 320, height: 844 });
  const close = page.getByRole("button", { name: "关闭任务详情" });
  await expect.poll(() => close.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44 && rect.right <= innerWidth;
  })).toBe(true);
  await close.click();
  await expect(nav).toBeVisible();
  await expect(page.locator(".task-workspace-tabs")).toBeVisible();
});
