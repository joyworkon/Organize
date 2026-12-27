import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BACKUP_TABLES, createBackupV2, type BackupData } from "./schema";
import { restoreAccountBackup } from "./restore-client";

const backup = createBackupV2(
  Object.fromEntries(BACKUP_TABLES.map((key) => [key, []])) as unknown as BackupData
);

function setup() {
  const bytes = new TextEncoder().encode("image");
  const files = ["a", "b"].map((name) => ({
    key: `files/images/old/${name}.png`, path: `old/${name}.png`, bucket: "images",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    size_bytes: bytes.length, mime_type: "image/png",
  }));
  const zip = zipSync({
    ...Object.fromEntries(files.map((f) => [f.key, bytes])),
    "manifest.json": new TextEncoder().encode(JSON.stringify({
      package_version: 1, files, url_map: [], external_urls: [], inline_base64_count: 0,
    })),
  }, { level: 0 });
  const file = new File([new Uint8Array(zip)], "files.zip");
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const upload = vi.fn().mockResolvedValue({ error: null });
  const remove = vi.fn(async (paths: string[]) => ({ data: paths.map((name) => ({ name })) }));
  const getPublicUrl = vi.fn((path: string) => ({ data: { publicUrl: "https://example.org/" + path } }));
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "new" } } }) },
    rpc, storage: { from: () => ({ upload, remove, getPublicUrl }) },
  } as unknown as SupabaseClient;
  const submit = vi.fn().mockResolvedValue(Response.json({ success: true, counts: {} }));
  vi.stubGlobal("fetch", submit);
  return { rpc, upload, remove, getPublicUrl, submit,
    run: () => restoreAccountBackup(client, backup, file, vi.fn()) };
}

afterEach(() => vi.unstubAllGlobals());

describe("恢复前置检查与附件清理", () => {
  it.each([{ data: false }, { data: null, error: { message: "unavailable" } }])(
    "账户非空或无法检查时不上传、不提交 %o", async (reply) => {
      const h = setup();
      h.rpc.mockResolvedValue(reply);
      await expect(h.run()).rejects.toThrow(/账户/);
      expect(h.rpc).toHaveBeenCalledWith("can_restore_backup");
      expect(h.upload).not.toHaveBeenCalled();
      expect(h.submit).not.toHaveBeenCalled();
    }
  );

  it("锁内拒绝后只删除本轮上传成功的新路径，保留已存在文件", async () => {
    const h = setup();
    h.upload.mockResolvedValueOnce({ error: { message: "already exists" } });
    h.submit.mockResolvedValue(Response.json({ notWritten: true, code: "ACCOUNT_NOT_EMPTY" }, { status: 409 }));
    await expect(h.run()).rejects.toThrow(/账户非空/);
    expect(h.upload).toHaveBeenCalledTimes(2);
    const [created, , options] = h.upload.mock.calls[1];
    expect(created).toMatch(/^new\/.+\.png$/);
    expect(options.upsert).toBe(false);
    expect(h.remove.mock.calls).toEqual([[[created]]]);
  });

  it("上传后生成映射出错，已确认的新文件也能清理", async () => {
    const h = setup();
    h.getPublicUrl.mockImplementationOnce(() => { throw new Error("URL failed"); });
    await expect(h.run()).rejects.toThrow("URL failed");
    expect(h.remove).toHaveBeenCalledWith([h.upload.mock.calls[0][0]]);
    expect(h.submit).not.toHaveBeenCalled();
  });

  it("清理未确认时向用户提示", async () => {
    const h = setup();
    h.submit.mockResolvedValue(Response.json({ notWritten: true }, { status: 422 }));
    h.remove.mockResolvedValue({ data: [] });
    await expect(h.run()).rejects.toThrow(/核对存储/);
  });

  it.each(["offline", "gateway", "unknown"])("请求结果不明时保留文件 %s", async (state) => {
    const h = setup();
    if (state === "offline") h.submit.mockRejectedValue(new TypeError("offline"));
    if (state === "gateway") h.submit.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    if (state === "unknown") h.submit.mockResolvedValue(Response.json({ error: "unknown" }, { status: 500 }));
    await expect(h.run()).rejects.toThrow(/无法确认恢复结果/);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("成功时提交目标账户并保留附件", async () => {
    const h = setup();
    const report = await h.run();
    expect(report.attachments?.migrated.files).toBe(2);
    expect(JSON.parse(h.submit.mock.calls[0][1].body).targetUserId).toBe("new");
    expect(h.remove).not.toHaveBeenCalled();
  });
});
