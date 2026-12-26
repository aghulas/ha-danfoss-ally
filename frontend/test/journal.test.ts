/** Onglet « Journal » (contrat §8.7). Données synthétiques. */
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_CHOICE } from "../src/heating-request";
import { errorKey, reasonText } from "../src/heating-reading";
import {
  type HeatingContext,
  type Row,
  changeDraft,
  comparisonRows,
  draftFields,
  draftProblem,
  editDraft,
  linked,
  localTime,
  newDraft,
  radiators,
  withTargets,
} from "../src/journal";
import { changeText, daysTold, waitingHelps } from "../src/journal-comparison";
import "../src/heating";
import { DanfossAllyJournal } from "../src/heating-journal";
import { comparisonTitle, findingText, renderSame, sameRows } from "../src/journal-same";
import { JournalSession } from "../src/journal-session";
import { t } from "../src/localize";
import type {
  FleetOverview,
  HassLike,
  HeatingCircuit,
  JournalChange,
  JournalComparison,
  JournalSide,
  Room,
  SameComparison,
  SameSide,
} from "../src/types";

const NOW = new Date(2026, 0, 12, 10, 30);

const change = (id: string, extra: Partial<JournalChange> = {}): JournalChange => ({
  id,
  at: new Date(2026, 0, 5, 9, 0).toISOString(),
  kind: "radiator",
  circuit: "c1",
  targets: null,
  head_id: "h1",
  circuit_name: "Circuit 1",
  head_name: "Salle 1 #1",
  value_before: "3",
  value_after: "2",
  note: "",
  exclude_days: [],
  ...extra,
});

const context = (choice: Partial<HeatingContext["choice"]>, targets?: { type: "room"; id: string }[]): HeatingContext => ({
  choice: { ...DEFAULT_CHOICE, ...choice },
  request: () => (targets ? { targets, step: "15min", period_days: 14 } : null),
});

