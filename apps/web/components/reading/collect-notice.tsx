import Link from "next/link";
import { collectResultToast, type CollectResult } from "@/lib/reading/collect";

/** 轻量收集入口没有常驻结果区，直接提供回到文章或补全正文的动作。 */
export function collectNotice(result: CollectResult) {
  const label = result.status === "saved-link-only" ? "补全正文"
    : result.status === "duplicate" ? "查看原条目" : "去阅读";
  return {
    ...collectResultToast(result),
    ...(result.status === "saved-link-only" ? { description: result.message } : {}),
    ...(result.itemId ? {
      action: <Link href={"/library/" + result.itemId} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-md px-2 text-sm font-medium hover:bg-accent">{label}</Link>,
    } : {}),
  };
}
