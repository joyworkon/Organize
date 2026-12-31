import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pastePlainText } from "./paste-plain-text";

test.use({ deviceScaleFactor: 2 });

async function openCanvas(page: Page, width = 1440, height = 960) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/canvas");
  await page.getByRole("button", { name: "新建构思画布" }).first().click();
  await expect(page.getByTestId("canvas-starter-panel")).toBeVisible();
}

test("大纲生成便签、连线，整图导出像素可见，整理和整组撤销可逆", async ({ page }, testInfo) => {
  await openCanvas(page);
  const exportAll = page.getByRole("button", { name: "导出整张画布为 PNG" });
  await expect(exportAll).toBeDisabled();
  await page.getByRole("button", { name: "批量创建便签" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("便签内容").fill("阅读清单\n  阅读\n    搜集例子\n    标注疑问\n  写作\n    整理素材");
  await expect(dialog.getByRole("status")).toContainText("6 张便签 · 5 条连接线");
  const preview = dialog.locator(".canvas-import-preview");
  await expect(preview.locator("svg[data-layout='tree'] rect")).toHaveCount(6);
  await expect(preview.locator("path")).toHaveCount(5);
  await dialog.getByRole("button", { name: "便签网格", exact: true }).click();
  await expect(preview.locator("svg[data-layout='grid'] rect")).toHaveCount(6);
  await expect(preview.locator("path")).toHaveCount(0);
  await expect(page.locator(".canvas-world [data-free-item-id]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "分支图", exact: true }).click();
  await dialog.getByRole("button", { name: "生成分支图" }).click();
  const notes = page.locator(".canvas-world [data-free-item-id]");
  await expect(notes).toHaveCount(6);
  await expect(page.locator(".canvas-world [data-connector-id]")).toHaveCount(5);
  await expect(page.locator("[data-board-id]")).toHaveCount(0);
  await expect(notes.first()).toBeInViewport();
  await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
  await page.screenshot({ path: testInfo.outputPath("outline.png") });
  const download = page.waitForEvent("download");
  await exportAll.click();
  const png = await download;
  expect(png.suggestedFilename()).toMatch(/整张画布\.png$/);
  const path = testInfo.outputPath("whole.png");
  await png.saveAs(path);
  const encoded = (await readFile(path)).toString("base64");
  const pixels = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const bytes = ctx.getImageData(0, 0, img.width, img.height).data;
    const ink = [0, 0, 0];
    let tinted = 0;
    let left = img.width, top = img.height, right = 0, bottom = 0;
    for (let i = 0; i < bytes.length; i += 4) {
      const [r, g, b] = [bytes[i], bytes[i + 1], bytes[i + 2]];
      if (Math.abs(r - bytes[0]) > 7) {
        const x = (i / 4) % img.width, y = Math.floor(i / 4 / img.width);
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      if (Math.max(r, g, b) - Math.min(r, g, b) > 12) tinted++;
      if (Math.abs(r - bytes[0]) > 90) ink[Math.floor(((i / 4) % img.width) * 3 / img.width)]++;
    }
    return { width: img.width, height: img.height, ink, tinted,
      margins: [left, top, img.width - 1 - right, img.height - 1 - bottom] };
  }, encoded);
  expect(pixels.width).toBeGreaterThan(1600);
  expect(pixels.height).toBeGreaterThan(440);
  // 每边 40 CSS 像素。检查实际绘制范围，防止高分屏只扩大 PNG 外壳。
  for (const margin of pixels.margins) expect(Math.abs(margin - 80)).toBeLessThanOrEqual(2);
  expect(pixels.tinted).toBeGreaterThan(3000);
  for (const count of pixels.ink) expect(count).toBeGreaterThan(10);
  await expect(page.locator(".canvas-export-stage")).toHaveCount(0);
  const pos = () => notes.evaluateAll((items) => items.map((item) => (item as HTMLElement).style.left));
  const before = await pos();
  await page.getByRole("button", { name: "整理为网格" }).click();
  expect(await pos()).not.toEqual(before);
  await page.keyboard.press("Control+z");
  expect(await pos()).toEqual(before);
  await page.keyboard.press("Control+z");
  await expect(notes).toHaveCount(0);
  await expect(page.getByTestId("canvas-starter-panel")).toBeVisible();
  await page.keyboard.press("Control+Shift+z");
  await expect(notes).toHaveCount(6);
  await expect(page.locator(".canvas-world [data-connector-id]")).toHaveCount(5);
});

test("本机自由图片可立即显示，撤销重做后整图导出仍有图像像素", async ({ page }) => {
  await openCanvas(page);
  const sample = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fa1618";
    ctx.fillRect(0, 0, 120, 160);
    ctx.fillStyle = "#1155fb";
    ctx.fillRect(120, 0, 120, 160);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByText("自由放置", { exact: true }).first().click();
  const choose = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "新建自由图片" }).click();
  await (await choose).setFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from(sample, "base64") });
  const image = page.locator(".canvas-world .canvas-free-item img");
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect(image).toHaveJSProperty("naturalWidth", 240);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(image).toHaveCount(0);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(image).toHaveJSProperty("naturalWidth", 240);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出整张画布为 PNG" }).click();
  const bytes = await readFile(await (await download).path());
  const [left, right] = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [0.35, 0.65].map((x) => Array.from(ctx.getImageData(img.width * x, img.height / 2, 1, 1).data));
  }, bytes.toString("base64"));
  expect(left[0] - left[2]).toBeGreaterThan(140);
  expect(right[2] - right[0]).toBeGreaterThan(140);
});

