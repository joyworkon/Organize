/** 列表和手机起步面板共用一张示意图。与便签和连线取同一套明暗色板。 */
export function CanvasEmptyPreview() {
  return (
    <svg className="canvas-empty-preview" viewBox="0 0 216 118" fill="none" aria-hidden="true" focusable="false">
      <g stroke="var(--cv-wire)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M81 59C113 59 104 31 131 31m-6-4 6 4-6 4" />
        <path d="M81 59C113 59 104 87 131 87m-6-4 6 4-6 4" />
      </g>
      {([
        [14, 37, 64, 44, "blue"],
        [136, 13, 65, 36, "yellow"],
        [136, 69, 65, 36, "green"],
      ] as const).map(([x, y, width, height, color]) => (
        <g key={color} transform={`translate(${x} ${y})`}>
          <rect width={width} height={height} y="2" rx="7" fill="var(--cv-wire)" opacity=".09" />
          <rect width={width} height={height} rx="7" fill={`var(--cv-bg-${color})`}
            stroke={`var(--cv-text-${color})`} strokeOpacity=".3" />
          <g fill={`var(--cv-text-${color})`}>
            <rect x="10" y={height / 2 - 6} width="28" height="4" rx="2" opacity=".76" />
            <rect x="10" y={height / 2 + 3} width="42" height="3" rx="1.5" opacity=".32" />
          </g>
        </g>
      ))}
      <path d="m52 70 10 24 3-8 8 8 4-4-8-8 8-3Z" fill="currentColor" stroke="hsl(var(--background))" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
