import { expect, test } from "@playwright/test";

/**
 * 回归：新建笔记后标题自动聚焦，用户立刻点正文空白处（编辑器 padding）再打字，
 * 首字曾会落进标题——编辑器在 mousedown 上 preventDefault（用于框选）连带取消了
 * 浏览器「按下即聚焦」，直到松开鼠标才聚焦正文。修复后按下即把焦点交给编辑器。
 */
test("new note: first keystroke after clicking the body never lands in the title", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/notes/note-1");
  const editor = page.locator(".tiptap.organize-editor");
  await expect(editor).toBeVisible();

  for (let i = 0; i < 3; i += 1) {
    await page.getByRole("button", { name: "新建笔记并打开标签页" }).click();
    await expect(page).not.toHaveURL(/note-1$/);
    const title = page.locator("textarea.note-title");
    await expect(title).toBeFocused();
    await expect(editor).toHaveAttribute("contenteditable", "true", { timeout: 15_000 });

    // 点编辑器自身（而非段落文字）：命中框选分支，复现 mousedown 被 preventDefault 的路径
    const box = await editor.boundingBox();
    if (!box) throw new Error("editor has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 4);
    await page.mouse.down();
    await page.keyboard.insertText("正");
    await page.mouse.up();
    await page.keyboard.insertText("文");

    await expect(title).toHaveValue("");
    await expect(editor).toContainText("正文");
  }
});

for (const action of ["click", "Enter", "Space"] as const) {
  test(`新建按钮仍有焦点时，${action} 新建可直接输入标题并确认中文候选`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
    await page.goto("/notes/note-1");
    const editor = page.locator(".tiptap.organize-editor");
    await expect(editor).toHaveAttribute("contenteditable", "true");
    const button = page.getByRole("button", { name: "新建笔记并打开标签页" });
    // 有的浏览器禁用按钮时会自动模糊。让焦点停在触发器，覆盖不会自动模糊的浏览器。
    await button.evaluate((trigger) => {
      const observer = new MutationObserver(() => {
        if (trigger.hasAttribute("disabled")) return;
        observer.disconnect();
        trigger.focus();
      });
      observer.observe(trigger, { attributes: true, attributeFilter: ["disabled"] });
    });
    if (action === "click") await button.click();
    else await button.press(action);
    await expect(page).not.toHaveURL(/note-1$/);
    const title = page.locator("textarea.note-title");
    await expect(title).toBeFocused();
    await expect(title).toBeEditable();
    await page.keyboard.insertText("初稿");
    await expect(title).toHaveValue("初稿");
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await title.dispatchEvent("compositionstart", { data: "中文" });
    await page.keyboard.insertText("中文");
    await title.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(2, 2));
    await title.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229, isComposing: true });
    await title.dispatchEvent("compositionend", { data: "中文" });
    await expect(title).toBeFocused();
    await expect(title).toHaveValue("初稿中文");
    await expect(editor).toHaveText("");
  });
}

test("创建后立刻打开搜索面板，标题不应抢走搜索框的焦点", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/notes/note-1");
  await expect(page.locator(".tiptap.organize-editor")).toBeVisible();
  const button = page.getByRole("button", { name: "新建笔记并打开标签页" });
  await page.evaluate(() => {
    window.addEventListener("organize:notes-changed", () => {
      window.dispatchEvent(new CustomEvent("organize:command-palette"));
    }, { once: true });
  });
  await button.click();
  await expect(page).not.toHaveURL(/note-1$/);
  await expect(page.locator("textarea.note-title")).toHaveValue("");
  await expect(page.locator(".tiptap.organize-editor")).toHaveAttribute("contenteditable", "true");
  const input = page.getByRole("dialog", { name: "搜索与快捷操作" }).getByRole("combobox");
  await expect(input).toBeFocused();
  await page.keyboard.insertText("查找内容");
  await expect(input).toHaveValue("查找内容");
  await expect(page.locator("textarea.note-title")).toHaveValue("");
});