describe("saisie d'un réglage", () => {
  it("part du circuit et des jours écartés des autres onglets, et de la dernière valeur notée", () => {
    const heating = context({ circuit: "c1", exclude: ["2026-01-02"] });
    const past = [change("a", { value_after: "2" }), change("b", { value_after: "5" })];
    const draft = newDraft(past, heating, "radiator", "h1", NOW);
    expect(draft).toMatchObject({ id: null, circuit: "c1", targets: null, head: "h1", before: "2", after: "" });
    expect(draft.exclude).toEqual(["2026-01-02"]);
    expect(draft.when).toBe("2026-01-12T10:30");
    // Un autre radiateur, ou la loi d'eau : rien n'est repris.
    expect(newDraft(past, heating, "radiator", "h2", NOW).before).toBe("");
    expect(newDraft(past, heating, "curve", null, NOW).before).toBe("");
    const curve = change("c", { kind: "curve", head_id: null, value_after: "19" });
    expect(newDraft([curve], heating, "curve", null, NOW).before).toBe("19");
  });

  it("la valeur d'avant proposée suit le radiateur choisi ; celle qu'on a tapée reste", () => {
    const past = [
      change("a", { value_after: "3 tours" }),
      change("b", { head_id: "h2", value_after: "1 tour" }),
      change("c", { kind: "curve", head_id: null, value_after: "19" }),
    ];
    const draft = newDraft(past, context({ circuit: "c1" }), "radiator", "h1", NOW);
    expect(draft.before).toBe("3 tours");
    expect(changeDraft(past, draft, { head: "h2" }).before).toBe("1 tour");
    expect(changeDraft(past, draft, { head: "h3" }).before).toBe("");
    expect(changeDraft(past, draft, { kind: "curve" }).before).toBe("19");
    const typed = changeDraft(past, draft, { before: "4 tours" });
    expect(changeDraft(past, typed, { head: "h2" }).before).toBe("4 tours");
    // Un réglage que l'on corrige garde toujours ce qui a été noté.
    expect(changeDraft(past, editDraft(past[0]!), { head: "h2" }).before).toBe("3");
  });

  it("garde les pièces choisies à la main quand il n'y a pas de relais", () => {
    const draft = newDraft([], context({}, [{ type: "room", id: "g1" }]), "radiator", "h1", NOW);
    const fields = draftFields({ ...draft, after: "2" });
    expect(fields.targets).toEqual([{ type: "room", id: "g1" }]);
    expect(fields).not.toHaveProperty("circuit");
  });

  it("dit ce qui manque", () => {
    const ok = { ...newDraft([], context({ circuit: "c1" }), "radiator", "h1", NOW), after: "2" };
    expect(draftProblem(ok, NOW)).toBeNull();
    expect(draftProblem({ ...ok, circuit: null }, NOW)).toBe("jrn_problem_circuit");
    expect(draftProblem({ ...ok, head: null }, NOW)).toBe("jrn_problem_radiator");
    expect(draftProblem({ ...ok, kind: "curve", head: null }, NOW)).toBeNull();
    expect(draftProblem({ ...ok, when: "" }, NOW)).toBe("jrn_problem_date");
    expect(draftProblem({ ...ok, when: "2026-01-12T10:31" }, NOW)).toBe("jrn_problem_date");
    expect(draftProblem({ ...ok, when: "0206-01-12T10:00" }, NOW)).toBe("jrn_problem_date");
    expect(draftProblem({ ...ok, after: "  " }, NOW)).toBe("jrn_problem_value");
  });

  it("sans relais, prend les pièces choisies pendant que la saisie était ouverte", () => {
    const targets = [{ type: "room" as const, id: "g1" }];
    const draft = newDraft([], context({}), "radiator", "h1", NOW);
    expect(draftProblem({ ...draft, after: "2" }, NOW)).toBe("jrn_problem_circuit");
    const filled = withTargets(draft, context({}, targets));
    expect(filled.targets).toEqual(targets);
    expect(withTargets(filled, context({}, [{ type: "room", id: "g2" }]))).toBe(filled);
    const relay = { ...draft, circuit: "c1" };
    expect(withTargets(relay, context({}, targets))).toBe(relay);
  });

  it("corriger rend les mêmes champs ; une loi d'eau n'a pas de radiateur", () => {
    const c = change("a", { note: "n", exclude_days: ["2026-01-01"] });
    expect(draftFields(editDraft(c))).toEqual({
      kind: "radiator", at: c.at, circuit: "c1", head: "h1",
      value_before: "3", value_after: "2", note: "n", exclude_days: ["2026-01-01"],
    });
    expect(draftFields({ ...editDraft(c), kind: "curve" })).not.toHaveProperty("head");
    expect(localTime(new Date(c.at))).toBe("2026-01-05T09:00");
  });

  it("propose les radiateurs du circuit, ou des pièces choisies, par leur nom", () => {
    const circuit = {
      id: "c1", kind: "relay", source: "cloud", name: "C", unresolved_rooms: [],
      rooms: [
        { target: { type: "room", id: "g1" }, name: "Salle 1", head_ids: ["h10", "h2"] },
        { target: { type: "device", id: "d1" }, name: "Hall", head_ids: ["d1"] },
      ],
    } as HeatingCircuit;
    const rooms = [{ id: "g1", heads: [{ device_id: "h2", name: "Salle 1 #2" }] }] as unknown as Room[];
    const overview = {
      homes: [{ rooms: [{ id: "g1", name: "Salle 1", kind: "group" }, { id: "d1", name: "Hall", kind: "single_head", head_id: "d1", head_name: "Tête du hall" }] }],
    } as unknown as FleetOverview;
    expect(radiators({ circuit: "c1", targets: null }, [circuit], overview, rooms)).toEqual([
      { id: "h10", name: "Salle 1 #1" },
      { id: "h2", name: "Salle 1 #2" },
      { id: "d1", name: "Tête du hall" },
    ]);
    const targets = [{ type: "device" as const, id: "d1" }];
    expect(radiators({ circuit: null, targets }, [circuit], overview, rooms)).toEqual([
      { id: "d1", name: "Tête du hall" },
    ]);
  });
});

const side = (temperature: number, full: number): JournalSide =>
  ({
    days: ["2026-01-05"],
    circuit: { valve_median: 40, nearly_closed_share: 0.1, full_open_share: full, cold_share: null, short_heads: 2, judged_heads: 9 },
    head: { temperature, setpoint: 21, valve_mean: 60, full_open_share: full, short_share: null, rise: null },
  }) as unknown as JournalSide;

