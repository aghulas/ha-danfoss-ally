/**
 * Historique SYNTHÉTIQUE de la démo : une journée de chauffe inventée, calculée par des
 * formules. Aucune mesure réelle. Contient exprès un trou (tête indisponible la nuit), des
 * lignes de statistiques absentes et une mesure sans aucun enregistrement.
 */
import type { HistoryState, StatisticRow } from "../src/history-series";

const STEP = 600_000;
/** Ce que Home Assistant garde de l'historique, en jours ; au-delà : statistiques seules. */
const KEPT_DAYS = 10;

function hourOf(ms: number): number {
  const d = new Date(ms);
  return d.getHours() + d.getMinutes() / 60;
}

const occupied = (h: number): boolean => h >= 6 && h < 17;
const ease = (h: number, from: number, hours: number): number =>
  1 - Math.exp(-Math.max(0, h - from) / hours);

/** Température d'une pièce chauffée de 6 h à 17 h, avec un décalage par capteur. */
function temperature(ms: number, offset: number, speed: number): number {
  const h = hourOf(ms);
  const day = 15 + 6 * ease(h, 6, speed);
  const night = 21 - 6 * ease(h < 6 ? h + 24 : h, 17, 6);
  const wave = 0.25 * Math.sin(ms / 2_100_000 + offset);
  return Math.round(((occupied(h) ? day : night) + offset + wave) * 10) / 10;
}

function valve(ms: number, bias: number): number {
  const h = hourOf(ms);
  const v = occupied(h) ? 100 - 75 * ease(h, 6.5 + bias / 20, 1.6) + 6 * Math.sin(ms / 1_500_000 + bias) : 2;
  return Math.round(Math.min(100, Math.max(0, v + (occupied(h) ? bias : 0))));
}

function value(id: string, ms: number): string | null {
  const h = hourOf(ms);
  switch (id) {
    case "sensor.salle_1_1_temperature":
      return String(temperature(ms, 0.9, 1.3));
    case "sensor.salle_1_2_temperature":
      return h >= 1.5 && h < 4 ? "unavailable" : String(temperature(ms, 0.2, 2.2));
    case "sensor.capteur_salle_1_temperature":
      return String(temperature(ms, -0.5, 1.8));
    case "sensor.salle_5_1_temperature_2":
      return String(Math.round((11 + Math.sin(ms / 9_000_000)) * 10) / 10);
    case "sensor.salle_1_1_valve":
      return String(valve(ms, 0));
    case "sensor.salle_1_2_valve":
      return h >= 1.5 && h < 4 ? "unavailable" : String(valve(ms, 14));
    case "sensor.salle_5_1_valve":
      return "1";
    case "binary_sensor.salle_1_1_heat":
      return valve(ms, 0) > 25 ? "on" : "off";
    case "binary_sensor.salle_1_2_heat":
      return h >= 1.5 && h < 4 ? "unavailable" : valve(ms, 14) > 25 ? "on" : "off";
    case "binary_sensor.salle_5_1_heat_required_2":
      return "off";
    case "binary_sensor.relais":
      return valve(ms, 14) > 30 ? "on" : "off";
    default:
      return null; // rien d'enregistré
  }
}

function climate(id: string, ms: number): Record<string, unknown> | null {
  const h = hourOf(ms);
  if (id === "climate.salle_1") {
    return { temperature: h >= 6 && h < 17 ? 21 : 15 };
  }
  if (id === "climate.salle_3") {
    return { temperature: 19, current_temperature: temperature(ms, -1, 2) };
  }
  return id === "climate.salle_5" ? { temperature: 5 } : null;
}

export function demoHistory(ids: string[], from: string, to: string): Record<string, HistoryState[]> {
  const kept = Date.now() - KEPT_DAYS * 86_400_000;
  const start = Math.max(Date.parse(from), kept);
  const out: Record<string, HistoryState[]> = {};
  for (const id of ids) {
    const states: HistoryState[] = [];
    let last = "";
    for (let ms = start; ms < Date.parse(to); ms += STEP) {
      const a = climate(id, ms);
      const s = a ? "heat" : value(id, ms);
      const mark = `${s}${JSON.stringify(a)}`;
      if (s !== null && mark !== last) {
        states.push({ s, ...(a ? { a } : {}), lu: ms / 1000 });
        last = mark;
      }
    }
    if (states.length > 0) {
      out[id] = states;
    }
  }
  return out;
}

export function demoStatistics(ids: string[], from: string, to: string): Record<string, StatisticRow[]> {
  const out: Record<string, StatisticRow[]> = {};
  const hour = 3_600_000;
  for (const id of ids) {
    const rows: StatisticRow[] = [];
    for (let ms = Date.parse(from); ms + hour <= Date.parse(to); ms += hour) {
      const mean = Number(value(id, ms + hour / 2) ?? "x");
      // Une journée entière sans statistiques, comme après une panne.
      const lost = new Date(ms).getDate() % 9 === 4;
      if (Number.isFinite(mean) && !lost) {
        const all = [0, 1, 2, 3, 4, 5]
          .map((i) => Number(value(id, ms + i * STEP) ?? "x"))
          .filter(Number.isFinite);
        rows.push({ start: ms, end: ms + hour, mean, min: Math.min(mean, ...all), max: Math.max(mean, ...all) });
      }
    }
    if (rows.length > 0) {
      out[id] = rows;
    }
  }
  return out;
}
