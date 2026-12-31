import type { CanvasStarterOptionId } from "./canvas-starter-templates";

/** 模板缩略示意始终复用内容色板，预览不创建任何画布元素。 */
export function CanvasLayoutPreview({ kind }: { kind: CanvasStarterOptionId }) {
  const card = (x: number, y: number, width: number, height: number, color: string, marks = 1, radius = 2.4) => (
    <g key={x + "-" + y} transform={"translate(" + x + " " + y + ")"}>
      <rect width={width} height={height} rx={radius} fill="hsl(var(--background))" />
      <rect width={width} height={height} rx={radius} fill={"var(--cv-bg-" + color + ")"}
        stroke={"var(--cv-text-" + color + ")"} strokeOpacity=".32" strokeWidth=".8" />
      {Array.from({ length: marks }, (_, i) => (
        <rect key={i} x="4" y={height / 2 - (marks - 1) * 2.4 + i * 4.8 - 1}
          width={(width - 8) * (i % 2 ? .48 : .76)} height="2" rx="1" fill="currentColor" opacity={i ? ".21" : ".37"} />
      ))}
    </g>
  );
  return (
    <span className="canvas-layout-preview" aria-hidden="true">
      <svg viewBox="0 0 160 80" fill="none" focusable="false">
        {kind === "brainstorm" && <>
          {card(59, 30, 42, 20, "blue", 2)}
          {[14, 114].map((x) => [9, 33, 57].map((y) => card(x, y, 32, 14, "yellow")))}
        </>}
        {kind === "flowchart" && <>
          <path stroke="currentColor" opacity=".55" strokeWidth="1.2" d="M80 12V66 M77 20l3 3 3-3 M77 40l3 3 3-3 M77 60l3 3 3-3" />
          {["green", "blue", "blue", "gray"].map((color, i) => card(54, 4 + 20 * i, 52, 12, color, 1, i === 0 || i === 3 ? 6 : 2.4))}
        </>}
        {kind === "kanban" && ["gray", "blue", "green"].map((color, col) => (
          <g key={color} transform={"translate(" + (14 + col * 46) + " 10)"}>
            <rect width="40" height="60" rx="4" fill="hsl(var(--muted))" stroke="hsl(var(--border))" />
            <rect x="5" y="6" width="20" height="3" rx="1.5" fill={"var(--cv-text-" + color + ")"} opacity=".7" />
            {card(4, 15, 32, 17, color, 2)}
            {card(4, 36, 32, 17, color)}
          </g>
        ))}
        {kind === "swot" && ["green", "red", "blue", "yellow"].map((color, i) =>
          card(20 + (i % 2) * 62, 10 + Math.floor(i / 2) * 32, 58, 28, color, 3))}
        {kind === "project" && <>
          <rect x="17" y="8" width="126" height="64" rx="4" stroke="hsl(var(--border))" fill="hsl(var(--background))" />
          <rect x="24" y="15" width="55" height="4" rx="2" fill="currentColor" opacity=".45" />
          <rect x="24" y="23" width="100" height="2" rx="1" fill="currentColor" opacity=".24" />
          {["blue", "green", "purple"].map((color, i) => card(24 + i * 39, 32, 34, 18, color, 2))}
          {card(24, 55, 112, 10, "gray")}
        </>}
        {kind === "blank" && <>
          <rect x="23" y="10" width="114" height="60" rx="5" stroke="currentColor" opacity=".4" strokeDasharray="4 4"/>
          <path d="M80 32v16 M72 40h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".6"/>
        </>}
      </svg>
    </span>
  );
}
