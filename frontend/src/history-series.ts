/**
 * Séries temporelles de l'historique d'une pièce (contrat §8.4) : logique pure, sans DOM.
 *
 * Une série est une suite de tranches `{ start, end, value }`, triées et sans
 * recouvrement. Un trou est une tranche sans valeur, ou l'absence de tranche : il n'est
 * JAMAIS comblé ni relié. Deux sources :
 * - l'historique (`history_during_period`) : un état vaut jusqu'au suivant ; seuls
 *   `unavailable` / `unknown` sont un trou (un capteur stable n'écrit rien) ;
 * - les statistiques horaires (`statistics_during_period`) : une ligne manquante est un trou.
 */

/**
 * Tranche de temps (ms) ; `value` `null` = pas de mesure. `avg` : `value` est une moyenne
 * horaire ; `min` / `max` sont alors les extrêmes de l'heure, s'ils sont connus.
 */
export interface Span {
  start: number;
  end: number;
  value: number | null;
  avg?: boolean;
  min?: number;
  max?: number;
}

/** Fenêtre affichée. `until` : fin des mesures possibles (maintenant, si la fin est à venir). */
export interface TimeWindow {
  start: number;
  end: number;
  until: number;
}

/** État compressé de `history_during_period` (`lu` en secondes). */
export interface HistoryState {
  s: string;
  a?: Record<string, unknown>;
  lu: number;
}

/** Ligne de `statistics_during_period` (bornes en ms). */
export interface StatisticRow {
  start: number;
  end: number;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
}

/** Durées proposées, en jours civils. */
export const PERIODS = [1, 3, 7, 30] as const;
export type PeriodDays = (typeof PERIODS)[number];

/** Au-delà de cette durée, les mesures viennent d'abord des statistiques horaires. */
export const RECENT_DAYS = 3;

/**
 * Fenêtre de `days` jours civils qui finit ce soir à minuit, reculée de `back` fenêtres.
 * Bornes calculées sur le calendrier : un jour de changement d'heure dure 23 ou 25 h.
 */
export function timeWindow(days: number, back: number, now: number): TimeWindow {
  const midnight = (offset: number): number => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
  };
  const last = 1 - back * days;
  const start = midnight(last - days);
  const end = midnight(last);
  return { start, end, until: Math.max(start, Math.min(end, now)) };
}

/** État numérique ; tout le reste (`unavailable`, `unknown`, vide) est une absence. */
export function numericState(st: HistoryState): number | null {
  return toNumber(st.s);
}

/** État binaire en 1 / 0 ; tout autre état est une absence, jamais « arrêt ». */
export function binaryState(st: HistoryState): number | null {
  return st.s === "on" ? 1 : st.s === "off" ? 0 : null;
}

/** Lecteur d'un attribut numérique ; entité indisponible = absence. */
export function attributeState(name: string): (st: HistoryState) => number | null {
  return (st) =>
    st.s === "unavailable" || st.s === "unknown" ? null : toNumber(st.a?.[name]);
}

/** Attribut vrai / faux en 1 / 0 ; absent (version plus ancienne) ou indisponible = absence. */
export function flagState(name: string): (st: HistoryState) => number | null {
  return (st) => {
    const raw = st.s === "unavailable" || st.s === "unknown" ? null : st.a?.[name];
    return raw === true ? 1 : raw === false ? 0 : null;
  };
}

/** Valeur d'une demande de chauffe due au seul exercice de vanne : ni marche (> 0), ni arrêt (0). */
export const EXERCISE = -1;

/**
 * Demande d'une tête, où l'exercice de vanne enregistré remplace la demande. Sans
 * enregistrement à cet instant, la demande reste une demande.
 */
export function withExercise(demand: readonly Span[], exercise: readonly Span[]): Span[] {
  const proven = exercise.filter((s) => s.value === 1);
  return proven.length === 0
    ? [...demand]
    : combine([demand, proven], ([d, e]) => (d != null && d > 0 && e === 1 ? EXERCISE : (d ?? null)));
}

function toNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return null;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Tranches d'un historique, coupées à la fenêtre ; rien avant le premier état connu. */
export function spansFromHistory(
  states: readonly HistoryState[],
  win: TimeWindow,
  read: (st: HistoryState) => number | null,
): Span[] {
  const sorted = [...states].sort((a, b) => a.lu - b.lu);
  const out: Span[] = [];
  sorted.forEach((st, i) => {
    const next = sorted[i + 1];
    const start = Math.max(win.start, st.lu * 1000);
    const end = Math.min(win.until, next ? next.lu * 1000 : win.until);
    if (end <= start) {
      return;
    }
    const value = read(st);
    const prev = out[out.length - 1];
    if (prev && prev.end === start && prev.value === value) {
      prev.end = end;
    } else {
      out.push({ start, end, value });
    }
  });
  return out;
}

/** Tranches des statistiques horaires, coupées à la fenêtre. */
export function spansFromStatistics(rows: readonly StatisticRow[], win: TimeWindow): Span[] {
  return [...rows]
    .sort((a, b) => a.start - b.start)
    .map((r) => {
      const [min, max] = [toNumber(r.min), toNumber(r.max)];
      return {
        start: Math.max(win.start, r.start),
        end: Math.min(win.until, r.end),
        value: toNumber(r.mean),
        avg: true,
        ...(min === null ? {} : { min }),
        ...(max === null ? {} : { max }),
      };
    })
    .filter((s) => s.end > s.start);
}

/**
 * Historique récent complété, AVANT son premier état seulement, par les statistiques : elles
 * survivent à la purge de l'historique. Un trou à l'intérieur de l'historique reste un trou.
 */
export function withOlderStatistics(history: readonly Span[], stats: readonly Span[]): Span[] {
  const first = history[0];
  if (!first) {
    return [...stats];
  }
  return [...stats.filter((s) => s.end <= first.start), ...history];
}

/** Valeur à l'instant `t`, `null` dans un trou. */
export function valueAt(spans: readonly Span[], t: number): number | null {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = spans[mid]!;
    if (t < s.start) {
      hi = mid - 1;
    } else if (t >= s.end) {
      lo = mid + 1;
    } else {
      return s.value;
    }
  }
  return null;
}

/** Combine plusieurs séries, instant par instant (`fn` reçoit `null` pour une série en trou). */
export function combine(
  series: readonly (readonly Span[])[],
  fn: (values: (number | null)[]) => number | null,
): Span[] {
  const cuts = [...new Set(series.flatMap((s) => s.flatMap((x) => [x.start, x.end])))].sort(
    (a, b) => a - b,
  );
  const at = series.map(() => 0);
  const out: Span[] = [];
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const start = cuts[i]!;
    const end = cuts[i + 1]!;
    const values = series.map((s, k) => {
      while (at[k]! < s.length && s[at[k]!]!.end <= start) {
        at[k]! += 1;
      }
      const span = s[at[k]!];
      return span && span.start <= start ? span.value : null;
    });
    out.push({ start, end, value: fn(values) });
  }
  return out;
}

/** Moyenne des valeurs connues, `null` s'il n'y en a aucune. */
export function meanOf(values: readonly (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0) / known.length;
}

/** Plus grande des valeurs, `null` dès qu'une seule manque : le vrai maximum est inconnu. */
export function maxOf(values: readonly (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 || known.length < values.length ? null : Math.max(...known);
}

/** Résumé d'une série, pondéré par la durée. `covered` : durée mesurée (ms). */
export interface SpanStats {
  covered: number;
  mean: number;
  min: number;
  max: number;
}

export function spanStats(spans: readonly Span[]): SpanStats | null {
  let covered = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const { start, end, value, min: low, max: high } of spans) {
    if (value === null) {
      continue;
    }
    covered += end - start;
    sum += value * (end - start);
    min = Math.min(min, low ?? value);
    max = Math.max(max, high ?? value);
  }
  return covered > 0 ? { covered, mean: sum / covered, min, max } : null;
}

/** Part (0–1) du temps MESURÉ où `test` est vrai, `null` sans mesure. */
export function shareOfTime(
  spans: readonly Span[],
  test: (value: number) => boolean,
): number | null {
  const stats = spanStats(spans.map(({ start, end, value }) => ({ start, end, value: value === null ? null : +test(value) })));
  return stats ? stats.mean : null;
}

/** Part (0–1) de la période écoulée qui porte une mesure. */
export function coverage(spans: readonly Span[], win: TimeWindow): number {
  const elapsed = win.until - win.start;
  return elapsed > 0 ? (spanStats(spans)?.covered ?? 0) / elapsed : 0;
}
