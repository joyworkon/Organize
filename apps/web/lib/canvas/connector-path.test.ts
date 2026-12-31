import { describe, expect, it } from "vitest";
import { connectorLabel, connectorPath } from "./connector-path";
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
  it("长标签分行，不截断 Unicode 字符", () => {
    const words = "实验和记录🌱".repeat(14);
    const label = connectorLabel(words, { x: 222, y: 68 }, left, right);
    expect(label.at.y + label.height / 2 < 0 || label.at.y - label.height / 2 > 136).toBe(true);
    expect(label.width).toBeLessThanOrEqual(212);
    expect(label.lines.join("")).toBe(words);
    expect(label.lines.length).toBeGreaterThan(1);
  });
});
