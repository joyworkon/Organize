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

test("真实已删任务在侧栏和列表只出现一次，RPC 重试后能从原位恢复", async ({ page }) => {
  const { client, task } = await setup(page);
  const result = await client.rpc("mutate_trash", { p_action: "soft_delete", p_resource_type: "task", p_ids: [task] });
  expect(result.error).toBeNull();
  const api = "**/rest/v1/rpc/list_trashed_tasks*";
  await page.route(api, (route) => route.fulfill({ status: 400, json: { message: "暂时不可用" } }));
  await page.goto("/tasks?scope=trash");
  const main = page.locator("main");
  const failure = main.getByRole("alert").filter({ hasText: "已删除任务加载失败" });
  await expect(failure).toBeVisible();
  await expect(main.getByText("没有已删除的任务")).toHaveCount(0);
  await page.unroute(api);
  await failure.getByRole("button", { name: "重试" }).click();
  const restore = main.getByRole("button", { name: "恢复任务：周日计划" });
  await expect(restore).toHaveCount(1);
  const sidebar = page.locator(".organize-task-subnav-item:visible").filter({ hasText: "已删除任务" });
  await expect(sidebar).toHaveText("已删除任务1");
  await restore.click();
  await expect(main.getByText("没有已删除的任务")).toBeVisible();
  await expect(sidebar).toHaveText("已删除任务");
  const restored = await client.from("tasks").select("id, deleted_at").eq("id", task).single();
  expect(restored.data).toEqual({ id: task, deleted_at: null });

  expect((await client.rpc("mutate_trash", {
    p_action: "soft_delete", p_resource_type: "task", p_ids: [task],
  })).error).toBeNull();
  await page.goto("/trash");
  const tab = main.getByRole("tab", { name: "任务" });
  await tab.click();
  const action = main.getByRole("button", { name: "恢复：周日计划" });
  await expect(action).toBeEnabled();
  await page.route("**/api/trash", (route) => route.fulfill({ status: 500, json: { error: "暂时不可用" } }));
  await main.getByRole("button", { name: "刷新垃圾箱" }).click();
  const stale = main.getByRole("alert").filter({ hasText: "垃圾箱加载失败" });
  await expect(stale).toContainText("上次内容");
  await expect(action).toBeVisible();
  await expect(action).toBeDisabled();
  await page.unroute("**/api/trash");
  await stale.getByRole("button", { name: "重试" }).click();
  await expect(action).toBeEnabled();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await action.click();
  await expect(main.getByText("没有这类已删除内容")).toBeVisible();
});

test("日历标签失败不清筛选，任务搜索刷新失败保留结果和关键词", async ({ page }) => {
  const { user_id, tag, task, client } = await setup(page);
  expect((await client.from("task_tags").insert({ task_id: task, tag_id: tag })).error).toBeNull();
  const filterKey = "organize:calendar-filters:" + user_id;
  await page.evaluate(({ key, tagId }) => localStorage.setItem(key, JSON.stringify({ tagIds: [tagId] })),
    { key: filterKey, tagId: tag });
  const links = "**/rest/v1/task_tags?*";
  await page.route(links, (route) => route.fulfill({ status: 400, json: { message: "暂时不可用" } }));
  await page.goto("/tasks/calendar");
  const main = page.locator("main");
  const failure = main.getByRole("alert").filter({ hasText: "标签关联加载失败" });
  await expect(failure).toBeVisible();
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), filterKey)).toContain(tag);
  await page.unroute(links);
  await failure.getByRole("button", { name: "重试" }).click();
  await expect(main.getByRole("button", { name: /移除筛选条件.*亲子读物/ })).toBeVisible();

  await page.goto("/tasks/search?q=" + encodeURIComponent("亲子读物"));
  const match = main.getByRole("button", { name: /周日计划/ });
  await expect(match).toBeVisible();
  const tasks = "**/rest/v1/tasks?*";
  await page.route(tasks, (route) => route.fulfill({ status: 400, json: { message: "暂时不可用" } }));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("organize:tasks-changed")));
  const warning = main.getByRole("alert").filter({ hasText: "任务加载失败" });
  await expect(warning).toContainText("上次内容");
  await expect(match).toBeVisible();
  await expect(main.getByText("没有匹配任务")).toHaveCount(0);
  await page.unroute(tasks);
  await warning.getByRole("button", { name: "重试" }).click();
  await expect(warning).toHaveCount(0);
  await expect(main.getByRole("textbox", { name: "搜索任务" })).toHaveValue("亲子读物");
  await expect(match).toBeVisible();
});

