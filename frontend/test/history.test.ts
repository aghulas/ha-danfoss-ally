/** Onglet « Pièce » (contrat §8.4) : calcul des séries. Données synthétiques. */
import { describe, expect, it } from "vitest";

import { bandBlocks, linePath, linear, niceAxis, timeTicks } from "../src/history-chart";
import { type RoomHistory, type Series, fetchRoomHistory } from "../src/history-data";
import { roomSources } from "../src/history-entities";
import { roomReading } from "../src/history-reading";
import {
  EXERCISE,
  type Span,
  type TimeWindow,
  attributeState,
  binaryState,
  combine,
  coverage,
  meanOf,
  numericState,
  shareOfTime,
  spanStats,
  spansFromHistory,
  spansFromStatistics,
  timeWindow,
  valueAt,
  withExercise,
  withOlderStatistics,
} from "../src/history-series";
import type { FleetHome, FleetRoom, HassLike, HeadState, Room } from "../src/types";

const H = 3_600_000;
const win: TimeWindow = { start: 0, end: 24 * H, until: 10 * H };
const span = (a: number, b: number, value: number | null, avg?: boolean): Span => ({
  start: a * H,
  end: b * H,
  value,
  ...(avg ? { avg } : {}),
});
const at = (h: number, s: string, a?: Record<string, unknown>) => ({ s, lu: h * 3600, ...(a ? { a } : {}) });

describe("fenêtre de temps", () => {
  const now = new Date(2026, 0, 15, 9, 30).getTime();

  it("compte en jours civils et s'arrête à maintenant", () => {
    const w = timeWindow(1, 0, now);
    expect(new Date(w.start)).toEqual(new Date(2026, 0, 15));
    expect(new Date(w.end)).toEqual(new Date(2026, 0, 16));
    expect(w.until).toBe(now);
  });

  it("recule d'une période entière", () => {
    const w = timeWindow(7, 1, now);
    expect(new Date(w.start)).toEqual(new Date(2026, 0, 2));
    expect(new Date(w.end)).toEqual(new Date(2026, 0, 9));
    expect(w.until).toBe(w.end);
  });

  it("garde des minuits, même au changement d'heure", () => {
    for (const month of [2, 9]) {
      const w = timeWindow(30, 0, new Date(2026, month, 30, 12).getTime());
      expect([new Date(w.start).getHours(), new Date(w.end).getHours()]).toEqual([0, 0]);
    }
  });
});

describe("historique", () => {
  it("un état vaut jusqu'au suivant, rien n'est supposé avant le premier", () => {
    const spans = spansFromHistory([at(2, "20"), at(4, "21")], win, numericState);
    expect(spans).toEqual([span(2, 4, 20), span(4, 10, 21)]);
    expect(valueAt(spans, 1 * H)).toBeNull();
    expect(valueAt(spans, 9 * H)).toBe(21);
    expect(valueAt(spans, 11 * H)).toBeNull();
  });

  it("coupe à la fenêtre et fusionne les états égaux", () => {
    expect(spansFromHistory([at(-3, "20"), at(1, "20")], win, numericState)).toEqual([span(0, 10, 20)]);
  });

  it("indisponible et inconnu sont des trous, pas des zéros", () => {
    const spans = spansFromHistory([at(0, "5"), at(1, "unavailable"), at(2, "unknown"), at(3, "")], win, numericState);
    expect(spans).toEqual([span(0, 1, 5), span(1, 10, null)]);
    expect([binaryState(at(0, "on")), binaryState(at(0, "off")), binaryState(at(0, "unavailable"))]).toEqual([1, 0, null]);
  });

  it("lit la consigne dans l'attribut, sauf entité indisponible", () => {
    const read = attributeState("temperature");
    expect(read(at(0, "heat", { temperature: 21 }))).toBe(21);
    expect(read(at(0, "heat", { temperature: null }))).toBeNull();
    expect(read(at(0, "heat"))).toBeNull();
    expect(read(at(0, "unavailable", { temperature: 21 }))).toBeNull();
  });
});

