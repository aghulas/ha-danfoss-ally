/** Géométrie des courbes de l'historique d'une pièce (contrat §8.4) : échelles, repères, tracés. */
import { EXERCISE, type Span, type TimeWindow } from "./history-series";

export type Scale = (value: number) => number;

/** Échelle linéaire du domaine `[d0, d1]` vers `[r0, r1]`. */
export function linear(d0: number, d1: number, r0: number, r1: number): Scale {
  return (v) => r0 + ((v - d0) * (r1 - r0)) / (d1 - d0 || 1);
}

/** Axe vertical « rond » qui contient toutes les valeurs, sans zoomer sous 4 unités. */
export function niceAxis(lo: number, hi: number): { lo: number; hi: number; step: number } {
  const pad = Math.max(0, (4 - (hi - lo)) / 2);
  const [a, b] = [lo - pad, hi + pad];
  const step = [1, 2, 5, 10, 20, 50].find((s) => (b - a) / s <= 5) ?? 100;
  return { lo: Math.floor(a / step) * step, hi: Math.ceil(b / step) * step, step };
}

const LABEL_PX = 52;

/** Repères de l'axe du temps, à des heures ou jours civils ronds, assez espacés pour être lus. */
export function timeTicks(win: TimeWindow, width: number): { t: number; midnight: boolean }[] {
  const room = Math.max(1, Math.floor(width / LABEL_PX));
  const hours = (win.end - win.start) / 3_600_000;
  const step = [3, 6, 12, 24, 48, 120, 168].find((h) => hours / h <= room) ?? 240;
  const out: { t: number; midnight: boolean }[] = [];
  const d = new Date(win.start);
  while (d.getTime() <= win.end) {
    out.push({ t: d.getTime(), midnight: d.getHours() === 0 });
    if (step >= 24) {
      d.setDate(d.getDate() + step / 24);
    } else {
      d.setHours(d.getHours() + step);
    }
  }
  return out;
}

const p = (n: number): string => String(Math.round(n * 10) / 10);

/**
 * Tracé d'une série. Chaque trou lève le crayon : deux tranches ne sont reliées que si l'une
 * finit où l'autre commence. Historique : marches (un état vaut jusqu'au suivant). Moyennes
 * horaires : ligne entre les milieux d'heure.
 */
export function linePath(spans: readonly Span[], x: Scale, y: Scale): string {
  let d = "";
  let prev: Span | null = null;
  for (const s of spans) {
    if (s.value === null) {
      if (prev?.avg) {
        d += `H${p(x(prev.end))}`;
      }
      prev = null;
      continue;
    }
    const joined: boolean = prev !== null && prev.end === s.start;
    if (prev?.avg && (!joined || !s.avg)) {
      d += `H${p(x(prev.end))}`;
    }
    d += joined && s.avg && prev?.avg ? "" : `${joined ? "L" : "M"}${p(x(s.start))} ${p(y(s.value))}`;
    d += s.avg ? `L${p(x((s.start + s.end) / 2))} ${p(y(s.value))}` : `H${p(x(s.end))}`;
    prev = s;
  }
  return prev?.avg ? `${d}H${p(x(prev.end))}` : d;
}

/** État d'une bande ; `exercise` : vanne ouverte par son seul exercice, pas une demande. */
export type BandState = "on" | "off" | "exercise" | "unknown";

function bandState(value: number | null): BandState {
  return value === null ? "unknown" : value === EXERCISE ? "exercise" : value > 0 ? "on" : "off";
}

/** Bande marche / arrêt / inconnu sur toute la période écoulée ; un trou est `unknown`. */
export function bandBlocks(
  spans: readonly Span[],
  win: TimeWindow,
): { start: number; end: number; state: BandState }[] {
  const out: { start: number; end: number; state: BandState }[] = [];
  const push = (start: number, end: number, state: BandState): void => {
    const prev = out[out.length - 1];
    if (end <= start) {
      return;
    }
    if (prev && prev.state === state) {
      prev.end = end;
    } else {
      out.push({ start, end, state });
    }
  };
  let at = win.start;
  for (const s of spans) {
    push(at, s.start, "unknown");
    push(s.start, s.end, bandState(s.value));
    at = s.end;
  }
  push(at, win.until, "unknown");
  return out;
}
