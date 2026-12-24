/** Onglets « Équilibrage » et « Loi d'eau » (contrat §8.5, §8.6). Données synthétiques. */
import { describe, expect, it, vi } from "vitest";

import { nearest, plot } from "../src/heating-chart";
import {
  balanceHeadline,
  circuitText,
  countGroups,
  curveDays,
  excludedHeads,
  groupOf,
  headCheck,
  headText,
  medianRise,
  reasonText,
  sortHeads,
} from "../src/heating-reading";
import {
  DEFAULT_CHOICE,
  buildRequest,
  chooseDays,
  isWeekday,
  localDay,
  settingsProblem,
  windowDays,
} from "../src/heating-request";
import { HeatingSession } from "../src/heating-session";
import { dayText, gapText } from "../src/heating-text";
import { shareText } from "../src/history-reading";
import { t } from "../src/localize";
import type {
  FleetOverview,
  FleetRoom,
  HassLike,
  HeadReading,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingHead,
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
  it("met les manques d'abord ; « toujours à fond » n'est pas un manque", () => {
    const heads = [
      head("n", "normal"),
      head("a", "always_open"),
      head("s", "short_sometimes"),
      head("x", "unknown"),
      head("c1", "short_net", { valve_mean: 91 }),
      head("c2", "short_net", { valve_mean: 98 }),
    ];
    expect(sortHeads(heads).map((h) => h.head_id)).toEqual(["c2", "c1", "s", "a", "n", "x"]);
    expect(countGroups(heads)).toMatchObject({ net: 2, sometimes: 1, check: 1, normal: 1, unknown: 1 });
  });

  it("ne dit « aucun manque » que si des radiateurs ont été lus", () => {
    const line = (...h: HeatingHead[]) => balanceHeadline(countGroups(h));
    expect(line(head("a", "short_sometimes"))).toBe("heat_bal_short");
    expect(line(head("a", "normal"))).toBe("heat_bal_none_short");
    expect(line(head("a", "unknown"), head("b", "not_heated"))).toBe("heat_bal_nothing");
  });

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
      for (const reading of ["water_too_hot", "water_too_cold", "imbalance", "no_clear_sign"] as const) {
        const { title, text } = circuitText(reading);
        const hass = { language } as HassLike;
        expect(t(hass, title) + t(hass, text)).not.toMatch(/\d/);
      }
    }
  });
});

describe("graphique", () => {
  it("ne place que les radiateurs mesurés, de gauche à droite", () => {
    const p = plot(
      [
        head("b", "normal", { valve_mean: 80, gap: -1 }),
        head("a", "normal", { valve_mean: 20, gap: 0.5 }),
        head("x", "unknown", { gap: null }),
        head("g", "not_heated", { gap: 7 }),
      ],
      400,
      300,
    )!;
    expect(p.points.map((q) => q.head.head_id)).toEqual(["a", "b"]);
    expect(p.points[0]!.y).toBeLessThan(p.points[1]!.y);
    expect(p.rows.some((r) => r.value === 0)).toBe(true);
    for (const q of p.points) {
      expect(q.y).toBeGreaterThanOrEqual(0);
      expect(q.y).toBeLessThanOrEqual(p.bottom);
    }
    const a = p.points[0]!;
    expect(nearest(p.points, a.x + 5, a.y)).toBe(a);
    expect(nearest(p.points, a.x + 60, a.y + 60)).toBeNull();
    expect(plot([head("x", "unknown", { gap: null })], 400, 300)).toBeNull();
  });

  it("écrit les écarts avec leur signe, et les parts sans arrondi trompeur", () => {
    const en = { language: "en" } as HassLike;
    expect(gapText(en, -1.4)).toBe("−1.4\u00a0°C");
    expect(gapText(en, 0.2)).toBe("+0.2\u00a0°C");
    expect(gapText(en, null)).toBe("–");
    expect(shareText(0.004)).toBe("< 1 %");
    expect(shareText(0.996)).toBe("99 %");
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
