/** Tableaux de chiffres : ce qu'une ligne ou un titre doit dire pour ne pas tromper. */
import { describe, expect, it } from "vitest";

import { DanfossAllyBalancing } from "../src/heating-balancing";
import type { HeatingRoom } from "../src/heating-reading";
import { EXERCISE } from "../src/history-series";
import { DanfossAllyRoomHistory } from "../src/room-history";
import type { FleetOverview, HassLike } from "../src/types";

// Accès aux méthodes privées des éléments, sans DOM.
type Internals = any;

function text(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(text).join("");
  }
  if (value && typeof value === "object" && "strings" in value) {
    const { strings, values } = value as { strings: string[]; values: unknown[] };
    return strings.map((s, i) => s + (i < values.length ? text(values[i]) : "")).join("");
  }
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

const hass = { language: "en" } as HassLike;
const H = 3_600_000;

describe("tableau de l'historique", () => {
  const table = (value: number): string => {
    const el = new DanfossAllyRoomHistory() as Internals;
    el.hass = hass;
    const spans = [
      { start: 0, end: 6 * H, value: 1 },
      { start: 6 * H, end: 8 * H, value },
      { start: 8 * H, end: 10 * H, value: 0 },
    ];
    const marks = [{ series: { name: "Salle #1", spans, status: "ok" } }];
    const window = { start: 0, end: 10 * H, now: 10 * H };
    return text(el._renderTable({ window }, [{ title: "Demand", marks, digits: 0, binary: true }]));
  };

  it("dit le temps d'exercice, qui passerait sinon pour un arrêt", () => {
    expect(table(EXERCISE)).toMatch(/60\s?% \(Valve exercise 20\s?%\)/);
    expect(table(1)).toMatch(/80\s?%/);
    expect(table(1)).not.toContain("Valve exercise");
  });
});

describe("titres des pièces de l'équilibrage", () => {
  const room = (id: string, name: string): HeatingRoom =>
    ({ id, name, short: false, missing: null, heads: [{ target: { type: "room", id } }] }) as never;

  it("ajoute la maison quand deux pièces portent le même nom", () => {
    const el = new DanfossAllyBalancing() as Internals;
    el.hass = hass;
    el.overview = {
      homes: [
        { name: "Maison A", rooms: [{ id: "r1" }, { id: "r3" }] },
        { name: "Maison B", rooms: [{ id: "r2" }] },
      ],
    } as unknown as FleetOverview;
    const rooms = [room("r1", "Bureau"), room("r2", "Bureau"), room("r3", "Atelier")];
    const titles = rooms.map((r) => text(el._renderRoom(r, 7, rooms)));
    expect(titles[0]).toContain("Bureau (Maison A)");
    expect(titles[1]).toContain("Bureau (Maison B)");
    expect(titles[2]).toContain("Atelier");
    expect(titles[2]).not.toContain("(Maison");
  });
});