describe("comparaison", () => {
  const fr = { language: "fr" } as HassLike;

  it("met les chiffres côte à côte, sans ligne vide ni différence inventée", () => {
    const rows = comparisonRows("head", side(19, 0.8), side(20.5, 0.3));
    expect(rows.map((r) => r.label)).toEqual([
      "jrn_row_temperature", "jrn_row_setpoint", "jrn_row_valve", "jrn_row_full",
    ]);
    expect(rows[0]!.change).toBe(1.5);
    expect(comparisonRows("circuit", side(19, 0.8), null).every((r) => r.change === null)).toBe(true);
    expect(comparisonRows("head", { ...side(19, 1), head: null }, null)).toEqual([]);
  });

  it("écrit une différence de parts en points, avec son signe, sans « −0 »", () => {
    const row = (format: Row["format"], value: number | null): Row => ({
      label: "jrn_row_full", format, before: 0, after: 0, change: value,
    });
    expect(changeText(fr, row("part", -0.504))).toBe("−50\u00a0pts");
    expect(changeText(fr, row("part", -0.001))).toBe("0\u00a0pts");
    expect(changeText(fr, row("degrees", -0.04))).toBe("0\u00a0°C");
    expect(changeText(fr, row("degrees", 1.5))).toBe("+1,5\u00a0°C");
    expect(changeText(fr, row("rise", 0.7))).toBe("+0,7");
    expect(changeText(fr, row("count", 2))).toBe("+2");
    expect(changeText(fr, row("part", null))).toBe("–");
  });

  it("ne dit pas d'attendre quand ce sont les jours d'avant qui manquent", () => {
    const compared = (reasons: string[], reading = "normal"): JournalComparison =>
      ({
        confidence: { level: "none", reasons },
        before: { ...side(19, 0.8), head: { reading } },
      }) as unknown as JournalComparison;
    expect(waitingHelps(compared(["too_early"]))).toBe(true);
    expect(waitingHelps(compared(["before_unknown", "too_early"]))).toBe(false);
    expect(waitingHelps(compared(["not_heated"], "not_heated"))).toBe(false);
  });

  it("nomme les jours écartés à la main de ce côté, et ceux qui sont douteux", () => {
    const one = {
      ...side(19, 0.8),
      first_day: "2026-01-02",
      last_day: "2026-01-08",
      left_out_days: ["2026-01-06"],
    };
    one.circuit.suspect_days = [];
    expect(daysTold(one, ["2026-01-01", "2026-01-07", "2026-01-12"])).toEqual([
      ["jrn_left_out", ["2026-01-06"]],
      ["jrn_by_user", ["2026-01-07"]],
    ]);
    one.circuit.suspect_days = ["2026-01-05"];
    expect(daysTold(one, []).map(([key]) => key)).toEqual(["jrn_left_out", "jrn_suspect"]);
  });

  it("a une phrase pour chaque raison et chaque erreur du journal", () => {
    for (const r of ["weather_not_corrected", "setpoint_changed", "sensor_changed", "heads_changed", "other_change", "days_left_out", "too_early", "before_unknown", "after_unknown"]) {
      expect(reasonText(r)).not.toBe("heat_why_other");
    }
    for (const code of ["journal_unavailable", "journal_not_saved", "unknown_change", "invalid_date", "missing_value"]) {
      expect(errorKey(code)).not.toBe("heat_err_other");
    }
    expect(t(fr, "jrn_weather")).toContain("n'est pas corrigée");
  });
});

/** Texte d'un gabarit Lit, espaces réduites (l'espace insécable compte pour une espace). */
function flat(value: unknown): string {
  const text = (v: unknown): string => {
    if (Array.isArray(v)) {
      return v.map(text).join("");
    }
    const tpl = v as { strings?: readonly string[]; values?: unknown[] } | null;
    if (tpl && typeof tpl === "object" && tpl.strings) {
      return tpl.strings.map((s, i) => s + text(tpl.values?.[i])).join("");
    }
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  };
  return text(value).replace(/\s+/g, " ");
}

