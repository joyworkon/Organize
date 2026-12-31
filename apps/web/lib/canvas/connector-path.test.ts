import { describe, expect, it } from "vitest";
import { connectorLabel, connectorPath, layoutConnectors, portPlacement } from "./connector-path";
import { CONNECTOR_SIDES } from "./connectors";

const left = { x: 0, y: 0, width: 180, height: 56 };
const right = { ...left, x: 264, y: 80 };
const sides = { fromSide: "right", toSide: "left" } as const;

describe("连线路径", () => {
  it("分支默认曲线沿锚点法线进入，箭头与卡片留白，标签在线上", () => {
    const curve = connectorPath(sides, left, right);
    expect(curve.d).toContain(" C ");
    expect(curve.points.map((p) => p.y)).toEqual([28, 28, 108, 108]);
    expect(curve.points[0].x).toBeGreaterThan(180);
    expect(curve.points.at(-1)!.x).toBeLessThan(264);
    expect(curve.mid).toEqual({ x: 222, y: 68 });
    expect(connectorPath({ ...sides, routing: "straight" }, left, right).points).toHaveLength(2);
    const elbow = connectorPath({ ...sides, routing: "elbow" }, left, right);
    expect(elbow.d).toContain(" Q ");
    expect(elbow.mid).toEqual(curve.mid);
  });
  it("水平对齐不弯折，反向固定端点绕开卡片", () => {
    const aligned = { ...right, y: 0 };
    expect(connectorPath({}, left, aligned).points).toHaveLength(2);
    const path = connectorPath(sides, aligned, left);
    expect(path.points.some((p) => p.y < 0 || p.y > 56)).toBe(true);
    expect(path.points[1].x).toBeGreaterThan(path.points[0].x);
    expect(path.points.at(-2)!.x).toBeLessThan(path.points.at(-1)!.x);
  });
  it("重叠与同位置锚点不产生非法 SVG 坐标", () => {
    for (const fromSide of CONNECTOR_SIDES) for (const toSide of CONNECTOR_SIDES) {
      const path = connectorPath({ fromSide, toSide }, left, left);
      expect(path.d).not.toMatch(/NaN|Infinity/);
      expect(Number.isFinite(path.mid.x + path.mid.y)).toBe(true);
    }
  });
  it("标签避开沿途的无关便签和相邻行，只有必要时才移出中点", () => {
    const mid = { x: 222, y: 68 };
    expect(connectorLabel("出行", mid, [left, right]).at).toBe(mid);
    const boxes = [left, right, { x: 100, y: 44, width: 280, height: 48 }, { x: 110, y: -20, width: 285, height: 52 }];
    const placed = connectorLabel("出行", mid, boxes);
    expect(placed.at.x).toBe(mid.x);
    expect(placed.at.y - placed.height / 2).toBeGreaterThan(92);
    expect(connectorLabel("出行", mid, [...boxes].reverse()).at).toEqual(placed.at);
  });
  it("交叉线的标签按顺序错开放置，导出边界覆盖移出的文字", () => {
    const edge = { id: "1", from: "a", to: "b", ...sides, label: "下午", color: "", line: "solid", arrow: "end" } as const;
    const { labels, paths } = layoutConnectors([edge, { ...edge, id: "2", from: "c", to: "d", label: "上午" }], [
      { ...left, itemId: "a" }, { ...right, itemId: "b" },
      { ...left, itemId: "c", y: right.y }, { ...right, itemId: "d", y: left.y },
    ]);
    expect(labels).toHaveLength(2);
    expect(Math.abs(labels[1].y - labels[0].y)).toBeGreaterThan(labels[0].height);
    expect(paths[1].bounds.y).toBeLessThanOrEqual(labels[1].y);
    expect(paths[1].bounds.y + paths[1].bounds.height).toBeGreaterThanOrEqual(labels[1].y + labels[1].height);
  });
  it("端口避开短标签，拥挤时让出命中区域，端点不移动", () => {
    const box = { x: 196, y: 16, width: 44, height: 24 };
    expect(portPlacement("right", left, [], 1, true).top).toBe("calc(50% + 0px)");
    expect(portPlacement("right", left, [box], 1, true)).toMatchObject({ covered: false, top: "calc(50% + 26px)" });
    expect(portPlacement("right", left, [{ ...box, y: -20, height: 96 }], 1, true).covered).toBe(true);
    expect(portPlacement("left", left, [box], 1, true).left).toBe(-32);
    expect(portPlacement("left", left, [box], 1, false).left).toBe(-5);
  });
  it("长标签分行，不截断 Unicode 字符", () => {
    const words = "实验和记录🌱".repeat(14);
    const label = connectorLabel(words, { x: 222, y: 68 }, [left, right]);
    expect(label.at.y + label.height / 2 < 0 || label.at.y - label.height / 2 > 136).toBe(true);
    expect(label.width).toBeLessThanOrEqual(212);
    expect(label.lines.join("")).toBe(words);
    expect(label.lines.length).toBeGreaterThan(1);
  });
});
