/**
 * Phrase de lecture de l'historique d'une pièce (contrat §8.4) : des constats sur les mesures de la
 * période, pondérés par la durée. Ni cause, ni conseil, ni valeur supposée : un constat dont
 * les mesures manquent n'est pas écrit.
 */
import type { RoomHistory, Series } from "./history-data";
import { type SpanStats, combine, maxOf, meanOf, shareOfTime, spanStats } from "./history-series";

/** Vanne « à fond » (%). */
export const FULL_VALVE = 90;
/** Durée mesurée en dessous de laquelle rien n'est affirmé (ms). */
export const MIN_COVERED_MS = 3_600_000;

export interface RoomReading {
  /**
   * Température de la pièce : la sonde si elle a des mesures, sinon les têtes. `mean` est la
   * moyenne des appareils ; `min` et `max` sont lus par au moins l'un d'eux.
   */
  temperature: (SpanStats & { from: "sensor" | "heads" }) | null;
  /** Part du temps (mesure et consigne connues) à plus de `margin` sous la consigne. */
  below: number | null;
  /**
   * Ouverture moyenne des vannes (%), et part du temps où au moins une est à fond, sur les
   * instants où toutes les vannes mesurées sont connues.
   */
  valve: { mean: number; full: number | null } | null;
  /** Part du temps où le relais est en marche. */
  relay: number | null;
}

function enough<T extends { covered: number }>(stats: T | null): T | null {
  return stats && stats.covered >= MIN_COVERED_MS ? stats : null;
}

const spansOf = (list: readonly Series[]) => list.map((s) => s.spans);

export function roomReading(history: RoomHistory, margin: number): RoomReading {
  const fromSensor = history.sensors.some((s) => s.status === "ok");
  const read = spansOf(fromSensor ? history.sensors : history.temperatures);
  const room = combine(read, meanOf);
  const temperature = enough(spanStats(room));
  const each = read.map(spanStats).filter((s): s is SpanStats => s !== null);
  const gap = combine([room, history.setpoint.spans], ([t, sp]) =>
    t == null || sp == null ? null : t - sp,
  );
  const valves = combine(spansOf(history.valves), meanOf);
  const widest = combine(spansOf(history.valves.filter((v) => v.status === "ok")), maxOf);
  const valve = enough(spanStats(valves));
  // Un relais inconnu ne vaut jamais « arrêt » : l'instant n'est pas compté.
  const relay = combine(spansOf(history.relays), maxOf);
  return {
    temperature: temperature && {
      ...temperature,
      min: Math.min(...each.map((s) => s.min)),
      max: Math.max(...each.map((s) => s.max)),
      from: fromSensor ? "sensor" : "heads",
    },
    below: enough(spanStats(gap)) && shareOfTime(gap, (v) => v < -margin),
    valve: valve && {
      mean: valve.mean,
      full: enough(spanStats(widest)) && shareOfTime(widest, (v) => v >= FULL_VALVE),
    },
    relay: enough(spanStats(relay)) && shareOfTime(relay, (v) => v > 0),
  };
}

/** Part de 0 à 1 en pour cent ; presque rien n'est pas zéro, presque complet n'est pas complet. */
export function shareText(value: number): string {
  const pct = value * 100;
  if (pct > 0 && pct < 1) {
    return "< 1 %";
  }
  return `${pct > 99 && pct < 100 ? 99 : Math.round(pct)} %`;
}
