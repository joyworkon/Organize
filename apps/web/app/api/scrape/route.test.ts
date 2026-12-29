import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ client: vi.fn(), scrape: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/scraper", () => ({ scrapeUrl: mocks.scrape }));

const run = (url: string, force = false) => POST(new NextRequest("https://test.local/api/scrape", {
  method: "POST", body: JSON.stringify({ url, force }),
}));
const login = (id: string | null) => mocks.client.mockResolvedValue({
  auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) },
});

beforeEach(() => {
  vi.resetAllMocks();
  login("reader-a");
  mocks.scrape.mockResolvedValue({ data: { content: "<p>内容</p>" } });
});

it("登录后才能解析，拒绝空输入", async () => {
  expect((await run("无网址")).status).toBe(400);
  login(null);
  expect((await run("https://example.org")).status).toBe(401);
  expect(mocks.scrape).not.toHaveBeenCalled();
});

it("缓存按用户隔离，重新抓取获取新版本", async () => {
  const url = "https://example.org/article";
  expect((await run(url)).headers.get("x-cache")).toBe("MISS");
  expect((await run(url)).headers.get("x-cache")).toBe("HIT");
  login("reader-b");
  expect((await run(url)).headers.get("x-cache")).toBe("MISS");
  mocks.scrape.mockResolvedValueOnce({ data: { content: "更新" } });
  expect((await run(url, true)).headers.get("x-cache")).toBe("MISS");
  expect(await (await run(url)).json()).toMatchObject({ content: "更新" });
  expect(mocks.scrape).toHaveBeenCalledTimes(3);
});

it("失败、预览与大页面不占用缓存", async () => {
  const url = "https://xhslink.cn/o/test";
  mocks.scrape.mockResolvedValueOnce({ error: { code: "PARSE_FAILED", message: "需要验证" } })
    .mockResolvedValueOnce({ data: { content: "预览", previewOnly: true } })
    .mockResolvedValueOnce({ data: { content: "字".repeat(100000) } });
  expect((await run(url)).status).toBe(422);
  for (let i = 0; i < 3; i++) expect((await run(url)).headers.get("x-cache")).toBe("MISS");
});
