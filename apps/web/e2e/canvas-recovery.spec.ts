import { expect, test, type Page } from "@playwright/test";
import { createBoardShape, createTextBlock, emptyDoc } from "../lib/canvas/model";

function documentWith(text: string) {
  const doc = emptyDoc();
  let n = 0;
  const id = () => `recovery-${++n}`;
  const board = createBoardShape({ x: 0, y: 0 }, id);
  board.regions[0].sections[0].columns[0].blocks = [createTextBlock("body", text, id)];
  doc.boards = [board];
  return doc;
}

async function openDraft(page: Page, savedRevision: number) {
  await page.addInitScript(() => localStorage.setItem("organize:onboarded", "1"));
  await page.goto("/canvas");
  await page.getByRole("button", { name: "新建构思画布" }).first().click();
  await expect(page.getByTestId("canvas-viewport")).toBeVisible();
  const id = page.url().split("/").pop()!;
  await page.evaluate(async ({ id, local, cloud, savedRevision }) => {
    for (let revision = 1; revision < 6; revision++) {
      const response = await fetch(`/api/canvases/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "另一台设备", content: cloud, expected_revision: revision }),
      });
      if (!response.ok) throw new Error(`seed ${revision}: ${response.status}`);
    }
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("organize-canvas", 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({
          docId: id, userId: "mock-user-0001", title: "本机标题", doc: local,
          savedRevision, localSeq: 9, updatedAt: Date.now(),
        }, `mock-user-0001:${id}`);
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
    const send = window.fetch;
    window.fetch = (...args) => {
      if (String(args[0]) === `/api/canvases/${id}` && args[1]?.method === "PATCH") {
        sessionStorage.setItem("lastPatch", String(args[1].body));
      }
      return send(...args);
    };
  }, { id, local: documentWith("离线写下的文字"), cloud: documentWith("另一台设备的新正文"), savedRevision });
  await page.getByRole("link", { name: "返回画布列表", exact: true }).click();
  await page.getByRole("button", { name: /另一台设备/ }).first().click();
  await expect(page.getByLabel("画布名称")).toHaveValue("本机标题");
  return id;
}

async function cloudRow(page: Page, id: string) {
  return page.evaluate(async (id) => (await fetch(`/api/canvases/${id}`)).json(), id);
}

async function localDraft(page: Page, id: string) {
  return page.evaluate((id) => new Promise<{ savedRevision: number; title: string } | undefined>((resolve, reject) => {
    const req = indexedDB.open("organize-canvas", 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const read = req.result.transaction("drafts").objectStore("drafts").get(`mock-user-0001:${id}`);
      read.onsuccess = () => { req.result.close(); resolve(read.result); };
      read.onerror = () => reject(read.error);
    };
  }), id);
}

test("旧草稿只改标题也不写原件，保留本机基线且可另存副本", async ({ page }) => {
  const id = await openDraft(page, 5);
  await page.getByLabel("画布名称").fill("修改过的标题");
  await page.waitForTimeout(1150); // 越过 400ms 草稿与 800ms 自动保存
  expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
  expect(await localDraft(page, id)).toMatchObject({ savedRevision: 5, title: "修改过的标题" });
  await expect(page.getByTestId("canvas-save-status")).toContainText("冲突");
  await expect(page.getByTestId("canvas-draft-banner")).toHaveCount(0);
  await page.getByRole("button", { name: "将本地内容另存为副本" }).click();
  await expect(page.getByLabel("画布名称")).toHaveValue("修改过的标题 副本");
  await expect(page.locator(".canvas-text-content").first()).toContainText("离线写下的文字");
  expect(await cloudRow(page, id)).toMatchObject({ revision: 6, title: "另一台设备" });
  expect(JSON.stringify(await cloudRow(page, id))).toContain("另一台设备的新正文");
});

test("手机恢复旧草稿时先处理冲突，选择云端后再添加内容", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await openDraft(page, 5);
  const add = page.getByRole("button", { name: "添加", exact: true });
  await expect(add).toBeDisabled();
  await page.getByRole("button", { name: "比较版本" }).click();
  await expect(page.getByRole("dialog")).toContainText("另一台设备的新正文");
  await page.getByRole("button", { name: "丢弃本机草稿，使用云端版" }).click();
  await expect(add).toBeEnabled();
  await add.click();
  await page.getByRole("button", { name: "写便签" }).click();
  await page.getByLabel("便签内容").fill("保留云端正文");
  await page.getByRole("button", { name: "添加便签" }).click();
  await expect(page.locator(".canvas-free-item")).toContainText("保留云端正文");
  await expect.poll(async () => (await cloudRow(page, id)).revision).toBe(7);
  const saved = JSON.stringify((await cloudRow(page, id)).content);
  expect(saved).toContain("另一台设备的新正文");
  expect(saved).toContain("保留云端正文");
  expect(saved).not.toContain("离线写下的文字");
});

test("基线相等仍先显示未同步，确认后才写入且清除对应草稿", async ({ page }) => {
  const id = await openDraft(page, 6);
  await expect(page.getByTestId("canvas-save-status")).toContainText("未同步");
  await page.getByRole("button", { name: "继续编辑并同步" }).click();
  await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
  expect(await cloudRow(page, id)).toMatchObject({ revision: 7, title: "本机标题" });
  await expect.poll(() => localDraft(page, id)).toBeUndefined();
});

test("同步时发生冲突，比较最新内容后选用云端，不重发旧快照", async ({ page }) => {
  const id = await openDraft(page, 6);
  await page.evaluate(async (id) => {
    const res = await fetch(`/api/canvases/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "第七版", expected_revision: 6 }) });
    if (!res.ok) throw new Error(String(res.status));
  }, id);
  await page.getByRole("button", { name: "继续编辑并同步" }).click();
  await expect(page.getByTestId("canvas-conflict-banner")).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("lastPatch"));
  await page.getByLabel("画布名称").fill("冲突后继续输入");
  await page.getByRole("button", { name: "比较版本" }).click();
  const dialog = page.getByRole("dialog");
  for (const text of ["第七版", "冲突后继续输入", "另一台设备的新正文", "离线写下的文字"]) {
    await expect(dialog).toContainText(text);
  }
  await dialog.getByRole("button", { name: "丢弃本机草稿，使用云端版" }).click();
  await expect(page.getByLabel("画布名称")).toHaveValue("第七版");
  await page.waitForTimeout(1150);
  expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
  expect(await localDraft(page, id)).toBeUndefined();
  expect(await cloudRow(page, id)).toMatchObject({ revision: 7, title: "第七版" });
  await page.getByLabel("画布名称").fill("重新编辑");
  await expect(page.getByTestId("canvas-save-status")).toContainText("已保存");
  const latest = await cloudRow(page, id);
  expect(latest).toMatchObject({ revision: 8, title: "重新编辑" });
  expect(JSON.stringify(latest)).toContain("另一台设备的新正文");
});