test("打开第二批笔记再返回，保留分组、搜索、排序、视图、批次和滚动位置", async ({ page }) => {
  const { client, user_id, tag } = await setup(page);
  await page.setViewportSize({ width: 390, height: 750 });
  const group_id = randomUUID();
  const notes = Array.from({ length: 71 }, (_, index) => ({
    id: randomUUID(), user_id, title: "山间手记 " + String(index + 1).padStart(2, "0"),
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "一条弯曲的小路" }] }] },
  }));
  expect((await client.from("notes").insert(notes)).error).toBeNull();
  expect((await client.from("note_groups").insert({ id: group_id, user_id, name: "走过的地方" })).error).toBeNull();
  expect((await client.from("note_group_members")
    .insert(notes.slice(0, 70).map(({ id }) => ({ group_id, user_id, note_id: id })))).error).toBeNull();
  expect((await client.from("note_tags")
    .insert(notes.slice(1).map(({ id }) => ({ tag_id: tag, note_id: id })))).error).toBeNull();

  await page.goto("/notes");
  const main = page.locator("main");
  const search = main.getByRole("searchbox", { name: /搜索笔记/ });
  const groups = main.getByRole("button", { name: /笔记分组：/ });
  const display = main.getByRole("button", { name: /排序与视图/ });
  await expect(groups).toContainText("72");
  await groups.click();
  await page.getByRole("menuitemradio", { name: /走过的地方/ }).click();
  await main.getByRole("button", { name: "按标签筛选" }).click();
  await page.getByRole("button", { name: "亲子读物", exact: true }).click();
  await page.keyboard.press("Escape");
  for (const option of ["卡片视图", "标题", "升序"]) {
    await display.click();
    await page.getByRole("menuitemradio", { name: option, exact: true }).click();
  }
  await search.fill("山间");
  await main.getByRole("button", { name: /显示更多笔记.*60 \/ 69/ }).click();
  const target = main.getByRole("heading", { name: "山间手记 65" });
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(target).toBeInViewport();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(1000);
  await target.click();
  await expect(page).toHaveURL(new RegExp("/notes/" + notes[64].id));
  await expect(main.locator(".tiptap").first()).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue("山间");
  await expect(groups).toHaveAccessibleName(/走过的地方.*69/);
  await expect(display).toHaveAccessibleName(/标题.*升序.*卡片视图/);
  await expect(target).toBeInViewport();
  await expect.poll(() => page.evaluate((y) => Math.abs(scrollY - y), before)).toBeLessThan(4);
  await expect(main.getByRole("heading", { level: 3 })).toHaveCount(69);
});

test("速记第 501 条能从标签、关键词或来源定位，同微秒的 1001 条不重不漏", async ({ page }) => {
  const { client, user_id } = await setup(page);
  const prefix = randomUUID().slice(0, 24);
  const created_at = "2030-04-06T09:00:00.123456Z";
  const rows = Array.from({ length: 1001 }, (_, n) => ({
    id: prefix + String(n + 1).padStart(12, "0"), user_id, created_at,
    content: n === 500 ? "第 501 条独有的 Read 50%_片段" : `批次记录 ${n + 1}`,
    tags: n === 500 ? ["批次", "特选"] : ["批次"],
  }));
  expect((await client.from("memos").insert(rows)).error).toBeNull();
  const id = rows[500].id;
  const params = new URLSearchParams({ tag: "批次", limit: "500" });
  const ids: string[] = [];
  for (const expected of [500, 500, 1]) {
    const response = await page.request.get(`/api/memos?${params}`);
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["x-total-count"]).toBe("1001");
    const list = await response.json() as { id: string; created_at: string }[];
    expect(list).toHaveLength(expected);
    ids.push(...list.map((row) => row.id));
    const last = list.at(-1)!;
    expect(last.created_at).toContain(".123456");
    params.set("before", last.created_at);
    params.set("before_id", last.id);
  }
  expect(ids).toEqual(rows.map((row) => row.id).reverse());
  await expect((await page.request.get("/api/memos/tags")).json()).resolves.toContainEqual({ tag: "批次", count: 1001 });
  expect((await page.request.get("/api/memos?before_id=bad")).status()).toBe(400);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/library?view=memos");
  const target = page.locator(`#memo-${id}`);
  const cards = page.locator('[data-library-card="memo"]');
  const tags = page.getByRole("group", { name: "按速记标签筛选" });
  await expect(cards).toHaveCount(50);
  await expect(target).toHaveCount(0);
  await tags.getByRole("button", { name: /#特选/ }).click();
  await expect(target).toBeVisible();
  await expect(cards).toHaveCount(1);
  await tags.getByRole("button", { name: "全部" }).click();
  await expect(cards).toHaveCount(50);
  const search = page.getByPlaceholder("搜索速记（正文 / 标签）");
  await search.fill("read　%_ 特选");
  await expect(target).toBeVisible();
  await expect(cards).toHaveCount(1);
  await expect(tags.getByRole("button", { name: /#批次/ })).toHaveText("#批次1");
  await page.goto(`/library?view=memos&memo=${id}`);
  await expect(target).toBeInViewport();
  await expect(cards).toHaveCount(51);
  await page.getByRole("button", { name: "加载更早的速记" }).click();
  await expect(cards).toHaveCount(101);
  await expect(target).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  // 另一会话在首行之前新增一条。续页若只拼接旧快照，列表会一直漏掉它。
  const newer = randomUUID();
  expect((await client.from("memos").insert({
    user_id, id: newer, created_at: "2030-04-06T09:00:00.123457Z", content: "另一端新增的速记",
  })).error).toBeNull();
  await page.getByRole("button", { name: "加载更早的速记" }).click();
  await expect(cards).toHaveCount(151);
  await expect(page.locator(`#memo-${newer}`)).toHaveCount(1);
  // 同步事件刷新分页外目标，不能继续显示旧正文。
  const edited = "另一端改写了原件";
  expect((await client.from("memos").update({ content: edited }).eq("id", id)).error).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("organize:memos-synced")));
  await expect(target).toContainText(edited);
  // 没有收到同步通知时，续页发现总数变化也要重新确认深链。
  expect((await client.rpc("mutate_trash", { p_action: "soft_delete", p_resource_type: "memo", p_ids: [id] })).error).toBeNull();
  await page.getByRole("button", { name: "加载更早的速记" }).click();
  await expect(target).toHaveCount(0);
  await expect(cards).toHaveCount(200);
});
