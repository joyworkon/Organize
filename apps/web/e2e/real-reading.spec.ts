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
  const { error: insertError } = await client.from("reading_items").insert({
    id: article, user_id: userId, url: "https://example.com/" + article, title,
    content: lines.map((text) => `<p>${text}</p>`).join(""),
  });
  expect(insertError).toBeNull();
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
  await page.getByTitle("转为笔记").click();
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
