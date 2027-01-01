import { describe, expect, it } from "vitest";

import {
  allyRoomsInArea,
  areaClimateLine,
  areaSummary,
  areasWithClimates,
  canAdjustClimate,
  climateView,
  climatesInArea,
  entityArea,
  headExtras,
  roomHeadDevices,
  roomSensors,
  steppedClimateTarget,
} from "../src/area";
import type { Room } from "../src/types";
import { addEntity, building, emptyRegistries, hassWith, z2mClimate } from "./area-fixture";

const room = (id: string, climate: string | null): Room => ({
  id,
  name: `Salle ${id}`,
  product_id: "synthetic00",
  heads: [],
  comfort: 21,
  setback: 16,
  climate_entity_id: climate,
});

describe("zones et climates", () => {
  it("prend la zone de l'entité, sinon celle de son appareil", () => {
    const reg = building();
    reg.entities["climate.bureau_tete"].area_id = "salon";
    const hass = hassWith(reg);
    expect(entityArea(hass, "climate.bureau_tete")).toBe("salon");
    expect(entityArea(hass, "climate.salon_fenetre")).toBe("salon");
    expect(entityArea(hass, "climate.absent")).toBeNull();
  });

  it("liste les climates d'une zone, toutes intégrations, sans les masqués", () => {
    const reg = building();
    z2mClimate(reg, "climate.bureau_cachee", "dev-z3");
    reg.entities["climate.bureau_cachee"].hidden = true;
    const hass = hassWith(reg);
    expect(climatesInArea(hass, "bureau")).toEqual(["climate.bureau", "climate.bureau_tete"]);
    expect(climatesInArea(hass, "cave")).toEqual([]);
  });

  it("liste les zones à climates ; `foreignOnly` écarte ceux de l'intégration", () => {
    const hass = hassWith(building());
    expect(areasWithClimates(hass).map((a) => [a.area_id, a.entity_ids.length])).toEqual([
      ["bureau", 2],
      ["salon", 2],
    ]);
    expect(areasWithClimates(hass, true).find((a) => a.area_id === "bureau")?.entity_ids).toEqual([
      "climate.bureau_tete",
    ]);
  });

  it("omet les têtes déjà placées dans une pièce Ally", () => {
    const hass = hassWith(building());
    const placed: Room = {
      ...room("13000000", "climate.bureau"),
      heads: [
        { reading_entities: { battery: "sensor.salon_fenetre_battery" } },
        { reading_entities: { battery: "sensor.inconnu" } },
        {},
      ] as Room["heads"],
    };
    const shown = roomHeadDevices(hass, [placed]);
    expect([...shown]).toEqual(["dev-z1"]);
    // L'autre tête de la zone, dans aucune pièce, reste visible.
    expect(areasWithClimates(hass, true, shown).map((a) => [a.area_id, a.entity_ids])).toEqual([
      ["bureau", ["climate.bureau_tete"]],
      ["salon", ["climate.salon_porte"]],
    ]);
  });

  it("une zone supprimée du registre n'est pas listée", () => {
    const reg = building();
    delete reg.areas.salon;
    expect(areasWithClimates(hassWith(reg)).map((a) => a.area_id)).toEqual(["bureau"]);
  });

  it("retrouve la pièce Ally d'une zone par son thermostat de pièce", () => {
    const hass = hassWith(building());
    const rooms = [room("13000000", "climate.bureau"), room("13000001", null)];
    expect(allyRoomsInArea(hass, rooms, "bureau").map((r) => r.id)).toEqual(["13000000"]);
    expect(allyRoomsInArea(hass, rooms, "salon")).toEqual([]);
  });
});

