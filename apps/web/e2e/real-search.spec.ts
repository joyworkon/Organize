import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// 下列场景会注入延迟与错误响应，避免离线缓存层截获测试路由。
test.use({ serviceWorkers: "block" });

const backend = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
test.skip(process.env.REAL_DB_E2E !== "1" || process.env.COLLAB_E2E !== "1", "需要本地 Supabase 和真实后端构建");

async function setup(page: Page) {
  expect(new URL(backend).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  const client = createClient(backend, key);
  const email = `search-${randomUUID()}@real.test`;
  const password = randomUUID();
  const { data, error } = await client.auth.signUp({ email, password });
  expect(error).toBeNull();
  const user_id = data.user!.id;
  const note = randomUUID();
  const tag = randomUUID();
  const block = randomUUID();
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/login");
  await page.getByPlaceholder("邮箱地址").fill(email);
  await page.getByPlaceholder("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  const content = { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "不相干的开头。".repeat(40) }] },
    { type: "paragraph", attrs: { id: block }, content: [
      { type: "text", text: "这里是纸上" },
      { type: "text", text: "航线", marks: [{ type: "bold" }] },
      { type: "text", text: "。时钟_100%(v1),完成。" },
    ] },
  ] };
  expect((await client.from("notes").insert({ user_id, id: note, title: "海边的书", content })).error).toBeNull();
  expect((await client.from("tags").insert({ user_id, id: tag, name: "亲子读物" })).error).toBeNull();
  expect((await client.from("note_tags").insert({ note_id: note, tag_id: tag })).error).toBeNull();
  expect((await client.from("lessons").insert({ user_id, title: "晚间回顾", content: {
    type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "黄昏时分" }] }],
  } })).error).toBeNull();
  const article = randomUUID(), task = randomUUID(), memo = randomUUID();
  expect((await client.from("reading_items").insert({
    user_id, id: article, url: "https://example.com/" + article, title: "沿岸旅行", excerpt: "海浪拍打。".repeat(45) + "红色灯塔。",
  })).error).toBeNull();
  expect((await client.from("tasks").insert({ user_id, id: task, title: "周日计划", description: "晒好的海盐" })).error).toBeNull();
  expect((await client.from("memos").insert({ user_id, id: memo, content: "今天的观察\n小船靠岸" })).error).toBeNull();
  return { note, tag, task, memo, article, block, client, user_id };
}

test("面板按真实查询命中内容，换词忽略迟到结果，失败可重试", async ({ page }) => {
  const { block, note } = await setup(page);
  await page.getByRole("button", { name: "搜索全部内容", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "搜索与快捷操作" });
  const input = dialog.getByRole("combobox");
  const result = dialog.getByRole("option");

  const rpc = "**/rest/v1/rpc/search_personal_content";
  // 暂停旧词的结果。即使它在新词之后才返回也不能修改列表。
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => { resume = resolve; });
  await page.route(rpc, async (route) => {
    if (route.request().postDataJSON()?.p_query === "纸上航线") await paused;
    await route.continue();
  });
  const started = page.waitForRequest((req) => req.url().includes("/rpc/search_personal_content")
    && req.postDataJSON()?.p_query === "纸上航线");
  await input.fill("纸上航线");
  await started;
  await input.fill("红色灯塔");
  await expect(result).toContainText("沿岸旅行");
  await expect(result.locator("mark")).toHaveText("红色灯塔");
  resume();
  await page.waitForTimeout(500);
  await expect(result).toContainText("沿岸旅行");
  await expect(dialog.getByText(/未找到|搜索失败/)).toHaveCount(0);

  await page.unroute(rpc);
  await page.route(rpc, (route) => route.fulfill({ status: 500, json: { message: "模拟未能查询" } }));
  await input.fill("晒好的海盐");
  await expect(dialog.getByRole("alert")).toContainText("搜索失败");
  await expect(result).toHaveCount(0);
  await expect(dialog.getByText("未找到相关内容")).toHaveCount(0);
  await page.unroute(rpc);
  await dialog.getByRole("button", { name: "重试" }).click();
  await expect(result).toContainText("周日计划");
  await expect(result.locator("mark")).toHaveText("晒好的海盐");
  await input.fill("小船靠岸");
  await expect(result).toContainText("今天的观察");
  await expect(result.locator("mark")).toHaveText("小船靠岸");
  await expect(result).toBeInViewport();
  await input.fill("黄昏时分");
  await expect(result).toContainText("晚间回顾");
  await expect(result.locator("mark")).toHaveText("黄昏时分");
  await input.fill("时钟_100%(v1),");
  await expect(result).toContainText("海边的书");
  await input.fill("纸上航线");
  await expect(result.locator("mark")).toHaveText("纸上航线");
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp("/notes/" + note + "#block-" + block + "$"));
  await expect(page.locator(".tiptap.organize-editor")).toContainText("纸上航线", { timeout: 30000 });
});

