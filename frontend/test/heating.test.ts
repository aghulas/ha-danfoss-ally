/** Onglets « Équilibrage » et « Loi d'eau » (contrat §8.5, §8.6). Données synthétiques. */
import { describe, expect, it, vi } from "vitest";

import { choiceOf, compared as comparedHeads, comparisonFields, currentChoice, divisionKey, knowsVolumes, mayAdjust, hasSeveral, readCase, roomNames, steps, verdictText, verdictTone } from "../src/heating-pairs";
import {
  calibrationDoubt,
  isShort,
  notHeating,
  notRegulating,
  regulationUnknown,
  circuitText,
  curveDays,
  excludedHeads,
  groupOf,
  groupRooms,
  headCheck,
  headText,
  medianRise,
  reasonText,
} from "../src/heating-reading";
import {
  DEFAULT_CHOICE,
  buildRequest,
  chooseDays,
  isWeekday,
  readyTime,
  localDay,
  settingsProblem,
  windowDays,
} from "../src/heating-request";
import { HeatingSession } from "../src/heating-session";
import { DanfossAllyHeating } from "../src/heating";
import { DanfossAllyVolumes, type VolumeDraft, roomChoices, scopeOf, volumeDraft } from "../src/heating-volumes";
import { DanfossAllyProbes, probeOptions, renderSlope, slopeText } from "../src/heating-weather";
import { DanfossAllyBalancing } from "../src/heating-balancing";
import { renderCurve } from "../src/heating-curve";
import { dayText, gapText } from "../src/heating-text";
import { shareText } from "../src/history-reading";
import { t } from "../src/localize";
import type {
  ComparedPlace,
  ComparisonReading,
  FleetOverview,
  FleetRoom,
  HassLike,
  HeadReading,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingComparisons,
  HeatingHead,
  HeatingSlope,
} from "../src/types";

const room = (id: string, extra: Partial<FleetRoom> = {}): FleetRoom => ({
  id,
  name: id,
  head_count: 1,
  offline: 0,
  low_battery: 0,
  heating: false,
  window_open: false,
  inconsistent: 0,
  faults: 0,
  ...extra,
});

const overview = {
  homes: [
    {
      gid: "h",
      name: "Maison",
      holiday_active: false,
      gateways: [],
      relays: [],
      rooms: [room("g1", { kind: "group" }), room("r2", { kind: "single_head", head_id: "d2" })],
    },
  ],
  totals: {},
} as unknown as FleetOverview;

const circuit = (id: string, rooms = 1): HeatingCircuit => ({
  id,
  kind: "relay",
  source: "cloud",
  name: id,
  rooms: Array.from({ length: rooms }, (_, i) => ({
    target: { type: "room", id: `g${i}` },
    name: `g${i}`,
    head_ids: [],
  })),
  unresolved_rooms: [],
});

const head = (id: string, reading: HeadReading, extra: Partial<HeatingHead> = {}): HeatingHead => ({
  head_id: id,
  name: `Salle ${id}`,
  target: { type: "room", id: "g1" },
  temperature_source: "head",
  reading,
  confidence: { level: "medium", reasons: [] },
  days: 6,
  coverage: 1,
  setpoint: 21,
  temperature: 20,
  gap: -1,
  valve_mean: 50,
  full_open_share: 0.1,
  nearly_closed_share: 0.1,
  short_share: 0,
  rise: { c_per_h: 1, mornings: 5, relay_checked: true },
  throttle_candidate: false,
  ...extra,
});

const figures = {
  readings: 10,
  nearly_closed_share: 0.1,
  regulating_share: 0.6,
  full_open_share: 0.3,
  valve_median: 50,
  cold_share: 0.1,
};

function analysis(heads: HeatingHead[] = [], id: string | null = "c1"): HeatingAnalysis {
  return {
    circuit: { ...circuit("c1"), id },
    window: { first_day: "2026-01-05", last_day: "2026-01-09", step: "15min", recorder_keep_days: 10 },
    occupancy: {
      days: ["2026-01-05", "2026-01-06", "2026-01-07"],
      start_hour: 8,
      end_hour: 17,
      days_source: "setpoints",
      hours_source: "setpoints",
    },
    indicators: {
      ...figures,
      reading: "imbalance",
      confidence: { level: "medium", reasons: [] },
      judged_heads: 3,
      excluded: [],
      short_heads: [],
      days: [
        { day: "2026-01-05", ...figures },
        { day: "2026-01-07", ...figures },
      ],
      suspect_days: ["2026-01-07"],
      left_out_days: [],
    },
    heads,
  };
}

describe("demande d'analyse", () => {
  it("un circuit lisible part avec ses options, sans champ vide", () => {
    expect(buildRequest({ ...DEFAULT_CHOICE, circuit: "c1" }, [circuit("c1")], overview)).toEqual({
      circuit: "c1",
      step: "15min",
      period_days: 14,
    });
    const full = { ...DEFAULT_CHOICE, circuit: "c1", exclude: ["2026-01-05"], hours: { start: 8, end: 17 } };
    expect(buildRequest(full, [circuit("c1")], overview)).toMatchObject({
      exclude_days: ["2026-01-05"],
      start_hour: 8,
      end_hour: 17,
    });
  });

  it("rien ne part pour un circuit sans radiateur connu, ou sans pièce choisie", () => {
    expect(buildRequest({ ...DEFAULT_CHOICE, circuit: "c1" }, [circuit("c1", 0)], overview)).toBeNull();
    expect(buildRequest(DEFAULT_CHOICE, [], overview)).toBeNull();
    expect(buildRequest({ ...DEFAULT_CHOICE, rooms: ["disparue"] }, [], overview)).toBeNull();
  });

  it("une pièce d'une seule tête est visée par sa tête, une autre par son groupe", () => {
    expect(buildRequest({ ...DEFAULT_CHOICE, rooms: ["g1", "r2"] }, [], overview)?.targets).toEqual([
      { type: "room", id: "g1" },
      { type: "device", id: "d2" },
    ]);
  });

  it("les jours sont des jours civils, sans décalage de fuseau", () => {
    expect(localDay("2026-01-05").getDate()).toBe(5);
    expect(dayText({ language: "fr" } as HassLike, "2026-01-05")).toContain("5");
    expect(windowDays(analysis().window)).toHaveLength(5);
    // Changement d'heure : un seul jour par date.
    expect(
      windowDays({ ...analysis().window, first_day: "2026-03-28", last_day: "2026-03-30" }),
    ).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
    expect(isWeekday("2026-01-09")).toBe(true);
    expect(isWeekday("2026-01-10")).toBe(false);
  });

  it("décocher un jour trouvé l'exclut, le recocher le rend", () => {
    const occ = analysis().occupancy;
    const out = chooseDays(DEFAULT_CHOICE, occ, ["2026-01-05", "2026-01-06"]);
    expect(out).toMatchObject({ days: null, exclude: ["2026-01-07"] });
    const after = { ...occ, days: ["2026-01-05", "2026-01-06"] };
    expect(chooseDays(out, after, occ.days)).toMatchObject({ days: null, exclude: [] });
  });

  it("cocher un jour non trouvé donne les jours un par un", () => {
    const picked = ["2026-01-08", "2026-01-05"];
    const out = chooseDays(DEFAULT_CHOICE, analysis().occupancy, picked);
    expect(out).toMatchObject({ days: ["2026-01-05", "2026-01-08"], exclude: [] });
    expect(chooseDays(out, analysis().occupancy, ["2026-01-05"]).days).toEqual(["2026-01-05"]);
  });

  it("compter un jour écarté d'office donne les jours un par un : l'intégration le garde alors", () => {
    const occ = analysis().occupancy;
    const out = chooseDays(DEFAULT_CHOICE, occ, [...occ.days, "2026-01-08"]);
    expect(out).toMatchObject({ days: [...occ.days, "2026-01-08"], exclude: [] });
  });

  it("dit ce qui manque à une saisie", () => {
    expect(settingsProblem([], null, null, true)).toBe("days");
    expect(settingsProblem(["d"], null, null, true)).toBeNull();
    expect(settingsProblem(["d"], null, null, false)).toBe("hours_needed");
    expect(settingsProblem(["d"], 8, null, true)).toBe("hours_pair");
    expect(settingsProblem(["d"], 17, 8, true)).toBe("hours_order");
    expect(settingsProblem(["d"], 8, 17, false)).toBeNull();
  });
});

