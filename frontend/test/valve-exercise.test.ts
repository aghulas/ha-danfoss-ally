/** Affichage d'un exercice de vanne sur la fiche d'une tête et sur la carte pièce. Données synthétiques. */
import { describe, expect, it } from "vitest";

import { DanfossAllyPanel } from "../src/panel";
import { DanfossAllyRoomCard } from "../src/room-card";
import type { HeadState, Room } from "../src/types";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type Internals = any;

function text(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(text).join("");
  }
  if (value !== null && typeof value === "object" && "strings" in value && "values" in value) {
    const tpl = value as { strings: readonly string[]; values: unknown[] };
    return tpl.strings.map((s, i) => s + (i < tpl.values.length ? text(tpl.values[i]) : "")).join("");
  }
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

const hass = { language: "fr" };

function headPage(extra: Partial<HeadState>): string {
  const head = {
    device_id: "h1", name: "Tête 1", room_id: "g1", online: true, mode_displayed: null,
    schedule_active: null, battery: null, valve_opening: null, heat_request: null,
    window_open: null, faults: [], ...extra,
  };
  const el: Internals = new DanfossAllyPanel();
  el.hass = hass;
  return text(el._elementFlags({ kind: "head", id: "h1", name: "Tête 1", head, online: true, room: { id: "g1" } }));
}

function roomCard(extra: Partial<Room>): string {
  const el: Internals = new DanfossAllyRoomCard();
  el.hass = hass;
  return text(el._renderClimate({ id: "g1", name: "Salle 1", mode: null, heads: [], ...extra }));
}

describe("exercice de vanne", () => {
  it("fiche d'une tête : l'exercice prouvé remplace la demande", () => {
    const exercise = headPage({ heat_request: true, valve_exercise: true });
    expect(exercise).toContain("Exercice de vanne");
    expect(exercise).not.toContain("emande de chauffe");
    expect(exercise).not.toContain("flag hot");
    // Vanne ouverte sans demande rapportée : l'exercice est dit quand même.
    expect(headPage({ valve_exercise: true })).toContain("Exercice de vanne");
  });

  it("fiche d'une tête : sans preuve, rien ne change", () => {
    for (const extra of [{}, { valve_exercise: false }]) {
      expect(headPage({ heat_request: true, ...extra })).toContain("flag hot");
      expect(headPage({ heat_request: true, ...extra })).toContain("Demande de chauffe");
      expect(headPage({ heat_request: false, ...extra })).toContain("Pas de demande de chauffe");
      expect(headPage(extra)).not.toContain("emande de chauffe");
    }
  });

  it("carte pièce : une vraie demande l'emporte toujours", () => {
    expect(roomCard({ heating: false, valve_exercise: true })).toContain("Exercice de vanne");
    expect(roomCard({ heating: true, valve_exercise: true })).not.toContain("Exercice de vanne");
    expect(roomCard({ heating: false })).not.toContain("Exercice de vanne");
  });
});
