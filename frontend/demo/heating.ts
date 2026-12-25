/**
 * Indicateurs de chauffage SYNTHÉTIQUES de la démo (contrat §3.7) : chiffres inventés, aucune
 * mesure réelle. Un radiateur par lecture possible au moins, un jour de chaudière arrêtée, un jour
 * occupé sans mesure. Les jours exclus et les heures données changent la réponse, comme en vrai.
 *
 * `&heat=` dans l'adresse : `none` (aucun relais), `unresolved`, `unknown` (occupation inconnue),
 * `few` (trop peu de données), `hot`, `cold`, `error`, `denied`, `old`, `slow`.
 */
import type {
  FleetRoom,
  HeadReading,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingHead,
  HeatingRequest,
  ValveFigures,
} from "../src/types";

const room = (id: string, name: string): FleetRoom => ({
  id,
  name,
  kind: "group",
  head_count: 2,
  online: true,
  offline: 0,
  low_battery: 0,
  heating: true,
  window_open: false,
  inconsistent: 0,
  faults: 0,
  temperature: 20.5,
  setpoint: 21,
});

/** Pièces ajoutées à la vue d'ensemble de la démo, pour avoir un vrai circuit. */
export const HEATING_ROOMS: FleetRoom[] = [
  room("demo_6", "Salle 6"),
  room("demo_7", "Salle 7"),
  room("demo_8", "Couloir 8"),
  room("demo_9", "Atelier 9"),
];

const SITE = "not_verified_on_site";

/** id, nom, cible, lecture, consigne, écart, vanne, à fond, manque, montée, raisons, confiance. */
type Row = [
  string,
  string,
  string,
  HeadReading,
  number | null,
  number | null,
  number | null,
  number,
  number | null,
  number | null,
  string[],
  "none" | "low" | "medium",
];

const ROWS: Row[] = [
  ["h1", "Salle 1 #1", "13000000", "normal", 21, -0.1, 47, 0.06, 0.02, 1.3, ["no_room_sensor", SITE], "medium"],
  ["h2", "Salle 1 #2", "13000000", "normal", 21, -0.3, 58, 0.11, 0.05, 1.2, ["no_room_sensor", SITE], "medium"],
  ["h3", "Salle 2 #1", "13000001", "well_served", 20.5, 0.4, 14, 0, 0, 1.9, ["no_room_sensor", "temperature_near_radiator", SITE], "low"],
  ["h4", "Salle 2 #2", "13000001", "well_served", 20.5, 0.2, 21, 0, 0, 1.7, ["no_room_sensor", "temperature_near_radiator", SITE], "low"],
  ["h5", "Salle 3", "dev-single-1", "short_sometimes", 19, -2.3, 78, 0.44, 0.31, 0.8, ["no_room_sensor", SITE], "medium"],
  ["h6", "Local 4", "dev-single-2", "unknown", null, null, null, 0, null, null, ["no_valve_history"], "none"],
  ["h7", "Salle 5 #1", "salle_5", "not_heated", 5, 6.2, 2, 0, 0, null, [SITE], "medium"],
  ["h8", "Salle 6 #1", "demo_6", "short_net", 21, -1.9, 96, 0.88, 0.81, 0.4, ["no_room_sensor", SITE], "medium"],
  ["h9", "Salle 6 #2", "demo_6", "short_net", 21, -1.4, 93, 0.79, 0.66, 0.6, ["few_days", "gaps", SITE], "low"],
  ["h10", "Salle 7 #1", "demo_7", "normal", 21, 0, 39, 0.03, 0.01, 1.4, [SITE], "medium"],
  ["h11", "Salle 7 #2", "demo_7", "normal", 21, 0.1, 33, 0.02, 0, 1.5, [SITE], "medium"],
  ["h12", "Couloir 8 #1", "demo_8", "always_open", 18, 1.6, 97, 0.94, 0, null, ["suspect_temperature", "no_room_sensor", SITE], "low"],
  ["h13", "Couloir 8 #2", "demo_8", "closed_setpoint_unknown", null, null, 3, 0, null, null, ["setpoint_not_read", SITE], "low"],
  // Tête couverte : manque de chaleur, mais degrés manquants non fiables.
  ["h15", "Atelier 9 #1", "demo_9", "short_net", 19, -2.8, 95, 0.85, 0.7, 0.5, ["suspect_temperature", "no_room_sensor", SITE], "low"],
  // Pièce absente de la vue d'ensemble : le nom reste du texte.
  ["h14", "Réserve", "demo_gone", "normal", 19, -0.2, 41, 0.05, 0.04, 1.1, ["no_room_sensor", SITE], "medium"],
];

