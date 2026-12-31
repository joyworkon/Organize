"use client";

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Check, ChevronDown, Trash2 } from "@/components/icons";
import { connectorLabel, connectorPath } from "@/lib/canvas/connector-path";
import { isImeComposing } from "@/lib/input/submit-guard";
import { createConnector, deleteConnector, updateConnector } from "@/lib/canvas/connectors";
import { screenToWorld } from "@/lib/canvas/coords";
import { CANVAS_COLOR_KEYS, COLOR_LABELS } from "@/lib/canvas/text-styles";
import { CANVAS_LIMITS } from "@/lib/canvas/validation";
import type { CanvasConnector, CanvasConnectorSide, CanvasDoc } from "@/lib/canvas/model";
import type { SnapRect } from "@/lib/canvas/snap";
import type { CanvasSelection, CanvasStore } from "./canvas-store";
import { toast } from "@/hooks/use-toast";

type Draft = { from: string; target?: string; side?: CanvasConnectorSide; point?: { x: number; y: number }; pointerId?: number };
export function useCanvasConnectors(store: CanvasStore, viewport: RefObject<HTMLDivElement | null>, interactive: boolean, connectionsOnly = false) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = useRef<Draft | null>(null);
  const [editingLabel, setEditingLabel] = useState<string | null>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const update = (value: Draft | null) => { current.current = value; setDraft(value); };
  const canEdit = () => interactive && !store.getState().readOnly && !store.getState().previewMode;
  const cancel = () => update(null);
  const start = (from: string, side?: CanvasConnectorSide, pointerId?: number) => {
    if (!canEdit()) return;
    store.getState().stopEdit();
    store.getState().select({ kind: "free", itemId: from });
    update({ from, side, pointerId });
  };
  const finish = (to: string | undefined) => {
    const pending = current.current;
    if (pending && to && canEdit()) {
      if ((store.getState().doc.connectors?.length ?? 0) >= CANVAS_LIMITS.maxConnectors) {
        toast({ title: "无法连接", description: "连接线数量已达上限", variant: "destructive" });
      } else store.getState().apply("创建连接线", (doc) => createConnector(doc, pending.from, to, pending.side));
    }
    cancel();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { current.current = null; setDraft(null); } };
    const blur = () => { current.current = null; setDraft(null); };
    window.addEventListener("keydown", key);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("blur", blur); };
  }, []);
  useEffect(() => {
    const unsubscribe = store.subscribe((state) => {
      if (state.readOnly || state.previewMode || current.current && !state.doc.freeItems.some((item) => item.id === current.current!.from)) {
        current.current = null; setDraft(null);
      }
    });
    if (!interactive) { current.current = null; setDraft(null); }
    return unsubscribe;
  }, [interactive, store]);
  useEffect(() => {
    if (editingLabel) { labelRef.current?.focus(); labelRef.current?.select(); }
  }, [editingLabel]);
  const consume = (e: ReactPointerEvent) => { e.preventDefault(); e.stopPropagation(); };
  return {
    draft, editingLabel, labelRef, start, cancel,
    keyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
      if (!canEdit() || e.key !== "Enter") return;
      const item = (e.target as Element).closest<HTMLElement>("[data-free-item-id]")?.dataset.freeItemId;
      if (!item || (e.target as Element).closest("button, input, textarea")) return;
      if (current.current) { e.preventDefault(); e.stopPropagation(); finish(item); }
      else if (connectionsOnly) { e.preventDefault(); e.stopPropagation(); store.getState().select({ kind: "free", itemId: item }); }
    },
    editLabel: (id: string) => { if (canEdit()) { setEditingLabel(id); labelRef.current?.focus(); } },
    down(e: ReactPointerEvent<HTMLDivElement>) {
      if (!canEdit() || e.button !== 0) return false;
      const target = e.target as Element;
      if (target.closest("[data-connector-id], .canvas-connector-toolbar, .canvas-connect-hint")) return true;
      const port = target.closest<HTMLElement>("[data-connector-port]");
      const item = target.closest<HTMLElement>("[data-free-item-id]")?.dataset.freeItemId;
      if (current.current && !target.closest("[data-connect-start]")) {
        consume(e); finish(item); return true;
      }
      if (port && item) {
        consume(e);
        start(item, port.dataset.connectorPort as CanvasConnectorSide, e.pointerId);
        e.currentTarget.setPointerCapture(e.pointerId);
        return true;
      }
      if (connectionsOnly && item && !target.closest("button, input, textarea")) {
        consume(e);
        store.getState().select({ kind: "free", itemId: item });
        return true;
      }
      return false;
    },
    move(e: ReactPointerEvent<HTMLDivElement>) {
      const pending = current.current;
      if (!pending || pending.pointerId !== e.pointerId) return false;
      consume(e);
      const rect = viewport.current?.getBoundingClientRect();
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-free-item-id]")?.dataset.freeItemId;
      if (rect) update({ ...pending, target: target === pending.from ? undefined : target, point: screenToWorld(e.clientX, e.clientY, rect, store.getState().viewport) });
      return true;
    },
    up(e: ReactPointerEvent<HTMLDivElement>) {
      if (!current.current || current.current.pointerId !== e.pointerId) return;
      consume(e);
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-free-item-id]")?.dataset.freeItemId;
      finish(to);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
  };
}

