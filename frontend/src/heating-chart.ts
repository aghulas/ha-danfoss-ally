/** Nuage de points de l'onglet « Équilibrage » (contrat §8.5) : un point par radiateur. */
import { linear, niceAxis } from "./history-chart";
import type { HeatingHead } from "./types";

export interface PlotPoint {
  head: HeatingHead;
  x: number;
  y: number;
}

export interface Plot {
  width: number;
  height: number;
  left: number;
  right: number;
  bottom: number;
  points: PlotPoint[];
  /** Repères de l'écart à la consigne (°C) et de l'ouverture (%), avec leur position. */
  rows: { value: number; y: number }[];
  columns: { value: number; x: number }[];
}

const LEFT = 34;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 38;

/**
 * Le point se place : l'ouverture et l'écart à la consigne sont connus. Une pièce hors gel est
 * loin au-dessus de sa consigne : elle écraserait l'échelle sans rien dire de l'équilibrage.
 */
export function plottable(head: HeatingHead): boolean {
  return head.reading !== "not_heated" && head.gap !== null && head.valve_mean !== null;
}

/** Points de gauche à droite : c'est aussi l'ordre des flèches du clavier. */
export function plot(heads: readonly HeatingHead[], width: number, height: number): Plot | null {
  const shown = heads.filter(plottable);
  if (shown.length === 0) {
    return null;
  }
  const gaps = shown.map((h) => h.gap!);
  const axis = niceAxis(Math.min(0, ...gaps), Math.max(0, ...gaps));
  const [right, bottom] = [width - RIGHT, height - BOTTOM];
  const x = linear(0, 100, LEFT, right);
  const y = linear(axis.lo, axis.hi, bottom, TOP);
  const rows = [];
  for (let value = axis.lo; value <= axis.hi; value += axis.step) {
    rows.push({ value, y: y(value) });
  }
  return {
    width,
    height,
    left: LEFT,
    right,
    bottom,
    rows,
    columns: [0, 25, 50, 75, 100].map((value) => ({ value, x: x(value) })),
    points: shown
      .map((head) => ({ head, x: x(head.valve_mean!), y: y(head.gap!) }))
      .sort((a, b) => a.x - b.x || a.y - b.y),
  };
}

/** Point le plus proche, s'il est à portée de doigt. */
export function nearest(points: readonly PlotPoint[], x: number, y: number, reach = 24): PlotPoint | null {
  let best: PlotPoint | null = null;
  let distance = reach;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= distance) {
      best = p;
      distance = d;
    }
  }
  return best;
}
