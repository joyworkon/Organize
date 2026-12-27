"use client";

/**
 * 构思画布详情：桌面完整编辑；手机可添加便签和资料摘录、点选连接自由元素。
 * 编辑器按页面懒加载，其他导航不承担画布开销（规格 §6.2）。
 */

import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Loader2 } from "@/components/icons";
import { useIsNarrowViewport } from "@/components/canvas/use-is-narrow-viewport";

const CanvasWorkspace = dynamic(
  () => import("@/components/canvas/canvas-workspace").then((m) => m.CanvasWorkspace),
  {
    loading: () => (
      <div className="canvas-page">
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 加载画布编辑器…
        </div>
      </div>
    ),
  },
);

export default function CanvasDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const narrow = useIsNarrowViewport();

  return <CanvasWorkspace documentId={id} mobileMode={narrow} />;
}
