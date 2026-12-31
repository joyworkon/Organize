import { connectorAnchor, connectorSides } from "./connectors";
import type { CanvasConnector, CanvasConnectorSide } from "./model";
import type { SnapRect } from "./snap";

type Point = { x: number; y: number };
type Edge = Pick<CanvasConnector, "fromSide" | "toSide" | "routing">;
const normal: Record<CanvasConnectorSide, Point> = {
  top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 },
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const offset = (p: Point, vector: Point, n: number) => ({ x: p.x + vector.x * n, y: p.y + vector.y * n });
const center = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const xy = (p: Point) => p.x + " " + p.y;

function roundedPath(points: Point[], radius: number) {
  let d = "M " + xy(points[0]);
  let longest = 0;
  let mid = points[0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const length = distance(a, b);
    if (length > longest) { longest = length; mid = center(a, b); }
    if (!c) { d += " L " + xy(b); break; }
    const next = distance(b, c);
    const r = Math.min(radius, length / 2, next / 2);
    if (!r) continue;
    const toward = (p: Point, t: number) => ({ x: b.x + (p.x - b.x) * t, y: b.y + (p.y - b.y) * t });
    d += " L " + xy(toward(a, r / length)) + " Q " + xy(b) + " " + xy(toward(c, r / next));
  }
  return { d, mid, points };
}

/** When a fixed port faces away from the other card, turn outside the two boxes.
 * Score only the two endpoint obstacles, never scan every node on a pointer move. */
function detour(start: Point, end: Point, u: Point, v: Point, from: SnapRect, to: SnapRect) {
  const gap = 24;
  const a = offset(start, u, gap), b = offset(end, v, gap);
  const paths = [
    [a, { x: b.x, y: a.y }, b], [a, { x: a.x, y: b.y }, b],
    ...[Math.min(from.x, to.x) - gap, Math.max(from.x + from.width, to.x + to.width) + gap, (a.x + b.x) / 2]
      .map((x) => [a, { x, y: a.y }, { x, y: b.y }, b]),
    ...[Math.min(from.y, to.y) - gap, Math.max(from.y + from.height, to.y + to.height) + gap, (a.y + b.y) / 2]
      .map((y) => [a, { x: a.x, y }, { x: b.x, y }, b]),
  ];
  const cost = (path: Point[]) => path.slice(1).reduce((sum, p, i) => {
    const prev = path[i];
    const crosses = [from, to].some((box) =>
      Math.max(p.x, prev.x) > box.x - 4 && Math.min(p.x, prev.x) < box.x + box.width + 4 &&
      Math.max(p.y, prev.y) > box.y - 4 && Math.min(p.y, prev.y) < box.y + box.height + 4);
    return sum + distance(p, prev) + (crosses ? 1e7 : 0);
  }, 0);
  const route = paths.reduce((best, p) => cost(p) < cost(best) ? p : best);
  const points: Point[] = [];
  for (const p of [start, ...route, end]) {
    const prev = points.at(-1), prior = points.at(-2);
    if (prior && prev && ((p.x === prev.x && p.x === prior.x) || (p.y === prev.y && p.y === prior.y))) points.pop();
    points.push(p);
  }
  return points;
}

/** One path for visible stroke, hit area, selection, miniature and PNG. Coordinates
 * and control points stay in world space, so zooming never changes the route. */
export function connectorPath(edge: Edge, from: SnapRect, to: SnapRect) {
  const { source, target } = connectorSides(edge, from, to);
  const u = normal[source], v = normal[target];
  const a = connectorAnchor(from, source), b = connectorAnchor(to, target);
  const gap = Math.min(5, distance(a, b) / 6);
  const start = offset(a, u, gap), end = offset(b, v, gap);
  const mid = center(start, end);
  const dx = end.x - start.x, dy = end.y - start.y;
  const along = dx * u.x + dy * u.y, into = -dx * v.x - dy * v.y;
  const parallel = !!u.x === !!v.x;
  if (edge.routing === "straight" || (parallel && along > 0 && into > 0 && (!dx || !dy))) {
    return { d: "M " + xy(start) + " L " + xy(end), mid, points: [start, end] };
  }
  if (along <= 0 || into <= 0) {
    return roundedPath(detour(start, end, u, v, from, to), edge.routing === "elbow" ? 10 : 24);
  }
  if (edge.routing === "elbow") {
    if (!parallel) return roundedPath([start, u.x ? { x: end.x, y: start.y } : { x: start.x, y: end.y }, end], 12);
    const result = roundedPath([start,
      u.x ? { x: mid.x, y: start.y } : { x: start.x, y: mid.y },
      u.x ? { x: mid.x, y: end.y } : { x: end.x, y: mid.y }, end], 12);
    return { ...result, mid };
  }
  const c1 = offset(start, u, along * 0.52);
  const c2 = offset(end, v, into * 0.52);
  // Evaluate the cubic at t=.5 (the box midpoint is wrong for perpendicular ports).
  const label = { x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8, y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8 };
  return { d: "M " + xy(start) + " C " + xy(c1) + " " + xy(c2) + " " + xy(end), mid: label, points: [start, c1, c2, end] };
}