test("笔记列表加载失败与空结果区分，恢复后标签和正文可一起匹配", async ({ page }) => {
  await setup(page);
  const failRefresh = () => page.route("**/rest/v1/notes?*", async (route) => {
    if (decodeURIComponent(route.request().url()).includes("reading_item:reading_items")) {
      await route.fulfill({ status: 500, json: { message: "本次测试查询失败" } });
    } else await route.continue();
  });
  await failRefresh();
  await page.goto("/notes");
  const main = page.locator("main");
  await expect(main.getByText("笔记列表加载失败")).toBeVisible();
  await expect(main.getByText("还没有笔记")).toHaveCount(0);
  await page.unroute("**/rest/v1/notes?*");
  await main.getByRole("button", { name: "重试", exact: true }).last().click();
  const title = main.getByText("海边的书", { exact: true }).first();
  await expect(title).toBeVisible();
  const input = main.getByRole("searchbox", { name: /搜索笔记/ });
  const rpc = "**/rest/v1/rpc/note_body_matches*";
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => { resume = resolve; });
  let settled!: () => void;
  const done = new Promise<void>((resolve) => { settled = resolve; });
  await page.route(rpc, async (route) => {
    if (!route.request().postDataJSON().p_terms.includes("旧词")) return route.continue();
    await paused;
    // 客户端已取消的请求在 Chromium 中可能已经终止，不再二次放行。
    if (!route.request().failure()) await route.continue();
    settled();
  });
  const started = page.waitForRequest((r) => r.url().includes("/rpc/note_body_matches")
    && r.postDataJSON().p_terms.includes("旧词"));
  await input.fill("旧词");
  await started;
  await input.fill("海边的书");
  await expect(title).toBeVisible();
  resume();
  await done;
  await expect(title).toBeVisible();
  await page.unroute(rpc);
  await page.route(rpc, (route) => route.fulfill({ status: 500, json: { message: "模拟正文检索失败" } }));
  await input.fill("亲子读物 纸上航线");
  await expect(main.getByText("笔记搜索失败")).toBeVisible();
  await expect(main.getByText("没有找到匹配的笔记")).toHaveCount(0);
  await expect(title).toHaveCount(0);
  await page.unroute(rpc);
  await main.getByRole("button", { name: "重试", exact: true }).last().click();
  await expect(main.locator("mark").filter({ hasText: "纸上航线" }).first()).toBeVisible();
  await expect(title).toBeVisible();
  await failRefresh();
  await page.evaluate(() => window.dispatchEvent(new Event("organize:notes-changed")));
  await expect(main.getByRole("alert")).toContainText("正在显示上次加载的内容");
  await expect(title).toBeVisible();
  await expect(main.getByText("笔记列表加载失败")).toHaveCount(0);
  await page.unroute("**/rest/v1/notes?*");
  await main.getByRole("alert").getByRole("button", { name: "重试" }).click();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await expect(title).toBeVisible();
  await input.fill("毫无关联的词");
  await expect(main.getByText("没有找到匹配的笔记")).toBeVisible();
});

test("手机任务链接请求失败保留导航和唯一重试，恢复后能打开目标并返回", async ({ page }) => {
  const { task } = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const root = page.locator("main");
  const nav = page.getByRole("button", { name: "打开导航", exact: true });
  const api = "**/rest/v1/tasks?*";
  let failed = true;
  await page.exposeFunction("allowTaskRetry", () => { failed = false; });
  for (const [path, label] of [["/tasks/calendar", "返回日历"], ["/tasks", "返回任务列表"]]) {
    // 挂载时可能有后台刷新。保持故障直到用户真的点击重试，不能在点击前就让刷新恢复详情。
    failed = true;
    await page.route(api, (route) => failed
      ? route.fulfill({ status: 403, json: { message: "模拟任务读取失败" } })
      : route.continue());
    const base = path + "?scope=all";
    await page.goto(base + "&task=" + task);
    const alert = root.getByRole("alert").filter({ hasText: "任务加载失败" });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("button", { name: label })).toBeVisible();
    await expect(nav).toBeVisible();
    const retry = root.getByRole("button", { name: "重试", exact: true });
    await expect(retry).toHaveCount(1);
    await page.evaluate(() => document.addEventListener("click", (event) => {
      if ((event.target as Element).closest("button")?.textContent === "重试") {
        void (window as typeof window & { allowTaskRetry: () => Promise<void> }).allowTaskRetry();
      }
    }, { capture: true }));
    await retry.click();
    await expect(root.locator(".organize-task-detail")).toBeVisible();
    await page.unroute(api);
    await expect(alert).toHaveCount(0);
    await expect(nav).toBeHidden();
    await root.getByRole("button", { name: "关闭任务详情" }).click();
    await expect(page).toHaveURL(base);
    await expect(nav).toBeVisible();
  }
});