describe("entités d'une tête, appariées par appareil", () => {
  it("lit batterie, vanne, fenêtre, demande de chauffe et lien (noms Zigbee2MQTT)", () => {
    const x = headExtras(hassWith(building()), "climate.salon_fenetre");
    expect(x).toEqual({
      battery: 8,
      low_battery: true,
      valve_opening: 42,
      window_open: true,
      heat_required: true,
      linkquality: 120,
      external_temperature: null,
    });
  });

  it("ne prend rien d'un autre appareil, et rien d'indisponible", () => {
    const reg = building();
    reg.states["sensor.salon_fenetre_battery"].state = "unavailable";
    const hass = hassWith(reg);
    expect(headExtras(hass, "climate.salon_fenetre").battery).toBeNull();
    expect(headExtras(hass, "climate.bureau_tete")).toEqual({
      battery: null,
      low_battery: false,
      valve_opening: null,
      window_open: null,
      heat_required: null,
      linkquality: null,
      external_temperature: null,
    });
  });

  it("préfère le device_class à la clé, et reconnaît les noms de cette intégration", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev");
    addEntity(reg, "sensor.t_battery", "90", {}, { device_id: "dev" });
    addEntity(reg, "sensor.t_pile", "55", { device_class: "battery" }, { device_id: "dev" });
    addEntity(reg, "sensor.t_ouverture", "30", {}, {
      device_id: "dev",
      translation_key: "valve_opening",
    });
    addEntity(reg, "binary_sensor.t_fenetre", "off", { device_class: "window" }, { device_id: "dev" });
    const x = headExtras(hassWith(reg), "climate.t");
    expect(x.battery).toBe(55);
    expect(x.valve_opening).toBe(30);
    expect(x.window_open).toBe(false);
  });

  it("une fenêtre externe (interrupteur Zigbee2MQTT) ouverte compte comme ouverte", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev");
    addEntity(reg, "sensor.t_window_open_internal", "closed", {}, { device_id: "dev" });
    addEntity(reg, "switch.t_window_open_external", "on", {}, { device_id: "dev" });
    expect(headExtras(hassWith(reg), "climate.t").window_open).toBe(true);

    // Détection coupée : « open » est un reste, sauf ouverture commandée de l'extérieur.
    reg.states["switch.t_window_open_external"].state = "off";
    const internal = reg.states["sensor.t_window_open_internal"];
    internal.state = "open";
    expect(headExtras(hassWith(reg), "climate.t").window_open).toBe(true);
    addEntity(reg, "switch.t_window_open_feature", "off", {}, { device_id: "dev" });
    expect(headExtras(hassWith(reg), "climate.t").window_open).toBe(false);
    internal.state = "external_open";
    expect(headExtras(hassWith(reg), "climate.t").window_open).toBe(true);
  });

  it("batterie faible signalée par un binary_sensor battery", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev");
    addEntity(reg, "binary_sensor.t_battery_low", "on", { device_class: "battery" }, { device_id: "dev" });
    const x = headExtras(hassWith(reg), "climate.t");
    expect(x.low_battery).toBe(true);
    expect(x.battery).toBeNull();
  });

  it("mesure de repli : capteur de température de l'appareil (hors diagnostic)", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev", { current_temperature: undefined });
    addEntity(reg, "sensor.t_local_temperature", "18.5", {}, { device_id: "dev" });
    expect(climateView(hassWith(reg), "climate.t")?.current).toBe(18.5);
  });

  it("reconnaît les entités natives de ZHA (clés de traduction, °C, états en majuscule)", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.salle_tete", "dev");
    const zha = (key: string) => ({ device_id: "dev", platform: "zha", translation_key: key });
    addEntity(reg, "sensor.salle_tete_pi_heating_demand", "35", {}, zha("pi_heating_demand"));
    addEntity(reg, "binary_sensor.salle_tete_heat_required", "on", {}, zha("heat_required"));
    addEntity(reg, "sensor.salle_tete_open_window_detected", "External", {}, zha("open_window_detected"));
    addEntity(
      reg,
      "number.salle_tete_external_temperature_sensor",
      "21.43",
      { unit_of_measurement: "°C" },
      zha("external_temperature_sensor"),
    );
    expect(headExtras(hassWith(reg), "climate.salle_tete")).toMatchObject({
      valve_opening: 35,
      heat_required: true,
      window_open: true,
      external_temperature: 21.4,
    });

    reg.states["sensor.salle_tete_open_window_detected"].state = "Closed";
    reg.states["number.salle_tete_external_temperature_sensor"].state = "-80.0";
    const closed = headExtras(hassWith(reg), "climate.salle_tete");
    expect(closed.window_open).toBe(false);
    expect(closed.external_temperature).toBeNull();

    reg.states["sensor.salle_tete_open_window_detected"].state = "Open";
    expect(headExtras(hassWith(reg), "climate.salle_tete").window_open).toBe(true);
  });

  it("ZHA : l'interrupteur « External window sensor » signale la fenêtre", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.salle_tete", "dev");
    addEntity(reg, "switch.salle_tete_external_window_sensor", "on", {}, {
      device_id: "dev",
      platform: "zha",
      translation_key: "external_window_sensor",
    });
    expect(headExtras(hassWith(reg), "climate.salle_tete").window_open).toBe(true);
  });
});

