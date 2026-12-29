import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// seed 文件由 scripts/seed-collab-e2e.mjs 生成，仅在本地真实后端验证时存在；
// 懒加载：模块顶层不读文件，避免未启用协作验证的环境（如 CI）加载即炸
let seed: {
  noteId: string;
  listNoteId: string;
  userA: { email: string; password: string };
  userB: { email: string; password: string };
};

/**
 * P5-03 双账号协作端到端验证（本地真实后端专用，COLLAB_E2E=1 才运行）。
 *
 * 前置（三个进程）：
 *   1. supabase start                     （真实后端）
 *   2. node scripts/seed-collab-e2e.mjs   （种子账号/笔记/授权）
 *   3. collab 服务：cd apps/collab-server && \
 *        SUPABASE_URL=… SUPABASE_ANON_KEY=… npx tsx src/server.ts
 *   4. web dev（真实后端 + 协作地址）：
 *        cd apps/web && NEXT_PUBLIC_COLLAB_WS_URL=ws://127.0.0.1:1420 \
 *          npx next dev -p 3100
 * 运行：COLLAB_E2E=1 npx playwright test e2e/collab.spec.ts
 *
 * 验证目标（ROADMAP P5-03）：双浏览器并发输入不丢字；断线（关页）重连后合并；
 * 快照落库后刷新内容仍在（版本/历史链路复用既有触发器）。
 */
// 本机 Playwright 浏览器版本不齐时，可用 COLLAB_E2E_CHROMIUM 指定既有 chromium 二进制
const collabChromium = process.env.COLLAB_E2E_CHROMIUM;

test.use({
  launchOptions: collabChromium ? { executablePath: collabChromium } : {},
});

test.describe("P5-03 双账号协作验证", () => {
  test.skip(process.env.COLLAB_E2E !== "1", "COLLAB_E2E=1 时才运行（需本地真实后端 + collab 服务）");

  test.beforeAll(async () => {
    loadSeed();
  });

const noteUrl = () => `/notes/${seed.noteId}`;

async function loadSeed() {
  seed = JSON.parse(readFileSync(".tmp-e2e/collab-seed.json", "utf8"));
}

async function login(page: Page, email: string, password: string) {
  // 预置「已完成引导」标记：onboarding 弹窗在首帧后的 effect 里异步挂载，
  // 盲按 Esc 的时机不稳（CI 实测慢机上 Esc 先于挂载到达 → 弹窗残留拦截
  // 一切点击直到测试超时）。同 note-backlinks / smoke.spec 的确定性做法
  await page.addInitScript(() => {
    window.localStorage.setItem("organize:onboarded", "1");
  });
  await page.goto("/login");
  await page.getByPlaceholder("邮箱地址").fill(email);
  await page.getByPlaceholder("密码").fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  // 登录后进入工作台首页
  await page.waitForURL((url) => url.pathname === "/");
}

async function openNote(page: Page) {
  await page.goto(noteUrl());
  await page.locator(".ProseMirror").waitFor();
  // 等协作会话健康定形（首次同步完成）再放行输入：编辑器先以非协作实例挂载
  //（collab 会话异步建立后重建），旧写法的段落数轮询被初始实例立即满足，
  // CI 慢机上输入会打进即将销毁的实例造成丢字（A04 实测窗口，PR #313 调查）；
  // 「degraded」（门控超时降级本地保存）永远不会变 ready——此时失败是正确行为
  await expect(page.locator('.note-page[data-collab-session="ready"]')).toBeVisible({
    timeout: 45_000,
  });
  // 等协作播种完成：种子笔记正文两段——不足两段说明还在等播种，此刻输入会打进
  // 即将被销毁的实例（A04 实测的丢字窗口，已记 workboard 作 A05 输入）
  await expect
    .poll(() => page.locator(".ProseMirror > *").count(), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(2);
}

test("与我共享在一批请求中返回多篇笔记的有效权限", async ({ page }) => {
  await login(page, seed.userB.email, seed.userB.password);
  const queries: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "OPTIONS") return;
    const path = new URL(request.url()).pathname;
    if (/\/rpc\/(shared_note_roles|resource_role)$/.test(path)) queries.push(path.split("/").pop()!);
  });
  await page.goto("/shared");
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: /可编辑/ }).nth(1)).toBeVisible();
  await expect(main.getByText("权限未加载")).toHaveCount(0);
  expect(queries).toEqual(["shared_note_roles"]);
});