describe("statistiques", () => {
  const rows = [0, 1, 3].map((h) => ({ start: h * H, end: (h + 1) * H, mean: h }));

  it("une heure absente est un trou", () => {
    const spans = spansFromStatistics(rows, win);
    expect(valueAt(spans, 1.5 * H)).toBe(1);
    expect(valueAt(spans, 2.5 * H)).toBeNull();
    expect(coverage(spans, win)).toBeCloseTo(0.3);
  });

  it("gardent les extrêmes de l'heure, pas ceux des moyennes", () => {
    const spans = spansFromStatistics([{ start: 0, end: H, mean: 20, min: 14, max: 23 }], win);
    expect(spanStats(spans)).toMatchObject({ mean: 20, min: 14, max: 23 });
    expect(shareOfTime(spans, (v) => v < 15)).toBe(0);
  });

  it("complètent l'historique avant son début, sans combler ses trous", () => {
    const history = [span(1, 2, 20), span(2, 4, null)];
    const merged = withOlderStatistics(history, spansFromStatistics(rows, win));
    expect(merged.map((s) => s.value)).toEqual([0, 20, null]);
    expect(withOlderStatistics([], spansFromStatistics(rows, win))).toHaveLength(3);
  });
});

describe("résumés", () => {
  it("sont pondérés par la durée et ignorent les trous", () => {
    const spans = [span(0, 1, 10), span(1, 4, 20), span(4, 10, null)];
    expect(spanStats(spans)).toEqual({ covered: 4 * H, mean: 17.5, min: 10, max: 20 });
    expect(shareOfTime(spans, (v) => v > 15)).toBe(0.75);
    expect(spanStats([span(0, 1, null)])).toBeNull();
    expect(shareOfTime([], () => true)).toBeNull();
  });

  it("combinent des séries aux instants différents", () => {
    const out = combine([[span(0, 2, 10)], [span(1, 2, 20), span(3, 4, 30)]], meanOf);
    expect(out).toEqual([span(0, 1, 10), span(1, 2, 15), span(2, 3, null), span(3, 4, 30)]);
  });
});

describe("tracés", () => {
  const x = linear(0, 10 * H, 0, 100);
  const y = linear(0, 10, 100, 0);

  it("un trou lève le crayon", () => {
    expect(linePath([span(0, 1, 5), span(1, 2, null), span(2, 3, 5)], x, y)).toBe("M0 50H10M20 50H30");
    expect(linePath([span(0, 1, 5), span(2, 3, 5)], x, y)).toBe("M0 50H10M20 50H30");
  });

  it("l'historique est en marches, les moyennes horaires en ligne", () => {
    expect(linePath([span(0, 1, 5), span(1, 2, 6)], x, y)).toBe("M0 50H10L10 40H20");
    expect(linePath([span(0, 1, 5, true), span(1, 2, 6, true)], x, y)).toBe("M0 50L5 50L15 40H20");
    // Une heure isolée reste visible, et une heure manquante coupe la ligne.
    expect(linePath([span(0, 1, 5, true), span(2, 3, 6, true)], x, y)).toBe("M0 50L5 50H10M20 40L25 40H30");
    expect(linePath([], x, y)).toBe("");
  });

  it("une bande montre l'inconnu, et rien après maintenant", () => {
    expect(bandBlocks([span(1, 2, 1), span(2, 3, 0), span(3, 4, null)], win)).toEqual([
      { start: 0, end: H, state: "unknown" },
      { start: H, end: 2 * H, state: "on" },
      { start: 2 * H, end: 3 * H, state: "off" },
      { start: 3 * H, end: 10 * H, state: "unknown" },
    ]);
  });

  it("un exercice de vanne a sa propre bande", () => {
    const demand = withExercise([span(0, 6, 1), span(6, 10, 0)], [span(0, 2, 0), span(2, 8, 1)]);
    expect(bandBlocks(demand, win).map((b) => b.state)).toEqual(["on", "exercise", "off"]);
  });

  it("les axes sont ronds et contiennent les valeurs", () => {
    expect(niceAxis(20, 20.4)).toEqual({ lo: 18, hi: 23, step: 1 });
    const wide = niceAxis(5, 38);
    expect(wide.lo).toBeLessThanOrEqual(5);
    expect(wide.hi).toBeGreaterThanOrEqual(38);
    const w = timeWindow(1, 0, new Date(2026, 0, 15, 9).getTime());
    expect(timeTicks(w, 330)).toHaveLength(5); // téléphone : toutes les 6 h
    expect(timeTicks(w, 900)).toHaveLength(9); // bureau : toutes les 3 h
    const month = timeTicks(timeWindow(30, 0, new Date(2026, 3, 10).getTime()), 330);
    expect(month.length).toBeLessThanOrEqual(7);
    expect(month.every((k) => k.midnight)).toBe(true);
  });
});

// --- Entités et lecture ----------------------------------------------------------------------