test("粘贴平台分享文案，确认后收录并保留来源，撤销画布后可复用稍后读条目", async ({ page }) => {
  await openCanvas(page);
  const shared = "小林发布了一篇小红书笔记，快来看吧！ https://xhslink.cn/o/research-notes，复制本条信息";
  await pastePlainText(page.getByTestId("canvas-viewport"), shared);
  const dialog = page.getByRole("dialog", { name: "收录链接到画布" });
  await expect(dialog.getByLabel("网址或分享文案")).toHaveValue(shared);
  const sticky = page.locator(".canvas-world [data-free-item-id]");
  await expect(sticky).toHaveCount(0);
  await dialog.getByRole("button", { name: "收录并添加便签" }).click();
  await expect(sticky).toHaveCount(1);
  await expect(sticky).toContainText("Research notes");
  const source = page.getByRole("link", { name: "打开来源", exact: true });
  const href = await source.getAttribute("href");
  expect(href).toMatch(/^\/library\/.+/);
  await expect(page.getByRole("link", { name: "访问原网页" })).toHaveAttribute("href", "https://xhslink.cn/o/research-notes");
  await page.getByRole("button", { name: "移除引用" }).click();
  await expect(source).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(source).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(sticky).toHaveCount(0);
  await page.getByRole("button", { name: "收录链接到画布" }).click();
  await dialog.getByLabel("网址或分享文案").fill(shared);
  await dialog.getByLabel("网址或分享文案").press("Control+Enter");
  await expect(source).toHaveAttribute("href", href!);
  await expect(page.getByText("已将原条目放到画布").first()).toBeVisible();
  await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
  await source.click();
  await expect(page.locator(".reader-content")).toContainText("mock");
});