test("移交前能核对协作者姓名，取消确认不提交", async ({ page }) => {
  await login(page, seed.userA.email, seed.userA.password);
  await page.goto(noteUrl());
  await page.getByTitle("分享", { exact: true }).filter({ visible: true }).first().click();
  const recipients = page.getByRole("combobox", { name: "选择协作者" });
  await recipients.click();
  await page.getByRole("option", { name: "协作乙", exact: true }).click();
  await expect(recipients).toHaveText("协作乙");
  const attempts: string[] = [];
  await page.route("**/rpc/transfer_note_ownership", (route) => {
    attempts.push(route.request().method());
    return route.abort();
  });
  await page.getByRole("button", { name: "移交", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "移交属主？" });
  await expect(confirm).toContainText("移交给 协作乙 后");
  await confirm.getByRole("button", { name: "取消" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(recipients).toHaveText("协作乙");
  expect(attempts).toHaveLength(0);
});

test("有内链的清单并发打开只初始化一次，连续输入不逐字查任务和内链，接收方不写快照", async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  try {
    const writer = await a.newPage();
    const peer = await b.newPage();
    await Promise.all([login(writer, seed.userA.email, seed.userA.password), login(peer, seed.userB.email, seed.userB.password)]);
    const saves: Page[] = [];
    let taskReads = 0;
    let linkReads = 0;
    for (const page of [writer, peer]) {
      page.on("request", (request) => {
        if (request.method() === "OPTIONS") return;
        const path = new URL(request.url()).pathname;
        if (path.includes("/rpc/save_note_with_tasks")) saves.push(page);
        if (path.endsWith("/task_item_refs")) taskReads++;
        if (path.endsWith("/rpc/get_note_content_link_states")) linkReads++;
      });
    }
    await Promise.all([writer, peer].map(async (page) => {
      await page.goto(`/notes/${seed.listNoteId}`);
      await expect(page.locator('.note-page[data-collab-session="ready"] .ProseMirror')).toBeEditable();
      await expect(page.locator(".ProseMirror li")).toHaveCount(256);
      await expect(page.locator(".ProseMirror [data-id='p-255']")).toHaveText("清单第 256 项");
    }));
    await expect.poll(() => linkReads).toBeGreaterThanOrEqual(2);
    // 两人同时从其他段落点回开头。光标装饰刷新不能把本地输入带回原来的段落。
    const clients = [writer, peer];
    await Promise.all(clients.map((page) => page.locator(".ProseMirror [data-id='p-2']").click()));
    await Promise.all(clients.map((page) => page.locator(".ProseMirror [data-id='start']").click({
      position: { x: 7, y: 9 },
    })));
    await writer.keyboard.press("End");
    const text = "abcdefghijklmnopqrst";
    await writer.keyboard.type(text, { delay: 30 });
    await expect(peer.locator(".ProseMirror [data-id='start']")).toContainText(text);
    await expect.poll(() => saves.length).toBeGreaterThan(0);
    expect(saves.every((page) => page === writer)).toBe(true);
    // 两端首查、切焦点刷新及保存后复查可以发生。预算与输入字符数无关，不依赖 CI 耗时。
    expect(taskReads).toBeLessThanOrEqual(6);
    expect(linkReads).toBeLessThanOrEqual(6);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

test("双浏览器并发编辑不丢字，重连后内容合并，快照落库可刷新恢复", async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  // 1. A、B 分别登录并打开同一篇笔记
  await login(pageA, seed.userA.email, seed.userA.password);
  await openNote(pageA);
  await login(pageB, seed.userB.email, seed.userB.password);
  await openNote(pageB);

    // 2. 并发输入：A 在第一个段落、B 在第二个段落（不同位置，模拟飞书式并行编辑）
    //    A2 前显式按 End 定位到行尾：慢机器上 click 段落的默认落点不稳定
    //    （CI 实测曾落到段首，把 A2 插到 A1 前面），这里让输入位置确定
    await pageA.locator(".ProseMirror > *").first().click();
    await pageA.keyboard.press("End");
    await pageA.keyboard.type("甲的并发输入A1");
    await pageB.locator(".ProseMirror > *").nth(1).click();
    await pageB.keyboard.type("乙的并发输入B1");
    await pageA.locator(".ProseMirror > *").first().click();
    await pageA.keyboard.press("End");
    await pageA.keyboard.type("A2");

  // 3. 双向可见：A 能看到乙的输入，B 能看到甲的输入（CRDT 合并，无冲突弹窗）
  await expect(pageA.locator(".ProseMirror")).toContainText("乙的并发输入B1", { timeout: 15_000 });
  await expect(pageB.locator(".ProseMirror")).toContainText("甲的并发输入A1A2", { timeout: 15_000 });

  // 4. 出席栏：双方都能看到对方在房间里（头像 chip 的 title = 对方名字）
  await expect(pageA.getByTitle("协作乙", { exact: true })).toBeVisible();
  await expect(pageB.getByTitle("协作甲", { exact: true })).toBeVisible();

  // 5. 快照落库：等节流保存窗口过后刷新，内容仍在（客户端快照 → v2 RPC → 触发器链）
  await pageA.waitForTimeout(3_000);
  await pageB.reload();
  await pageB.locator(".ProseMirror").waitFor();
  await expect(pageB.locator(".ProseMirror")).toContainText("甲的并发输入A1A2", { timeout: 15_000 });
  await expect(pageB.locator(".ProseMirror")).toContainText("乙的并发输入B1");

  // 6. 断线重连不丢字：B 关页（连接断开），A 继续输入；B 重开同一笔记，
  //    经服务端内存文档 + 快照双通道拿到全部内容
  await pageB.close(); // 只断开 B 的页面（连接断开），context 保留登录态
  await pageA.locator(".ProseMirror > *").first().click();
  await pageA.keyboard.type("以及重连前的A3");
  await pageA.waitForTimeout(3_000); // 让 A 的快照落库
  const pageB2 = await contextB.newPage();
  await openNote(pageB2);
  await expect(pageB2.locator(".ProseMirror")).toContainText("以及重连前的A3", { timeout: 15_000 });
  await expect(pageB2.locator(".ProseMirror")).toContainText("乙的并发输入B1");

  await contextA.close();
  await contextB.close();
});

test("一端断网期间两人继续编辑，重连第一份快照就包含两端输入", async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  try {
    // Chromium 的 setOffline 可能保留已建立的 WS。断开旧连接但保持原页面和 Y.Doc。
    await b.addInitScript(() => {
      const NativeSocket = window.WebSocket;
      window.WebSocket = class extends NativeSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          window.addEventListener("offline", () => this.close(1000), { once: true });
        }
      };
    });
    const left = await a.newPage();
    const right = await b.newPage();
    await Promise.all([login(left, seed.userA.email, seed.userA.password), login(right, seed.userB.email, seed.userB.password)]);
    const first = (page: Page) => page.locator(".ProseMirror > p").first();
    const socket = right.waitForEvent("websocket");
    await Promise.all([left, right].map(async (page) => {
      await page.goto(`/notes/${seed.listNoteId}`);
      await expect(page.locator('.note-page[data-collab-session="ready"] .ProseMirror')).toBeEditable();
      await expect(page.locator(".ProseMirror [data-id='p-255']")).toHaveText("清单第 256 项");
    }));
    const suffix = Date.now().toString(36);
    const local = "暂离乙" + suffix;
    const remote = "在线甲" + suffix;
    const write = async (page: Page, text: string) => {
      await first(page).click();
      await page.keyboard.insertText(text);
      await expect(first(page)).toContainText(text);
    };
    const nextSave = (page: Page, text: string) => page.waitForResponse((r) =>
      r.url().includes("/rpc/save_note_with_tasks") && r.request().method() === "POST" &&
      JSON.stringify(r.request().postDataJSON().p_content).includes(text), { timeout: 25_000 });
    const closed = (await socket).waitForEvent("close");
    await b.setOffline(true);
    await closed;
    await right.waitForFunction(() => !navigator.onLine);
    await write(right, local);
    const savedA = nextSave(left, remote);
    await write(left, remote);
    expect((await (await savedA).json()).status).toBe("ok");
    await expect(first(left)).not.toContainText(local);
    await expect(first(right)).not.toContainText(remote);
    const savedB = nextSave(right, local);
    await b.setOffline(false);
    const result = await savedB;
    expect((await result.json()).status).toBe("ok");
    expect(result.request().postDataJSON().p_expected_note_revision).toBeNull();
    expect(JSON.stringify(result.request().postDataJSON().p_content)).toContain(remote);
    await expect(first(left)).toContainText(local);
    await expect(first(right)).toContainText(remote);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
});
