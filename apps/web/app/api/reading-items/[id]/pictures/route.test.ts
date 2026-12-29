import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ client: vi.fn(), copy: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/scraper/picture-copy", () => ({ copyArticlePictures: mocks.copy }));
vi.mock("@/lib/ai/rate-limit", () => ({ checkRateLimit: mocks.limit }));

const id = "00000000-0000-4000-8000-000000000001";
const article = { url: "https://example.org", content: "<p>old</p>", cover_image: null, updated_at: "old" };
const run = (confirm = true) => POST(new Request("https://test.local/pictures", {
  method: "POST", headers: confirm ? { "X-Copy-Pictures": "1" } : {},
}), { params: Promise.resolve({ id }) });

function setup(user: { id: string } | null = { id: "current" }) {
  const storage = {
    upload: vi.fn(async () => ({ error: null })),
    getPublicUrl: () => ({ data: { publicUrl: "https://cdn.test/local" } }),
    remove: vi.fn(async () => ({})),
  };
  const query = {
    update: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
  };
  mocks.client.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => query, storage: { from: () => storage },
  });
  mocks.copy.mockImplementation(async (_, __, upload) => {
    const url = await upload(Buffer.from("image"), "image/png", "png");
    return { saved: 1, remaining: 1, content: "new", cover_image: url };
  });
  return { storage, query };
}

beforeEach(() => { vi.resetAllMocks(); mocks.limit.mockReturnValue({ allowed: true }); });

it("要求显式操作、登录、额度与活跃条目归属", async () => {
  expect((await run(false)).status).toBe(400);
  expect(mocks.client).not.toHaveBeenCalled();
  setup(null);
  expect((await run()).status).toBe(401);
  const { query } = setup();
  mocks.limit.mockReturnValueOnce({ allowed: false });
  expect((await run()).status).toBe(429);
  query.maybeSingle.mockResolvedValue({ data: null });
  expect((await run()).status).toBe(404);
  expect(query.eq).toHaveBeenCalledWith("user_id", "current");
  expect(query.is).toHaveBeenCalledWith("deleted_at", null);
  expect(mocks.copy).not.toHaveBeenCalled();
});

it("进度更新不丢失，写回只替换图片和正文并以最新版本为条件", async () => {
  const { query, storage } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: article }).mockResolvedValueOnce({ data: { ...article, updated_at: "latest" } })
    .mockResolvedValueOnce({ data: { id } });
  const response = await run();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ saved: 1, remaining: 1 });
  expect(query.eq).toHaveBeenCalledWith("updated_at", "latest");
  expect(query.update).toHaveBeenCalledWith({ content: "new", cover_image: "https://cdn.test/local" });
  expect(storage.remove).not.toHaveBeenCalled();
});

it.each([true, false])("正文已变或条件写入落空时清理本次临时文件 %s", async (changed) => {
  const { query, storage } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: article })
    .mockResolvedValueOnce({ data: changed ? { ...article, content: "edited" } : article })
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: null });
  expect((await run()).status).toBe(409);
  expect(storage.remove).toHaveBeenCalledWith([expect.stringMatching(/^current\/reading\/.+\.png$/)]);
  expect(query.update).toHaveBeenCalledTimes(changed ? 0 : 1);
});

it("写回前进度恰好变化时复核后再写，不重复下载或上传图片", async () => {
  const { query, storage } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: article }).mockResolvedValueOnce({ data: article })
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { ...article, updated_at: "new", reading_progress: 0.6 } })
    .mockResolvedValueOnce({ data: { id } });
  expect((await run()).status).toBe(200);
  expect(query.eq).toHaveBeenCalledWith("updated_at", "new");
  expect(query.update).toHaveBeenCalledTimes(2);
  expect(mocks.copy).toHaveBeenCalledTimes(1);
  expect(storage.upload).toHaveBeenCalledTimes(1);
  expect(storage.remove).not.toHaveBeenCalled();
});

it("复核时发现正文已被替换，停止写入并只清理本次副本", async () => {
  const { query, storage } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: article }).mockResolvedValueOnce({ data: article })
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { ...article, content: "<p>新正文</p>", updated_at: "new" } });
  expect((await run()).status).toBe(409);
  expect(query.update).toHaveBeenCalledTimes(1);
  expect(storage.remove).toHaveBeenCalledTimes(1);
});

it("写入响应丢失时不误删可能已被引用的副本", async () => {
  const { storage, query } = setup();
  query.maybeSingle.mockResolvedValueOnce({ data: article }).mockResolvedValueOnce({ data: article })
    .mockRejectedValueOnce(new Error("timeout"));
  expect((await run()).status).toBe(500);
  expect(storage.remove).not.toHaveBeenCalled();
});
