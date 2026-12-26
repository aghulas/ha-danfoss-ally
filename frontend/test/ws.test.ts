import { describe, expect, it } from "vitest";

import type { FleetOverview, HassLike, Room } from "../src/types";
import { fetchHeatingAnalysis, fetchInfo, fetchOverview, fetchRooms, pickRoom } from "../src/ws";

const ROOMS: Room[] = [
  {
    id: "13000000",
    name: "Salle 1",
    home: "Maison",
    product_id: "synthetic00",
    comfort: 21,
    setback: 14,
    heads: [],
  },
];

function hassWith(
  handler: (msg: Record<string, unknown>) => Promise<unknown>,
): HassLike {
  return { callWS: handler as HassLike["callWS"] };
}

describe("fetchInfo", () => {
  it("renvoie l'info quand la commande existe", async () => {
    const hass = hassWith(async () => ({
      version: "0.1.0",
      local_enabled: false,
      is_admin: true,
    }));
    expect(await fetchInfo(hass)).toEqual({
      version: "0.1.0",
      local_enabled: false,
      is_admin: true,
    });
  });

  it("se dégrade en null quand la commande manque (lot 2 non déployé)", async () => {
    const hass = hassWith(async () => {
      throw new Error("unknown_command");
    });
    expect(await fetchInfo(hass)).toBeNull();
  });
});

describe("fetchRooms", () => {
  it("renvoie la liste des pièces", async () => {
    const hass = hassWith(async () => ({ rooms: ROOMS }));
    expect(await fetchRooms(hass)).toEqual(ROOMS);
  });

  it("se dégrade en liste vide si la commande échoue", async () => {
    const hass = hassWith(async () => {
      throw new Error("unknown_command");
    });
    expect(await fetchRooms(hass)).toEqual([]);
  });

  it("se dégrade en liste vide si la réponse n'a pas de `rooms`", async () => {
    const hass = hassWith(async () => ({}));
    expect(await fetchRooms(hass)).toEqual([]);
  });
});

describe("ordre des têtes", () => {
  it("range les têtes par nom, les nombres dans l'ordre", async () => {
    const heads = ["Salle #2", "Salle #10", "Salle #1", "Salle #3"].map((name) => ({ name }));
    const hass = hassWith(async () => ({ rooms: [{ id: "r", heads }] }));
    const [room] = await fetchRooms(hass);
    expect(room!.heads.map((h) => h.name)).toEqual(["Salle #1", "Salle #2", "Salle #3", "Salle #10"]);
    expect(heads[0]!.name).toBe("Salle #2"); // la réponse reçue n'est pas modifiée
  });
});

describe("fetchOverview", () => {
  const OVERVIEW: FleetOverview = {
    homes: [
      { gid: "h1", name: "Home", holiday_active: false, gateways: [], rooms: [], relays: [] },
    ],
    totals: {
      homes: 1,
      gateways: 0,
      rooms: 0,
      heads: 0,
      offline: 0,
      low_battery: 0,
      heating: 0,
      faults: 0,
      relays_on: 0,
    },
  };

  it("renvoie la vue d'ensemble quand la commande existe", async () => {
    const hass = hassWith(async () => OVERVIEW);
    expect(await fetchOverview(hass)).toEqual(OVERVIEW);
  });

  it("se dégrade en null quand la commande manque (backend 0.5.x)", async () => {
    const hass = hassWith(async () => {
      throw new Error("unknown_command");
    });
    expect(await fetchOverview(hass)).toBeNull();
  });
});

describe("pickRoom", () => {
  it("retrouve une pièce par son group_id", () => {
    expect(pickRoom(ROOMS, "13000000")?.name).toBe("Salle 1");
  });

  it("renvoie undefined pour un id inconnu ou vide", () => {
    expect(pickRoom(ROOMS, "99999999")).toBeUndefined();
    expect(pickRoom(ROOMS, "")).toBeUndefined();
    expect(pickRoom(ROOMS, undefined)).toBeUndefined();
  });
});

describe("fetchHeatingAnalysis", () => {
  const ask = async (code: string) => {
    const sent: Record<string, unknown>[] = [];
    const hass = hassWith(async (msg: Record<string, unknown>) => {
      sent.push(msg);
      if ("volumes" in msg) {
        throw { code, message: "" };
      }
      return { heads: [] };
    });
    const result = await fetchHeatingAnalysis(hass, { circuit: "c1" } as never).catch((e) => e.code);
    return { sent, result };
  };

  it("redemande sans les volumes à une intégration qui ne les connaît pas", async () => {
    const { sent, result } = await ask("invalid_format");
    expect(sent.map((m) => m.volumes)).toEqual([true, undefined]);
    expect(result).toEqual({ heads: [] });
  });

  it("ne redemande rien après un autre refus", async () => {
    const { sent, result } = await ask("recorder_unavailable");
    expect([sent.length, result]).toEqual([1, "recorder_unavailable"]);
  });
});