test("资料库新增自由便签，可以定位并继续添加到无页面画布", async ({ page }) => {
  const keyErrors: string[] = [];
  page.on("console", (message) => { if (message.text().includes("two children with the same key")) keyErrors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/library");
  const input = page.getByLabel("资料库统一输入");
  await input.fill("https://example.com/article-to-canvas");
  await input.press("Enter");
  await page.getByRole("region", { name: "链接导入结果" }).getByRole("link", { name: "去阅读" }).click();
  // 列表卡片也有同名按钮，必须确认已进入详情再操作。
  await expect(page.locator(".reader-content")).toBeVisible();
  const add = page.getByRole("button", { name: /把「Article to canvas」添加到画布/ });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "添加到画布" });
  await dialog.getByRole("button", { name: "自由便签" }).click();
  await dialog.getByRole("button", { name: "添加", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await add.click();
  await expect(dialog.getByLabel("选择画布")).toContainText("Article to canvas");
  await expect(dialog.getByRole("button", { name: "自由便签" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "添加", exact: true }).click();
  await page.getByRole("link", { name: /打开画布查看/ }).first().click();
  await expect(page.locator(".canvas-world [data-free-item-id]")).toHaveCount(2);
  await expect(page.locator(".canvas-world [data-board-id]")).toHaveCount(0);
  await expect(page.locator(".canvas-world [data-free-item-id].is-selected")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "打开来源" })).toBeVisible();
  expect(keyErrors).toEqual([]);
});

test("窄屏起始模板不遮挡工具，切换手机宽度后仍能看到已有内容", async ({ page }, testInfo) => {
  await openCanvas(page, 1000, 740);
  const templates = page.getByTestId("canvas-starter-panel");
  const panel = page.getByTestId("canvas-add-panel");
  const box = (await templates.boundingBox())!;
  const left = (await panel.boundingBox())!;
  const bottom = (await page.locator(".canvas-zoom").boundingBox())!;
  expect(box.x).toBeGreaterThan(left.x + left.width);
  expect(box.y + box.height).toBeLessThan(bottom.y);
  await expect(page.locator(".canvas-zoom")).toContainText("100%");
  await expect(page.locator(".canvas-zoom").getByText("100%", { exact: true })).toHaveCount(1);
  await templates.getByRole("button", { name: /流程图/ }).click();
  const notes = page.locator(".canvas-world [data-free-item-id]");
  await expect(notes).toHaveCount(4);
  for (const width of [790, 390, 320, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    await expect(notes.first()).toBeInViewport({ ratio: 0.95 });
    await expect(notes.last()).toBeInViewport({ ratio: 0.95 });
    await page.screenshot({ path: testInfo.outputPath("flow-" + width + ".png") });
  }
});

test("带选区从大屏缩到平板时，属性、小地图和流程图各自可见", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("organize-canvas-minimap", "1"));
  await openCanvas(page);
  await page.getByTestId("canvas-starter-panel").getByRole("button", { name: /流程图/ }).click();
  const first = page.locator(".canvas-world [data-free-item-id]").first();
  await first.click();
  const properties = page.locator(".canvas-property-bar");
  const map = page.locator(".canvas-minimap");
  for (const [width, height] of [[1280, 720], [1024, 768], [790, 840]]) {
    await page.setViewportSize({ width, height });
    await expect(properties).toBeVisible();
    await expect(map).toBeVisible();
    await expect.poll(async () => {
      const [item, bar, mini] = await Promise.all([first.boundingBox(), properties.boundingBox(), map.boundingBox()]);
      return !!(item && bar && mini && bar.y + bar.height + 8 <= mini.y && item.x + item.width < bar.x);
    }).toBe(true);
  }
});

test("手机可按正常字号浏览分支图便签，定位不会改动文档或生成撤销记录", async ({ page }) => {
  await openCanvas(page);
  await page.getByRole("button", { name: "批量创建便签" }).click();
  const field = page.getByLabel("便签内容");
  await field.fill("调研计划\n  整理材料\n    第一个访谈\n    回顾意见\n  写作\n    设计检验" + "长篇内容".repeat(70));
  await field.press("Meta+Enter");
  const notes = page.locator(".canvas-world [data-free-item-id]");
  await expect(notes).toHaveCount(6);
  await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
  await page.setViewportSize({ width: 320, height: 690 });
  await page.getByRole("button", { name: "浏览便签 6" }).click();
  const list = page.getByRole("dialog", { name: "浏览便签" });
  await expect(list.getByRole("listitem")).toHaveCount(6);
  const rows = list.getByRole("list");
  await rows.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await rows.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(list.getByRole("button", { name: "关闭" })).toBeInViewport();
  await expect(list.getByRole("heading", { name: "浏览便签" })).toBeInViewport();
  const target = list.getByRole("button", { name: "回顾意见" });
  await expect(target).toHaveCSS("font-size", "16px");
  await target.click();
  await expect(list).toBeHidden();
  await expect(page.locator(".canvas-zoom-value")).toHaveText("100%");
  await expect(notes.nth(3)).toBeInViewport({ ratio: 0.95 });
  await expect(notes.nth(3)).toHaveClass(/is-selected/);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(notes).toHaveCount(0);
});

