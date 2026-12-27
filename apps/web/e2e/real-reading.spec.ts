import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { lines, quote, selectPassage, title } from "./highlight-fixture";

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