export function CanvasConnectorLayer({ store, doc, selection, boxes, zoom, interactive, draft, onEditLabel }: {
  store: CanvasStore; doc: CanvasDoc; selection: CanvasSelection;
  boxes: (SnapRect & { itemId: string })[]; zoom: number; interactive: boolean;
  draft: Draft | null; onEditLabel: (id: string) => void;
}) {
  const prefix = useId().replace(/:/g, "");
  const rects = new Map(boxes.map((box) => [box.itemId, box]));
  const pick = (id: string) => { store.getState().stopEdit(); store.getState().select({ kind: "connector", connectorId: id }); };
  const canEdit = interactive && !store.getState().readOnly;
  return <svg className="canvas-connectors" role="group" aria-label="元素连接线">
    {(doc.connectors ?? []).map((edge, index) => {
      const from = rects.get(edge.from), to = rects.get(edge.to);
      if (!from || !to) return null;
      const { d, mid } = connectorPath(edge, from, to);
      const selected = selection?.kind === "connector" && selection.connectorId === edge.id;
      const color = edge.color ? `var(--cv-text-${edge.color})` : "var(--cv-wire)";
      const marker = `${prefix}-${index}`;
      const scale = 1 / Math.max(0.65, zoom);
      const label = edge.label ? connectorLabel(edge.label, mid, from, to, scale) : null;
      return <g key={edge.id} data-connector-id={edge.id} className={selected ? "is-selected" : ""}
        role={canEdit ? "button" : undefined} tabIndex={canEdit ? 0 : undefined}
        aria-label={`连接线${edge.label ? `：${edge.label}` : ""}`} aria-pressed={canEdit ? selected : undefined}
        onPointerDown={canEdit ? (e) => { e.stopPropagation(); pick(edge.id); } : undefined}
        onDoubleClick={canEdit ? (e) => { e.stopPropagation(); pick(edge.id); onEditLabel(edge.id); } : undefined}
        onKeyDown={canEdit ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); pick(edge.id); if (e.key === "Enter") onEditLabel(edge.id); } } : undefined}>
        <defs>
          <marker id={marker} markerWidth={12 * scale} markerHeight={12 * scale} viewBox="0 0 12 12"
            refX="9" refY="6" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
            <path d="M 2 2 L 9 6 L 2 10" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <path className="canvas-connector-hit" d={d} stroke="transparent" fill="none" strokeWidth={20 / zoom}
          style={{ pointerEvents: canEdit ? "stroke" : "none" }} />
        {canEdit && <path className="canvas-connector-halo" d={d} stroke={color} fill="none" strokeLinecap="round"
          strokeWidth={8 / zoom} pointerEvents="none" />}
        <path className="canvas-connector-line" d={d} fill="none" strokeLinecap="round" strokeLinejoin="round"
          stroke={color} strokeWidth={(selected ? 2.2 : 1.7) * scale}
          strokeDasharray={edge.line === "dashed" ? `${6 * scale} ${5 * scale}` : undefined}
          markerEnd={edge.arrow !== "none" ? `url(#${marker})` : undefined}
          markerStart={edge.arrow === "both" ? `url(#${marker})` : undefined} pointerEvents="none" />
        {label && label.at !== mid && <line x1={mid.x} y1={mid.y} x2={label.at.x} y2={label.at.y}
          stroke={color} strokeWidth={scale} strokeDasharray={2 * scale} pointerEvents="none" />}
        {label && <g transform={`translate(${label.at.x} ${label.at.y}) scale(${scale})`} style={{ pointerEvents: canEdit ? "auto" : "none" }}>
          <rect x={-label.width / 2} y={-label.height / 2} width={label.width} height={label.height} rx="7"
            fill="hsl(var(--card))" stroke={color} strokeOpacity={selected ? 0.8 : 0.3} />
          <text textAnchor="middle" fontSize={13} fill="hsl(var(--foreground))" fontWeight={500}>
            {label.lines.map((line, i) => <tspan key={i} x="0" y={5 + (i - (label.lines.length - 1) / 2) * 18}>{line}</tspan>)}
          </text>
        </g>}
      </g>;
    })}
    {draft && (() => {
      const from = rects.get(draft.from);
      if (!from || !draft.point) return null;
      const target = draft.target ? rects.get(draft.target) : undefined;
      const { d } = connectorPath({ fromSide: draft.side }, from, target ?? { ...draft.point, width: 0, height: 0 });
      return <g pointerEvents="none">
        <path className="canvas-connector-draft" d={d} fill="none" strokeLinecap="round"
          stroke="var(--cv-wire)" strokeWidth={2 / zoom} strokeDasharray={target ? undefined : `${5 / zoom} ${4 / zoom}`} />
        {target && <rect x={target.x - 3} y={target.y - 3} width={target.width + 6} height={target.height + 6}
          rx="12" fill="none" stroke="hsl(var(--ring))" strokeWidth={2 / zoom} />}
      </g>;
    })()}
  </svg>;
}

