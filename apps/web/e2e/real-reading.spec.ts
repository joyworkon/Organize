import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { lines, quote, selectPassage, title } from "./highlight-fixture";
import { PUBLIC_PREVIEW_MARKER } from "../lib/reading/source";

const backend = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
test.skip(process.env.REAL_DB_E2E !== "1" || process.env.COLLAB_E2E !== "1",
  "需要本地 Supabase 与真实后端构建");

async function setup(page: Page) {
  expect(new URL(backend).hostname).toMatch(/^(127\.0\.0\.1|localhost)$/);
  const client = createClient(backend, key);
  const email = `reading-${randomUUID()}@real.test`;
  const password = randomUUID();
  const { data, error } = await client.auth.signUp({ email, password });
  expect(error).toBeNull();
  const userId = data.user!.id;
  const article = randomUUID();
  const insert = () => client.from("reading_items").insert({
    id: article, user_id: userId, url: "https://example.com/" + article, title,
    content: lines.map((text) => `<p>${text}</p>`).join(""),
  });
  // 隔离栈里 Auth 与 PostgREST 的时钟偶发跨秒，只有签发时间尚未生效时才重试。
  await expect.poll(async () => {
    const { error } = await insert();
    if (error && (error.code !== "PGRST303" || error.message !== "JWT issued at future")) throw error;
    return error;
  }, { timeout: 3000 }).toBeNull();
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/login");
  await page.getByPlaceholder("邮箱地址").fill(email);
  await page.getByPlaceholder("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.goto("/library/" + article);
  await expect(page.locator(".reader-content p").filter({ hasText: quote })).toHaveCount(2);
  return { article, client, userId };
}

test("刷新与笔记回跳保留第二处高亮，重抓删除该段不误标第一处，可以手动重定位", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  const { article, client } = await setup(page);
  await selectPassage(page, 1);
  await page.getByTitle("另建独立笔记").click();
  await page.waitForURL(/\/notes\/[^/?#]+/);
  const noteId = new URL(page.url()).pathname.split("/").pop()!;
  const { data: saved, error } = await client.from("highlights").select("*")
    .eq("reading_item_id", article).single();
  expect(error).toBeNull();
  expect(saved).toMatchObject({ content: quote, note_id: noteId });
  expect(saved.anchor_offset).toBeGreaterThan(1000);
  const link = page.locator(`a[href="/library/${article}?hl=${saved.id}"]`).first();
  await expect(link).toBeVisible();
  await link.click();
  const mark = page.locator(".reader-content mark[data-highlight-id]");
  await expect(mark).toHaveAttribute("data-highlight-id", saved.id);
  await expect(mark).toBeInViewport();
  await page.goto("/library/" + article);
  await page.reload();
  await expect(page.locator(".reader-content p").nth(46).locator("mark")).toHaveText(quote);
  await expect(mark).toHaveCount(1);

  const content = lines.filter((_, i) => i !== 46).map((text) => `<p>${text}</p>`).join("");
  const changed = await client.from("reading_items").update({ content }).eq("id", article);
  expect(changed.error).toBeNull();
  await page.reload();
  await page.getByTitle("高亮", { exact: true }).click();
  await expect(page.getByText("原文位置待确认").filter({ visible: true })).toBeVisible();
  await expect(mark).toHaveCount(0);
  await page.getByRole("button", { name: "重新定位" }).click();
  await selectPassage(page, 0);
  await page.getByRole("button", { name: "确认新位置" }).click();
  await expect(mark).toHaveText(quote);
  await page.reload();
  await expect(mark).toHaveAttribute("data-highlight-id", saved.id);
  const { data: rows } = await client.from("highlights").select("*").eq("reading_item_id", article);
  expect(rows).toHaveLength(1);
  expect(rows![0]).toMatchObject({ content: quote, note_id: noteId, id: saved.id });
  expect(rows![0].anchor_offset).toBeLessThan(saved.anchor_offset);

  // 历史摘录回跳到只有链接的条目时，不会再挂载正文，但仍能找回摘录。
  expect((await client.from("reading_items").update({ content: null }).eq("id", article)).error).toBeNull();
  await page.goto("/library/" + article + "?hl=" + saved.id);
  await expect(page.getByText("原文位置待确认").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(quote, { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "重新定位" })).toHaveCount(0);
});

test("历史笔记不猜默认，改选与丢入垃圾箱后不覆盖原件", async ({ page }) => {
  const { client, article, userId } = await setup(page);
  const old = [randomUUID(), randomUUID()];
  const original = old.map((id, i) => ({
    user_id: userId, id, reading_item_id: article, title: "历史笔记" + i,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "原有想法" + i }] }] },
  }));
  expect((await client.from("notes").insert(original)).error).toBeNull();
  await page.reload();
  await page.getByRole("button", { name: "选择读书笔记" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "设为默认" })).toHaveCount(2);
  await dialog.getByRole("listitem").filter({ hasText: "历史笔记1" }).getByRole("button", { name: "设为默认" }).click();
  await page.waitForURL("**/notes/" + old[1]);
  await expect(page.locator(".tiptap.organize-editor")).toHaveText("原有想法1");
  await page.goto("/library/" + article);
  await page.getByRole("button", { name: "打开读书笔记" }).click();
  await page.waitForURL("**/notes/" + old[1]);
  const trash = await client.rpc("mutate_trash", {
    p_action: "soft_delete", p_resource_type: "note", p_ids: [old[1]],
  });
  expect(trash.error).toBeNull();
  await page.goto("/library/" + article);
  await page.getByRole("button", { name: "选择读书笔记" }).click();
  await expect(dialog.getByRole("button", { name: "设为默认" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "设为默认" }).click();
  await page.waitForURL("**/notes/" + old[0]);
  expect((await client.rpc("mutate_trash", {
    p_action: "restore", p_resource_type: "note", p_ids: [old[1]],
  })).error).toBeNull();
  const rows = await client.from("notes").select("id,title,content").eq("reading_item_id", article);
  expect(rows.data).toHaveLength(2);
  for (const row of original) {
    expect(rows.data?.find((n) => n.id === row.id)).toMatchObject({ title: row.title, content: row.content });
  }
  expect((await client.from("reading_note_defaults").select("note_id")).data).toEqual([{ note_id: old[0] }]);
});