describe("écriture d'un climate hors Ally", () => {
  it("réglable : hors Ally, disponible, consigne unique, pas éteint", () => {
    const hass = hassWith(building());
    expect(canAdjustClimate(climateView(hass, "climate.salon_fenetre")!)).toBe(true);
    // A Danfoss Ally head seen through another integration is never adjustable.
    const dup = building();
    dup.entities["climate.salon_fenetre"].platform = "danfoss_ally";
    expect(climateView(hassWith(dup), "climate.salon_fenetre")!.duplicate).toBe(true);
    expect(canAdjustClimate(climateView(hassWith(dup), "climate.salon_fenetre")!)).toBe(false);
    expect(canAdjustClimate(climateView(hass, "climate.salon_porte")!)).toBe(false);
    expect(canAdjustClimate(climateView(hass, "climate.bureau")!)).toBe(false);
    const reg = building();
    reg.states["climate.bureau_tete"].state = "off";
    expect(canAdjustClimate(climateView(hassWith(reg), "climate.bureau_tete")!)).toBe(false);
    const reg2 = building();
    reg2.states["climate.bureau_tete"].attributes.supported_features = 0;
    expect(canAdjustClimate(climateView(hassWith(reg2), "climate.bureau_tete")!)).toBe(false);
  });

  it("au pas du climate, dans ses bornes, null en butée", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev", { temperature: 29.8, max_temp: 30, target_temp_step: 0.1 });
    const view = climateView(hassWith(reg), "climate.t")!;
    expect(steppedClimateTarget(view, 1)).toBe(29.9);
    expect(steppedClimateTarget(view, -1)).toBe(29.7);
    expect(steppedClimateTarget({ ...view, target: 30 }, 1)).toBeNull();
    expect(steppedClimateTarget({ ...view, target: 5, min: 5 }, -1)).toBeNull();
    expect(steppedClimateTarget({ ...view, ally: true }, 1)).toBeNull();
  });
});

describe("résumé d'une zone (panneau)", () => {
  it("moyenne des mesures, plage des consignes, comptes", () => {
    const hass = hassWith(building());
    const sum = areaSummary(hass, ["climate.salon_fenetre", "climate.salon_porte"]);
    expect(sum).toEqual({
      count: 2,
      temperature: 19.5,
      setpoint_min: 20,
      setpoint_max: 20,
      heating: 1,
      offline: 1,
      low_battery: 1,
      window_open: 1,
    });
    const preheating = hassWith(building());
    for (const st of Object.values(preheating.states ?? {})) {
      if (st.attributes.hvac_action === "heating") {
        st.attributes.hvac_action = "preheating";
      }
    }
    expect(areaSummary(preheating, ["climate.salon_fenetre", "climate.salon_porte"]).heating).toBe(1);
    expect(areaClimateLine(undefined, sum)).toBe("19.5 °C → 20 °C");
    expect(areaClimateLine({ language: "fr" } as never, sum)).toBe("19,5 °C → 20 °C");
    expect(
      areaClimateLine(undefined, { ...sum, temperature: null, setpoint_min: 19, setpoint_max: 21.5 }),
    ).toBe("– → 19–21.5 °C");
    expect(areaClimateLine(undefined, { ...sum, temperature: null, setpoint_min: null })).toBeNull();
  });
});

/**
 * Zone `nef` : deux têtes Zigbee2MQTT qui régulent sur un capteur de pièce externe
 * (`dev-h1` à 1736, `dev-h2` sans capteur à −8000) et un capteur de pièce `dev-s1`
 * (température, humidité, batterie). Données inventées.
 */