describe("classement des radiateurs", () => {
  it("ne propose de brider que les candidats désignés", () => {
    expect(headCheck(head("a", "well_served"))).toBeNull();
    expect(headCheck(head("a", "well_served", { throttle_candidate: true }))).toBe("heat_check_throttle");
    expect(headCheck(head("a", "short_net"))).toBe("heat_check_short");
    expect(headCheck(head("a", "normal"))).toBeNull();
  });

  it("un code inconnu garde un texte neutre", () => {
    const odd = { reading: "futur" as HeadReading };
    expect(groupOf(odd)).toBe("unknown");
    expect(headText(odd)).toBe("heat_read_unknown");
    expect(circuitText("futur" as "unknown").title).toBe("heat_curve_unknown");
    expect(reasonText("futur")).toBe("heat_why_other");
  });

  it("compare la montée à partir de trois radiateurs mesurés", () => {
    const rise = (v: number | null) => head("r", "normal", { rise: { c_per_h: v, mornings: 4, relay_checked: true } });
    expect(medianRise([rise(1), rise(2), rise(null)])).toBeNull();
    expect(medianRise([rise(2), rise(0.5), rise(1)])).toBe(1);
    expect(medianRise([rise(2), rise(0.5), rise(1), rise(1.5)])).toBe(1.25);
  });
});

describe("radiateurs par pièce", () => {
  const at = (r: string, id: string, reading: HeadReading, extra: Partial<HeatingHead> = {}) =>
    head(id, reading, { target: { type: "room", id: r }, ...extra });
  const none = { level: "none", reasons: ["not_enough_data"] } as const;
  const suspect = { level: "low", reasons: ["suspect_temperature"] } as const;
  const conf = (c: { level: "none" | "low"; reasons: readonly string[] }) => ({
    confidence: { level: c.level, reasons: [...c.reasons] },
  });
  const group = (...heads: HeatingHead[]) => groupRooms({ ...analysis(heads), circuit: circuit("c", 3) });
  const shown = (...heads: HeatingHead[]) => group(...heads).map((r) => [r.id, r.heads.map((h) => h.head_id)]);
  const both = (...heads: HeatingHead[]) => {
    const out = shown(...heads);
    expect(shown(...[...heads].reverse())).toEqual(out);
    return out;
  };

  it("suit les degrés manquants, pas l'ouverture ni la classe du manque", () => {
    expect(
      both(
        at("g0", "a", "short_net", { gap: -0.8, valve_mean: 99 }),
        at("g1", "b", "short_sometimes", { gap: -1.5, valve_mean: 70 }),
        at("g2", "c", "short_net", { gap: -4, valve_mean: 91 }),
      ).map(([id]) => id),
    ).toEqual(["room:g2", "room:g1", "room:g0"]);
  });

  it("regroupe une pièce, et la classe par ses seuls radiateurs en manque", () => {
    const heads = [
      at("g0", "n", "normal", { gap: -3 }),
      at("g1", "b", "short_net", { gap: -1.2 }),
      at("g0", "a", "short_net", { gap: -1 }),
      at("g0", "a2", "short_sometimes", { gap: -1.1 }),
    ];
    expect(both(...heads)).toEqual([
      ["room:g1", ["b"]],
      ["room:g0", ["a2", "a", "n"]],
    ]);
    expect(group(...heads).map((r) => [r.name, r.short, r.missing])).toEqual([
      ["g1", true, 1.2],
      ["g0", true, 1.1],
    ]);
  });

  it("classe les autres états après les manques, sans degrés manquants", () => {
    const out = group(
      at("off", "o", "not_heated", { gap: 6 }),
      at("nor", "n", "normal"),
      at("amp", "w", "well_served", { gap: 0.3 }),
      at("che", "k", "always_open", { gap: 0 }),
      at("sho", "s", "short_sometimes", { gap: -0.1 }),
    );
    expect(out.map((r) => r.id.slice(5))).toEqual(["sho", "che", "amp", "nor", "off"]);
    expect(out.map((r) => r.missing)).toEqual([0.1, null, null, null, null]);
  });

  it("une mesure absente ou douteuse ne passe jamais devant une mesure connue", () => {
    // L'intégration peut donner un écart avec « données insuffisantes ».
    const unknown = at("g0", "x", "unknown", { gap: -5, ...conf(none) });
    const closed = at("g3", "c", "closed_setpoint_unknown", { gap: null });
    const covered = at("g4", "d", "short_net", { gap: -6, ...conf(suspect) });
    expect(
      both(unknown, closed, covered, at("g1", "n", "normal"), at("g2", "s", "short_net", { gap: -0.6 })).map(
        ([id]) => id,
      ),
    ).toEqual(["room:g2", "room:g4", "room:g1", "room:g3", "room:g0"]);
    expect(group(covered)[0]).toMatchObject({ short: true, missing: null });
    expect(group(unknown)[0]).toMatchObject({ short: false, missing: null });
    // Dans une pièce non plus, et la confiance reste sur le radiateur.
    const mixed = [unknown, at("g0", "d", "short_net", { gap: -6, ...conf(suspect) }), at("g0", "s", "short_net")];
    const [room] = group(...mixed);
    expect(room!.heads.map((h) => h.head_id)).toEqual(["s", "d", "x"]);
    expect(room!.missing).toBe(1);
    expect(room!.heads[2]!.confidence).toEqual(none);
  });

  it("une confiance basse garde son rang : la mesure existe", () => {
    const few = conf({ level: "low", reasons: ["few_days", "hourly_means"] });
    expect(
      both(at("g0", "a", "short_net", { gap: -2, ...few }), at("g1", "b", "short_net", { gap: -1 }))[0]![0],
    ).toBe("room:g0");
  });

  it("un manque par moments, à la consigne en moyenne, ne donne pas de degrés négatifs", () => {
    expect(group(at("g0", "a", "short_sometimes", { gap: 0.4 }))[0]!.missing).toBe(0);
  });

  it("départage les égalités par la classe, puis le nom, #2 avant #10", () => {
    const named = (id: string, n: string, r: HeadReading = "short_net") => at("g0", id, r, { name: n });
    expect(
      both(named("c", "Salle #10"), named("b", "Salle #2"), named("a", "Salle #1", "short_sometimes")),
    ).toEqual([["room:g0", ["b", "c", "a"]]]);
    expect(both(at("g1", "b", "short_net"), at("g0", "a", "short_net")).map(([id]) => id)).toEqual([
      "room:g0",
      "room:g1",
    ]);
    // Même nom : l'identifiant, pour un ordre qui ne bouge pas d'une lecture à l'autre.
    expect(both(named("z", "Salle"), named("y", "Salle"))).toEqual([["room:g0", ["y", "z"]]]);
  });

  it("une seule pièce, une pièce hors du circuit, aucune pièce", () => {
    expect(both(at("g0", "a", "normal"), at("g0", "b", "short_net"))).toEqual([["room:g0", ["b", "a"]]]);
    expect(group(at("ailleurs", "a", "normal"))[0]!.name).toBe("Salle a");
    expect(group()).toEqual([]);
  });
});

