import { Buffer } from "node:buffer";
import { expect, test, type Page } from "@playwright/test";
import { BACKUP_TABLES, BACKUP_VERSION, BACKUP_FORMAT } from "../lib/backup/schema";

/**
 * 核心链路 smoke（P2-01）：mock 后端模式下跑通
 * 登录 → 稍后读保存 → 笔记保存后导航往返 → 任务完成 → 备份恢复（导出→空账户恢复）。
 *
 * mock 状态是页面 JS 内存库：SPA 导航保持，整页 reload 后重置为种子数据。
 * 因此「笔记刷新」用 SPA 历史往返模拟，备份恢复的持久化终点由
 * 真实后端 + vitest mock 客户端测试覆盖（mock 下断言恢复完成即止）。
 */

/** 首次引导浮层的 localStorage 键（components/onboarding.tsx） */
const ONBOARDED_KEY = "organize:onboarded";

/** 每个用例前置：预置「已完成引导」+ goto + 等待 React 水合完成 */
async function openPage(page: Page, path: string) {
  // 注意：addInitScript 在浏览器上下文执行，闭包引用不到 Node 模块常量，键名必须内联
  await page.addInitScript(() => {
    window.localStorage.setItem("organize:onboarded", "1");
  });
  await page.goto(path);
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(1200);
}

test("登录：邮箱密码登录后进入工作台", async ({ page }) => {
  await openPage(page, "/login");
  await page.getByPlaceholder("邮箱地址").fill("smoke@example.com");
  await page.getByPlaceholder("密码").fill("smoke-password");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:3100\/$/);
});

test("稍后读保存：统一输入框粘贴链接回车保存，列表出现抓取标题", async ({ page }) => {
  await openPage(page, "/library");
  await page.getByLabel("资料库统一输入").fill("https://example.com/playwright-smoke-article");
  await page.keyboard.press("Enter");
  // mock 抓取从 slug 生成标题（Playwright smoke article）
  await expect(page.getByText("Playwright smoke article").first()).toBeVisible();
  await expect(page.getByText("已保存到稍后读").first()).toBeVisible();
});

test("笔记保存后导航往返：内容持久化", async ({ page }) => {
  await openPage(page, "/notes");
  await page.getByRole("button", { name: /新建笔记/ }).first().click();
  await page.waitForURL(/\/notes\//);

  const editor = page.locator(".tiptap, .ProseMirror").first();
  await editor.click();
  // tiptap 异步初始化：立即输入会被吞掉前几个字符，等挂载稳定后再打字
  await page.waitForTimeout(800);
  await page.keyboard.type("playwright-smoke-note-body");
  // 等待自动保存（编辑器 debounce 落库到 mock 内存库）
  await page.waitForTimeout(2500);

  // SPA 历史返回再前进：内存库不清空，验证已保存数据可回读
  await page.goBack();
  await expect(page.getByText(/playwright-smoke-note-body|无标题笔记/).first()).toBeVisible();
  await page.goForward();
  await expect(page.locator(".tiptap, .ProseMirror").first()).toContainText(
    "playwright-smoke-note-body",
    { timeout: 15_000 }
  );
});

test("任务完成：快速添加后勾选完成", async ({ page }) => {
  await openPage(page, "/tasks");
  await page.getByLabel("快速添加任务").fill("playwright-smoke-task");
  await page.keyboard.press("Enter");
  await expect(page.getByText("playwright-smoke-task").first()).toBeVisible();

  const toggle = page.getByRole("checkbox", { name: "完成任务：playwright-smoke-task" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  // 键盘可勾选：聚焦后空格切换（role=checkbox 的原生 button）
  await toggle.focus();
  await page.keyboard.press("Space");
  // 完成后行划线/状态徽标变化；乐观更新即时生效
  await expect(page.getByText("playwright-smoke-task").first()).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "完成任务：playwright-smoke-task" }).first()).toHaveAttribute("aria-checked", "true");
});

test("备份恢复：校验合同 + 非空账户 409 拒绝", async ({ page }) => {
  // 正向「恢复到空账户」往返由 pgTAP 058（真实 RPC）覆盖；mock 模式下账户始终含
  // 种子数据（非空），此处验证旧版与当前文件预检、分组数量和服务端 409。
  await openPage(page, "/settings");

  // 同一条笔记先按旧版本导入，再与新版分组清单对照。
  const row = {
    id: "e1f7a5c2-0000-4000-8000-000000000001",
    url: "https://example.com/e2e-restore-item",
    title: "E2E restore item",
    content: "<p>body</p>",
    excerpt: "body",
    cover_image: null,
    reading_status: "unread",
    reading_progress: 0,
    is_pinned: false,
    started_reading_at: null,
    completed_reading_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  // as Record<string, unknown[]>：备份 fixture 的行类型按表收窄太重，smoke 只需运行时形状
  const data = Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as Record<string, unknown[]>;
  data.reading_items = [row];
  const noteId = "e1f7a5c2-0000-4000-8000-000000000002";
  data.notes = [{
    id: noteId, title: "有分组的笔记", reading_item_id: row.id, content: { type: "doc", content: [] },
    is_pinned: false, created_at: row.created_at, updated_at: row.updated_at,
  }];
  const counts = Object.fromEntries(BACKUP_TABLES.map((t) => [t, data[t].length]));
  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    manifest: {
      counts,
      // v4 合同要求的排除清单（schema.ts validateManifest 强制）
      excluded: ["auth", "plugins", "shares", "storage", "soft_deleted"],
    },
    data,
  };

  // 选择备份文件 → 客户端预检通过
  await page.getByRole("button", { name: "选择备份文件" }).click();
  const pick = (file: unknown) => page.getByLabel("选择 JSON 备份文件").setInputFiles({
    name: "organize-e2e-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  const legacy = structuredClone({ ...backup, version: 9 });
  delete legacy.data.note_groups;
  delete legacy.data.note_group_members;
  delete legacy.manifest.counts.note_groups;
  delete legacy.manifest.counts.note_group_members;
  await pick(legacy);
  await expect(page.getByText(/这份旧备份没有笔记分组/)).toBeVisible();
  const groupId = "e1f7a5c2-0000-4000-8000-000000000003";
  data.note_groups = [groupId, "e1f7a5c2-0000-4000-8000-000000000004"].map((id, i) => ({
    id, name: "阅读 " + i, sort_order: i, created_at: row.created_at, updated_at: row.updated_at,
  }));
  data.note_group_members = [{ note_id: noteId, group_id: groupId, created_at: row.created_at }];
  counts.note_groups = 2;
  counts.note_group_members = 1;
  await pick(backup);
  const panel = page.getByText(/预检通过/).locator("..");
  await expect(panel.getByText("笔记分组", { exact: true }).locator("..")).toHaveText("笔记分组2");
  await expect(panel.getByText("已分组笔记", { exact: true }).locator("..")).toHaveText("已分组笔记1");
  await expect(page.getByText(/这份旧备份没有笔记分组/)).toHaveCount(0);

  // 账户非空（mock 种子数据）→ 服务端 409 → UI 明确拒绝，不假成功
  await page.getByRole("button", { name: "确认恢复" }).click();
  await expect(
    page.getByText(/目标账户非空，请换用空账户恢复/)
  ).toBeVisible();
});

