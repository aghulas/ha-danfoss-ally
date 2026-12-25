import { describe, expect, it } from "vitest";

import {
  climateLine,
  headNameHint,
  isHealthy,
  isSingleHead,
  offlineCount,
  offlineSensors,
  roomDemand,
  singleHeadText,
  troubles,
} from "../src/fleet";
import { troubleText } from "../src/panel-fleet";
import type { FleetHome, FleetOffline, FleetOverview, FleetRoom, FleetSensor } from "../src/types";

function room(partial: Partial<FleetRoom>): FleetRoom {
  return {
    id: "r",
    name: "Salle 1",
    head_count: 2,
    offline: 0,
    low_battery: 0,
    heating: false,
    window_open: false,
    inconsistent: 0,
    faults: 0,
    ...partial,
  };
}

const single = (partial: Partial<FleetRoom> = {}): FleetRoom =>
  room({
    id: "dev-1",
    kind: "single_head",
    head_count: 1,
    name: "A-1 Bureau",
    name_source: "room",
    room_id: "401",
    head_id: "dev-1",
    head_name: "A-1 Bureau",
    ...partial,
  });

describe("tuiles de pièce", () => {
  it("distingue une pièce d'une tête d'une pièce groupée (et d'un ancien backend)", () => {
    expect(isSingleHead(single())).toBe(true);
    expect(isSingleHead(room({ kind: "group" }))).toBe(false);
    expect(isSingleHead(room({}))).toBe(false);
  });

  it("un exercice de vanne ne cache jamais une vraie demande", () => {
    expect(roomDemand(room({ valve_exercise: true }))).toBe("valve_exercise");
    expect(roomDemand(room({ heating: true, valve_exercise: true }))).toBe("room_calling");
    expect(roomDemand(room({ heating: true }))).toBe("room_calling"); // backend ancien
    expect(roomDemand(room({}))).toBeNull();
  });

  it("santé : une tête seule en défaut ou batterie faible n'est pas OK", () => {
    expect(isHealthy(single())).toBe(true);
    expect(isHealthy(single({ faults: 1 }))).toBe(false);
    expect(isHealthy(single({ low_battery: 1 }))).toBe(false);
    expect(isHealthy(single({ offline: 1 }))).toBe(false);
    expect(isHealthy(room({ window_open: true }))).toBe(false);
  });

  it("montre le nom de la tête seulement s'il diffère de celui de la pièce", () => {
    expect(headNameHint(single())).toBeNull();
    expect(headNameHint(single({ head_name: "a-1  bureau" }))).toBeNull();
    expect(headNameHint(single({ head_name: "Tête fenêtre" }))).toBe("Tête fenêtre");
    expect(headNameHint(room({ head_name: "x" }))).toBeNull();
    expect(headNameHint(single({ name_source: "head", head_name: "Autre" }))).toBeNull();
  });

  it("ne signale que les vrais écarts de nom entre la tête et la pièce de l'app", () => {
    const text = (partial: Partial<FleetRoom>) =>
      singleHeadText({ language: "fr" } as never, single({ name_source: "head", room_id: null, ...partial }));
    const plain = "Tête seule, sans groupe";
    expect(singleHeadText({ language: "fr" } as never, single())).toBe(plain);
    // Même nom, ou simple différence d'écriture (tiret, espace, casse, accent).
    expect(text({ name: "B0 Dépôt", app_room_name: "B0 Dépôt" })).toBe(plain);
    expect(text({ name: "B0 Dépôt", app_room_name: "b-0  depot" })).toBe(plain);
    // Nom de l'app inconnu : rien n'est affirmé.
    expect(text({ app_room_name: null })).toBe(plain);
    // Vrai écart : un autre étage.
    expect(text({ name: "B-0 Local", app_room_name: "B-2 Local" })).toBe(
      "Autre nom dans l'app : B-2 Local",
    );
    // Cloud direct : la pièce a été cherchée par son nom, sans succès.
    expect(text({})).toBe("Pièce de l'app non retrouvée : nom de la tête");
  });

  it("ligne de climat : mesure → consigne, dégradée proprement", () => {
    expect(climateLine(undefined, room({ temperature: 19.5, setpoint: 20 }))).toBe("19.5 °C → 20 °C");
    expect(climateLine(undefined, room({ temperature: null, setpoint: 17 }))).toBe("– → 17 °C");
    expect(climateLine(undefined, room({ temperature: 21.25 }))).toBe("21.3 °C");
    expect(climateLine(undefined, room({}))).toBeNull();
    expect(climateLine({ language: "fr" } as never, room({ temperature: 13.1, setpoint: 5.5 }))).toBe(
      "13,1 °C → 5,5 °C",
    );
  });
});

