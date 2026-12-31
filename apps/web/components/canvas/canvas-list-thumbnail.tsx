import { Image as ImageIcon } from "@/components/icons";
import type { CanvasListSummary } from "@/lib/canvas/list-summary";

export function CanvasListThumbnail({ summary }: { summary?: CanvasListSummary | null }) {
  if (!summary?.shapes.length) {
    return <span className="canvas-list-thumbnail flex items-center justify-center text-xs text-muted-foreground">{summary ? "空白画布" : "暂无预览"}</span>;
  }
  return (
    <span className="canvas-list-thumbnail" aria-hidden="true">
      <svg viewBox="0 0 160 100" className="h-full w-full">
        {summary.edges?.map(([a, b], index) => {
          const from = summary.shapes[a], to = summary.shapes[b];
          if (!from || !to) return null;
          const x = (from.x + from.width / 2) * 160, y = (from.y + from.height / 2) * 100;
          const endX = (to.x + to.width / 2) * 160, endY = (to.y + to.height / 2) * 100;
          const mid = (x + endX) / 2;
          return <path key={index} d={`M ${x} ${y} C ${mid} ${y} ${mid} ${endY} ${endX} ${endY}`} stroke="var(--cv-wire)" strokeWidth=".7" fill="none" />;
        })}
        {summary.shapes.map((shape, index) => {
          const x = shape.x * 160;
          const y = shape.y * 100;
          const width = shape.width * 160;
          const height = shape.height * 100;
          return (
            <g key={index} className={`canvas-list-shape is-${shape.kind}`}>
              <rect x={x} y={y} width={width} height={height} rx={shape.ellipse ? width / 2 : 2}
                ry={shape.ellipse ? height / 2 : 2} style={shape.tint ? { fill: `var(--cv-bg-${shape.tint})` } : undefined} />
              {shape.kind === "text" && width > 12 && height >= 4 && <g fill="currentColor" opacity=".28">
                <rect x={x + width * .18} y={y + height * (height > 12 ? .3 : .45)} width={width * .64} height={Math.min(2, height * .12)} rx=".6" />
                {height > 12 && <rect x={x + width * .18} y={y + height * .6} width={width * .4} height={Math.min(2, height * .12)} rx=".6" />}
              </g>}
              {shape.kind === "image" && width > 8 && height > 8 && (
                <ImageIcon x={x + width / 2 - 4} y={y + height / 2 - 4} width={8} height={8} className="text-muted-foreground" />
              )}
            </g>
          );
        })}
      </svg>
    </span>
  );
}
