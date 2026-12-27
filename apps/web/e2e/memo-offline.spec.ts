import { expect, test } from "@playwright/test";

for (const entry of ["main", "library"] as const) {
  test(`速记 ${entry}·离线队列写满时保留原稿，重试只建一条`, async ({ page, context }) => {
    const draftKey = `organize:memo-draft:v1:mock-user-0001:${entry}`;
    const original = `容量不足仍要保留的原文 ${entry}`;
    await page.addInitScript(({ key, text }) => {
      localStorage.setItem("organize:onboarded", "1");
      localStorage.setItem(key, text);
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name.startsWith("organize:offline:memo-creates:")) {
          throw new DOMException("quota", "QuotaExceededError");
        }
        write.call(this, name, value);
      };
    }, { key: draftKey, text: original });
    await page.goto("/library?view=memos");
    const editor = page.getByLabel("资料库统一输入", { exact: true });
    const cards = page.locator('[data-library-card="memo"]').filter({ hasText: original });
    await expect(editor).toHaveValue(original);
    await context.setOffline(true);
    await editor.press("Enter");
    await expect(page.getByText(/本地存储不可用/).first()).toBeVisible();
    await expect(editor).toHaveValue(original, { timeout: 1000 });
    await expect(cards).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(original);
    await editor.selectText();
    expect(await editor.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd))).toBe(original);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async (text: string) => { document.body.dataset.copied = text; },
      } });
    });
    await page.getByRole("button", { name: "复制原文", exact: true }).click();
    await expect(page.locator("body")).toHaveAttribute("data-copied", original);
    await context.setOffline(false);
    await page.getByRole("button", { name: "重试", exact: true }).click();
    await expect(editor).toHaveValue("");
    await expect(cards).toHaveCount(1);
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBeNull();
  });
}

test("速记已入库但响应丢失且队列写满，原文重试沿用客户端 ID", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/library?view=memos");
  const editor = page.getByLabel("资料库统一输入", { exact: true });
  await expect(editor).toBeVisible();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("organize:offline:memo-creates:")) throw new DOMException("quota", "QuotaExceededError");
      write.call(this, key, value);
    };
    const request = window.fetch;
    let drop = true;
    window.fetch = async (input, init) => {
      const response = await request(input, init);
      if (drop && input === "/api/memos" && init?.method === "POST" && response.ok) {
        drop = false;
        throw new TypeError("Failed to fetch");
      }
      return response;
    };
  });
  const original = "服务器已保存但响应丢失 0331";
  await editor.fill(original);
  await editor.press("Enter");
  await expect(page.getByText(/本地存储不可用/).first()).toBeVisible();
  await expect(editor).toHaveValue(original);
  await editor.press("Enter");
  await expect(editor).toHaveValue("");
  await expect(page.locator('[data-library-card="memo"]').filter({ hasText: original })).toHaveCount(1);
  const count = await page.evaluate(async (text) => {
    const rows = await (await fetch("/api/memos")).json();
    return rows.filter((row: { content: string }) => row.content === text).length;
  }, original);
  expect(count).toBe(1);
});

test("纯链接选了仅存速记，离线失败后回车重试仍为速记", async ({ page, context }) => {
  await page.addInitScript(() => {
    localStorage.setItem("organize:onboarded", "1");
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("organize:offline:memo-creates:")) throw new DOMException("quota", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await page.goto("/library?view=memos");
  const input = page.getByLabel("资料库统一输入", { exact: true });
  const url = "https://example.com/memo-retry";
  await input.fill(url);
  await context.setOffline(true);
  await page.getByRole("button", { name: "仅存为速记" }).click();
  await expect(page.getByRole("button", { name: "重试", exact: true })).toBeVisible();
  await context.setOffline(false);
  await input.press("Enter");
  await expect(page.locator('[data-library-card="memo"]').filter({ hasText: url })).toHaveCount(1);
});