function nave() {
  const reg = emptyRegistries();
  reg.areas = { nef: { area_id: "nef", name: "Nef" } };
  reg.devices = {
    "dev-h1": { id: "dev-h1", area_id: "nef" },
    "dev-h2": { id: "dev-h2", area_id: "nef" },
    "dev-s1": { id: "dev-s1", area_id: "nef" },
  };
  z2mClimate(reg, "climate.nef_a", "dev-h1", { current_temperature: 22.4, temperature: 19 });
  addEntity(reg, "number.nef_a_external_measured_room_sensor", "1736", {}, {
    platform: "mqtt",
    device_id: "dev-h1",
  });
  addEntity(reg, "sensor.nef_a_local_temperature", "22.4", { device_class: "temperature" }, {
    platform: "mqtt",
    device_id: "dev-h1",
  });
  z2mClimate(reg, "climate.nef_b", "dev-h2");
  addEntity(reg, "number.nef_b_external_measured_room_sensor", "-8000", {}, {
    platform: "mqtt",
    device_id: "dev-h2",
  });
  addEntity(reg, "sensor.nef_temperature", "17.48", { device_class: "temperature" }, {
    platform: "mqtt",
    device_id: "dev-s1",
  });
  addEntity(reg, "sensor.nef_humidity", "61.6", { device_class: "humidity" }, {
    platform: "mqtt",
    device_id: "dev-s1",
  });
  addEntity(reg, "sensor.nef_battery", "90", { device_class: "battery" }, {
    platform: "mqtt",
    device_id: "dev-s1",
  });
  return reg;
}

describe("capteur de pièce externe", () => {
  it("lit external_measured_room_sensor en centièmes de °C, au dixième", () => {
    const hass = hassWith(nave());
    expect(headExtras(hass, "climate.nef_a").external_temperature).toBe(17.4);
    const view = climateView(hass, "climate.nef_a")!;
    expect(view.current).toBe(22.4);
  });

  it("−8000, hors plage, indisponible ou absent = aucun capteur externe", () => {
    const reg = nave();
    const hass = hassWith(reg);
    expect(headExtras(hass, "climate.nef_b").external_temperature).toBeNull();
    reg.states["number.nef_a_external_measured_room_sensor"].state = "unavailable";
    expect(headExtras(hassWith(reg), "climate.nef_a").external_temperature).toBeNull();
    reg.states["number.nef_a_external_measured_room_sensor"].state = "9000";
    expect(headExtras(hassWith(reg), "climate.nef_a").external_temperature).toBeNull();
    expect(headExtras(hassWith(building()), "climate.salon_fenetre").external_temperature).toBeNull();
  });

  it("à défaut d'entité, lit l'attribut du climate", () => {
    const reg = emptyRegistries();
    z2mClimate(reg, "climate.t", "dev", { external_measured_room_sensor: 1850 });
    expect(headExtras(hassWith(reg), "climate.t").external_temperature).toBe(18.5);
  });
});

describe("capteurs de pièce d'une zone", () => {
  it("un capteur : sa température et son humidité, sans les mesures des têtes", () => {
    expect(roomSensors(hassWith(nave()), "nef")).toEqual({
      temperature: 17.5,
      temperature_count: 1,
      temperature_min: 17.5,
      temperature_max: 17.5,
      humidity: 62,
      humidity_count: 1,
    });
  });

  it("plusieurs capteurs : moyenne, nombre et plage", () => {
    const reg = nave();
    addEntity(reg, "sensor.nef_fond_temperature", "18.5", { device_class: "temperature" }, {
      area_id: "nef",
    });
    const s = roomSensors(hassWith(reg), "nef");
    expect(s.temperature).toBe(18);
    expect(s.temperature_count).toBe(2);
    expect([s.temperature_min, s.temperature_max]).toEqual([17.5, 18.5]);
  });

  it("écarte diagnostic, masqué, non numérique, autre zone et cette intégration", () => {
    const reg = nave();
    reg.entities["sensor.nef_temperature"].hidden = true;
    reg.states["sensor.nef_humidity"].state = "unavailable";
    addEntity(reg, "sensor.nef_interne", "30", { device_class: "temperature" }, {
      area_id: "nef",
      entity_category: "diagnostic",
    });
    addEntity(reg, "sensor.nef_ally", "21", { device_class: "temperature" }, {
      area_id: "nef",
      platform: "danfoss_ally_cloud",
    });
    addEntity(reg, "sensor.ailleurs", "12", { device_class: "temperature" }, {
      area_id: "salon",
    });
    const s = roomSensors(hassWith(reg), "nef");
    expect(s.temperature).toBeNull();
    expect(s.humidity).toBeNull();
  });

  it("une zone sans capteur de pièce ne montre rien", () => {
    expect(roomSensors(hassWith(building()), "salon").temperature_count).toBe(0);
  });
});