/** Use the same label bounds in the editor and the offscreen export. */
export function connectorLabel(label: string, mid: Point, boxes: readonly SnapRect[], scale = 1) {
  const lines: string[] = [];
  let width = 0, line = "", current = 0;
  for (const char of Array.from(label)) {
    const advance = /[ -~]/.test(char) ? (/[MW@%]/.test(char) ? 13 : 8) : 14;
    if (current + advance > 196) { lines.push(line); line = ""; current = 0; }
    line += char;
    current += advance;
    width = Math.max(width, current);
  }
  lines.push(line);
  const w = width + 16, h = 18 * lines.length + 6;
  const halfW = w * scale / 2 + 5, halfH = h * scale / 2 + 5;
  const inX = (box: SnapRect) => mid.x + halfW > box.x && mid.x - halfW < box.x + box.width;
  const inY = (box: SnapRect) => mid.y + halfH > box.y && mid.y - halfH < box.y + box.height;
  if (!boxes.some((box) => inX(box) && inY(box))) return { lines, width: w, height: h, at: mid };

  // 沿线中点所在的水平、竖直轴合并被卡片占用的区间，选择离中点最近的空白。
  // 只在有遮挡时求解，避免逐对遍历所有卡片。
  function nearestFree(origin: number, ranges: [number, number][]) {
    ranges.sort((a, b) => a[0] - b[0]);
    let start = Infinity, end = -Infinity;
    for (const [a, b] of ranges) {
      if (a >= end) {
        if (end > origin) break;
        start = a;
      }
      end = Math.max(end, b);
    }
    return origin - start <= end - origin ? start : end;
  }
  const x = nearestFree(mid.x, boxes.filter(inY).map((r) => [r.x - halfW, r.x + r.width + halfW]));
  const y = nearestFree(mid.y, boxes.filter(inX).map((r) => [r.y - halfH, r.y + r.height + halfH]));
  const at = Math.abs(x - mid.x) < Math.abs(y - mid.y) ? { x, y: mid.y } : { x: mid.x, y };
  return { lines, width: w, height: h, at };
}

/** 缩小时保持短标签可读。适合全部时也要为最大标签和绕行路径预留空间。 */
export const MAX_CONNECTOR_SCALE = 1 / 0.65;

/** 按文档顺序排标签。后一个标签避开卡片和前面已放好的标签。
 * 命中点、编辑器、适合视口和离屏导出使用同一份布局。 */
export function layoutConnectors(
  edges: readonly CanvasConnector[] | undefined,
  boxes: readonly (SnapRect & { itemId: string })[],
  scale = 1,
) {
  const rects = new Map(boxes.map((box) => [box.itemId, box]));
  const obstacles: SnapRect[] = [...boxes];
  const labels: SnapRect[] = [];
  const paths = (edges ?? []).flatMap((edge) => {
    const from = rects.get(edge.from), to = rects.get(edge.to);
    if (!from || !to) return [];
    const { d, mid, points } = connectorPath(edge, from, to);
    const label = edge.label ? connectorLabel(edge.label, mid, obstacles, scale) : null;
    let x = Math.min(...points.map((p) => p.x)), right = Math.max(...points.map((p) => p.x));
    let y = Math.min(...points.map((p) => p.y)), bottom = Math.max(...points.map((p) => p.y));
    if (label) {
      const width = label.width * scale, height = label.height * scale;
      const box = { x: label.at.x - width / 2, y: label.at.y - height / 2, width, height };
      labels.push(box);
      obstacles.push(box);
      x = Math.min(x, box.x);
      y = Math.min(y, box.y);
      right = Math.max(right, box.x + width);
      bottom = Math.max(bottom, box.y + height);
    }
    return [{ edge, d, mid, label, bounds: { x, y, width: right - x, height: bottom - y } }];
  });
  return { rects, paths, scale, labels };
}

/** 连接点占 24 屏幕像素。沿边移动命中点让出标签，实际线端仍固定在边的中点。 */
export function portPlacement(side: CanvasConnectorSide, box: SnapRect, labels: readonly SnapRect[], zoom: number, besideResizeHandle: boolean) {
  const u = normal[side];
  const center = connectorAnchor(box, side);
  // 悬停时连接点的命中区要贴住卡片，否则鼠标经过间隙会丢失 hover。
  const gap = (besideResizeHandle ? 32 : 5) / zoom;
  const radius = 12 / zoom;
  const anchor = offset(center, u, gap);
  const choices = [0, 26, -26];
  const shift = choices.find((n) => {
    const x = anchor.x + (u.x ? 0 : n / zoom), y = anchor.y + (u.y ? 0 : n / zoom);
    return !labels.some((r) => r.x < x + radius && r.x + r.width > x - radius &&
      r.y < y + radius && r.y + r.height > y - radius);
  });
  return {
    left: u.x ? (u.x < 0 ? -gap : `calc(100% + ${gap}px)`) : `calc(50% + ${(shift ?? 0) / zoom}px)`,
    top: u.y ? (u.y < 0 ? -gap : `calc(100% + ${gap}px)`) : `calc(50% + ${(shift ?? 0) / zoom}px)`,
    covered: shift == null,
  };
}
