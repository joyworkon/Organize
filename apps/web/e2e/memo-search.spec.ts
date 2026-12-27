import { expect, test, type Page } from "@playwright/test";

async function start(page: Page, route = "/library?view=memos") {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto(route);
  await expect(page.locator('[data-library-card="memo"]').first()).toBeVisible();
  return page.getByPlaceholder("搜索速记（正文 / 标签）");
}

test("速记筛选识别旧书签，修改和删除后同步刷新标签与总数", async ({ page }) => {
  const search = await start(page, "/memos?tag=阅读方法");
  const cards = page.locator('[data-library-card="memo"]');
  const strip = page.getByRole("group", { name: "按速记标签筛选" });
  await expect(strip.getByTitle("#阅读方法")).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(1);
  await cards.getByRole("button", { name: "编辑这条速记" }).click();
  await cards.locator("textarea").fill("故事里的鲸鱼 #海洋");
  await cards.getByRole("button", { name: "保存" }).click();
  await expect(strip.getByTitle("#海洋")).toHaveText("#海洋1");
  await expect(cards).toHaveCount(0);
  await strip.getByTitle("#海洋").click();
  await expect(cards).toContainText("故事里的鲸鱼");
  await search.fill("鲸鱼 海洋");
  await expect(page.getByText("已同步 1 条", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await cards.getByRole("button", { name: "删除这条速记" }).click();
  await expect(page.getByText("已同步 0 条", { exact: true })).toBeVisible();
  await expect(cards).toHaveCount(0);
  await expect(strip.getByTitle("#海洋")).toHaveText("#海洋0");
  await strip.getByRole("button", { name: "全部" }).click();
  await search.clear();
  await expect(cards).toHaveCount(3);
  await expect(strip.getByTitle("#海洋")).toHaveCount(0);
});

test("快速换词丢弃慢响应，失败时标记已加载范围并允许重试", async ({ page }) => {
  const search = await start(page);
  await page.evaluate(() => {
    const original = window.fetch;
    let fail = true;
    window.fetch = async (input, init) => {
      const url = new URL(String(input), location.href);
      if (url.pathname !== "/api/memos") return original(input, init);
      if (url.searchParams.get("q") === "阅读") {
        document.body.dataset.slow = "start";
        await new Promise((resolve) => setTimeout(resolve, 900));
        document.body.dataset.slow = "end";
      }
      if (fail && url.searchParams.get("q") === "图标") {
        fail = false;
        return new Response("unavailable", { status: 503 });
      }
      return original(input, init);
    };
  });
  await search.fill("阅读");
  await expect(page.locator("body")).toHaveAttribute("data-slow", "start");
  await search.fill("图标 Cairn");
  const cards = page.locator('[data-library-card="memo"]');
  await expect(cards).toContainText("图标不统一");
  await expect(page.locator("body")).toHaveAttribute("data-slow", "end");
  await expect(cards).toHaveCount(1);
  await search.fill("图标");
  await expect(page.getByRole("alert").filter({ hasText: "全库查询失败" })).toBeVisible();
  await expect(cards).toContainText("图标不统一");
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await expect(page.getByText(/全库查询失败/)).toHaveCount(0);
  await expect(cards).toContainText("图标不统一");
});

test("手机筛选包含待同步记录并移除云端重复项，切换条件后仍可找回", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const search = await start(page);
  await page.evaluate(() => {
    const op = (id: string, content: string) => ({ op_id: id, memo: { id, content }, created_at: Date.now() });
    localStorage.setItem("organize:offline:memo-creates:v1:mock-user-0001", JSON.stringify([
      op("mock-memo-1", "已经入库的队列副本 #阅读方法"), op("pending", "手机上的鲸鱼 #海洋"),
    ]));
    window.dispatchEvent(new Event("organize:memo-queued"));
  });
  const pending = page.getByRole("region", { name: "待同步速记" });
  await expect(pending).toContainText("手机上的鲸鱼");
  await expect(pending).not.toContainText("队列副本");
  await page.getByRole("group", { name: "按速记标签筛选" }).getByTitle("#海洋").click();
  await expect(page.locator('[data-library-card="memo"]')).toHaveCount(1);
  await expect(page.getByText("没有带 #海洋 的速记")).toHaveCount(0);
  await search.fill("图标");
  await expect(pending).toHaveCount(0);
  await search.fill("鲸鱼 海洋");
  await expect(pending).toContainText("手机上的鲸鱼");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test("标签续页失败可从原游标重试，不跳过相同时间写入的其他条目", async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    const created = await Promise.all(Array.from({ length: 57 }, (_, i) => fetch("/api/memos", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: `分页 ${i} #成批写入` }),
    })));
    if (created.some((res) => !res.ok)) throw new Error("写入模拟数据失败");
    const original = window.fetch;
    let fail = true;
    window.fetch = async (input, init) => {
      if (fail && String(input).includes("before_id=")) {
        fail = false;
        return new Response("unavailable", { status: 503 });
      }
      return original(input, init);
    };
    window.dispatchEvent(new Event("organize:memos-synced"));
  });
  await page.getByRole("group", { name: "按速记标签筛选" }).getByTitle("#成批写入").click();
  const cards = page.locator('[data-library-card="memo"]');
  await expect(page.getByText("已同步 57 条，已显示 50 条")).toBeVisible();
  await page.getByRole("button", { name: "加载更早的速记" }).click();
  await expect(cards).toHaveCount(50);
  await page.getByRole("button", { name: "重试加载" }).click();
  await expect(cards).toHaveCount(57);
  expect(await cards.evaluateAll((nodes) => new Set(nodes.map((el) => el.id)).size)).toBe(57);
  await expect(page.getByRole("button", { name: "加载更早的速记" })).toHaveCount(0);
});