/** The native select keeps platform keyboard and touch interaction. The visible
 * sample uses the current geometry instead of three similar text fields. */
function LineOption<T extends string>({ label, options, value, onChange }: {
  label: string; options: Record<T, string>; value: T; onChange: (value: T) => void;
}) {
  const sample = value === "curve" ? "M2 13C15 13 11 3 24 3" :
    value === "elbow" ? "M2 13H10Q13 13 13 10V6Q13 3 16 3H24" : value === "straight" ? "M2 13L24 3" : "M2 8H24";
  return <label className="canvas-line-option" title={label + " · " + options[value]}>
    <svg width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={sample} strokeDasharray={value === "dashed" ? "4 5" : undefined} />
      {(value === "both" || value === "end") && <path d="m19 3 5 5-5 5" />}
      {value === "both" && <path d="M7 3 2 8l5 5" />}
    </svg>
    <ChevronDown className="h-3 w-3" />
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {Object.entries<string>(options).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  </label>;
}

export function CanvasConnectorToolbar({ store, doc, selection, interactive, editingLabel, labelRef }: {
  store: CanvasStore; doc: CanvasDoc; selection: CanvasSelection; interactive: boolean;
  editingLabel: string | null; labelRef: RefObject<HTMLInputElement>;
}) {
  const edge = selection?.kind === "connector" ? doc.connectors?.find((entry) => entry.id === selection.connectorId) : null;
  if (!edge || !interactive || store.getState().readOnly) return null;
  const patch = (value: Partial<CanvasConnector>, typing = false) => store.getState().apply("修改连接线", (doc) => updateConnector(doc, edge.id, value), typing ? { coalesceKey: `connector-label:${edge.id}` } : undefined);
  return <div className="canvas-connector-toolbar" role="toolbar" aria-label="连接线属性" onPointerDown={(e) => e.stopPropagation()}>
    <div className="canvas-line-options">
      <LineOption label="连接线路径" options={{ curve: "平滑曲线", straight: "直线", elbow: "圆角折线" }}
        value={edge.routing ?? "curve"} onChange={(routing) => patch({ routing })} />
      <LineOption label="连接线箭头样式" options={{ none: "无箭头", end: "单向箭头", both: "双向箭头" }}
        value={edge.arrow} onChange={(arrow) => patch({ arrow })} />
      <LineOption label="连接线线型" options={{ solid: "实线", dashed: "虚线" }}
        value={edge.line} onChange={(line) => patch({ line })} />
    </div>
    <div className="canvas-swatch-row" role="group" aria-label="连接线颜色">
      {CANVAS_COLOR_KEYS.map((color) => <button key={color} type="button" className="canvas-swatch" aria-label={`连接线颜色：${COLOR_LABELS[color]}`}
        title={COLOR_LABELS[color]} aria-pressed={edge.color === color} onClick={() => patch({ color })}>
        <span style={{ background: color ? `var(--cv-text-${color})` : "var(--cv-wire)" }}>
          {edge.color === color && <Check className="h-3 w-3" />}
        </span>
      </button>)}
    </div>
    <input ref={labelRef} key={edge.id} aria-label="连接线标签" placeholder="添加标签" value={edge.label}
      data-editing={editingLabel === edge.id} maxLength={CANVAS_LIMITS.maxConnectorLabelLength}
      onChange={(e) => patch({ label: e.target.value }, true)} onKeyDown={(e) => {
        if (!isImeComposing(e) && (e.key === "Enter" || e.key === "Escape")) e.currentTarget.blur();
      }} />
    <button type="button" className="canvas-line-delete" aria-label="删除连接线" title="删除连接线"
      onClick={() => store.getState().apply("删除连接线", (doc) => deleteConnector(doc, edge.id))}><Trash2 /></button>
  </div>;
}
