/**
 * Relecture automatique du panneau (contrat §8.2) : cadence, puis ce que le panneau en fait.
 * Données synthétiques uniquement.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  LiveReader,
  MIN_GAP_MS,
  PERIOD_MS,
  RETRY_MS,
  SETTLE_MS,
  TIMEOUT_MS,
} from "../src/live-read";
import { DanfossAllyPanel } from "../src/panel";
import { DanfossAllyRoomCard } from "../src/room-card";
import type { HassLike } from "../src/types";
import { readTicket } from "../src/ws";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;

/** Page factice : visibilité et écouteurs. */
function fakeDocument() {
  const listeners = new Set<() => void>();
  return {
    visibilityState: "visible",
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    listeners,
    show(state: "visible" | "hidden") {
      this.visibilityState = state;
      listeners.forEach((cb) => cb());
    },
  };
}

let page: ReturnType<typeof fakeDocument>;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-05T12:00:00Z") });
  page = fakeDocument();
  vi.stubGlobal("document", page);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const tick = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

describe("cadence de relecture", () => {
  function reader(fetch: () => Promise<number> = async () => 1) {
    const read = vi.fn(fetch);
    const shown: (number | null)[] = [];
    const live = new LiveReader<number>(read, (r) => {
      shown.push(r);
      return r !== null;
    });
    return { live, read, shown };
  }

  it("une rafale de changements ne fait qu'une lecture", async () => {
    const { live, read } = reader();
    live.start();
    await tick(MIN_GAP_MS);
    for (let i = 0; i < 20; i += 1) {
      live.changed();
      await tick(50);
    }
    expect(read).toHaveBeenCalledTimes(1);
    await tick(SETTLE_MS);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("des changements sans fin n'affament pas la relecture, ni ne la pressent", async () => {
    const { live, read } = reader();
    live.start();
    for (let ms = 0; ms < 60_000; ms += 500) {
      live.changed();
      await tick(500);
    }
    expect(read.mock.calls.length).toBeGreaterThanOrEqual(5);
    expect(read.mock.calls.length).toBeLessThanOrEqual(60_000 / MIN_GAP_MS + 1);
  });

  it("relit lentement sans changement, et plus tôt après un échec", async () => {
    let fail = false;
    const { live, read } = reader(async () => {
      if (fail) {
        throw new Error("perdu");
      }
      return 1;
    });
    live.start();
    await tick(PERIOD_MS - 1);
    expect(read).toHaveBeenCalledTimes(1);
    fail = true;
    await tick(1);
    expect(read).toHaveBeenCalledTimes(2);
    await tick(RETRY_MS);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("page masquée : aucune lecture ; de nouveau visible : une lecture aussitôt", async () => {
    const { live, read } = reader();
    live.start();
    await tick();
    page.show("hidden");
    live.changed();
    await tick(10 * PERIOD_MS);
    expect(read).toHaveBeenCalledTimes(1);
    page.show("visible");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("après stop : plus de minuterie ni d'écouteur, même si une réponse arrive ensuite", async () => {
    let answer!: (n: number) => void;
    const { live, read } = reader(() => new Promise((resolve) => (answer = resolve)));
    live.start();
    live.stop();
    expect(page.listeners.size).toBe(0);
    answer(1);
    await tick();
    expect(vi.getTimerCount()).toBe(0);
    await tick(10 * PERIOD_MS);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("jamais deux lectures à la fois ; une demande pendant une lecture en enchaîne une seule", async () => {
    let running = 0;
    let most = 0;
    const { live, read } = reader(async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 100));
      running -= 1;
      return 1;
    });
    live.start();
    void live.read();
    const last = live.read();
    live.changed();
    await tick(200);
    expect(await last).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
  });

  it("un changement pendant une lecture en demande une autre", async () => {
    const { live, read } = reader(() => new Promise((r) => setTimeout(() => r(1), 100)));
    live.start();
    await tick(50);
    live.changed();
    await tick(MIN_GAP_MS);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("une réponse perdue puis tardive ne remplace pas la suivante", async () => {
    const answers: ((n: number) => void)[] = [];
    const { live, shown } = reader(() => new Promise((resolve) => answers.push(resolve)));
    live.start();
    await tick(TIMEOUT_MS);
    expect(shown).toEqual([null]);
    void live.read();
    answers[1]!(2);
    await tick();
    answers[0]!(1);
    await tick();
    expect(shown).toEqual([null, 2]);
  });
});

const head = (online = true) => ({
  device_id: "head-1",
  name: "Salle 1 #1",
  room_id: "1",
  online,
  mode_displayed: null,
  schedule_active: null,
  preheat: null,
  mounting: false,
  inconsistent: false,
  battery: null,
  valve_opening: null,
  heat_request: null,
  window_open: null,
  window_detection: null,
  child_lock: null,
  faults: [],
  reading_entities: { temperature: "sensor.z2m_temperature" },
});
const rooms = (online = true) => [
  { id: "1", name: "Salle 1", product_id: "", heads: [head(online)], comfort: 21, setback: 16, setpoint: 21 },
];
const overview = (offline = 0, groups = 1): Internals => ({
  homes: [
    {
      gid: "h",
      name: "Maison",
      holiday_active: false,
      gateways: [],
      relays: [],
      sensors: [],
      rooms: Array.from({ length: groups }, () => ({
        id: "1", name: "Salle 1", kind: "group", head_count: 1, offline, low_battery: 0,
        heating: false, window_open: false, inconsistent: 0, faults: 0,
      })),
    },
  ],
  totals: { homes: 1, gateways: 0, rooms: groups, heads: 1, offline, low_battery: 0, heating: 0, faults: 0, relays_on: 0 },
});

function text(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(text).join("");
  }
  if (value && typeof value === "object" && "strings" in value && "values" in value) {
    const tpl = value as { strings: readonly string[]; values: unknown[] };
    return tpl.strings.map((s, i) => s + (i < tpl.values.length ? text(tpl.values[i]) : "")).join("");
  }
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** Panneau relié à un `hass` factice ; `push` fait ce que fait Home Assistant à chaque état. */
async function openPanel(path = "") {
  const answers: Record<string, () => unknown> = {
    overview: () => overview(),
    rooms: () => ({ rooms: rooms() }),
  };
  const calls: string[] = [];
  const states = {
    "sensor.ally": { entity_id: "sensor.ally", state: "1", attributes: {} },
    "sensor.z2m_temperature": { entity_id: "sensor.z2m_temperature", state: "20", attributes: {} },
    "light.other": { entity_id: "light.other", state: "on", attributes: {} },
  };
  let hass: HassLike = {
    callWS: (async (msg: { type: string }) => {
      const type = msg.type.replace("danfoss_ally_cloud/", "");
      calls.push(type);
      const answer = answers[type];
      if (!answer) {
        throw new Error(`appel inattendu : ${type}`);
      }
      return answer();
    }) as HassLike["callWS"],
    language: "en",
    states,
    entities: { "sensor.ally": { entity_id: "sensor.ally", platform: "danfoss_ally_cloud" } },
  };
  const el: Internals = new DanfossAllyPanel();
  el.renderRoot = { querySelector: () => null };
  el._path = path;
  el.hass = hass;
  el.updated(new Map([["hass", undefined]]));
  await tick();
  const push = (id: string): void => {
    const before = hass;
    hass = { ...hass, states: { ...hass.states, [id]: { ...hass.states![id]! } } };
    el.hass = hass;
    el.updated(new Map([["hass", before]]));
  };
  const count = (type: string): number => calls.filter((c) => c === type).length;
  return { el, answers, calls, count, push };
}

describe("panneau — relecture automatique", () => {
  it("relit quand une entité de l'intégration change, pas pour les autres", async () => {
    const { el, answers, count, push } = await openPanel();
    await tick(MIN_GAP_MS);
    push("light.other");
    await tick(MIN_GAP_MS);
    expect(count("overview")).toBe(1);
    answers.overview = () => overview(1);
    push("sensor.ally");
    await tick(SETTLE_MS);
    expect(count("overview")).toBe(2);
    expect(el._overview.totals.offline).toBe(1);
    // Mesure d'une tête servie par Zigbee2MQTT : une autre intégration, mais une tête du panneau.
    push("sensor.z2m_temperature");
    await tick(MIN_GAP_MS);
    expect(count("overview")).toBe(3);
  });

  it("n'appelle que overview et rooms, sans relancer les analyses", async () => {
    const { el, calls, push } = await openPanel();
    for (let i = 0; i < 10; i += 1) {
      push("sensor.ally");
      await tick(PERIOD_MS);
    }
    expect([...new Set(calls)].sort()).toEqual(["overview", "rooms"]);
    expect(el._refreshes).toBe(0);
  });

  it("les onglets d'analyse gardent leurs données, minuit compris, jusqu'à un geste", async () => {
    const { el, push } = await openPanel("/balancing");
    const before = el._analysisData();
    expect(before.overview).toBe(el._overview);
    push("sensor.ally");
    await tick(13 * 3_600_000);
    expect(el._overview).not.toBe(before.overview);
    expect(el._analysisData()).toBe(before);
    await el._refresh();
    expect(el._analysisData().overview).toBe(el._overview);
    push("sensor.ally");
    await tick(PERIOD_MS);
    el._path = "/room/1";
    expect(el._analysisData().overview).toBe(el._overview);
  });

  it("un échec ou une réponse vide garde l'état et son heure, et le dit", async () => {
    const { el, answers } = await openPanel();
    const shown = el._overview;
    const at = el._overviewAt;
    expect(text(el._renderReadAt({ view: "fleet" }))).toContain("State read from Home Assistant");
    expect(text(el._renderReadAt({ view: "fleet" }))).not.toContain("failed");
    for (const bad of [
      () => {
        throw new Error("perdu");
      },
      () => overview(0, 0),
    ]) {
      answers.overview = bad;
      await tick(PERIOD_MS);
      expect(el._overview).toBe(shown);
      expect(el._overviewAt).toBe(at);
      expect(text(el._renderReadAt({ view: "fleet" }))).toContain("latest read failed");
    }
    answers.overview = () => overview(1);
    await tick(PERIOD_MS);
    expect(el._overview.totals.offline).toBe(1);
    expect(el._overviewAt).toBeGreaterThan(at);
    expect(text(el._renderReadAt({ view: "fleet" }))).not.toContain("failed");
  });

  it("sans les pièces, la vue d'ensemble reste à jour et la page de pièce dit son retard", async () => {
    const { el, answers } = await openPanel();
    const shown = el._rooms;
    answers.rooms = () => ({ rooms: [] });
    answers.overview = () => overview(1);
    await tick(PERIOD_MS);
    expect(el._overview.totals.offline).toBe(1);
    expect(el._rooms).toBe(shown);
    expect(el._roomsAt).toBeLessThan(el._overviewAt);
    expect(text(el._renderReadAt({ view: "fleet" }))).not.toContain("failed");
    expect(text(el._renderReadAt({ view: "room", roomId: "1" }))).toContain("latest read failed");
  });

  it("sans pièce groupée, une liste vide n'est pas un échec", async () => {
    const { el, answers } = await openPanel();
    el._rooms = [];
    el._overview = null;
    const single = overview();
    single.homes[0].rooms[0].kind = "single_head";
    answers.overview = () => single;
    answers.rooms = () => ({ rooms: [] });
    await tick(PERIOD_MS);
    expect(el._roomsFailed).toBe(false);
  });

  it("la dernière pièce groupée supprimée : la liste vide est acceptée", async () => {
    const { el, answers } = await openPanel();
    expect(el._rooms).toHaveLength(1);
    const single = overview();
    single.homes[0].rooms[0].kind = "single_head";
    answers.overview = () => single;
    answers.rooms = () => ({ rooms: [] });
    await tick(PERIOD_MS);
    expect(el._roomsFailed).toBe(false);
    expect(el._rooms).toEqual([]);
  });

  it("une installation vraiment vidée finit par s'afficher, pas un redémarrage", async () => {
    const { el, answers } = await openPanel();
    const full = el._overview;
    answers.overview = () => overview(0, 0);
    answers.rooms = () => ({ rooms: [] });
    await tick(PERIOD_MS + 150_000);
    expect(el._overview).toBe(full);
    answers.overview = () => {
      throw new Error("Home Assistant redémarre");
    };
    await tick(30_000);
    answers.overview = () => overview(0, 0);
    await tick(150_000);
    expect(el._overview).toBe(full); // l'échec a remis le compte à zéro
    await tick(90_000);
    expect(el._overview.homes[0].rooms).toEqual([]);
    expect(el._rooms).toEqual([]);
    expect(el._overviewFailed || el._roomsFailed).toBe(false);
  });

  it("deux lectures vides séparées par une page masquée ne font pas une installation vide", async () => {
    const { el } = await openPanel();
    const full = el._overview;
    const reading = (at: number) => ({ overview: overview(0, 0), rooms: [], ticket: readTicket(), at });
    const now = Date.now();
    el._show(reading(now));
    el._show(reading(now + 600_000));
    expect(el._overview).toBe(full);
    expect(el._overviewFailed).toBe(true);
  });

  it("une page d'analyse ouverte avant les pièces se complète, puis se fige", async () => {
    const { el, answers } = await openPanel("/room/1");
    el._overview = overview(0, 0);
    el._rooms = [];
    el._frozen = null;
    expect(el._analysisData().overview.homes[0].rooms).toEqual([]);
    answers.rooms = () => {
      throw new Error("perdu");
    };
    await tick(PERIOD_MS);
    expect(el._analysisData().overview.homes[0].rooms).toHaveLength(1);
    expect(el._analysisData().rooms).toEqual([]);
    answers.rooms = () => ({ rooms: rooms() });
    await tick(PERIOD_MS);
    const complete = el._analysisData();
    expect(complete.rooms).toHaveLength(1);
    await tick(PERIOD_MS);
    expect(el._analysisData()).toBe(complete);
  });

  it("revenir sur une page d'analyse reprend l'état du moment", async () => {
    const { el } = await openPanel("/room/1");
    const before = el._analysisData();
    const move = (path: string): void => {
      const old = el._path;
      el._path = path;
      el.willUpdate(new Map([["_path", old]]));
    };
    move("");
    await tick(PERIOD_MS);
    move("/room/1");
    expect(el._analysisData()).not.toBe(before);
    expect(el._analysisData().overview).toBe(el._overview);
  });

  it("s'arrête quand Home Assistant retire le panneau", async () => {
    const { el, count, push } = await openPanel();
    el._live.stop();
    push("sensor.ally");
    await tick(10 * PERIOD_MS);
    expect(count("overview")).toBe(1);
    expect(page.listeners.size).toBe(0);
  });

  it("la carte de la page montre les pièces lues, jamais une lecture plus ancienne", () => {
    const card: Internals = new DanfossAllyRoomCard();
    card.setConfig({ room_id: "1" });
    const older = readTicket();
    const newer = readTicket();
    card.showRooms(rooms(false), newer);
    expect(card._rooms[0].heads[0].online).toBe(false);
    card.showRooms(rooms(true), older);
    card.showRooms([], readTicket());
    expect(card._rooms[0].heads[0].online).toBe(false);
  });

  it("« Actualiser » relit aussi le programme de la carte ; une relecture automatique, jamais", async () => {
    const { el } = await openPanel("/room/1");
    const refreshSchedule = vi.fn(async () => undefined);
    el._roomCard = { showRooms: vi.fn(), refreshSchedule };
    await tick(PERIOD_MS);
    expect(refreshSchedule).not.toHaveBeenCalled();
    await el._refresh();
    expect(refreshSchedule).toHaveBeenCalledTimes(1);
    // Un pont muet ne bloque pas le bouton.
    refreshSchedule.mockReturnValue(new Promise(() => undefined));
    await el._refresh();
    expect(el._refreshing).toBe(false);
  });

  it("des appuis répétés ne font qu'une lecture du programme à la fois", async () => {
    const card: Internals = new DanfossAllyRoomCard();
    card.setConfig({ room_id: "1" });
    let answer = (_: unknown): void => undefined;
    const callWS = vi.fn(() => new Promise((resolve) => (answer = resolve)));
    card.hass = { callWS, language: "en" };
    const first = card.refreshSchedule();
    void card.refreshSchedule();
    expect(callWS).toHaveBeenCalledTimes(1);
    answer({});
    await first;
    void card.refreshSchedule();
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it("le panneau donne chaque lecture à sa carte, sans relire le programme", async () => {
    const { el, answers, count } = await openPanel();
    const showRooms = vi.fn();
    el._roomCard = { showRooms };
    answers.rooms = () => ({ rooms: rooms(false) });
    await tick(PERIOD_MS);
    expect(showRooms.mock.calls[0]![0][0].heads[0].online).toBe(false);
    expect(count("schedule/get")).toBe(0);
  });
});
