import { describe, expect, it, vi } from "vitest";
import { copyArticlePictures } from "./picture-copy";
import { PUBLIC_PREVIEW_MARKER } from "@/lib/reading/source";
import type { HttpRequester } from "./safe-fetch";
import type { AddressLookup } from "./url-safety";
import { canCopyPicture, MAX_PICTURES_PER_COPY } from "@/lib/reading/image-sources";

const jpg = Buffer.from("ffd8ffe000104a464946", "hex");
const photo = "https://mmbiz.qpic.cn/first";
const local = "https://images.example.org/copy.jpg";
const lookup: AddressLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const good = { status: 200, body: "", bytes: jpg, headers: { "content-type": "image/jpeg" } };
const img = (url: string) => '<img src="' + url + '">';

describe("文章配图副本", () => {
  it("备份配图后保留公开预览标记，正文和字数不受提示文案影响", async () => {
    const result = await copyArticlePictures(PUBLIC_PREVIEW_MARKER + img(photo), photo, async () => local,
      { lookup, request: async () => good });
    expect(result.content.startsWith(PUBLIC_PREVIEW_MARKER)).toBe(true);
    expect(result.content).toContain(local);
    expect(result.content.split(PUBLIC_PREVIEW_MARKER)).toHaveLength(2);
    expect(result.content.replace(/<[^>]*>/g, "")).toBe("");
  });

  it("只复制明确支持的平台图片，拒绝非 HTTPS、头像、凭据和仿冒域名", () => {
    for (const src of ["https://pbs.twimg.com/profile_images/avatar.png", "http://mmbiz.qpic.cn/img",
      "https://mmbiz.qpic.cn.example.org/pic", "https://u:p@pbs.twimg.com/media/img",
      "https://sns-webpic.xhscdn.com:123/pic", "https://example.org/pic"]) expect(canCopyPicture(src)).toBe(false);
    expect(canCopyPicture("https://sns-webpic-qc.xhscdn.com/x")).toBe(true);
    expect(canCopyPicture("https://pbs.twimg.com/media/photo")).toBe(true);
  });

  it("一图多处只上传一次，移除外部备选源、同步封面，单张失败仍保留原图", async () => {
    const upload = vi.fn(async () => local);
    const request = vi.fn<HttpRequester>(async ({ url }) => url.pathname === "/first" ? good :
      { ...good, bytes: Buffer.from("<html>fail</html>") });
    const html = '<picture><source srcset="/alt"><img src="' + photo + '" srcset="https://example.org/alt"></picture>' +
      img(photo) + img("https://pbs.twimg.com/media/bad") + img("https://other.org/plain");
    const result = await copyArticlePictures(html, photo, upload, { lookup, request });
    expect(result).toMatchObject({ saved: 1, remaining: 1, cover_image: local });
    expect(result.content.split(local)).toHaveLength(3);
    expect(result.content).not.toMatch(/srcset|<source/);
    expect(result.content).toContain("https://pbs.twimg.com/media/bad");
    expect(result.content).toContain("https://other.org/plain");
    expect(request).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledExactlyOnceWith(jpg, "image/jpeg", "jpg");
  });

  it("逐跳确认域名与地址，下载未确认时不改变 HTML", async () => {
    const upload = vi.fn(async () => local);
    for (const location of ["https://127.0.0.1/1", "https://example.org/1", "http://mmbiz.qpic.cn/2"]) {
      const request = vi.fn<HttpRequester>(async () => ({ status: 302, headers: { location }, body: "" }));
      const result = await copyArticlePictures(img(photo), null, upload, { lookup, request });
      expect(request).toHaveBeenCalledOnce();
      expect(result).toEqual({ saved: 0, remaining: 1, content: img(photo), cover_image: null });
    }
    const request = vi.fn<HttpRequester>(async () => good);
    await copyArticlePictures(img(photo), null, upload, { lookup: async () => [{ address: "127.0.0.1", family: 4 }], request });
    expect(request).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("大相册可以分批重试，上传错误不计为已成功", async () => {
    const html = Array.from({ length: MAX_PICTURES_PER_COPY + 2 }, (_, i) => img(photo + i)).join("");
    const upload = vi.fn(async () => local).mockRejectedValueOnce(new Error("quota"));
    const request = vi.fn<HttpRequester>(async () => good);
    const result = await copyArticlePictures(html, null, upload, { lookup, request });
    expect(result).toMatchObject({ saved: MAX_PICTURES_PER_COPY - 1, remaining: 3 });
    const retry = await copyArticlePictures(result.content, null, upload, { lookup, request });
    expect(retry).toMatchObject({ saved: 3, remaining: 0 });
    expect(retry.content).not.toContain(photo);
  });
});