test("先摘录再建汇总，新增同句仅追加一次，保存和刷新保留用户编辑", async ({ page }) => {
  const { client, article } = await setup(page);
  await selectPassage(page, 1);
  await page.getByTitle("另建独立笔记").click();
  await page.waitForURL(/\/notes\/[^/?#]+/);
  const standalone = new URL(page.url()).pathname.split("/").pop()!;
  await page.goto("/library/" + article);
  await page.getByRole("button", { name: "选择读书笔记" }).click();
  await page.getByRole("button", { name: "新建读书笔记" }).click();
  await page.waitForURL(/\/notes\/[^/?#]+/);
  const summary = new URL(page.url()).pathname.split("/").pop()!;
  expect(standalone).not.toBe(summary);
  const editor = page.locator(".tiptap.organize-editor");
  const sourceLinks = editor.locator(`a[href^="/library/${article}?hl="]`);
  await expect(sourceLinks).toHaveCount(1, { timeout: 30_000 });
  await expect(editor).toBeEditable({ timeout: 30_000 });
  await editor.locator("p").last().click();
  await page.keyboard.type("keep my thoughts");
  async function savedText() {
    const { data } = await client.from("notes").select("content").eq("id", summary).single();
    return JSON.stringify(data?.content);
  }
  await expect.poll(savedText, { timeout: 20_000 }).toContain("keep my thoughts");
  const realtime = await page.locator(".note-page").getAttribute("data-collab-session") === "ready";
  await page.goto("/library/" + article);
  await expect(page.locator(".reader-content mark")).toHaveCount(1);
  await selectPassage(page, 0);
  // 首次同步可早于资料查询。让昵称在点击之后返回，不能重建编辑器、丢掉刚追加的正文。
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const profile = (url: URL) => url.pathname.endsWith("/user_profiles") && url.searchParams.get("select") === "display_name";
  if (realtime) {
    await page.route(profile, async (route) => {
      if (route.request().method() === "GET") await hold;
      await route.continue();
    });
  }
  await page.getByTitle("加入读书笔记").click();
  await page.waitForURL("**/notes/" + summary);
  await expect(editor).toContainText("keep my thoughts", { timeout: 30_000 });
  const append = page.getByRole("button", { name: "追加到正文" });
  await expect(append).toBeEnabled({ timeout: 30_000 });
  const profileResponse = realtime ? page.waitForResponse((res) =>
    res.request().method() === "GET" && profile(new URL(res.url()))) : null;
  const initialEditor = await editor.elementHandle();
  await append.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  release();
  if (profileResponse) await profileResponse;
  await expect(sourceLinks).toHaveCount(2);
  await expect(append).toHaveCount(0);
  await expect.poll(async () => ((await savedText())?.match(/\?hl=/g) ?? []).length, { timeout: 20_000 }).toBe(2);
  expect(await initialEditor.evaluate((el) => el.isConnected)).toBe(true);
  await expect(sourceLinks).toHaveCount(2);
  await page.reload();
  await expect(editor).toContainText("keep my thoughts", { timeout: 30_000 });
  await expect(sourceLinks).toHaveCount(2);
  await expect(append).toHaveCount(0);
  const rows = await client.from("notes").select("id").eq("reading_item_id", article);
  expect(rows.data).toHaveLength(2);
  const target = await sourceLinks.first().getAttribute("href");
  await sourceLinks.first().click({ modifiers: ["ControlOrMeta"] });
  await page.waitForURL((url) => url.pathname + url.search === target);
  const original = page.locator(".reader-content p").nth(46).locator("mark");
  await expect(original).toHaveAttribute("data-highlight-id", new URL(page.url()).searchParams.get("hl")!);
  await expect(original).toBeInViewport();
});

test("导入 60 段保留全文，分篇写入失败可重试，丢回执后只生成一组", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  const { client, article } = await setup(page);
  async function openImport() {
    await page.getByRole("button", { name: "更多阅读工具" }).click();
    await page.getByRole("menuitem", { name: "导入全文" }).click();
  }
  const dialog = page.getByRole("dialog");
  await openImport();
  await expect(dialog).toContainText("example.com · 正文 60 段");
  await dialog.getByRole("button", { name: "确认导入" }).click();
  await page.waitForURL(/\/notes\/[^/?#]+/);
  const first = new URL(page.url()).pathname.split("/").pop()!;
  const editor = page.locator(".tiptap.organize-editor");
  for (const index of [0, 50, 59]) await expect(editor).toContainText(lines[index], { timeout: 30_000 });

  const longer = [...lines, ...Array.from({ length: 951 }, (_, i) => "补充段落" + (i + 1))];
  const content = "<div>" + longer.map((text) => "<p>" + text + "</p>").join("") + "</div>";
  expect((await client.from("reading_items").update({ content }).eq("id", article)).error).toBeNull();
  await page.goto("/library/" + article);
  await openImport();
  await expect(dialog).toContainText("正文 1011 段");
  await expect(dialog).toContainText("分为 2 篇笔记");
  const attempts: string[][] = [];
  await page.route("**/rest/v1/notes?*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    attempts.push(route.request().postDataJSON().map((row: { id: string }) => row.id));
    if (attempts.length === 1) return route.fulfill({ status: 503, json: { message: "模拟离线" } });
    await route.fetch();
    await route.abort("failed");
  });
  await dialog.getByRole("button", { name: "分篇导入" }).click();
  await expect(dialog.getByRole("alert")).toContainText("无法确认");
  const notes = () => client.from("notes").select("id,content").eq("reading_item_id", article);
  expect((await notes()).data).toHaveLength(1);
  await dialog.getByRole("button", { name: "重试导入" }).click();
  await page.waitForURL(/\/notes\/[^/?#]+/);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toHaveLength(2);
  expect(attempts[0]).toEqual(attempts[1]);
  const rows = (await notes()).data!;
  expect(rows).toHaveLength(3);
  function read(id: string) {
    return rows.find((row) => row.id === id)!.content.content.slice(1)
      .map((block: { content: { text: string }[] }) => block.content[0].text);
  }
  expect(read(first)).toEqual(lines);
  expect(attempts[0].flatMap(read)).toEqual(longer);
  expect((await client.from("reading_items").select("content").eq("id", article).single()).data?.content).toBe(content);
  expect((await client.from("reading_note_defaults").select("note_id")).data).toEqual([]);
  const next = editor.getByRole("link", { name: "下一篇" });
  await expect(next).toHaveAttribute("href", "/notes/" + attempts[0][1], { timeout: 30_000 });
  await next.click({ modifiers: ["ControlOrMeta"] });
  await page.waitForURL("**/notes/" + attempts[0][1]);
  await expect(editor).toContainText(longer.at(-1)!, { timeout: 30_000 });
});

test("附带批注的全文副本保留原句链接，不替换默认读书笔记", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { client, article, userId } = await setup(page);
  const original = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "个人想法" }] }] };
  const chosen = await client.rpc("choose_reading_note", {
    p_reading_item_id: article, p_title: "我的读书笔记", p_content: original,
  });
  expect(chosen.error).toBeNull();
  const highlight = randomUUID();
  expect((await client.from("highlights").insert({
    user_id: userId, id: highlight, reading_item_id: article, content: "第51段", color: "yellow", note: "标记位置",
  })).error).toBeNull();
  await page.reload();
  await expect(page.locator(".reader-content mark")).toHaveCount(1);
  await page.getByRole("button", { name: "阅读工具", exact: true }).click();
  await page.getByRole("menuitem", { name: "导入全文" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "确认导入" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await page.waitForURL(/\/notes\/[^/?#]+/);
  const editor = page.locator(".tiptap.organize-editor");
  await expect(editor).toContainText("批注：标记位置", { timeout: 30_000 });
  await expect(editor.getByRole("link", { name: "回到原句" })).toHaveAttribute("href", "/library/" + article + "?hl=" + highlight);
  const rows = (await client.from("notes").select("id,content").eq("reading_item_id", article)).data!;
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.id === chosen.data)?.content).toEqual(original);
  expect((await client.from("reading_note_defaults").select("note_id")).data).toEqual([{ note_id: chosen.data }]);
});

test.describe("受控抓取响应", () => {
  // reload 后 Service Worker 可能先接管网络，绕过 page.route 并请求真实站点。
  // 仅隔离需要控制来源内容的场景，认证、文章和阅读进度仍走真实后端。
  test.use({ serviceWorkers: "block" });

  test("公开预览重开后保留提示，粘贴正文安全替换，手写标题和原链接不变", async ({ page }) => {
    const { client, userId } = await setup(page);
    const id = randomUUID();
    const url = "https://example.invalid/" + id;
    const content = PUBLIC_PREVIEW_MARKER + "<p>网站只给了摘要。</p>";
    const title = "我的文章题目";
    expect((await client.from("reading_items").insert({ id, url, user_id: userId, title, content, cover_image: url })).error).toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/library/" + id);
    await expect(page.getByText("仅保存了公开预览", { exact: true })).toBeVisible();
    // 摘要通常短到一屏就能看完，布局稳定后也不应替用户把原文标成已读。
    await page.waitForTimeout(850);
    const preview = await client.from("reading_items").select("reading_status,reading_progress").eq("id", id).single();
    expect(preview.data).toEqual({ reading_status: "unread", reading_progress: 0 });
    await page.reload();
    await page.getByRole("button", { name: "粘贴正文" }).click();
    const dialog = page.getByRole("dialog", { name: "补全正文" });
    await dialog.getByLabel("文章正文").fill("补充首行\n下一行\n\n<button>照原样保留</button>");
    await dialog.getByRole("button", { name: "替换预览" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    const body = page.locator(".reader-content");
    await expect(body).toContainText("<button>照原样保留</button>");
    await expect(body.locator("button")).toHaveCount(0);
    await expect(page.getByText("仅保存了公开预览", { exact: true })).toHaveCount(0);
    const { data } = await client.from("reading_items").select("title,content,url,cover_image").eq("id", id).single();
    expect(data).toMatchObject({ title, url, cover_image: null });
    expect(data?.content).not.toContain(PUBLIC_PREVIEW_MARKER);
  });

  test("进度在校验与写入之间变化时，补录重新核对后保存，不回退另一端的进度", async ({ page }) => {
    const { client, userId } = await setup(page);
    const id = randomUUID();
    const url = "https://example.invalid/" + id;
    expect((await client.from("reading_items").insert({ id, url, user_id: userId, title: url })).error).toBeNull();
    await page.goto("/library/" + id);
    let writes = 0;
    await page.route(/\/rest\/v1\/reading_items\?/, async (route) => {
      const req = route.request();
      if (req.method() === "PATCH" && new URL(req.url()).searchParams.get("id") === "eq." + id && req.postDataJSON().content) {
        if (++writes === 1) {
          const other = await client.from("reading_items")
            .update({ reading_status: "reading", reading_progress: 0.7 }).eq("id", id);
          expect(other.error).toBeNull();
        }
      }
      await route.continue();
    });
    await page.getByRole("button", { name: "粘贴正文" }).click();
    const dialog = page.getByRole("dialog", { name: "补全正文" });
    await dialog.getByLabel("文章正文").fill("补录的长文\n\n".repeat(80));
    await dialog.getByRole("button", { name: "保存正文" }).click();
    await expect(dialog).toBeHidden();
    expect(writes).toBe(2);
    const { data } = await client.from("reading_items").select("content,reading_status,reading_progress").eq("id", id).single();
    expect(data?.content).toContain("补录的长文");
    expect(data).toMatchObject({ reading_status: "reading", reading_progress: 0.7 });
  });

  test("空正文和空标签重开不改状态，可手动切换，重抓得到短文后才自动读完", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { client, userId } = await setup(page);
    const ids = [randomUUID(), randomUUID()];
    const urls = ["https://example.invalid/" + "x".repeat(160), "https://example.invalid/" + ids[1]];
    const rows = ids.map((id, i) => ({
      id, user_id: userId, title: i ? "仅有链接" : urls[i], url: urls[i],
      content: i ? "<div><p>&nbsp;&#8203;<br></p></div>" : null,
      reading_status: i ? "reading" : "unread", reading_progress: i ? 0.4 : 0,
    }));
    expect((await client.from("reading_items").insert(rows)).error).toBeNull();
    async function current(id: string) {
      const { data, error } = await client.from("reading_items")
        .select("reading_status,reading_progress,started_reading_at,completed_reading_at").eq("id", id).single();
      expect(error).toBeNull();
      return data;
    }
    for (const [index, id] of ids.entries()) {
      await page.setViewportSize({ width: index ? 390 : 320, height: 844 });
      const before = await current(id);
      await page.goto("/library/" + id);
      await expect(page.getByRole("heading", { name: index ? "仅有链接" : "example.invalid", level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      // 负向断言覆盖滚动防抖和首次布局校正窗口
      await page.waitForTimeout(850);
      expect(await current(id)).toEqual(before);
      await page.reload();
      await expect(page.getByRole("button", { name: "重新抓取" })).toBeVisible();
      await expect(page.getByRole("link", { name: "打开原文" })).toHaveAttribute("href", urls[index]);
      await page.waitForTimeout(850);
      expect(await current(id)).toEqual(before);
    }
    const id = ids[0];
    await page.goto("/library/" + id);
    await page.getByRole("button", { name: "标记已读" }).click();
    await expect.poll(async () => (await current(id))?.reading_status).toBe("read");
    await page.getByRole("button", { name: "已读 · 撤销" }).click();
    await expect.poll(async () => (await current(id))?.reading_status).toBe("unread");
    await page.reload();
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    let started!: () => void;
    const requested = new Promise<void>((resolve) => { started = resolve; });
    await page.route("**/api/scrape", async (route) => {
      started();
      await wait;
      await route.fulfill({ json: { content: "<p>刚才还没有的短文。</p>" } });
    });
    await page.getByRole("button", { name: "重新抓取" }).click();
    await requested;
    await page.waitForTimeout(750);
    expect(await current(id)).toMatchObject({ reading_status: "unread", reading_progress: 0 });
    release();
    await expect(page.locator(".reader-content")).toContainText("刚才还没有的短文。");
    await expect.poll(async () => current(id)).toMatchObject({ reading_status: "read", reading_progress: 1 });
    await page.getByRole("button", { name: "已读 · 撤销" }).click();
    await page.waitForTimeout(750);
    expect((await current(id))?.reading_status).toBe("unread");
  });

  test("重抓期间另一端补全正文，延迟结果不能覆盖更新的文章，手工草稿可复制", async ({ page }) => {
    const { client, userId } = await setup(page);
    const id = randomUUID();
    const url = "https://example.invalid/" + id;
    expect((await client.from("reading_items").insert({ id, url, user_id: userId, title: url })).error).toBeNull();
    await page.goto("/library/" + id);
    const edited = { title: "手写标题", content: "<p>另一端已经导入正文</p>" };
    await page.route("**/api/scrape", async (route) => {
      expect((await client.from("reading_items").update(edited).eq("id", id)).error).toBeNull();
      await route.fulfill({ json: { content: "<p>延迟的结果</p>", title: "旧的标题" } });
    });
    await page.getByRole("button", { name: "重新抓取" }).click();
    await expect(page.getByText("文章已更新，请刷新后查看", { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 680 });
    await page.getByRole("button", { name: "粘贴正文" }).click();
    const dialog = page.getByRole("dialog", { name: "补全正文" });
    await dialog.getByLabel("标题").fill("草稿标题");
    await dialog.getByLabel("文章正文").fill("我的补录\n保留换行");
    await dialog.getByRole("button", { name: "保存正文" }).click();
    await expect(dialog.getByRole("alert")).toContainText("请先复制草稿");
    await expect(dialog.getByRole("button", { name: "保存正文" })).toHaveCount(0);
    await expect(dialog.getByLabel("文章正文")).toHaveValue("我的补录\n保留换行");
    // 隔离系统剪贴板，只检查用户主动按下按钮的写入内容。
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async (text: string) => { document.body.dataset.copiedDraft = text; },
      } });
    });
    await dialog.getByRole("button", { name: "复制草稿" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-copied-draft", "草稿标题\n\n我的补录\n保留换行");
    await expect(dialog.getByRole("status")).toHaveText("已复制草稿");
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: undefined }); });
    await dialog.getByRole("button", { name: "复制草稿" }).click();
    await expect(dialog.getByRole("status")).toHaveText("已选中正文，请手动复制");
    await expect(dialog.getByLabel("文章正文")).toBeFocused();
    expect(await dialog.locator("textarea").evaluate((input) => input instanceof HTMLTextAreaElement
      ? input.value.slice(input.selectionStart, input.selectionEnd) : null)).toBe("我的补录\n保留换行");
    const { data } = await client.from("reading_items").select("title,content").eq("id", id).single();
    expect(data).toEqual(edited);
  });
});