describe("loi d'eau", () => {
  it("garde les jours occupés sans mesure, et marque les jours suspects", () => {
    expect(curveDays(analysis()).map((d) => [d.day, d.figures !== null, d.suspect])).toEqual([
      ["2026-01-05", true, false],
      ["2026-01-06", false, false],
      ["2026-01-07", true, true],
    ]);
  });

  it("ne dit pas « pas de mesure » quand aucun radiateur n'est compté", () => {
    // Réponse réelle de l'intégration dans ce cas : figures vides, jours occupés connus.
    const a = analysis([head("a", "unknown")]);
    Object.assign(a.indicators, { readings: 0, judged_heads: 0, days: [], valve_median: null });
    expect(a.occupancy.days.length).toBeGreaterThan(0);
    expect(curveDays(a)).toEqual([]);
  });

  it("regroupe par raison les radiateurs non comptés", () => {
    const a = analysis([head("a", "unknown"), head("b", "unknown")]);
    a.indicators.excluded = [
      { head_id: "b", reason: "setpoint_not_read" },
      { head_id: "a", reason: "setpoint_not_read" },
    ];
    expect(excludedHeads(a)).toEqual([{ reason: "setpoint_not_read", names: ["Salle a", "Salle b"] }]);
  });

  it("aucun texte ne chiffre un changement de pente", () => {
    for (const language of ["fr", "en"]) {
      for (const reading of ["water_too_hot", "water_too_hot_by_day", "water_too_cold", "imbalance", "no_clear_sign"] as const) {
        const { title, text } = circuitText(reading);
        const hass = { language } as HassLike;
        expect(t(hass, title) + t(hass, text)).not.toMatch(/\d/);
      }
    }
  });
});

describe("eau et dehors", () => {
  const side = { days: ["2026-01-05"], outdoor: 1.9, water: null, valve_median: 40, full_open_share: 0.1, cold_share: 0.1 };
  const slope = (reading: string, reasons: string[] = []): HeatingSlope =>
    ({ reading, reasons, colder: null, milder: null }) as HeatingSlope;
  const nav = { href: (p: string) => p, navigate: () => {} } as never;
  const drawn = (a: HeatingAnalysis) => JSON.stringify(renderCurve(undefined, nav, a, null));
  const text = (key: Parameters<typeof t>[1]) => JSON.stringify(t(undefined, key)).slice(1, -1);

  it("aucun texte ne chiffre un changement de pente", () => {
    for (const language of ["fr", "en"]) {
      for (const reading of ["even", "too_flat", "too_steep"]) {
        const { title, text: key } = slopeText(slope(reading));
        const hass = { language } as HassLike;
        expect(t(hass, title) + t(hass, key)).not.toMatch(/\d/);
      }
    }
  });

  it("un code inconnu reste neutre, et rien sans sonde ou avec une intégration ancienne", () => {
    expect(slopeText(slope("new_code")).title).toBe("heat_slope_unknown");
    expect(slopeText(slope("unknown", ["new_reason"])).text).toBe("heat_slope_why_other");
    expect(renderSlope(undefined, null)).toBe(renderSlope(undefined, undefined));
    expect(JSON.stringify(renderSlope(undefined, { ...slope("even"), colder: side, milder: side }))).not.toContain(
      "{water}",
    );
  });

  it("une colonne n'est là que si un jour a une mesure", () => {
    const a = analysis();
    expect(drawn(a)).not.toContain(text("heat_degrees_note"));
    expect(drawn(a)).toContain(text("heat_rule_direction"));
    Object.assign(a.indicators.days[0]!, { outdoor: 2, water: null });
    Object.assign(a.indicators.days[1]!, { outdoor: null, water: null });
    expect(drawn(a)).toContain(text("heat_degrees_note"));
    expect(drawn(a)).not.toContain(`"${text("heat_col_water")}"`);
    a.indicators.days[0]!.water = 60;
    expect(drawn(a)).toContain(`"${text("heat_col_water")}"`);
    expect(drawn(a)).toContain(text("heat_rule_direction_known"));
  });

  const state = (id: string, attributes: Record<string, unknown>) => ({
    [id]: { entity_id: id, state: "1", attributes: { state_class: "measurement", unit_of_measurement: "°C", ...attributes } },
  });
  const states = {
    ...state("sensor.b", { friendly_name: "Sonde 10" }),
    ...state("sensor.a", { friendly_name: "Sonde 2" }),
    ...state("sensor.head", {}),
    ...state("sensor.humidity", { unit_of_measurement: "%" }),
    ...state("sensor.once", { state_class: undefined }),
    ...state("climate.room", {}),
  };
  const entities = { "sensor.head": { entity_id: "sensor.head", platform: "danfoss_ally_cloud" } };

  it("ne propose que des températures gardées par Home Assistant, sans les têtes", () => {
    expect(probeOptions({ states, entities } as unknown as HassLike).map((o) => o.id)).toEqual(["sensor.a", "sensor.b"]);
    expect(probeOptions(undefined)).toEqual([]);
  });

  interface Inside {
    _draft: Record<string, string>;
    _save(): Promise<void>;
    willUpdate(changed: Map<string, unknown>): void;
    render(): unknown;
  }
  const page = (a: HeatingAnalysis, callWS: (msg: unknown) => Promise<unknown>, canEdit = true) =>
    Object.assign(new DanfossAllyProbes(), {
      analysis: a,
      canEdit,
      hass: { states, entities, callWS },
    }) as unknown as Inside;

  it("n'envoie que ce qui change, et sait retirer une sonde supprimée", async () => {
    const a = analysis();
    a.probes = { outdoor: { entity_id: null, name: null }, water: { entity_id: "sensor.a", name: "Sonde 2" } };
    const send = vi.fn(async (_msg: unknown) => ({}));
    const own = page(a, send);
    const saved = vi.fn();
    Object.assign(own, { saved });
    own._draft = { water: "sensor.a", outdoor: "?" };
    await own._save();
    expect(send).not.toHaveBeenCalled();
    own._draft = { water: "sensor.a", outdoor: "" };
    await own._save();
    expect(send.mock.calls).toEqual([
      [{ type: "danfoss_ally_cloud/heating/probes/save", circuit: "c1", outdoor: null }],
    ]);
    // La sonde choisie reste affichée jusqu'à la relecture, puis la saisie est finie.
    expect(own._draft).toEqual({ water: "sensor.a", outdoor: "" });
    expect(saved).toHaveBeenCalledTimes(1);
    Object.assign(own, { analysis: { ...a, probes: { ...a.probes, outdoor: null } } });
    own.willUpdate(new Map([["analysis", a]]));
    expect(own._draft).toEqual({});
  });

  it("un refus garde la saisie et le dit ; un autre circuit l'efface", async () => {
    const a = analysis();
    a.probes = { outdoor: null, water: null };
    const own = page(a, async () => {
      throw { code: "probes_not_saved", message: "" };
    });
    own._draft = { water: "sensor.b" };
    await own._save();
    expect(own._draft).toEqual({ water: "sensor.b" });
    expect(JSON.stringify(own.render())).toContain(text("jrn_err_disk"));
    Object.assign(own, { analysis: { ...analysis([], "c2"), probes: a.probes } });
    own.willUpdate(new Map([["analysis", a]]));
    expect(own._draft).toEqual({});
  });

  it("intégration ancienne, fichier illisible, simple lecture", () => {
    const send = async () => ({});
    const old = analysis();
    expect(typeof page(old, send).render()).toBe("symbol");
    expect(JSON.stringify(page({ ...old, probes: null }, send).render())).toContain(text("heat_probe_err_file"));
    const read = JSON.stringify(page({ ...old, probes: { outdoor: null, water: null } }, send, false).render());
    expect(read).toContain(text("heat_probe_admin"));
    expect(read).not.toContain("<select");
  });
});