test("长标签避开卡片，预览能看全图，退出后恢复编辑位置和缩放", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("organize-canvas-minimap", "1"));
  await openCanvas(page, 1280, 800);
  await page.getByRole("button", { name: "批量创建便签" }).click();
  await page.getByLabel("便签内容").fill("城市漫游\n  沿江骑行\n    旧码头\n    滨江步道\n  街区摄影\n    骑楼的色彩\n    巷口招牌");
  await page.getByRole("button", { name: "生成分支图" }).click();
  const cards = page.locator(".canvas-world [data-free-item-id]");
  await expect(cards).toHaveCount(7);
  const edge = page.locator("[data-connector-id]").first();
  await edge.press("Enter");
  const input = page.getByRole("textbox", { name: "连接线标签" });
  const label = "沿着滨江步道骑行，日落前在老码头集合";
  await input.fill(label);
  await input.press("Enter");
  await expect(edge.locator("text")).toHaveText(label);
  await expect(edge.locator("tspan")).toHaveCount(2);
  await page.getByRole("button", { name: "适合全部", exact: true }).click();
  await expect(page.locator(".canvas-minimap")).toBeVisible();
  await page.getByRole("button", { name: "缩小", exact: true }).click();
  const world = page.locator(".canvas-world");
  const transform = () => world.evaluate((el) => (el as HTMLElement).style.transform);
  const initial = await transform();
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await expect(page.locator(".canvas-minimap")).toBeHidden();
  await expect.poll(transform).not.toBe(initial);
  await expect(edge.locator("rect")).toBeInViewport({ ratio: 0.99 });
  const box = (await edge.locator("rect").boundingBox())!;
  for (const card of await cards.all()) {
    await expect(card).toBeInViewport({ ratio: 0.99 });
    const r = (await card.boundingBox())!;
    expect(r.x >= box.x + box.width || r.x + r.width <= box.x ||
      r.y >= box.y + box.height || r.y + r.height <= box.y).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("long-label.png") });
  await page.getByRole("button", { name: "退出预览", exact: true }).click();
  await expect(page.locator(".canvas-minimap")).toBeVisible();
  await expect.poll(transform).toBe(initial);
});

test("宽分支图在导入预览与落图后朝向一致，左右箭头都能选中", async ({ page }, testInfo) => {
  await openCanvas(page, 1440, 900);
  await page.getByRole("button", { name: "批量创建便签" }).click();
  const dialog = page.getByRole("dialog");
  const branches = ["准备", "摄影", "骑行", "散步"].map((group) =>
    ["  " + group, ...["一", "二", "三", "四"].map((n) => "    步骤" + n)].join("\n"));
  await dialog.getByLabel("便签内容").fill(["漫游手册", ...branches].join("\n"));
  const preview = dialog.locator("svg[data-layout='tree'] rect");
  await expect(preview).toHaveCount(21);
  const sides = (items: typeof preview) => items.evaluateAll((nodes) => {
    const x = nodes[0].getBoundingClientRect().x;
    return nodes.slice(1).map((el) => Math.sign(el.getBoundingClientRect().x - x));
  });
  const expected = [...Array(10).fill(-1), ...Array(10).fill(1)];
  expect(await sides(preview)).toEqual(expected);
  await dialog.getByRole("button", { name: "生成分支图" }).click();
  const cards = page.locator(".canvas-world [data-free-item-id]");
  await expect(cards).toHaveCount(21);
  expect(await sides(cards)).toEqual(expected);
  await page.keyboard.press("Escape");
  const lines = page.locator("[data-connector-id]");
  await expect(lines).toHaveCount(20);
  for (const i of [0, 10]) {
    const hit = lines.nth(i).locator(".canvas-connector-hit");
    await hit.click();
    await expect(lines.nth(i)).toHaveAttribute("aria-pressed", "true");
  }
  await page.getByRole("button", { name: "预览", exact: true }).click();
  await expect.poll(async () => (await cards.first().boundingBox())?.width).toBeGreaterThan(140);
  await expect(cards.nth(2)).toBeInViewport({ ratio: 0.99 });
  await expect(cards.last()).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: testInfo.outputPath("balanced-tree.png") });
});