const head = (r: Row): HeatingHead => ({
  head_id: r[0],
  name: r[1],
  target: { type: r[2].startsWith("dev-") ? "device" : "room", id: r[2] },
  temperature_source: r[10].includes("no_room_sensor") ? "head" : "room_sensor",
  reading: r[3],
  confidence: { level: r[11], reasons: r[10] },
  days: 7,
  coverage: r[11] === "none" ? null : 0.95,
  setpoint: r[4],
  temperature: r[4] === null || r[5] === null ? null : Math.round((r[4] + r[5]) * 10) / 10,
  gap: r[5],
  valve_mean: r[6],
  full_open_share: r[6] === null ? null : r[7],
  nearly_closed_share: r[6] === null ? null : r[6] < 15 ? 0.6 : 0.02,
  short_share: r[8],
  rise: { c_per_h: r[9], mornings: r[9] === null ? 1 : 6, relay_checked: r[0] !== "h14" },
  throttle_candidate: r[3] === "well_served",
});

const CIRCUIT: HeatingCircuit = {
  id: "relay:relay-synth",
  kind: "relay",
  source: "cloud",
  name: "Relais chaudière",
  rooms: [...new Set(ROWS.map((r) => r[2]))].map((id) => ({
    target: { type: id.startsWith("dev-") ? ("device" as const) : ("room" as const), id },
    name: ROWS.find((r) => r[2] === id)![1].split(" #")[0]!,
    head_ids: ROWS.filter((r) => r[2] === id).map((r) => r[0]),
  })),
  unresolved_rooms: [{ room_id: "72", name: "Local technique" }],
};

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function daysBefore(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
}