describe("matin et calibration", () => {
  it("n'envoie l'heure que si elle est donnée", () => {
    const choice = { ...DEFAULT_CHOICE, circuit: "c1" };
    expect(buildRequest(choice, [circuit("c1")], null)).not.toHaveProperty("ready_at");
    // `null` : ne pas contrôler le matin, même si Home Assistant garde une heure.
    expect(buildRequest({ ...choice, ready: null }, [circuit("c1")], null)).toHaveProperty("ready_at", null);
    expect(buildRequest({ ...choice, ready: "08:30" }, [circuit("c1")], null)).toMatchObject({
      ready_at: "08:30",
    });
  });

  it("refuse une heure mal écrite", () => {
    expect(["08:30", "23:59", "24:00", "8:30", "", null].map(readyTime)).toEqual([
      "08:30",
      "23:59",
      null,
      null,
      null,
      null,
    ]);
  });

  it("met à part un radiateur en retard, après ceux en manque", () => {
    const late = head("a", "catching_up", { gap: -3 });
    expect(groupOf(late)).toBe("late");
    expect(isShort(late)).toBe(false);
    expect(headText(late)).toBe("heat_read_catching_up");
    expect(headCheck(late)).toBe("heat_check_late");
    const rooms = groupRooms(analysis([late, head("b", "short_sometimes", { gap: -0.6 }), head("c", "always_open")]));
    expect(rooms[0]!.heads.map((h) => h.head_id)).toEqual(["b", "a", "c"]);
  });

  it("ne dit « ne chauffe pas » que si l'intégration le dit", () => {
    const failed_days = ["2026-01-05", "2026-01-06", "2026-01-07"];
    expect(notHeating(head("a", "short_net", { no_rise: { days: 4, failed_days, not_heating: true } }))).toEqual({
      failed: 3,
      days: 4,
    });
    expect(notHeating(head("a", "short_net", { no_rise: { days: 9, failed_days, not_heating: false } }))).toBeNull();
    expect(notHeating(head("a", "short_net", { no_rise: null }))).toBeNull();
    expect(notHeating(head("a", "short_net"))).toBeNull();
  });

  describe("tête qui ne semble pas suivre sa consigne", () => {
    const told = (code: "open_while_warm" | "closed_while_cold" | null, reasons: string[] = [], days = 8) => ({
      regulation: { code, days, flagged_days: code ? ["2026-01-05", "2026-01-06", "2026-01-07"] : [], reasons },
    });
    const row = (over: Partial<HeatingHead>, language: string): string => {
      const view = Object.assign(new DanfossAllyBalancing(), { hass: { language }, overview: null });
      const { _renderHead } = view as unknown as { _renderHead(h: HeatingHead, n: number, l: () => string): unknown };
      return JSON.stringify(_renderHead.call(view, head("a", "normal", over), 7, () => ""));
    };
    const table = (heads: HeatingHead[]): string => {
      const view = Object.assign(new DanfossAllyBalancing(), { hass: { language: "en" }, overview: null });
      return JSON.stringify(
        (view as unknown as { _renderTable(r: unknown[], h: HeatingHead[]): unknown })._renderTable([], heads),
      );
    };

    it("n'est nommée que si l'intégration la nomme", () => {
      expect(notRegulating(head("a", "normal", told("open_while_warm", ["no_room_sensor"])))).toEqual({
        text: "heat_check_reg_open",
        flagged: 3,
        days: 8,
        both: false,
        sensor: false,
      });
      expect(notRegulating(head("a", "normal", told("closed_while_cold", ["open_while_warm"])))).toMatchObject({
        text: "heat_check_reg_closed",
        both: true,
        sensor: true,
      });
      for (const over of [{}, { regulation: null }, told(null), told("futur" as never)]) {
        expect(notRegulating(head("a", "normal", over))).toBeNull();
      }
    });

    it("dit ce qui a été vu, combien de jours et quoi vérifier d'abord, sans parler de panne", () => {
      const open = row(told("open_while_warm", ["no_room_sensor"]), "en");
      expect(open).toContain("Worth a look");
      expect(open).toContain("on 3 days out of the 8 judged");
      expect(open).toContain("covered or badly placed");
      expect(open).toContain("low confidence");
      const closed = row(told("closed_while_cold", ["open_while_warm"]), "fr");
      expect(closed).toContain("3 jours sur les 8 jugés");
      expect(closed).toContain("Voyez d'abord une fenêtre ou une porte ouverte, ou détectée à tort");
      expect(closed).toContain("L'inverse a aussi été vu");
      expect(closed).toContain("confiance moyenne");
      for (const text of [open, closed]) {
        expect(text).not.toMatch(/faulty|panne|défaut/i);
      }
      expect(row(told(null), "en")).not.toContain("follow its setpoint");
    });

    it("dit une fois combien n'ont pas pu être jugées", () => {
      const unknown = told(null, ["covered_without_sensor"], 0);
      const heads = [
        head("a", "normal", unknown),
        head("b", "normal", { regulation: null }),
        head("c", "normal", told(null)),
        head("d", "not_heated", { regulation: null }),
        head("e", "normal"),
      ];
      expect(regulationUnknown(heads)).toBe(2);
      expect(table(heads).split("whether the head follows its setpoint")).toHaveLength(2);
      expect(table(heads.slice(1))).not.toContain("whether the head follows its setpoint");
    });
  });

  it("signale une vanne non calibrée, et elle seule", () => {
    const confidence = { level: "low" as const, reasons: ["valve_not_calibrated"] };
    expect(calibrationDoubt(head("a", "normal", { confidence }))).toBe(true);
    expect(calibrationDoubt(head("a", "normal"))).toBe(false);
    expect(reasonText("valve_not_calibrated")).toBe("heat_why_calibration");
    expect(reasonText("morning_not_checked")).toBe("heat_why_morning");
  });
});

