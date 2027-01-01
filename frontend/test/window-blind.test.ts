/** Têtes qui ne détectent pas une fenêtre ouverte. Données synthétiques. */
import { describe, expect, it } from "vitest";

import { withHeadReadings } from "../src/element";
import { DanfossAllyPanel } from "../src/panel";
import { DanfossAllyRoomCard } from "../src/room-card";
import type { HeadState } from "../src/types";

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

const head = (extra: Partial<HeadState>) => ({
  device_id: "h1", name: "Tête 1", room_id: "g1", online: true, mode_displayed: null,
  schedule_active: null, battery: null, valve_opening: null, heat_request: null,
  window_open: false, faults: [], ...extra,
});

function page(extra: Partial<HeadState>): string {
  const el: Internals = new DanfossAllyPanel();
  el.hass = { language: "fr" };
  return text(
    el._elementFlags({ kind: "head", id: "h1", name: "Tête 1", head: head(extra), online: true, room: { id: "g1" } }),
  );
}

function card(extra: Partial<HeadState>): string {
  const el: Internals = new DanfossAllyRoomCard();
  el.hass = { language: "fr" };
  return text(el._renderHead(head(extra)));
}

const BLIND = "Fenêtre ouverte non détectée";

describe("tête qui ne détecte pas une fenêtre ouverte", () => {
  it("le dit, et ne prétend plus la fenêtre fermée", () => {
    expect(page({ radiator_covered: true })).toContain(BLIND);
    expect(page({ radiator_covered: true })).not.toContain("Fenêtre fermée");
    expect(card({ radiator_covered: true })).toContain(BLIND);
  });

  it("détection coupée : même marque", () => {
    for (const shown of [page, card]) {
      expect(shown({ window_detection: false, window_open: null })).toContain(BLIND);
      expect(shown({ window_detection: false, window_open: null })).not.toContain("Fenêtre fermée");
      expect(shown({ window_detection: false, window_open: true })).not.toContain(BLIND);
      expect(shown({ window_detection: null, window_open: null })).not.toContain(BLIND);
    }
  });

  it("une fenêtre annoncée ouverte reste affichée, seule", () => {
    for (const shown of [page, card]) {
      const out = shown({ radiator_covered: true, window_open: true });
      expect(out).toContain("Fenêtre ouverte");
      expect(out).not.toContain(BLIND);
    }
  });

  it("la liste des entités ne dit pas « fermée » non plus", () => {
    const rows = (extra: Partial<HeadState>, own: string, z2m: string) => {
      const attributes = { device_class: "window" };
      const hass: Internals = {
        language: "fr",
        states: {
          "binary_sensor.w": { entity_id: "binary_sensor.w", state: own, attributes },
          "sensor.w": { entity_id: "sensor.w", state: z2m, attributes: {} },
        },
      };
      const row = { entity_id: "binary_sensor.w", name: "Fenêtre", state: own, unit: null, available: own !== "unknown" };
      const h: Internals = head({ ...extra, reading_entities: { window: "sensor.w" } });
      const out = withHeadReadings(hass, { controls: [row], config: [], diagnostic: [] }, h);
      return Object.fromEntries(out.controls.map((r) => [r.entity_id, r.available ? r.text : "indisponible"]));
    };
    const covered = { radiator_covered: true };
    const switchedOff = { window_detection: false, window_open: null };
    expect(rows(covered, "unknown", "closed")).toEqual({ "binary_sensor.w": BLIND, "sensor.w": BLIND });
    expect(rows(switchedOff, "unknown", "open")).toEqual({ "binary_sensor.w": BLIND, "sensor.w": BLIND });
    expect(rows({ ...switchedOff, window_open: true }, "on", "external_open")).toEqual({
      "binary_sensor.w": undefined, "sensor.w": "Ouverte",
    });
    expect(rows({}, "unknown", "closed")).toEqual({ "binary_sensor.w": "indisponible", "sensor.w": "Fermée" });
    expect(rows(covered, "off", "closed")).toEqual({ "binary_sensor.w": BLIND, "sensor.w": BLIND });
    expect(rows(covered, "on", "open")).toEqual({ "binary_sensor.w": undefined, "sensor.w": "Ouverte" });
    expect(rows({ radiator_covered: false }, "off", "closed")).toEqual({ "binary_sensor.w": undefined, "sensor.w": "Fermée" });
  });

  it("non couverte, inconnue ou backend ancien : rien ne change", () => {
    for (const extra of [{ radiator_covered: false }, { radiator_covered: null }, {}]) {
      expect(page(extra)).not.toContain(BLIND);
      expect(page(extra)).toContain("Fenêtre fermée");
      expect(card(extra)).not.toContain(BLIND);
    }
  });
});
