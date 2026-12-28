/**
 * Indicateurs de chauffage SYNTHÉTIQUES de la démo (contrat §3.7) : chiffres inventés, aucune
 * mesure réelle. Un radiateur par lecture possible au moins, un jour de chaudière arrêtée, un jour
 * occupé sans mesure. Les jours exclus et les heures données changent la réponse, comme en vrai.
 *
 * `&heat=` dans l'adresse : `none` (aucun relais), `unresolved`, `unknown` (occupation inconnue),
 * `few` (trop peu de données), `previous` (intégration d'avant les comparaisons), `volumes` (volumes
 * déjà définis, dont un perdu), `noprobes` (sondes illisibles), `novolumes` (leur fichier est illisible), `hot`, `cold`, `error`, `denied`, `old`, `slow`.
 */
import type {
  ComparedPlace,
  Comparison,
  FleetRoom,
  HeadReading,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingComparisons,
  HeatingDay,
  HeatingHead,
  HeatingProbe,
  HeatingRequest,
  HeatingSide,
  HeatingVolume,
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
  ["h2", "Salle 1 #2", "13000000", "catching_up", 21, -0.6, 74, 0.38, 0.29, 1.2, ["no_room_sensor", SITE], "medium"],
  ["h3", "Salle 2 #1", "13000001", "well_served", 20.5, 0.4, 14, 0, 0, 1.9, ["no_room_sensor", "temperature_near_radiator", SITE], "low"],
  ["h4", "Salle 2 #2", "13000001", "well_served", 20.5, 0.2, 21, 0, 0, 1.7, ["no_room_sensor", "temperature_near_radiator", SITE], "low"],
  ["h5", "Salle 3", "dev-single-1", "short_sometimes", 19, -2.3, 78, 0.44, 0.31, 0.8, ["valve_not_calibrated", "no_room_sensor", SITE], "low"],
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
  stalled_share: r[3] === "catching_up" ? 0.06 : r[8],
  no_rise:
    r[11] === "none"
      ? null
      : r[0] === "h8"
        ? { days: 5, failed_days: ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"], not_heating: true }
        : { days: 0, failed_days: [], not_heating: false },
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

/** Température propre des têtes de la Salle 7, réglées sur une sonde de pièce. */
const OWN: Record<string, number> = { h10: 22.4, h11: 27.9 };

type Said = Partial<Comparison> & Pick<Comparison, "reading">;

// --- Volumes de l'utilisateur (§3.10), gardés en mémoire ------------------------------------------

const headOf = (id: string) => {
  const row = ROWS.find((r) => r[0] === id);
  return row && { head_id: id, name: row[1], room: row[2] };
};

/** Nom d'une tête de la démo. */
export const demoName = (id: string): string => headOf(id)?.name ?? id;

let volumes: HeatingVolume[] | null = null;

/** Volumes au départ, selon le mode ; ensuite ceux que l'on a enregistrés. */
function defined(mode: string | null): HeatingVolume[] {
  volumes ??=
    mode === "volumes"
      ? [
          {
            id: "v1",
            name: "Palier du haut",
            heads: [{ ...headOf("h2")!, room: "13000001" }, headOf("h8")!, { head_id: "gone-1", name: "Palier #3", room: "demo_6" }],
          },
          { id: "v2", name: "Ancien préau", heads: [{ head_id: "gone-2", name: "Préau", room: "demo_x" }] },
        ]
      : [];
  return volumes;
}

/** Les pièces, moins ce qui est dans un volume, puis les volumes : comme l'intégration. */
function divide(mode: string | null, circuit: HeatingCircuit) {
  const here = new Set(circuit.rooms.flatMap((r) => r.head_ids));
  const made = defined(mode).flatMap((v) => {
    const ids = v.heads.filter((h) => here.has(h.head_id)).map((h) => h.head_id);
    return ids.length === 0
      ? []
      : [
          {
            target: null,
            volume: v.id,
            name: v.name,
            head_ids: ids,
            absent: v.heads.filter((h) => !here.has(h.head_id)).map((h) => ({ head_id: h.head_id, name: h.name, known: headOf(h.head_id) !== undefined })),
            moved: v.heads.filter((h) => here.has(h.head_id) && headOf(h.head_id)!.room !== h.room).map((h) => h.name),
          },
        ];
  });
  const taken = new Set(made.flatMap((v) => v.head_ids));
  const left = circuit.rooms
    .map((r) => ({ target: r.target, volume: null, name: r.name, head_ids: r.head_ids.filter((h) => !taken.has(h)), absent: [], moved: [] }))
    .filter((r) => r.head_ids.length > 0);
  return [...left, ...made];
}

/** Sondes de l'eau et du dehors choisies dans la démo. */
let probes: { outdoor: HeatingProbe | null; water: HeatingProbe | null } = { outdoor: null, water: null };
/** Heure « prêt à » gardée par Home Assistant dans la démo. */
let keptReady: string | null = null;

export function demoProbes(
  mode: string | null,
  msg: Record<string, unknown>,
  nameOf: (id: string) => string,
): unknown {
  if (mode === "disk") {
    throw { code: "probes_not_saved", message: "" };
  }
  if (msg.ready_at !== undefined) {
    keptReady = msg.ready_at as string | null;
  }
  for (const kind of ["outdoor", "water"] as const) {
    const id = msg[kind] as string | null | undefined;
    if (id !== undefined) {
      probes = { ...probes, [kind]: id === null ? null : { entity_id: id, name: nameOf(id) } };
    }
  }
  return probes;
}

/** Deux jours froids puis des jours doux, comme l'intégration les rangerait. */
function withWeather(a: HeatingAnalysis): HeatingAnalysis {
  const mean = (all: number[]): number => all.reduce((s, v) => s + v, 0) / all.length;
  const water = a.circuit.id === null ? null : probes.water;
  a.indicators.days = a.indicators.days.map((d, i) => ({
    ...d,
    outdoor: probes.outdoor ? (i < 2 ? 1.5 + i / 2 : 9 + i / 4) : null,
    water: water ? (i < 2 ? 62 - i : 48 - i / 2) : null,
  }));
  const side = (days: HeatingDay[]): HeatingSide => ({
    days: days.map((d) => d.day),
    outdoor: mean(days.map((d) => d.outdoor!)),
    water: water ? mean(days.map((d) => d.water!)) : null,
    valve_median: mean(days.map((d) => d.valve_median!)),
    full_open_share: mean(days.map((d) => d.full_open_share!)),
    cold_share: mean(days.map((d) => d.cold_share!)),
  });
  const { days } = a.indicators;
  a.indicators.slope = !probes.outdoor
    ? null
    : a.indicators.reading === "unknown" || days.length < 4
      ? { reading: "unknown", reasons: ["weather_alike"], colder: null, milder: null }
      : { reading: "even", reasons: ["few_days"], colder: side(days.slice(0, 2)), milder: side(days.slice(2)) };
  const { confidence } = a.indicators;
  confidence.reasons = confidence.reasons.flatMap((r) =>
    r !== "outdoor_and_water_temperature_unknown" || (!water && !probes.outdoor)
      ? [r]
      : !water
        ? ["water_temperature_unknown"]
        : !probes.outdoor
          ? ["outdoor_temperature_unknown"]
          : [],
  );
  return { ...a, probes: { outdoor: probes.outdoor, water } };
}

export async function demoVolumes(mode: string | null, msg: Record<string, unknown>): Promise<unknown> {
  await demoCircuits(mode);
  if (mode === "novolumes") {
    throw { code: "volumes_unavailable", message: "" };
  }
  if (mode === "disk") {
    throw { code: "volumes_not_saved", message: "" };
  }
  const all = defined(mode);
  if (String(msg.type).endsWith("/delete")) {
    volumes = all.filter((v) => !(msg.volumes as string[]).includes(v.id));
    return { volumes: msg.volumes };
  }
  if (!String(msg.type).endsWith("/save")) {
    return { volumes: all };
  }
  const ids = msg.heads as string[];
  const old = all.find((v) => v.id === msg.volume);
  const volume: HeatingVolume = {
    id: old?.id ?? `v${Date.now()}`,
    name: String(msg.name).trim(),
    heads: ids.flatMap((id) => headOf(id) ?? old?.heads.find((h) => h.head_id === id) ?? []),
  };
  const next = all
    .filter((v) => v.id !== volume.id)
    .map((v) => ({ ...v, heads: v.heads.filter((h) => !ids.includes(h.head_id)) }))
    .filter((v) => v.heads.length > 0);
  const before = volumes;
  volumes = [...next, volume];
  const others = [...divide(mode, CIRCUIT).filter((p) => p.volume !== volume.id), ...CIRCUIT.rooms];
  if (others.some((p) => p.name.toLowerCase() === volume.name.toLowerCase())) {
    volumes = before;
    throw { code: "name_taken", message: "" };
  }
  return { volume };
}

interface Meant {
  key: string | number;
  setpoint: number;
  valve: number;
  gap: number;
}

/** Verdict simplifié d'un découpage que personne n'a écrit d'avance ; le vrai est dans l'intégration. */
function judge(a: Meant, b: Meant): Said {
  if (Math.abs(a.setpoint - b.setpoint) > 0.5) {
    return { reading: "setpoints_differ" };
  }
  const lacks = (m: Meant): boolean => m.valve >= 80 && m.gap <= -0.5;
  const [best, other] = a.valve <= b.valve ? [a, b] : [b, a];
  if (other.valve - best.valve < 20) {
    return { reading: lacks(a) || lacks(b) ? "short_alike" : "even" };
  }
  const reading = !lacks(other) ? "harmless" : best.valve <= 60 ? "uneven" : "no_spare";
  return { reading, favoured: best.key, short: other.key };
}

/**
 * Verdicts écrits à la main pour les pièces entières, un par lecture possible ; calculés simplement
 * pour les volumes de l'utilisateur.
 */
function comparisons(
  heads: HeatingHead[],
  days: string[],
  mode: string | null,
  circuit: HeatingCircuit,
): HeatingComparisons {
  const places = divide(mode === "novolumes" ? "none" : mode, circuit);
  const whole = (i: number): string | null => {
    const { target, head_ids } = places[i]!;
    const room = circuit.rooms.find((r) => r.target.id === target?.id);
    return room && room.head_ids.length === head_ids.length ? room.target.id : null;
  };
  const place = (id: string): number => places.findIndex((_, i) => whole(i) === id);
  const none = { favoured: null, short: null, doubts: [] };
  const known = days.length >= 4;
  const part = (hs: HeatingHead[], shift: number) =>
    hs.length === 0
      ? null
      : {
          valve_mean: Math.min(100, hs.reduce((n, h) => n + h.valve_mean!, 0) / hs.length + shift),
          gap: hs.reduce((n, h) => n + h.gap!, 0) / hs.length,
          head_temperature: null,
        };
  const inside: Record<string, Said> = {
    "13000000": { reading: "even" },
    "13000001": { reading: "harmless", favoured: "h3", short: "h4" },
    demo_6: { reading: "short_alike" },
    demo_7: { reading: "uneven", favoured: "h11", short: "h10", doubts: ["suspect_temperature"] },
  };
  const said: [string, string, Said][] = [
    ["demo_7", "demo_6", { reading: "uneven" }],
    ["demo_gone", "dev-single-1", { reading: "uneven", doubts: ["very_cold"] }],
    ["13000000", "demo_6", { reading: "no_spare" }],
    ["13000000", "demo_7", { reading: "not_confirmed" }],
  ];
  const meant = (key: string | number, hs: HeatingHead[]): Meant => {
    const mean = (k: "setpoint" | "valve_mean" | "gap"): number => hs.reduce((n, h) => n + h[k]!, 0) / hs.length;
    return { key, setpoint: mean("setpoint"), valve: mean("valve_mean"), gap: mean("gap") };
  };
  const judgedOf: HeatingHead[][] = [];
  const rooms = places.map((r, i): ComparedPlace => {
    const judged = heads.filter(
      (h) => known && r.head_ids.includes(h.head_id) && h.gap !== null && h.valve_mean !== null && h.reading !== "not_heated",
    );
    judgedOf.push(judged);
    const id = whole(i);
    const worst = [...judged].sort((a, b) => a.valve_mean! - b.valve_mean!);
    const said: Said | undefined =
      judged.length < 2
        ? undefined
        : id !== null
          ? inside[id]
          : judge(meant(worst[0]!.head_id, [worst[0]!]), meant(worst[worst.length - 1]!.head_id, [worst[worst.length - 1]!]));
    return {
      ...r,
      judged_heads: judged.map((h) => h.head_id),
      setpoint: judged[0]?.setpoint ?? null,
      parts: [part(judged, 3), part(judged, -2)],
      ...none,
      ...(said ?? { reading: "unknown" }),
    } as ComparedPlace;
  });
  const pairs: HeatingComparisons["pairs"] = [];
  rooms.forEach((a, i) =>
    rooms.slice(i + 1).forEach((b, k) => {
      if (!a.judged_heads.length || !b.judged_heads.length) {
        return;
      }
      const j = i + 1 + k;
      const [one, two] = [whole(i), whole(j)];
      if (one === null || two === null) {
        const own = judge(meant(i, judgedOf[i]!), meant(j, judgedOf[j]!));
        pairs.push({ ...none, ...own, rooms: [i, j], by_head: false } as HeatingComparisons["pairs"][number]);
        return;
      }
      const found = said.find(([x, y]) => [x, y].includes(one) && [x, y].includes(two));
      const named = found && found[2].reading !== "not_confirmed";
      pairs.push({
        rooms: [i, j],
        reading: found?.[2].reading ?? (a.setpoint !== b.setpoint ? "setpoints_differ" : "even"),
        favoured: named ? place(found[0]) : null,
        short: named ? place(found[1]) : null,
        doubts: found?.[2].doubts ?? [],
      });
    }),
  );
  const look = known && mode !== "hot";
  const has = (...ids: string[]): boolean => ids.every((id) => place(id) >= 0);
  // Les volumes de l'utilisateur dont les radiateurs n'ont pas tous la même chaleur.
  const own = rooms.flatMap((r, i): [number][] => (r.volume && r.reading === "uneven" ? [[i]] : []));
  return {
    periods: [days.slice(0, days.length >> 1), days.slice(days.length >> 1)],
    rooms,
    pairs,
    to_look_at: look
      ? [
          ...(has("demo_gone", "dev-single-1") ? [[place("demo_gone"), place("dev-single-1")] as [number, number]] : []),
          ...(has("demo_7", "demo_6") ? [[place("demo_7"), place("demo_6")] as [number, number]] : []),
          ...own,
          ...(has("demo_7") ? [[place("demo_7")] as [number]] : []),
        ]
      : [],
    short_alone: look && has("demo_9") ? [place("demo_9")] : [],
    bottlenecks: {
      compared: rooms.length,
      places:
        look && has("demo_9")
          ? [{ place: place("demo_9"), reading: "sometimes", share: 0.35, hours: 54.5, days: 8, held_days: 8 }]
          : [],
    },
    lost_volumes: defined(mode)
      .filter((v) => v.heads.every((h) => headOf(h.head_id) === undefined))
      .map((v) => ({ volume: v.id, name: v.name, heads: v.heads.map((h) => h.name) })),
    volumes_unavailable: mode === "novolumes",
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
  const readyAt = req.ready_at !== undefined ? req.ready_at : keptReady;
  const targets = req.targets?.map((t) => t.id);
  let heads = ROWS.filter((r) => !targets || targets.includes(r[2])).map((r) => {
    const h = head(r);
    const part = (shift: number) =>
      h.valve_mean === null || h.gap === null
        ? null
        : {
            valve_mean: Math.min(100, Math.max(0, h.valve_mean + shift)),
            gap: h.gap,
            head_temperature: OWN[h.head_id] ?? h.temperature,
          };
    return { ...h, head_temperature: OWN[h.head_id] ?? h.temperature, parts: [part(3), part(-2)] };
  });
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
  const circuit: HeatingCircuit = targets
    ? {
        ...CIRCUIT,
        id: null,
        kind: "rooms",
        source: "request",
        name: null,
        rooms: CIRCUIT.rooms.filter((r) => targets.includes(r.target.id)),
        unresolved_rooms: [],
      }
    : CIRCUIT;
  const answer: HeatingAnalysis = {
    circuit,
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
          ? readyAt
            ? "water_too_hot_by_day"
            : "water_too_hot"
          : mode === "cold"
            ? "water_too_cold"
            : "imbalance",
      confidence: unknown
        ? { level: "none", reasons: [!known ? "occupancy_unknown" : judged < 3 ? "too_few_heads" : "not_enough_data"] }
        : {
            level: suspects.length ? "low" : "medium",
            reasons: ["outdoor_and_water_temperature_unknown", ...(suspects.length ? ["suspect_days"] : []), ...(mode === "hot" && !readyAt ? ["morning_not_checked"] : []), SITE],
          },
      judged_heads: judged,
      excluded,
      short_heads: short,
      late_heads: heads.filter((h) => h.reading === "catching_up").map((h) => h.head_id),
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
      morning: readyAt
        ? {
            ready_at: readyAt,
            mornings: daily.length,
            tight_mornings: Math.max(0, daily.length - 1),
            tight: daily.length >= 3 ? true : null,
            full_open_share: 0.31,
            cold_share: 0.12,
            days: [],
          }
        : null,
    },
    heads,
    ...(mode === "previous" ? {} : { comparisons: comparisons(heads, days, mode, circuit) }),
  };
  return mode === "previous"
    ? answer
    : mode === "noprobes"
      ? { ...answer, probes: null, ready_at: null }
      : { ...withWeather(answer), ready_at: keptReady };
}