function figures(closed: number, full: number, median: number, cold: number): ValveFigures {
  return {
    readings: 320,
    nearly_closed_share: closed,
    regulating_share: Math.round((1 - closed - full) * 100) / 100,
    full_open_share: full,
    valve_median: median,
    cold_share: cold,
  };
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function demoCircuits(mode: string | null): Promise<{ circuits: HeatingCircuit[] }> {
  if (mode === "old") {
    throw { code: "unknown_command", message: "Unknown command." };
  }
  if (mode === "denied") {
    throw { code: "unauthorized", message: "Unauthorized" };
  }
  if (mode === "none") {
    return { circuits: [] };
  }
  return { circuits: [mode === "unresolved" ? { ...CIRCUIT, rooms: [] } : CIRCUIT] };
}

export async function demoAnalysis(mode: string | null, req: HeatingRequest): Promise<HeatingAnalysis> {
  await wait(mode === "slow" ? 20_000 : 600);
  if (mode === "error") {
    throw { code: "recorder_unavailable", message: "the recorder integration is not loaded" };
  }
  const targets = req.targets?.map((t) => t.id);
  let heads = ROWS.filter((r) => !targets || targets.includes(r[2])).map(head);
  const window = Array.from({ length: req.period_days }, (_, i) => daysBefore(req.period_days - i));
  const weekday = (d: string): boolean => ![0, 6].includes(new Date(`${d}T12:00`).getDay());
  const known = mode !== "unknown" || (req.days !== undefined && req.start_hour !== undefined);
  // Les consignes ne sont trouvées que sur les dix derniers jours.
  const found = mode === "unknown" ? [] : window.slice(-10).filter(weekday);
  const days = (req.days ?? found).filter((d) => !req.exclude_days?.includes(d)).slice(mode === "few" ? -2 : 0);
  const few = !known || days.length < 3;
  const off = window.slice(-10).filter(weekday)[1];
  const lost = window.slice(-10).filter(weekday)[3];
  let daily = days
    .filter((d) => !few && d !== lost)
    .map((day, i) => {
      const w = ((i * 7) % 5) / 100;
      const f =
        day === off && mode !== "cold" && mode !== "hot"
          ? figures(0.01, 0.95, 100, 0.93)
          : mode === "hot"
            ? figures(0.3 + w, 0.05, 24 + i, 0.03)
            : mode === "cold"
              ? figures(0.02, 0.62 + w, 94, 0.44)
              : figures(0.17 + w, 0.22 - w, 43 + i, 0.09 + w / 2);
      return { day, ...f };
    });
  if (few) {
    heads = heads.map((h) => ({
      ...h,
      reading: "unknown" as const,
      confidence: { level: "none" as const, reasons: [known ? "not_enough_data" : "occupancy_unknown"] },
      gap: null,
      setpoint: null,
      rise: { c_per_h: null, mornings: 0, relay_checked: false },
      throttle_candidate: false,
    }));
  }
  if (mode === "hot") {
    heads = heads.filter((h) => !h.reading.startsWith("short")).map((h) => ({ ...h, throttle_candidate: false }));
  }
  // Comme l'intégration : un jour de chaudière arrêtée est écarté, sauf si les jours sont demandés.
  const stopped = daily.filter((d) => d.full_open_share! >= 0.9);
  const leftOut = req.days || 2 * stopped.length >= daily.length ? [] : stopped;
  const suspects = leftOut.length ? [] : stopped.map((d) => d.day);
  const isLeftOut = (day: string): boolean => leftOut.some((d) => d.day === day);
  daily = daily.filter((d) => !isLeftOut(d.day));
  const short = heads.filter((h) => h.reading.startsWith("short")).map((h) => h.head_id);
  const excluded = heads
    .filter((h) => ["unknown", "not_heated", "closed_setpoint_unknown"].includes(h.reading))
    .map((h) => ({
      head_id: h.head_id,
      reason:
        h.reading === "not_heated"
          ? "not_heated"
          : h.reading === "unknown"
            ? h.confidence.reasons[0]!
            : "setpoint_not_read",
    }));
  const judged = heads.length - excluded.length;
  const unknown = few || judged < 3;
  const mean = (k: keyof ValveFigures): number | null =>
    daily.length ? daily.reduce((s, d) => s + (d[k] ?? 0), 0) / daily.length : null;
  return {
    circuit: targets
      ? { ...CIRCUIT, id: null, kind: "rooms", source: "request", name: null, unresolved_rooms: [] }
      : CIRCUIT,
    window: {
      first_day: req.days?.[0] ?? window[0]!,
      last_day: req.days?.[req.days.length - 1] ?? window[window.length - 1]!,
      step: req.step,
      recorder_keep_days: 10,
    },
    occupancy: {
      days: days.filter((d) => !isLeftOut(d)),
      start_hour: req.start_hour ?? (mode === "unknown" ? null : 8),
      end_hour: req.end_hour ?? (mode === "unknown" ? null : 17),
      days_source: req.days ? "request" : days.length ? "setpoints" : "unknown",
      hours_source: req.start_hour !== undefined ? "request" : mode === "unknown" ? "unknown" : "setpoints",
    },
    indicators: {
      reading: unknown
        ? "unknown"
        : mode === "hot"
          ? "water_too_hot"
          : mode === "cold"
            ? "water_too_cold"
            : "imbalance",
      confidence: unknown
        ? { level: "none", reasons: [!known ? "occupancy_unknown" : judged < 3 ? "too_few_heads" : "not_enough_data"] }
        : {
            level: suspects.length ? "low" : "medium",
            reasons: ["outdoor_and_water_temperature_unknown", ...(suspects.length ? ["suspect_days"] : []), SITE],
          },
      judged_heads: judged,
      excluded,
      short_heads: short,
      ...(daily.length
        ? {
            readings: 320 * daily.length,
            nearly_closed_share: mean("nearly_closed_share"),
            regulating_share: mean("regulating_share"),
            full_open_share: mean("full_open_share"),
            valve_median: mean("valve_median"),
            cold_share: mean("cold_share"),
          }
        : {
            readings: 0,
            nearly_closed_share: null,
            regulating_share: null,
            full_open_share: null,
            valve_median: null,
            cold_share: null,
          }),
      days: daily,
      suspect_days: suspects,
      left_out_days: leftOut,
    },
    heads,
  };
}
