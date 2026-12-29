import * as http from "node:http";
import * as https from "node:https";
import type { LookupFunction } from "node:net";
import {
  UrlSafetyError,
  validatePublicUrl,
  type AddressLookup,
  type ResolvedAddress,
} from "./url-safety";

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

export type SafeFetchErrorCode =
  | "INVALID_URL"
  | "URL_BLOCKED"
  | "DNS_FAILED"
  | "TIMEOUT"
  | "FETCH_FAILED"
  | "HTTP_ERROR"
  | "TOO_MANY_REDIRECTS"
  | "TOO_LARGE"
  | "NON_HTML";

export class SafeFetchError extends Error {
  constructor(
    public readonly code: SafeFetchErrorCode,
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "SafeFetchError";
  }
}

export interface RawHttpResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: string;
  bytes?: Buffer;
}

export interface RequestContext {
  url: URL;
  address: ResolvedAddress;
  signal: AbortSignal;
  userAgent: string;
  maxBytes: number;
  accept: string;
}

export type HttpRequester = (context: RequestContext) => Promise<RawHttpResponse>;

interface SafeFetchOptions {
  timeout: number;
  userAgent: string;
  lookup?: AddressLookup;
  request?: HttpRequester;
  maxBytes?: number;
  allowSyntheticAddresses?: boolean;
}

export async function safeFetchHtml(
  input: string,
  options: SafeFetchOptions
): Promise<{ html: string; finalUrl: URL }> {
  const { body, finalUrl } = await fetchPublicResource(input, options, "html");
  return { html: body, finalUrl };
}

/** 网站 HTML、固定的 X oEmbed 端点和图片副本共用逐跳校验、地址钉扎及响应上限。 */
export async function fetchPublicResource(
  input: string,
  options: SafeFetchOptions,
  kind: "html" | "json" | "image",
  allowed?: (url: URL) => boolean,
) {
  const accept = { html: "text/html,application/xhtml+xml;q=0.9", json: "application/json", image: "image/jpeg,image/png,image/webp,image/gif" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout);
  const requester = options.request ?? requestOnce;
  const maxBytes = options.maxBytes ?? MAX_RESPONSE_BYTES;
  const allowSyntheticAddresses =
    options.allowSyntheticAddresses ??
    process.env.SCRAPER_ALLOW_SYNTHETIC_DNS === "true";
  let currentUrl: string | URL = input;
  const timedOut = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(new SafeFetchError("TIMEOUT", "请求超时，请稍后重试")), { once: true });
  });

  try {
    for (let redirectCount = 0; ; redirectCount += 1) {
      let target;
      try {
        target = await Promise.race([timedOut, validatePublicUrl(currentUrl, options.lookup, {
          allowSyntheticAddresses,
        })]);
      } catch (error) {
        if (error instanceof UrlSafetyError) {
          throw new SafeFetchError(error.code, error.message);
        }
        throw error;
      }

      if (allowed && !allowed(target.url)) throw new SafeFetchError("URL_BLOCKED", "不支持该来源地址");
      const response: RawHttpResponse = await Promise.race([timedOut, requester({
        accept: accept[kind],
        url: target.url,
        address: target.addresses[0],
        signal: controller.signal,
        userAgent: options.userAgent,
        maxBytes,
      })]);

      if (isRedirect(response.status)) {
        const location = response.headers.location;
        if (!location) {
          throw new SafeFetchError(
            "HTTP_ERROR",
            "上游返回了无效的重定向",
            response.status
          );
        }
        if (redirectCount >= MAX_REDIRECTS) {
          throw new SafeFetchError("TOO_MANY_REDIRECTS", "页面重定向次数过多");
        }
        try {
          currentUrl = new URL(location, target.url);
        } catch {
          throw new SafeFetchError("INVALID_URL", "重定向地址无效");
        }
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        throw new SafeFetchError(
          "HTTP_ERROR",
          `无法访问该页面 (${response.status})`,
          response.status
        );
      }

      const contentType = response.headers["content-type"]?.split(";")[0].trim().toLowerCase() ?? "";
      if (
        (kind === "html" && !["text/html", "application/xhtml+xml"].includes(contentType)) ||
        (kind === "json" && contentType !== "application/json") ||
        (kind === "image" && !accept.image.split(",").includes(contentType))
      ) {
        throw new SafeFetchError("NON_HTML", "目标不是 HTML 页面");
      }

      if ((response.bytes?.length ?? Buffer.byteLength(response.body)) > maxBytes) {
        throw new SafeFetchError("TOO_LARGE", "页面内容超过大小限制");
      }

      return { body: response.body, bytes: response.bytes, contentType, finalUrl: target.url };
    }
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new SafeFetchError("TIMEOUT", "请求超时，请稍后重试");
    }
    throw new SafeFetchError("FETCH_FAILED", "无法获取页面内容");
  } finally {
    clearTimeout(timer);
  }
}

function requestOnce(context: RequestContext): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const transport = context.url.protocol === "https:" ? https : http;
    const lookup: LookupFunction = (_hostname, _options, callback) => {
      if (_options.all) {
        callback(null, [context.address]);
        return;
      }
      callback(null, context.address.address, context.address.family);
    };

    const request = transport.request(
      context.url,
      {
        method: "GET",
        signal: context.signal,
        lookup,
        headers: {
          "User-Agent": context.userAgent,
          Accept: context.accept,
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const headers = normalizeHeaders(response.headers);

        if (isRedirect(status) || status < 200 || status >= 300) {
          response.destroy();
          resolve({ status, headers, body: "" });
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;
        response.on("data", (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buffer.length;
          if (totalBytes > context.maxBytes) {
            response.destroy(
              new SafeFetchError("TOO_LARGE", "页面内容超过大小限制")
            );
            return;
          }
          chunks.push(buffer);
        });
        response.on("end", () => {
          const bytes = Buffer.concat(chunks);
          const body = context.accept.startsWith("image/") ? "" : decodePage(bytes, headers["content-type"]);
          resolve({ status, headers, body, bytes });
        });
        response.on("error", reject);
      }
    );

    request.on("error", reject);
    request.end();
  });
}

function normalizeHeaders(
  headers: http.IncomingHttpHeaders
): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(headers)) {
    normalized[name.toLowerCase()] = Array.isArray(value) ? value[0] : value;
  }
  return normalized;
}

function isRedirect(status: number): boolean {
  return status >= 300 && status < 400;
}

/** 少量中文站点仍在 HTTP 或 meta 中声明 GBK / GB2312。 */
export function decodePage(bytes: Buffer, contentType = ""): string {
  const declaration = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType) ??
    /<meta\b[^>]*?charset\s*=\s*["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString("latin1"));
  const charset = declaration?.[1]?.toLowerCase();
  if (charset && ["gbk", "gb2312", "gb18030", "big5", "shift_jis"].includes(charset)) {
    try { return new TextDecoder(charset).decode(bytes); } catch { /* Node ICU 不支持时按 UTF-8 读 */ }
  }
  return bytes.toString("utf8");
}
