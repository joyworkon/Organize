"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { collectReadingItem, type CollectResult } from "@/lib/reading/collect";
import { Loader2, Check, Share2 } from "@/components/icons";

export default function ShareTargetPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    }>
      <ShareContent />
    </Suspense>
  );
}

function ShareContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "duplicate" | "error">("idle");
  const [result, setResult] = useState<CollectResult | null>(null);
  const latest = useRef(0);
  const sharedUrl = searchParams.get("url") || searchParams.get("text") || "";

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    const save = async (input: string) => {
      if (disposed || !input) return;
      const generation = ++latest.current;
      setStatus("saving");
      const collected = await collectReadingItem(input);
      if (disposed || generation !== latest.current) return;
      setResult(collected);
      setStatus(collected.status === "saved-link-only" ? "saved" : collected.status);
    };
    if (sharedUrl) void save(sharedUrl);
    const app = (window as any).Capacitor?.Plugins?.App;
    if (app?.addListener) {
      void Promise.resolve().then(() => app.addListener("appUrlOpen", (event: { url: string }) => {
        void save(event.url);
      })).then((listener) => {
        if (disposed) void listener?.remove();
        else unsubscribe = () => { void listener?.remove(); };
      }).catch(() => undefined);
    }
    return () => { disposed = true; unsubscribe?.(); };
  }, [sharedUrl]);

  const title = result?.title || result?.url;
  const linkOnly = result?.status === "saved-link-only";
  const goToItem = () => router.push(result?.itemId ? "/library/" + result.itemId : "/library");
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <Share2 className="h-8 w-8 mx-auto mb-2 text-primary" />
          <CardTitle className="text-lg">分享到 Cairn</CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          {status === "idle" && (
            <p className="text-sm text-muted-foreground">
              等待接收分享内容...
            </p>
          )}

          {status === "saving" && (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">正在保存...</p>
            </div>
          )}

          {status === "saved" && (
            <div className="flex flex-col items-center gap-2">
              <Check className="h-8 w-8 text-success" />
              <p className="text-sm font-medium">{result?.previewOnly ? "已保存公开预览" : "已保存到稍后读"}</p>
              <p className="text-xs text-muted-foreground line-clamp-2">{title}</p>
              {linkOnly && (
                <p className="text-xs text-warning">{result?.message || "正文抓取失败"}，仅存链接</p>
              )}
              <Button size="sm" onClick={goToItem}>
                查看文章
              </Button>
            </div>
          )}

          {status === "duplicate" && (
            <div className="flex flex-col items-center gap-2">
              <Check className="h-8 w-8 text-warning" />
              <p className="text-sm font-medium">该链接已在稍后读中</p>
              <p className="text-xs text-muted-foreground line-clamp-2">{title}</p>
              <Button size="sm" onClick={goToItem}>
                查看文章
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="flex flex-col items-center gap-2">
              <p className="text-sm text-destructive">{result?.message || "保存失败"}</p>
              <Button size="sm" variant="outline" onClick={() => router.push("/library")}>
                手动添加
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