const head = (id: string, extra: Partial<HeadState> = {}): HeadState =>
  ({ device_id: id, name: `Tête ${id}`, online: true, faults: [], ...extra }) as HeadState;
const group: FleetRoom = {
  id: "g1", name: "Salle 1", kind: "group", head_count: 2, offline: 0, low_battery: 0,
  heating: false, window_open: false, inconsistent: 0, faults: 0,
};
const single: FleetRoom = { ...group, id: "h3", name: "Hall", kind: "single_head", head_id: "h3", head_count: 1, room_id: "73" };
const relay = (rooms: { room_id: string; name: string; linked: boolean }[]) => ({
  device_id: "r1", name: "Relais", on: true, online: true, linked_rooms: 1, rooms,
});
const home = (over: Partial<FleetHome> = {}): FleetHome => ({
  gid: "m1", name: "Maison", holiday_active: false, gateways: [], relays: [], rooms: [group, single], ...over,
});
const rooms = [
  {
    id: "g1", name: "Salle 1", product_id: "", comfort: null, setback: null, climate_entity_id: "climate.x1",
    heads: [
      head("h1"),
      head("h2", { reading_entities: { temperature: "sensor.z_t", heat_required: "binary_sensor.z_h" } }),
    ],
  },
] as Room[];

const ent = (entity_id: string, device_id: string, key: string | null, extra = {}) => ({
  entity_id, device_id, platform: "danfoss_ally_cloud", translation_key: key, ...extra,
});
function fakeHass(callWS: HassLike["callWS"] = async () => ({}) as never): HassLike {
  const list = [
    // Noms sans rapport avec la mesure : seul le registre compte.
    ent("sensor.a", "d1", null), ent("sensor.b", "d1", "valve_opening"), ent("binary_sensor.c", "d1", "heat_required"),
    ent("sensor.offset", "d1", null, { entity_category: "config" }),
    ent("sensor.d", "d2", "valve_opening"),
    ent("climate.e", "d3", null), ent("sensor.f", "d3", "valve_opening"),
    ent("sensor.s", "ds", null), ent("binary_sensor.r", "dr", "boiler_relay"),
    ent("sensor.target", "dc", "coordinator_relay_target"), ent("binary_sensor.rep", "dc", "coordinator_relay_reported"),
  ];
  const device = (id: string, ident: string) => ({ id, name: id, identifiers: [["danfoss_ally_cloud", ident]] as [string, string][] });
  const temp = { state: "20", attributes: { device_class: "temperature" } };
  return {
    callWS,
    entities: Object.fromEntries(list.map((e) => [e.entity_id, e])),
    devices: Object.fromEntries(
      [device("d1", "h1"), device("d2", "h2"), device("d3", "h3"), device("ds", "s1"), device("dr", "r1"), device("dc", "coord")].map((d) => [d.id, d]),
    ),
    states: Object.fromEntries(
      Object.entries({
        "sensor.a": temp, "sensor.offset": temp, "sensor.s": temp,
        "sensor.target": { state: "on", attributes: { rooms: [{ room_id: "native" }] } },
      }).map(([entity_id, s]) => [entity_id, { entity_id, ...s }]),
    ),
  };
}