test("重开 70% 的文章不把文末推荐算成阅读进度", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { client, userId } = await setup(page);
  const id = randomUUID();
  const { error } = await client.from("reading_items").insert({
    id, user_id: userId, url: "https://example.com/" + id, title: "继续阅读",
    content: lines.slice(0, 25).map((text) => `<p>${text}</p>`).join(""),
    reading_status: "reading", reading_progress: 0.7,
  });
  expect(error).toBeNull();
  await page.goto("/library/" + id);
  await expect(page.getByText("阅读进度 70%", { exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
  const { data } = await client.from("reading_items")
    .select("reading_progress,reading_status").eq("id", id).single();
  expect(data).toEqual({ reading_progress: 0.7, reading_status: "reading" });
});

test("第二页文章可按标题和标签自然增高，无重叠或重复", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { client, userId } = await setup(page);
  const rows = Array.from({ length: 55 }, (_, i) => ({
    id: randomUUID(), user_id: userId, url: "https://example.com/articles/" + i,
    title: "在山谷里记录一周的晨间散步与阅读，在下一次翻阅时找回原来的那一句 · " + i,
    excerpt: "远处正起雾。书里有一段话，我想和几天前在山上写下的笔记一起读。".repeat(3),
    reading_status: "reading", reading_progress: 0.25,
  }));
  expect((await client.from("reading_items").insert(rows)).error).toBeNull();
  const tag = randomUUID();
  expect((await client.from("tags").insert({ id: tag, user_id: userId, name: "手记与旅行" })).error).toBeNull();
  expect((await client.from("item_tags").insert(rows.map((row) => ({ item_id: row.id, tag_id: tag })))).error).toBeNull();
  await page.goto("/library?view=reading");
  const panel = page.locator("#library-panel");
  const articles = panel.locator('a[href^="/library/"]');
  await expect(articles).toHaveCount(30);
  // 首批还有分页按钮时就检查，点完「加载更多」后按钮会消失。
  const loadMore = panel.getByRole("button", { name: /加载更多/ });
  const capture = page.getByLabel("资料库统一输入", { exact: true });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  for (const size of [24, 32]) {
    await page.evaluate((px) => { document.documentElement.style.fontSize = px + "px"; }, size);
    await expect(capture).toHaveAttribute("rows", "1");
    expect(await capture.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await loadMore.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await page.setViewportSize({ width: 390, height: 844 });
  await loadMore.click();
  await expect(panel.getByRole("button", { name: /加载更多|加载中/ })).toHaveCount(0);
  const cards = panel.locator(".reading-list-row");
  const gaps = () => cards.evaluateAll((nodes) => {
    const boxes = nodes.map((e) => e.getBoundingClientRect());
    return boxes.slice(1).map((box, i) => box.top - boxes[i].bottom);
  });
  for (const width of [390, 320, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    const spacing = await gaps();
    expect(spacing.length).toBeGreaterThan(1);
    expect(Math.min(...spacing)).toBeGreaterThanOrEqual(-0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await expect(articles).toHaveCount(56);
  expect(new Set(await articles.evaluateAll((nodes) => nodes.map((e) => e.getAttribute("href")))).size).toBe(56);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards.last()).toBeInViewport({ ratio: 1 });
});