test("查看云端或另存请求失败时仍能找回草稿，原件不变", async ({ page }) => {
  const id = await openDraft(page, 5);
  await page.evaluate((id) => {
    const send = window.fetch;
    window.fetch = (...args) => {
      if ((String(args[0]) === `/api/canvases/${id}` && !args[1]?.method)
        || (String(args[0]) === "/api/canvases" && args[1]?.method === "POST")) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return send(...args);
    };
  }, id);
  await page.getByRole("button", { name: "比较版本" }).click();
  await expect(page.getByText("无法读取云端版本，已保留本机草稿", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "将本地内容另存为副本" }).click();
  await expect(page.getByText("另存失败，已保留本机草稿", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("canvas-conflict-banner")).toBeVisible();
  expect(await localDraft(page, id)).toMatchObject({ title: "本机标题", savedRevision: 5 });
  expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
});

test("选用云端后，上一份草稿未完成的上传不能写入云端画布", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __canvasMockUploadDelayMs: number }).__canvasMockUploadDelayMs = 1800;
  });
  const id = await openDraft(page, 5);
  await page.getByRole("button", { name: "添加图片" }).click();
  await page.getByTestId("canvas-image-input").setInputFiles({
    name: "draft.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
  });
  await expect(page.getByText("上传中…")).toBeVisible();
  await page.getByRole("button", { name: "比较版本" }).click();
  await page.getByRole("button", { name: "丢弃本机草稿，使用云端版" }).click();
  await expect(page.getByLabel("画布名称")).toHaveValue("另一台设备");
  await page.waitForTimeout(2900); // 覆盖上传延时和下一次自动保存
  await expect(page.locator("[data-free-item-id]")).toHaveCount(0, { timeout: 500 });
  expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
  expect(await cloudRow(page, id)).toMatchObject({ revision: 6, content: { freeItems: [] } });
});

test("冲突未解决时立刻刷新，提示尚未写入本机并立即保存草稿", async ({ page }) => {
  const id = await openDraft(page, 5);
  await page.getByLabel("画布名称").fill("还没等到自动保存就要刷新");
  const leaving = () => page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  expect(await leaving()).toBe(true);
  await expect.poll(() => localDraft(page, id)).toMatchObject({ title: "还没等到自动保存就要刷新" });
  await expect.poll(leaving).toBe(false);
  expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
});

for (const peer of [false, true]) {
  test(`本机写入失败后仍可重开草稿，选用云端只清理自己的快照（其他标签页更新 ${peer}）`, async ({ page }) => {
    const id = await openDraft(page, 5);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        // put 的 request 已成功，但事务最终因空间不足等原因未提交。
        if (this.name === "drafts") request.addEventListener("success", () => this.transaction.abort());
        return request;
      };
    });
    await page.getByLabel("画布名称").fill("还没有写到磁盘");
    const notice = page.getByText(/修改仅保留在当前标签页/);
    await expect(notice).toBeVisible();
    expect(await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })))).toBe(true);
    await page.getByRole("link", { name: "返回画布列表", exact: true }).click();
    await page.getByRole("button", { name: /另一台设备/ }).first().click();
    await expect(page.getByLabel("画布名称")).toHaveValue("还没有写到磁盘");
    await expect(notice).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("lastPatch"))).toBeNull();
    if (peer) {
      const other = await page.context().newPage();
      await other.goto("/canvas");
      await other.evaluate((id) => new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("organize-canvas", 1);
        req.onsuccess = () => {
          const tx = req.result.transaction("drafts", "readwrite");
          const store = tx.objectStore("drafts");
          const key = `mock-user-0001:${id}`;
          const read = store.get(key);
          read.onsuccess = () => store.put({ ...read.result, title: "另一页修改", updatedAt: Date.now() }, key);
          tx.oncomplete = () => { req.result.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }), id);
      await other.close();
    }
    await page.getByRole("button", { name: "比较版本" }).click();
    await page.getByRole("button", { name: "丢弃本机草稿，使用云端版" }).click();
    await expect(page.getByLabel("画布名称")).toHaveValue("另一台设备");
    if (peer) {
      await page.getByRole("link", { name: "返回画布列表", exact: true }).click();
      await page.getByRole("button", { name: /另一台设备/ }).first().click();
      await expect(page.getByLabel("画布名称")).toHaveValue("另一页修改");
    } else {
      await expect.poll(() => localDraft(page, id)).toBeUndefined();
    }
  });
}