describe("entités d'une pièce", () => {
  it("viennent du registre et de `reading_entities`, jamais du nom", () => {
    const s = roomSources(fakeHass(), home(), group, rooms);
    expect(s.heads.map((h) => [h.temperature?.entity_id, h.valve?.entity_id, h.demand?.entity_id])).toEqual([
      ["sensor.a", "sensor.b", "binary_sensor.c"],
      ["sensor.z_t", "sensor.d", "binary_sensor.z_h"],
    ]);
    expect(s.setpoint).toEqual({ entity_id: "climate.x1", attribute: "temperature" });
    expect(s.sensors).toEqual([]);
  });

  it("la vanne de Zigbee2MQTT sert si le capteur de l'intégration est masqué", () => {
    const hass = fakeHass();
    hass.entities!["sensor.d"]!.hidden = true;
    const z2m = structuredClone(rooms);
    z2m[0]!.heads[1]!.reading_entities!.valve_opening = "sensor.z_v";
    expect(roomSources(hass, home(), group, z2m).heads[1]!.valve?.entity_id).toBe("sensor.z_v");
  });

  it("une tête seule sans capteur de température lit son thermostat", () => {
    const s = roomSources(fakeHass(), home(), single, rooms);
    expect(s.heads[0]).toMatchObject({
      temperature: { entity_id: "climate.e", attribute: "current_temperature" },
      valve: { entity_id: "sensor.f" },
      demand: null,
    });
    expect(s.setpoint?.entity_id).toBe("climate.e");
    expect(s.exercise).toBeNull(); // aucune source ne le prouve pour une tête seule
  });

  it("la sonde est celle que la vue d'ensemble place dans la pièce", () => {
    const sensor = { device_id: "s1", name: "Sonde", online: true, room_id: "g1", temperature: 20, humidity: null, battery: null };
    expect(roomSources(fakeHass(), home({ sensors: [sensor] }), group, rooms).sensors[0]!.source?.entity_id).toBe("sensor.s");
    expect(roomSources(fakeHass(), home({ sensors: [{ ...sensor, room_id: null }] }), group, rooms).sensors).toEqual([]);
  });

  it("un relais n'est montré que si son lien est sûr", () => {
    const relays = (list: { room_id: string; name: string; linked: boolean }[], over: Partial<FleetHome> = {}, room = group) =>
      roomSources(fakeHass(), home({ relays: [relay(list)], ...over }), room, rooms).relays.map((r) => r.source?.entity_id);
    expect(relays([{ room_id: "70", name: "salle-1", linked: true }])).toEqual(["binary_sensor.r"]);
    expect(relays([{ room_id: "70", name: "Salle 1", linked: false }])).toEqual([]);
    expect(relays([{ room_id: "70", name: "Salle 2", linked: true }])).toEqual([]);
    // Deux pièces du même nom : lien ambigu, donc inconnu.
    expect(relays([{ room_id: "70", name: "Salle 1", linked: true }], { rooms: [group, { ...group, id: "g9" }] })).toEqual([]);
    // Pièce d'une tête : l'identifiant de pièce fait foi, pas le nom.
    expect(relays([{ room_id: "73", name: "Autre", linked: true }], {}, single)).toEqual(["binary_sensor.r"]);
  });

  it("le relais d'un coordinateur montre l'état rapporté, pas la cible", () => {
    const native = { ...group, id: "native" };
    expect(roomSources(fakeHass(), home({ rooms: [native] }), native, rooms).relays[0]!.source?.entity_id).toBe("binary_sensor.rep");
  });
});

describe("lecture dans Home Assistant", () => {
  const stat = (h: number, mean: number) => ({ start: h * H, end: (h + 1) * H, mean });

  it("récent : historique ; long terme : statistiques horaires", async () => {
    const calls: Record<string, unknown>[] = [];
    const hass = fakeHass(async (msg) => {
      calls.push(msg);
      const rows: Record<string, unknown> =
        msg.type === "recorder/statistics_during_period"
          ? { "sensor.a": [stat(0, 18)], "sensor.b": [stat(0, 40)] }
          : { "sensor.a": [at(1, "20")], "climate.x1": [at(0, "heat", { temperature: 21 })], "sensor.d": [at(0, "7")] };
      const asked = (msg.entity_ids ?? msg.statistic_ids) as string[];
      return Object.fromEntries(Object.entries(rows).filter(([id]) => asked.includes(id))) as never;
    });
    const sources = roomSources(hass, home(), group, rooms);
    const recent = await fetchRoomHistory(hass, sources, 1, win);
    expect(recent.temperatures[0]!.spans).toEqual([span(0, 1, 18, true), span(1, 10, 20)]);
    expect(recent.setpoint.spans).toEqual([span(0, 10, 21)]);
    expect(calls.every((c) => /^(recorder\/statistics|history\/history)_during_period$/.test(String(c.type)))).toBe(true);
    // La consigne est un attribut : sa lecture garde les attributs.
    expect(calls.find((c) => String(c.entity_ids) === "climate.x1")).toMatchObject({ no_attributes: false, minimal_response: false });

    const long = await fetchRoomHistory(hass, sources, 7, win);
    expect(long.temperatures[0]!.spans).toEqual([span(0, 1, 18, true)]);
    // Vanne sans statistiques : ce qui reste de l'historique.
    expect(long.valves[1]!.spans).toEqual([span(0, 10, 7)]);
  });

  it("l'exercice de vanne enregistré n'est pas compté comme demande", async () => {
    const read = async (attributes: Record<string, unknown>[], state = "heat") => {
      const hass = fakeHass(async (msg) => {
        const rows: Record<string, unknown> = {
          "binary_sensor.c": [at(0, "on"), at(8, "off")],
          "climate.x1": attributes.map((a, i) => at(i * 2, state, a)),
        };
        const asked = (msg.entity_ids ?? []) as string[];
        return Object.fromEntries(Object.entries(rows).filter(([id]) => asked.includes(id))) as never;
      });
      const h = await fetchRoomHistory(hass, roomSources(hass, home(), group, rooms), 1, win);
      return h.demands[0]!;
    };
    const share = (series: Series) => shareOfTime(series.spans, (v) => v > 0);
    const proven = await read([{ valve_exercise: false }, { valve_exercise: true }, { valve_exercise: false }]);
    expect(valueAt(proven.spans, 3 * H)).toBe(EXERCISE);
    expect(share(proven)).toBeCloseTo(0.6);
    expect(coverage(proven.spans, win)).toBe(1);
    // Rien d'enregistré (version plus ancienne), ou thermostat indisponible : reste une demande.
    expect(share(await read([{ temperature: 5 }]))).toBeCloseTo(0.8);
    expect(share(await read([{ valve_exercise: true }], "unavailable"))).toBeCloseTo(0.8);
  });

  it("distingue échec, absence d'enregistrement et absence d'entité", async () => {
    const hass = fakeHass(async (msg) => {
      const ids = (msg.entity_ids ?? msg.statistic_ids) as string[];
      if (ids.includes("sensor.a")) {
        throw new Error("base abîmée");
      }
      return (ids.includes("sensor.b") && msg.entity_ids ? { "sensor.b": [at(0, "50")] } : {}) as never;
    });
    const sources = roomSources(hass, home(), group, rooms);
    sources.heads[1]!.demand = null;
    const h = await fetchRoomHistory(hass, sources, 1, win);
    expect(h.temperatures.map((s) => s.status)).toEqual(["error", "empty"]);
    expect(h.valves[0]!.status).toBe("ok"); // une série illisible n'efface pas les autres
    expect(h.demands[1]!.status).toBe("no_entity");
  });
});