describe("pannes en tête du bâtiment", () => {
  const sensor = (partial: Partial<FleetSensor>): FleetSensor => ({
    device_id: "s1",
    name: "Sonde",
    online: true,
    room_id: null,
    temperature: null,
    humidity: null,
    battery: null,
    ...partial,
  });
  const home = (partial: Partial<FleetHome>): FleetHome => ({
    gid: "h1",
    name: "Bâtiment 1",
    holiday_active: false,
    gateways: [],
    rooms: [],
    relays: [],
    ...partial,
  });
  const overview = (homes: FleetHome[], offline?: FleetOffline[]): FleetOverview => ({
    homes,
    totals: { homes: 1, gateways: 0, rooms: 1, heads: 1, offline: 2, low_battery: 0, heating: 0, faults: 0, relays_on: 0 },
    ...(offline ? { offline } : {}),
  });
  const device = (partial: Partial<FleetOffline>): FleetOffline => ({
    kind: "relay",
    device_id: "r1",
    name: "Relais",
    home: "Bâtiment 1",
    room: null,
    since: null,
    since_exact: false,
    ...partial,
  });
  const fr = { language: "fr" } as never;

  it("ne signale rien quand tout est en ligne, même avec une batterie faible", () => {
    const o = overview([home({ rooms: [room({ low_battery: 1 })] })], []);
    expect(troubles(o)).toEqual([]);
    expect(offlineCount(o)).toBe(0);
  });

  it("garde le compte des têtes avec un backend plus ancien", () => {
    expect(offlineCount(overview([]))).toBe(2);
    expect(troubles(overview([]))).toEqual([]);
  });

  it("mène à l'appareil, puis aux pièces en défaut", () => {
    const o = overview(
      [home({ rooms: [room({ faults: 1 })] })],
      [device({}), device({ kind: "sensor", device_id: "s1" })],
    );
    expect(offlineCount(o)).toBe(2);
    expect(troubles(o).map((x) => [x.kind, x.path])).toEqual([
      ["offline", "/device/r1"],
      ["offline", "/device/s1"],
      ["faults", "/room/r"],
    ]);
    expect(troubleText(fr, troubles(o)[2]!, true)).toBe("têtes en défaut : 1 · Bâtiment 1");
  });

  it("dit l'heure d'absence, ou seulement un minimum, ou rien", () => {
    const text = (d: Partial<FleetOffline>, several = false) =>
      troubleText(fr, troubles(overview([], [device(d)]))[0]!, several);
    const since = "2026-12-24T11:33:00Z";
    expect(text({ kind: "head", since, since_exact: true })).toMatch(/^tête hors ligne depuis le 24 déc\..*\d{2}:33$/);
    expect(text({ kind: "head", since })).toContain("depuis au moins le 24 déc.");
    expect(text({ kind: "sensor", room: "Salle 1" }, true)).toBe("sonde de pièce hors ligne · Salle 1 · Bâtiment 1");
    // Effet possible, jamais affirmé.
    expect(text({})).toBe(
      "relais de chaudière hors ligne. La demande de chauffe peut ne pas atteindre la chaudière.",
    );
  });

  it("rattache la sonde hors ligne à sa pièce, et accepte un backend sans capteurs", () => {
    const h = home({ rooms: [room({})], sensors: [sensor({ online: false, room_id: "r" })] });
    expect(offlineSensors(h, h.rooms[0]!)).toBe(1);
    expect(offlineSensors(home({ rooms: [room({})] }), room({}))).toBe(0);
  });
});