describe("comparaison d'origine d'un réglage", () => {
  const fr = { language: "fr" } as HassLike;
  const from = { places: [{ name: "Salle 1", heads: ["h1", "h2"] }], pair: ["h2", "h1"] as [string, string] };
  const noted = {
    places: [{ name: "Salle 1", heads: [{ head_id: "h1", name: "Radiateur A" }, { head_id: "h2", name: "Radiateur B" }] }],
    pair: ["h2", "h1"] as [string, string],
  };
  const start = (kind: "radiator" | "curve", head: string | null) =>
    newDraft([], context({ circuit: "c1" }), kind, head, NOW, from);

  it("part avec le réglage quand son radiateur en fait partie, sinon non", () => {
    expect(draftFields(start("radiator", "h2")).comparison).toEqual(from);
    for (const draft of [start("radiator", "h9"), start("radiator", null), start("curve", null)]) {
      expect(linked(draft)).toBe(false);
      expect(draftFields(draft)).not.toHaveProperty("comparison");
    }
  });

  it("dans un autre circuit que celui de la comparaison, rien n'est lié, comme pour l'intégration", () => {
    const other = { ...start("radiator", "h2"), circuit: "c2" };
    expect(linked(other)).toBe(false);
    expect(draftFields(other)).not.toHaveProperty("comparison");
    const edited = editDraft(change("a", { comparison: noted }));
    expect(linked({ ...edited, circuit: null, targets: [{ type: "room", id: "g1" }] })).toBe(false);
    expect(linked({ ...edited, targets: null })).toBe(true);
    // Sans relais : les mêmes pièces, ou d'autres.
    const targets = [{ type: "room", id: "g1" }] as const;
    const byHand = editDraft(change("a", { comparison: noted, circuit: null, targets: [...targets] }));
    expect(linked({ ...byHand, targets: [{ ...targets[0] }] })).toBe(true);
    expect(linked({ ...byHand, targets: [{ type: "room", id: "g2" }] })).toBe(false);
  });

  it("un réglage corrigé, ou dont on écarte des jours, ne la renvoie pas : elle est gardée telle quelle", () => {
    const draft = editDraft(change("a", { comparison: noted }));
    expect(linked(draft)).toBe(true);
    expect(draftFields(draft)).not.toHaveProperty("comparison");
    // Une intégration plus ancienne ne la donne pas.
    expect(editDraft(change("a")).comparison).toBeNull();
  });

  const side = (valve: [number, number], extra: Partial<SameSide> = {}): SameSide => ({
    reading: "uneven",
    favoured: "h2",
    short: "h1",
    doubts: [],
    by_head: false,
    items: (["h1", "h2"] as const).map((key, i) => ({ key, setpoint: 21, valve_mean: valve[i]!, gap: -i, head_temperature: 22 })),
    periods: [[], []],
    difference: { valve_mean: valve[1] - valve[0], gap: -1, head_temperature: 0 },
    ...extra,
  });
  const same = (extra: Partial<SameComparison> = {}): SameComparison => ({
    ...noted,
    step: "15min",
    before: side([95, 30]),
    after: side([70, 52], { reading: "harmless" }),
    left_out: [],
    status: "comparable",
    confidence: { level: "medium", reasons: ["weather_not_corrected"] },
    ...extra,
  });

  it("met les deux et leur différence côte à côte, dans l'ordre de l'intégration", () => {
    expect(sameRows(same(), "valve_mean")).toEqual([
      { key: "h2", before: 30, after: 52 },
      { key: "h1", before: 95, after: 70 },
      { key: null, before: -65, after: -18 },
    ]);
    expect(sameRows(same({ after: null }), "valve_mean").every((r) => r.after === null)).toBe(true);
    // Plus de deux radiateurs, aucun désigné : tous, sans différence.
    const flatSide = side([50, 50], { difference: null });
    expect(sameRows(same({ pair: null, before: flatSide, after: flatSide }), "gap").map((r) => r.key)).toEqual(["h1", "h2"]);
  });

  it("dit un constat, jamais « mieux » ou « moins bien » pour le réglage", () => {
    const text = flat(renderSame(fr, same()));
    expect(text).toContain("Le constat a changé");
    expect(text).toContain("Radiateur B");
    expect(text).not.toMatch(/amélior|empir|dégrad/i);
    expect(findingText(fr, same(), side([1, 2], { favoured: null, short: null, reading: "futur" as "even" }))).toBe("on ne sait pas");
  });

  it("trop tôt : quatre jours, et le côté d'avant seul", () => {
    const text = flat(renderSame(fr, same({ after: null, status: "unknown", confidence: { level: "none", reasons: ["too_early"] } })));
    expect(text).toContain("4 jours occupés");
    expect(text).toContain("Avant : l'un manque de chaleur");
    expect(text).not.toContain("3 jours");
  });

  it("un autre réglage : on ne dit pas lequel a eu quel effet", () => {
    expect(flat(renderSame(fr, same({ status: "not_attributable" })))).toContain(t(fr, "jrn_mixed"));
  });

  it("nomme un lieu ou deux, et a une phrase pour chaque raison et chaque refus", () => {
    expect(comparisonTitle(fr, noted)).toBe("Salle 1 : ses radiateurs");
    expect(comparisonTitle(fr, { places: [{ name: "A", heads: [] }, { name: "B", heads: [] }] })).toBe("A ↔ B");
    for (const reason of ["heads_left_out", "volumes_changed", "volumes_unavailable"]) {
      expect(reasonText(reason)).not.toBe("heat_why_other");
    }
    for (const code of ["invalid_comparison", "invalid_format", "volumes_unavailable", "volumes_not_saved", "unknown_volume", "missing_name", "name_taken"]) {
      expect(errorKey(code)).not.toBe("heat_err_other");
    }
  });
});