describe("comparaisons", () => {
  const part = (valve_mean: number, gap = 0, head_temperature: number | null = null) => ({
    valve_mean,
    gap,
    head_temperature,
  });
  const none = { favoured: null, short: null, doubts: [] as string[] };
  /** Pièce 0 : deux radiateurs ; pièces 1 et 2 : un seul. */
  function compared(over: Partial<HeatingComparisons> = {}, source: HeatingHead["temperature_source"] = "head") {
    const at = (r: string, id: string, a: number, b: number, own: number) =>
      head(id, "normal", {
        name: id,
        target: { type: "room", id: r },
        temperature_source: source,
        parts: [part(a, 0, own), part(b, 0, own)],
      });
    const heads = [at("g0", "a", 90, 92, 22), at("g0", "b", 40, 30, 28), at("g1", "c", 95, 95, 19), at("g2", "d", 20, 20, 21)];
    const c = circuit("c1", 3);
    c.rooms.forEach((r) => {
      r.head_ids = heads.filter((h) => h.target.id === r.target.id).map((h) => h.head_id);
    });
    const room = (i: number) => ({
      ...none,
      reading: "unknown" as const,
      target: c.rooms[i]!.target,
      judged_heads: c.rooms[i]!.head_ids,
      setpoint: 21,
      parts: [part([65, 95, 20][i]!), part([61, 95, 20][i]!)],
    });
    const comparisons: HeatingComparisons = {
      periods: [["2026-01-05", "2026-01-06"], ["2026-01-07", "2026-01-08"]],
      rooms: [{ ...room(0), reading: "uneven", favoured: "b", short: "a" }, room(1), room(2)],
      pairs: [{ ...none, rooms: [1, 2], reading: "uneven", favoured: 2, short: 1 }],
      to_look_at: [[2, 1], [0]],
      short_alone: [],
      ...over,
    };
    return { ...analysis(heads), circuit: c, comparisons };
  }

  describe("sans contradiction entre les onglets", () => {
    const none1 = { periods: [["2026-01-05"], ["2026-01-06"]] as [string[], string[]], pairs: [], to_look_at: [], short_alone: [] };
    const nav = { href: (p: string) => p, navigate: () => {} } as unknown as Parameters<typeof renderCurve>[1];
    const necks = { compared: 5, places: [{ place: 0, reading: "clear" as const, share: 0.7, hours: 30, days: 5, held_days: 5 }] };
    const neck = (reading: string) => {
      const a = compared({ bottlenecks: necks });
      a.indicators = { ...a.indicators, reading: reading as "imbalance" };
      return a;
    };
    const balancing = (a: HeatingAnalysis) =>
      Object.assign(new DanfossAllyBalancing(), { hass: { language: "en" }, analysis: a }) as unknown as {
        _renderNoCase(): unknown;
        _renderBottlenecks(all: HeatingComparisons, names: string[]): unknown;
      };

    it("jamais « rien à régler » avec un radiateur en retard ou qui ne semble pas chauffer", () => {
      const dead = { days: 5, failed_days: ["a", "b", "c", "d"], not_heating: true };
      const cases: [Partial<HeatingHead>, string][] = [
        [{ reading: "normal" }, "nothing to adjust"],
        [{ reading: "catching_up" }, "or do not seem to heat"],
        [{ reading: "normal", no_rise: dead }, "or do not seem to heat"],
        [
          { reading: "normal", regulation: { code: "open_while_warm", days: 5, flagged_days: ["a", "b", "c"], reasons: [] } },
          "follow their setpoint",
        ],
      ];
      for (const [over, text] of cases) {
        const base = compared(none1);
        const a = { ...base, heads: base.heads.map((h): HeatingHead => ({ ...h, reading: "normal" })) };
        a.heads[0] = { ...a.heads[0]!, ...over };
        // Tous comparés : la phrase ne dépend plus que des lectures.
        a.comparisons = { ...none1, rooms: base.comparisons.rooms.map((r) => ({ ...r, reading: "even" as const })) };
        expect(JSON.stringify(balancing(a)._renderNoCase())).toContain(text);
      }
    });

    it("tout le circuit manque de chaleur : les lieux sont nommés, sans démentir la loi d'eau", () => {
      const text = (reading: string) =>
        JSON.stringify(balancing(neck(reading))._renderBottlenecks(neck(reading).comparisons, ["Salle 1"]));
      expect(text("imbalance")).toContain("only make up for these places");
      expect(text("water_too_cold")).toContain("Salle 1");
      expect(text("water_too_cold")).not.toContain("only make up for these places");
      const curve = (reading: string) => JSON.stringify(renderCurve(undefined, nav, neck(reading), null));
      expect(curve("imbalance")).toContain("Look at them before changing the curve");
      expect(curve("water_too_cold")).not.toContain("Look at them before changing the curve");
    });
  });

  it("ouvre le premier cas à regarder ; un choix disparu ne compte plus", () => {
    const all = compared().comparisons;
    expect(currentChoice(all, null)).toEqual([2, 1]);
    expect(currentChoice(all, [0])).toEqual([0]);
    expect(currentChoice(all, [0, 9])).toEqual([2, 1]);
    expect(currentChoice({ ...all, to_look_at: [] }, null)).toBeNull();
    expect([0, 1].map((i) => hasSeveral(compared(), i))).toEqual([true, false]);
  });

  it("dans une pièce : du mieux servi à l'autre, par la vanne", () => {
    const c = readCase(compared(), [0]);
    expect(c.rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect([c.favoured, c.short, c.noteHead, c.byHeadTemperature]).toEqual(["b", "a", "b", false]);
    expect(verdictText(c)).toBe("heat_cmp_uneven");
  });

  it("avec une sonde de pièce : par la température de chaque tête", () => {
    const c = readCase(compared({}, "room_sensor"), [0]);
    expect(c.byHeadTemperature).toBe(true);
    expect(c.rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(verdictText(c)).toBe("heat_cmp_uneven_sensor");
  });

  it("entre deux pièces : le même verdict dans les deux sens", () => {
    for (const choice of [[1, 2], [2, 1]] as const) {
      const c = readCase(compared(), choice);
      expect([c.favoured, c.short, c.noteHead]).toEqual(["g2", "g1", "d"]);
      expect(c.rows.map((r) => r.name)).toEqual(["g2", "g1"]);
      expect(steps(c)).toContain("heat_cmp_step_pipes");
    }
  });

  it("une paire absente, ou un verdict inconnu, n'affirme rien", () => {
    const c = readCase(compared(), [0, 1]);
    expect([c.result.reading, verdictText(c), steps(c), c.noteHead]).toEqual([
      "unknown",
      "heat_cmp_unknown",
      [],
      null,
    ]);
    const odd = { ...c, result: { ...c.result, reading: "futur" as "even" } };
    expect([verdictText(odd), verdictTone({ ...odd.result, doubts: [] }), steps(odd)]).toEqual(["heat_cmp_unknown", "", []]);
  });

  it("ne fait freiner un radiateur qu'après les vérifications, et jamais sans manque", () => {
    const c = readCase(compared(), [0]);
    const as = (reading: ComparisonReading, doubts: string[] = []) =>
      steps({ ...c, result: { ...c.result, reading, doubts } });
    for (const reading of ["harmless", "even", "all_open", "not_confirmed", "setpoints_differ", "unknown"] as const) {
      expect(as(reading)).toEqual([]);
    }
    expect(as("harmless", ["very_cold"])).toEqual(["heat_cmp_doubt_cold"]);
    for (const reading of ["no_spare", "short_alike"] as const) {
      expect(as(reading).length).toBeGreaterThan(0);
      expect(as(reading).some((key) => key.startsWith("heat_cmp_step_throttle"))).toBe(false);
    }
    const all = as("uneven", ["very_cold", "futur"]);
    expect(all[0]).toBe("heat_cmp_doubt_cold");
    expect(all.indexOf("heat_cmp_step_throttle")).toBeGreaterThan(all.indexOf("heat_cmp_step_touch"));
    expect(all).not.toContain("heat_cmp_step_pipes");
  });

  it("jamais de vert quand il manque de la chaleur ou qu'un doute demeure", () => {
    const tone = (reading: ComparisonReading, doubts: string[] = []) => verdictTone({ ...none, reading, doubts });
    expect(["uneven", "no_spare", "short_alike"].map((r) => tone(r as "even"))).toEqual(["alert", "alert", "alert"]);
    expect([tone("even"), tone("harmless"), tone("harmless", ["very_cold"])]).toEqual(["fine", "fine", ""]);
  });

  it("met le mieux servi en tête même s'il est un peu plus ouvert", () => {
    const base = compared();
    base.comparisons.rooms[0] = { ...base.comparisons.rooms[0]!, reading: "no_spare", favoured: "a", short: "b" };
    expect(readCase(base, [0]).rows.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("une pièce à plusieurs radiateurs : choisir lequel avant de freiner", () => {
    const base = compared();
    base.comparisons.pairs = [{ ...none, rooms: [0, 1], reading: "uneven", favoured: 0, short: 1 }];
    const c = readCase(base, [0, 1]);
    expect(steps(c)).toContain("heat_cmp_step_throttle_room");
    expect(c.noteHead).toBeNull();
  });

  it("distingue par leur maison deux pièces du même nom", () => {
    const base = compared();
    base.circuit.rooms[1]!.name = base.circuit.rooms[2]!.name = "WC";
    expect(roomNames(base, (id) => `maison ${id}`)).toEqual(["g0", "WC (maison g1)", "WC (maison g2)"]);
    expect(roomNames(base)).toEqual(["g0", "WC", "WC"]);
  });

  it("compte les radiateurs chauffés qui n'ont pas pu être comparés", () => {
    const base = compared();
    base.heads.push(head("e", "unknown"), head("f", "not_heated"));
    expect(comparedHeads(base)).toEqual({ judged: 4, missing: 1 });
  });

  describe("volumes de l'utilisateur", () => {
    /** La pièce 0 est séparée : « a » dans le volume V, avec « d » si demandé. */
    function divided(...also: string[]) {
      const base = compared();
      const place = (i: number, head_ids: string[], more: Partial<ComparedPlace> = {}): ComparedPlace => ({
        ...base.comparisons.rooms[i]!,
        ...none,
        reading: "unknown",
        volume: null,
        name: `g${i}`,
        head_ids,
        absent: [],
        moved: [],
        ...more,
      });
      const ids = ["a", ...also];
      base.comparisons.rooms = [
        place(0, ["b"]),
        place(1, ["c"]),
        ...(also.includes("d") ? [] : [place(2, ["d"])]),
        place(0, ids, { target: null, volume: "v", name: "V", absent: [{ head_id: "z", name: "Z", known: false }] }),
      ];
      return base;
    }

    it("les places et les noms sont ceux des volumes, pas ceux des pièces", () => {
      const a = divided();
      const names = roomNames(a, undefined, (name) => `${name} (le reste)`);
      expect(names).toEqual(["g0 (le reste)", "g1", "g2", "V"]);
      expect([0, 3].map((i) => hasSeveral(a, i))).toEqual([false, false]);
      expect(hasSeveral(divided("d"), 2)).toBe(true);
      a.comparisons.pairs = [{ ...none, rooms: [0, 3], reading: "uneven", favoured: 0, short: 3, by_head: true }];
      const c = readCase(a, [0, 3], names);
      expect([c.favoured, c.short, c.noteHead, c.byHeadTemperature]).toEqual(["g0 (le reste)", "V", "b", true]);
      expect(verdictText(c)).toBe("heat_cmp_uneven_sensor");
    });

    it("ouvre le volume enregistré, ou le compare au reste de sa pièce s'il est seul", () => {
      expect(choiceOf(divided("d"), "v")).toEqual([2]);
      expect(choiceOf(divided(), "v")).toEqual([0, 3]);
      expect(choiceOf(divided(), "parti")).toBeNull();
      const whole = divided();
      whole.comparisons.rooms.shift();
      expect(choiceOf(whole, "v")).toBeNull();
    });

    it("un autre découpage n'a pas les mêmes places, même pour les mêmes pièces", () => {
      expect(divisionKey(divided())).not.toBe(divisionKey(divided("d")));
      expect(divisionKey(divided())).toBe(divisionKey(divided()));
    });

    it("des radiateurs de plusieurs pièces : vérifier la tuyauterie", () => {
      const a = divided("d");
      a.comparisons.rooms[2] = { ...a.comparisons.rooms[2]!, reading: "uneven", favoured: "d", short: "a", judged_heads: ["a", "d"] };
      const c = readCase(a, [2]);
      expect(c.rows.map((r) => r.id)).toEqual(["d", "a"]);
      expect(steps(c)).toContain("heat_cmp_step_pipes");
    });

    it("la saisie part du volume, ou des deux lieux à réunir ; rien n'est coché pour séparer", () => {
      const a = divided();
      expect(volumeDraft(a, [3], "v")).toEqual({ volume: "v", name: "V", heads: new Set(["a", "z"]), near: new Set(["a"]) });
      expect(volumeDraft(a, [1, 2], null).heads).toEqual(new Set(["c", "d"]));
      expect(volumeDraft(a, [0], null)).toEqual({ volume: null, name: "", heads: new Set(), near: new Set(["b"]) });
    });

    it("propose les radiateurs par pièce Danfoss, ceux de la comparaison d'abord", () => {
      const rooms = roomChoices(divided(), new Set(["d"]), null);
      expect(rooms.map((r) => [r.name, r.near])).toEqual([["g2", true], ["g0", false], ["g1", false]]);
      expect(rooms[1]!.heads.map((h) => [h.id, h.elsewhere])).toEqual([["a", "V"], ["b", null]]);
      // En modifiant V, son propre radiateur n'est pas « ailleurs ».
      expect(roomChoices(divided(), new Set(["a"]), "v")[0]!.heads[0]).toMatchObject({ id: "a", elsewhere: null });
    });

    interface Inside {
      _draft: VolumeDraft | null;
      _edit(choice: readonly number[], volume: string | null): void;
      _remove(volumes: string[], question: string, at?: string | null): void;
      willUpdate(changed: Map<string, unknown>): void;
      render(): unknown;
    }
    const component = (props: Record<string, unknown>) =>
      Object.assign(new DanfossAllyVolumes(), { canEdit: true, ...props }) as unknown as Inside;

    it("la saisie survit à une relecture, pas à une autre comparaison ni à un autre circuit", () => {
      const before = divided("d");
      const page = component({ analysis: before, choice: [2] });
      const open = () => page._edit([2], null);
      // Relu, « À regarder » commence par une autre comparaison.
      open();
      Object.assign(page, { analysis: divided("d"), choice: [0] });
      page.willUpdate(new Map<string, unknown>([["analysis", before], ["choice", [2]]]));
      expect([...page._draft!.near]).toEqual(["a", "d"]);
      // L'utilisateur en ouvre une autre.
      page.willUpdate(new Map([["choice", [2]]]));
      expect(page._draft).toBeNull();
      open();
      const other = divided("d");
      other.circuit = { ...other.circuit, id: "c2" };
      Object.assign(page, { analysis: other });
      page.willUpdate(new Map([["analysis", before]]));
      expect(page._draft).toBeNull();
    });

    it("un lieu perdu qu'on ne peut pas défaire le dit à côté de son bouton", async () => {
      const analysis = divided();
      analysis.comparisons.lost_volumes = [{ volume: "w", name: "Perdu", heads: ["Z"] }];
      const hass = {
        callWS: async () => {
          throw { code: "volumes_not_saved", message: "" };
        },
      };
      const page = component({ analysis, choice: [0], names: ["", "", "", ""], hass });
      vi.stubGlobal("confirm", () => true);
      const refusal = async (at: string | null) => {
        page._remove(["w"], "?", at);
        await new Promise((r) => setTimeout(r, 5));
        const text = JSON.stringify(page.render());
        const error = t(undefined, "jrn_err_disk");
        return [text.split(error).length - 1, text.indexOf(error) < text.indexOf(t(undefined, "heat_vol_title"))];
      };
      expect(await refusal("w")).toEqual([1, true]);
      expect(await refusal(null)).toEqual([1, false]);
      vi.unstubAllGlobals();
    });

    it("vise le relais, ou les pièces choisies à la main", () => {
      expect(scopeOf(divided())).toEqual({ circuit: "c1" });
      const byHand = divided();
      byHand.circuit.id = null;
      expect(scopeOf(byHand).targets).toHaveLength(3);
    });
  });

  it("donne au journal les radiateurs et les deux que le verdict désigne", () => {
    const a = compared();
    const inside = readCase(a, [0]);
    // Une 2.12.0 encore en marche refuserait les deux.
    expect(knowsVolumes(a.comparisons)).toBe(false);
    expect(comparisonFields(a, inside, roomNames(a))).toBeUndefined();
    a.comparisons.rooms = a.comparisons.rooms.map((room) => ({ ...room, volume: null }));
    expect(knowsVolumes(a.comparisons)).toBe(true);
    expect(comparisonFields(a, inside, roomNames(a))).toEqual({
      places: [{ name: "g0", heads: ["a", "b"] }],
      pair: ["b", "a"],
    });
    // Deux lieux : le mieux servi d'abord, quel que soit l'ordre du choix.
    for (const choice of [[1, 2], [2, 1]] as const) {
      expect(comparisonFields(a, readCase(a, choice), roomNames(a))).toEqual({
        places: [{ name: "g2", heads: ["d"] }, { name: "g1", heads: ["c"] }],
      });
    }
    const as = (reading: ComparisonReading) => mayAdjust({ ...inside, result: { ...inside.result, reading } });
    expect(["uneven", "no_spare", "short_alike", "harmless", "even", "unknown"].map((r) => as(r as "even"))).toEqual([
      true, true, true, false, false, false,
    ]);
  });

  it("nomme le bon radiateur dans les phrases", () => {
    const c = readCase(compared(), [0]);
    for (const language of ["fr", "en"]) {
      const hass = { language } as HassLike;
      const text = t(hass, "heat_cmp_step_throttle", { a: c.favoured!, b: c.short! });
      expect(text).toMatch(/(té de|valve of) b /);
    }
  });
});

describe("mise en forme", () => {
  it("écrit les écarts avec leur signe, et les parts sans arrondi trompeur", () => {
    const en = { language: "en" } as HassLike;
    expect(gapText(en, -1.4)).toBe("−1.4\u00a0°C");
    expect(gapText(en, 0.2)).toBe("+0.2\u00a0°C");
    expect(gapText(en, null)).toBe("–");
    expect(shareText(0.004)).toBe("< 1 %");
    expect(shareText(0.996)).toBe("99 %");
  });
});

describe("heure « prêt à » gardée par Home Assistant", () => {
  interface Tab {
    session: HeatingSession;
    _problem: string | null;
    _currentDraft(a: HeatingAnalysis): { ready: string | null };
    _applySettings(a: HeatingAnalysis, draft: object): Promise<void>;
    _renderSettings(a: HeatingAnalysis): unknown;
  }
  const kept = (ready_at?: string | null): HeatingAnalysis => {
    const a = analysis();
    a.occupancy = { ...a.occupancy, days: ["2026-01-05"], start_hour: 8, end_hour: 17, hours_source: "setpoints" };
    return { ...a, probes: { outdoor: null, water: null }, ready_at };
  };
  function open(a: HeatingAnalysis, admin = true, refuse = false) {
    const send = vi.fn(async (_msg: unknown) => {
      if (refuse) {
        throw { code: "probes_not_saved", message: "" };
      }
      return {};
    });
    const session = new HeatingSession();
    session.analysis = a;
    session.circuits = [circuit("c1")];
    session.choice = { ...session.choice, circuit: "c1" };
    const choose = vi.spyOn(session, "choose");
    const el = Object.assign(new DanfossAllyHeating(), {
      session,
      tab: "curve",
      hass: { language: "en", user: { is_admin: admin }, callWS: send },
    }) as unknown as Tab;
    const apply = (ready: string | null) =>
      el._applySettings(a, { days: new Set(["2026-01-05"]), start: null, end: null, step: "15min", ready });
    return { a, el, send, session, choose, apply };
  }
  const SAVE = { type: "danfoss_ally_cloud/heating/probes/save", circuit: "c1" };

  it("un administrateur la fait garder, la change et l'efface", async () => {
    const { el, send, session, choose, apply } = open(kept(null));
    await apply("08:30");
    expect(send.mock.calls).toEqual([[{ ...SAVE, ready_at: "08:30" }]]);
    expect(choose).toHaveBeenCalledWith(expect.anything(), true); // l'analyse est relue
    expect(session.choice.ready).toBeUndefined();
    const note = (ready_at: string | null) => JSON.stringify(el._renderSettings(kept(ready_at)));
    expect(note("08:30")).toContain("Home Assistant keeps it");
    // Une heure venue de ce navigateur n'est pas encore gardée.
    session.choice = { ...session.choice, ready: "07:30" };
    expect(note(null)).toContain("Press Apply to have");
    expect(note(null)).not.toContain("Home Assistant keeps it");
    const other = open(kept("08:30"));
    expect(other.el._currentDraft(kept("08:30")).ready).toBe("08:30");
    await other.apply("08:30");
    expect(other.send).not.toHaveBeenCalled();
    await other.apply(null);
    expect(other.send.mock.calls).toEqual([[{ ...SAVE, ready_at: null }]]);
  });

  it("sans droit, avec un fichier illisible ou une intégration ancienne : pour la visite", async () => {
    for (const { a, el, send, session, apply } of [
      open(kept("08:30"), false),
      open({ ...kept(null), probes: null }),
      open(kept(undefined)),
    ]) {
      await apply("07:45");
      expect(send).not.toHaveBeenCalled();
      expect(session.choice.ready).toBe("07:45");
      expect(JSON.stringify(el._renderSettings(a))).toContain("this visit only");
    }
  });

  it("une heure déjà gardée le dit, même à qui ne peut pas la changer", () => {
    const { a, el } = open(kept("08:30"), false);
    expect(JSON.stringify(el._renderSettings(a))).toContain("Home Assistant keeps it");
  });

  it("rien ne part pendant une relecture : l'heure affichée n'est peut-être plus la bonne", async () => {
    const { send, session, choose, apply } = open(kept("07:00"));
    session.busy = true;
    await apply("07:00");
    await apply("06:00");
    expect(send).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
  });

  it("une analyse du même circuit arrivée pendant l'enregistrement ne perd pas les jours", async () => {
    const { a, el, session } = open(kept(null));
    a.occupancy.days = ["2026-01-05", "2026-01-06"];
    const done = el._applySettings(a, { days: new Set(["2026-01-06"]), start: null, end: null, step: "15min", ready: "09:00" });
    session.analysis = { ...a };
    await done;
    expect(session.choice.exclude).toEqual(["2026-01-05"]);
  });

  it("un refus le dit et n'applique rien", async () => {
    const { el, choose, apply } = open(kept(null), true, true);
    await apply("08:30");
    expect(el._problem).toBe("jrn_err_disk");
    expect(choose).not.toHaveBeenCalled();
  });

  it("circuit changé pendant l'enregistrement : ses jours ne sont pas touchés", async () => {
    const { session, apply } = open(kept(null));
    const done = apply("08:30");
    session.analysis = null;
    session.choice = { ...session.choice, circuit: "c2" };
    await done;
    expect(session.choice).toMatchObject({ circuit: "c2", days: null, exclude: [] });
  });

  it("celle d'un navigateur sert encore, puis cède à celle de Home Assistant", async () => {
    const box = new Map([["danfoss-ally-heating-ready", "07:30"]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => box.get(k) ?? null,
      removeItem: (k: string) => box.delete(k),
    });
    try {
      let ready: string | null = null;
      const calls: Record<string, unknown>[] = [];
      const hass = {
        callWS: async (msg: Record<string, unknown>) => {
          if (msg.type === "danfoss_ally_cloud/heating/circuits") {
            return { circuits: [circuit("c1")] };
          }
          calls.push(msg);
          return kept(ready);
        },
      } as unknown as HassLike;
      const session = new HeatingSession();
      session.onChange = vi.fn();
      session.update(hass, overview, 0);
      await new Promise((r) => setTimeout(r, 5));
      expect(calls.map((c) => c.ready_at)).toEqual(["07:30"]);
      expect(box.size).toBe(1);
      // Une autre heure pour la visite ne l'efface pas.
      session.choose({ ...session.choice, ready: "08:00" });
      await new Promise((r) => setTimeout(r, 5));
      expect(box.size).toBe(1);
      session.choose({ ...session.choice, ready: "07:30" });
      await new Promise((r) => setTimeout(r, 5));
      ready = "08:30";
      session.update(hass, overview, 1);
      await new Promise((r) => setTimeout(r, 5));
      expect(box.size).toBe(0);
      expect(session.choice.ready).toBeUndefined();
      expect(calls[calls.length - 1]).not.toHaveProperty("ready_at");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("session", () => {
  function setup(answer: (msg: Record<string, unknown>) => unknown, circuits = [circuit("c1"), circuit("c2")]) {
    const calls: Record<string, unknown>[] = [];
    const hass = {
      callWS: async (msg: Record<string, unknown>) => {
        if (msg.type === "danfoss_ally_cloud/heating/circuits") {
          return { circuits };
        }
        calls.push(msg);
        return answer(msg);
      },
    } as unknown as HassLike;
    const session = new HeatingSession();
    session.onChange = vi.fn();
    return { hass, calls, session };
  }
  const settle = () => new Promise((r) => setTimeout(r, 5));

  it("ne lit rien tant qu'aucun onglet n'est ouvert", async () => {
    const { hass, calls, session } = setup(() => analysis());
    session.onChange = undefined;
    session.update(hass, overview, 0);
    await settle();
    expect(calls).toHaveLength(0);
    expect(session.circuits).toBeNull();
  });

  it("lit une seule fois, et relit sur « Actualiser »", async () => {
    const { hass, calls, session } = setup(() => analysis());
    session.update(hass, overview, 0);
    await settle();
    expect(session.choice.circuit).toBe("c1");
    expect(session.analysis).not.toBeNull();
    expect(session.busy).toBe(false);
    session.update(hass, overview, 0);
    session.update(hass, overview, 0);
    await settle();
    expect(calls).toHaveLength(1);
    session.update(hass, overview, 1);
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("suit les volumes, et relit quand ils changent, même pendant une lecture", async () => {
    let release: (() => void)[] = [];
    const { hass, calls, session } = setup(() => new Promise((r) => release.push(() => r(analysis()))));
    session.update(hass, overview, 0);
    await settle();
    expect(calls[0]).toMatchObject({ volumes: true });
    session.volumesChanged();
    release.shift()!();
    await settle();
    expect(calls).toHaveLength(2);
    // Les chiffres d'avant restent affichés pendant la relecture.
    expect([session.busy, session.analysis === null]).toEqual([true, false]);
    release.shift()!();
    await settle();
    expect([calls.length, session.busy]).toEqual([2, false]);
    release = [];
  });

  it("un échec n'est pas répété seul ; « Réessayer » relance", async () => {
    const { hass, calls, session } = setup(() => {
      throw { code: "recorder_unavailable", message: "" };
    });
    session.update(hass, overview, 0);
    await settle();
    session.update(hass, overview, 0);
    await settle();
    expect(session.error).toBe("recorder_unavailable");
    expect(calls).toHaveLength(1);
    session.retry();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("un circuit changé pendant la lecture : une à la fois, jamais les chiffres de l'autre", async () => {
    const open: (() => void)[] = [];
    const { hass, calls, session } = setup(
      (msg) => new Promise((res) => open.push(() => res(analysis([], String(msg.circuit))))),
    );
    session.update(hass, overview, 0);
    await settle();
    session.choose({ ...session.choice, circuit: "c2" });
    session.choose({ ...session.choice, period: 7 });
    await settle();
    expect(calls).toHaveLength(1);
    open[0]!();
    await settle();
    expect(session.analysis).toBeNull();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ circuit: "c2", period_days: 7 });
    open[1]!();
    await settle();
    expect(session.analysis?.circuit.id).toBe("c2");
  });

  it("une autre période : les anciens chiffres sont cachés jusqu'aux nouveaux, pas retirés", async () => {
    const open: (() => void)[] = [];
    const { hass, calls, session } = setup(() => new Promise((res) => open.push(() => res(analysis()))));
    const shown = () => [session.busy, session.analysis !== null, session.outdated];
    session.update(hass, overview, 0);
    await settle();
    expect(shown()).toEqual([true, false, false]);
    open[0]!();
    await settle();
    expect(shown()).toEqual([false, true, false]);
    session.choose({ ...session.choice, period: 28 });
    expect(shown()).toEqual([true, true, true]);
    // Retour aux 14 jours avant la réponse : celle des 28 jours n'est pas montrée à leur place.
    session.choose({ ...session.choice, period: 14 });
    expect(shown()).toEqual([true, true, false]);
    open[1]!();
    await settle();
    expect(calls.map((c) => c.period_days)).toEqual([14, 28, 14]);
    expect(shown()).toEqual([true, true, true]);
    open[2]!();
    await settle();
    expect(shown()).toEqual([false, true, false]);
  });

  it("« Actualiser » et un jour décoché : seule une autre demande cache les chiffres", async () => {
    const open: (() => void)[] = [];
    const { hass, session } = setup(() => new Promise((res) => open.push(() => res(analysis()))));
    session.update(hass, overview, 0);
    await settle();
    open[0]!();
    await settle();
    session.update(hass, overview, 1);
    await settle();
    expect([session.busy, session.outdated]).toEqual([true, false]);
    open[1]!();
    await settle();
    session.choose({ ...session.choice, exclude: ["2026-01-05"] });
    expect([session.busy, session.outdated]).toEqual([true, true]);
    open[2]!();
    await settle();
    expect([session.busy, session.outdated]).toEqual([false, false]);
  });

  it("onglet fermé pendant la lecture : la demande suivante attend sa réouverture", async () => {
    const open: (() => void)[] = [];
    const { hass, calls, session } = setup(() => new Promise((res) => open.push(() => res(analysis()))));
    session.update(hass, overview, 0);
    await settle();
    session.choose({ ...session.choice, circuit: "c2" });
    session.onChange = undefined;
    open[0]!();
    await settle();
    expect(calls).toHaveLength(1);
    session.onChange = vi.fn();
    session.update(hass, overview, 0);
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("sans relais, attend le choix des pièces", async () => {
    const { hass, calls, session } = setup(() => analysis([], null), []);
    session.update(hass, overview, 0);
    await settle();
    expect(calls).toHaveLength(0);
    session.choose({ ...session.choice, rooms: ["g1"] });
    await settle();
    expect(calls[0]).toMatchObject({ targets: [{ type: "room", id: "g1" }] });
  });

  it("des jours donnés ne rétrécissent pas la liste des jours proposés", async () => {
    const { hass, session } = setup(() => analysis());
    session.update(hass, overview, 0);
    await settle();
    const before = session.calendar;
    session.choose({ ...session.choice, days: ["2026-01-05"] });
    await settle();
    expect(before).toHaveLength(5);
    expect(session.calendar).toBe(before);
  });
});
