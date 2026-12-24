import { describe, expect, it } from "vitest";

import { homeHolidayLabel } from "../src/panel-fleet";
import type { FleetHome, FleetRoom } from "../src/types";

const hass = { language: "fr" } as never;

function home(extra: Partial<FleetHome>): FleetHome {
  return {
    gid: "h1",
    name: "Batiment 1",
    holiday_active: true,
    gateways: [],
    relays: [],
    rooms: [{}, {}, {}] as FleetRoom[],
    ...extra,
  };
}

describe("homeHolidayLabel", () => {
  it("ne compte pas quand toute la maison est en vacances", () => {
    expect(homeHolidayLabel(hass, home({ holiday_rooms: 3 }))).toBe("Vacances");
    expect(homeHolidayLabel(hass, home({ holiday_rooms: null }))).toBe("Vacances");
    // Backend plus ancien : champs absents.
    expect(homeHolidayLabel(hass, home({}))).toBe("Vacances");
  });

  it("compte les pièces quand une partie seulement l'est", () => {
    expect(homeHolidayLabel(hass, home({ holiday_rooms: 1 }))).toBe("Vacances 1/3");
  });

  it("donne la fin si elle est lisible", () => {
    const label = homeHolidayLabel(hass, home({ holiday_rooms: 3, holiday_end: "2027-01-03T12:00:00Z" }));
    expect(label).toMatch(/^Vacances jusqu'au 3 janv\..*\d{2}:\d{2}$/);
    expect(homeHolidayLabel(hass, home({ holiday_end: "?" }))).toBe("Vacances");
  });
});