describe("session du journal", () => {
  const settle = () => new Promise((r) => setTimeout(r, 5));

  function setup(answer: (type: string, msg: Record<string, unknown>) => unknown) {
    const calls: string[] = [];
    const hass = {
      callWS: async (msg: Record<string, unknown>) => {
        const type = String(msg.type).replace("danfoss_ally_cloud/heating/", "");
        calls.push(type);
        return type === "circuits" ? { circuits: [] } : answer(type, msg);
      },
    } as unknown as HassLike;
    const session = new JournalSession();
    session.onChange = vi.fn();
    return { hass, calls, session };
  }

  it("lit une fois, puis sur « Actualiser », et ne compare que sur demande", async () => {
    const { hass, calls, session } = setup((type) =>
      type === "journal" ? { changes: [change("a")] } : ({ change_id: "a" } as JournalComparison),
    );
    session.update(hass, 0);
    session.update(hass, 0);
    await settle();
    expect(calls).toEqual(["journal", "circuits"]);
    session.toggle("a");
    await settle();
    expect(session.comparison?.change_id).toBe("a");
    session.toggle("a");
    expect(session.comparison).toBeNull();
    session.update(hass, 1);
    await settle();
    expect(calls.filter((c) => c === "journal")).toHaveLength(2);
    expect(calls.filter((c) => c === "journal/compare")).toHaveLength(1);
  });

  it("ne montre jamais la comparaison d'un autre réglage", async () => {
    const open: Record<string, () => void> = {};
    const { hass, session } = setup((type, msg) =>
      type === "journal"
        ? { changes: [change("a"), change("b")] }
        : new Promise((res) => (open[String(msg.change)] = () => res({ change_id: msg.change }))),
    );
    session.update(hass, 0);
    await settle();
    session.toggle("a");
    session.toggle("b");
    open.b!();
    await settle();
    open.a!();
    await settle();
    expect(session.comparison?.change_id).toBe("b");
  });

  it("un refus garde la saisie ; une réussite la ferme et relit la liste", async () => {
    let refuse = true;
    const { hass, calls, session } = setup((type) => {
      if (type === "journal") {
        return { changes: [] };
      }
      if (refuse) {
        throw { code: "unauthorized", message: "" };
      }
      return { change: change("n") };
    });
    session.update(hass, 0);
    await settle();
    session.edit({ ...newDraft([], context({ circuit: "c1" }), "radiator", "h1"), when: "2026-01-05T09:00" });
    await session.save();
    expect(session.problem).toBe("jrn_problem_value");
    expect(calls).not.toContain("journal/add");
    session.edit({ ...session.draft!, after: "2" });
    await session.save();
    expect(session.writeError).toBe("unauthorized");
    expect(session.draft?.after).toBe("2");
    refuse = false;
    await session.save();
    await settle();
    expect(session.draft).toBeNull();
    expect(calls.filter((c) => c === "journal")).toHaveLength(2);
  });

  it("une saisie ouverte avant la lecture du journal reçoit ensuite la valeur d'avant", async () => {
    const { hass, session } = setup(() => ({ changes: [change("a", { value_after: "4" })] }));
    session.edit(newDraft([], context({ circuit: "c1" }), "radiator", "h1"));
    session.update(hass, 0);
    await settle();
    expect(session.draft?.before).toBe("4");
  });

  it("les jours écartés restent écartés quand on enregistre la saisie restée ouverte", async () => {
    const sent: unknown[] = [];
    const { hass, session } = setup((type, msg) => {
      if (type === "journal/update") {
        sent.push(msg.exclude_days);
        return { change: change("a") };
      }
      return { changes: [change("a")] };
    });
    session.update(hass, 0);
    await settle();
    session.edit({ ...editDraft(change("a")), note: "en cours" });
    await session.put({ ...editDraft(change("a")), id: "a", exclude: ["2026-01-02"] });
    expect(session.draft).toMatchObject({ note: "en cours", exclude: ["2026-01-02"] });
    await session.save();
    expect(sent).toEqual([["2026-01-02"], ["2026-01-02"]]);
  });

  it("la liste a le réglage corrigé même si sa relecture échoue", async () => {
    let reads = 0;
    const { hass, session } = setup((type) => {
      if (type === "journal/update") {
        return { change: { ...change("a"), exclude_days: ["2026-01-02"] } };
      }
      if (++reads > 1) {
        throw new Error("lecture refusée");
      }
      return { changes: [change("a"), change("b")] };
    });
    session.update(hass, 0);
    await settle();
    await session.put({ ...editDraft(change("a")), id: "a", exclude: ["2026-01-02"] });
    await settle();
    expect(session.error).not.toBeNull();
    expect(session.changes?.map((c) => c.exclude_days)).toEqual([["2026-01-02"], []]);
  });

  it("une saisie ouverte pendant l'enregistrement d'une autre n'est pas effacée", async () => {
    let done = (): void => undefined;
    const { hass, session } = setup((type) =>
      type === "journal"
        ? { changes: [change("a"), change("b")] }
        : new Promise((res) => (done = () => res({ change: change("a") }))),
    );
    session.update(hass, 0);
    await settle();
    session.edit(editDraft(change("a")));
    const saving = session.save();
    session.edit(editDraft(change("b")));
    done();
    await saving;
    expect(session.draft?.id).toBe("b");
  });

  /** Textes et valeurs d'un gabarit Lit, à plat. */
  function flat(part: unknown): string {
    if (Array.isArray(part)) {
      return part.map(flat).join("");
    }
    const { strings, values } = (part ?? {}) as { strings?: string[]; values?: unknown[] };
    if (strings && values) {
      return strings.map((s, i) => s + flat(values[i])).join("");
    }
    return typeof part === "string" ? part : "";
  }

  it("après un changement des volumes, relit la comparaison ouverte quand l'onglet se montre", async () => {
    const { hass, calls, session } = setup((type) =>
      type === "journal" ? { changes: [change("a")] } : ({ change_id: "a" } as JournalComparison),
    );
    session.update(hass, 0);
    await settle();
    session.toggle("a");
    await settle();
    const read = () => calls.filter((c) => c === "journal/compare").length;
    session.volumesChanged();
    expect([session.comparison, read()]).toEqual([null, 1]);
    session.update(hass, 0);
    session.update(hass, 0);
    await settle();
    expect([session.comparison?.change_id, read()]).toEqual(["a", 2]);
  });

  it("un refus se dit dans le réglage concerné, pas en haut de la page", async () => {
    const { hass, session } = setup((type) => {
      if (type === "journal") {
        return { changes: [change("a"), change("b", { head_name: "Salle 9" })] };
      }
      throw { code: "journal_not_saved", message: "" };
    });
    session.update(hass, 0);
    await settle();
    await session.remove("b");
    const page = new DanfossAllyJournal();
    Object.assign(page, { session, heating: context({}), hass: { user: { is_admin: true } } });
    const text = flat((page as unknown as { render(): unknown }).render());
    const error = t(undefined, "jrn_err_disk");
    expect(text.split(error)).toHaveLength(2);
    expect(text.indexOf(error)).toBeGreaterThan(text.indexOf("Salle 9"));
    await session.put({ ...editDraft(change("a")), id: "a" });
    expect(session.writeErrorAt).toBe("days:a");
  });

  it.each(["danfoss-ally-journal", "danfoss-ally-heating"])(
    "%s dessine un changement de session arrivé avec un nouvel état de la maison",
    (tag) => {
      type Inside = {
        hass: unknown;
        _changed(): void;
        shouldUpdate(changed: Map<string, unknown>): boolean;
      };
      const page = new (customElements.get(tag)!)() as unknown as Inside;
      const hass = { language: "fr", user: { is_admin: true } };
      page.hass = { ...hass };
      const states = new Map([["hass", hass]]);
      expect(page.shouldUpdate(states)).toBe(false);
      page._changed();
      expect(page.shouldUpdate(states)).toBe(true);
    },
  );
});