describe("phrase de lecture", () => {
  const s = (spans: Span[]): Series => ({ id: "x", name: "x", status: spans.length ? "ok" : "empty", spans });
  const base: RoomHistory = {
    window: win, temperatures: [], sensors: [], setpoint: s([]), valves: [], demands: [], relays: [],
  };

  it("ne dit rien sans mesure, ni consigne supposée", () => {
    expect(roomReading(base, 0.5)).toEqual({ temperature: null, below: null, valve: null, relay: null });
    const r = roomReading({ ...base, temperatures: [s([span(0, 4, 18)])] }, 0.5);
    expect(r.temperature?.mean).toBe(18);
    expect(r.below).toBeNull();
    expect(roomReading({ ...base, temperatures: [s([span(0, 0.5, 18)])] }, 0.5).temperature).toBeNull();
  });

  it("compare à la consigne seulement quand les deux sont connues", () => {
    const h = { ...base, temperatures: [s([span(0, 2, 18), span(2, 4, 20.6)])], setpoint: s([span(1, 10, 21)]) };
    expect(roomReading(h, 0.5).below).toBeCloseTo(1 / 3);
  });

  it("les extrêmes des têtes sont ceux lus par une tête, pas ceux de leur moyenne", () => {
    const h = { ...base, temperatures: [s([span(0, 4, 18)]), s([span(0, 4, 22)])] };
    expect(roomReading(h, 0.5).temperature).toMatchObject({ mean: 20, min: 18, max: 22 });
  });

  it("préfère la sonde de pièce aux têtes", () => {
    const h = { ...base, temperatures: [s([span(0, 4, 25)])], sensors: [s([span(0, 4, 20)])] };
    expect(roomReading(h, 0.5).temperature).toMatchObject({ mean: 20, from: "sensor" });
  });

  it("compte les vannes à fond, et un relais inconnu n'est pas à l'arrêt", () => {
    const r = roomReading(
      {
        ...base,
        valves: [s([span(0, 2, 90), span(2, 4, 10)]), s([span(0, 4, 10)])],
        relays: [s([span(0, 1, 1), span(1, 2, 0), span(2, 4, null)])],
      },
      0.5,
    );
    expect(r.valve).toEqual({ mean: 30, full: 0.5 });
    expect(r.relay).toBe(0.5);
    // Une vanne inconnue : l'instant ne compte ni pour ni contre « à fond ».
    const partial = roomReading(
      { ...base, valves: [s([span(0, 2, 95), span(2, 4, null)]), s([span(0, 4, 10)])] },
      0.5,
    );
    expect(partial.valve?.full).toBe(1);
  });
});
