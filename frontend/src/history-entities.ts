/**
 * Entités qui portent les mesures d'une pièce (contrat §8.4) : logique pure, sans DOM.
 *
 * Elles sont retrouvées par les registres du frontend (appareil de cette intégration, puis
 * `translation_key` ou `device_class`) et par `reading_entities` (§3.3) pour les mesures que
 * Zigbee2MQTT crée lui-même. Jamais d'après leur nom : une entité se renomme. Ce qui n'est
 * pas retrouvé vaut `null`, et l'historique le dit absent.
 */
import { ALLY_PLATFORM } from "./area";
import { haDeviceId, roomHeads, roomSensors } from "./element";
import type { FleetHome, FleetRoom, HassEntityEntry, HassLike, Room } from "./types";

/** Mesure : une entité, et l'attribut à lire si ce n'est pas l'état lui-même. */
export interface Source {
  entity_id: string;
  attribute?: string;
}

export interface HeadSources {
  id: string;
  name: string;
  temperature: Source | null;
  valve: Source | null;
  demand: Source | null;
}

export interface NamedSource {
  id: string;
  name: string;
  source: Source | null;
}

export interface RoomSources {
  heads: HeadSources[];
  sensors: NamedSource[];
  setpoint: Source | null;
  /** Exercice de vanne prouvé, attribut du thermostat de la pièce ; `null` pour une tête seule. */
  exercise: Source | null;
  /** Relais liés à la pièce ; vide si aucun lien n'est connu (jamais supposé). */
  relays: NamedSource[];
}

function ownEntities(hass: HassLike, ident: string): HassEntityEntry[] {
  const device = haDeviceId(hass, ident);
  return device === null
    ? []
    : Object.values(hass.entities ?? {}).filter(
        (e) => e.device_id === device && e.platform === ALLY_PLATFORM && !e.hidden,
      );
}

function byKey(entries: readonly HassEntityEntry[], domain: string, key: string): Source | null {
  const hit = entries.find(
    (e) => e.translation_key === key && e.entity_id.startsWith(`${domain}.`),
  );
  return hit ? { entity_id: hit.entity_id } : null;
}

/** Le capteur de température d'un appareil (il n'a pas de `translation_key`). */
function temperatureOf(hass: HassLike, entries: readonly HassEntityEntry[]): Source | null {
  const hit = entries.find(
    (e) =>
      e.entity_id.startsWith("sensor.") &&
      !e.entity_category &&
      hass.states?.[e.entity_id]?.attributes.device_class === "temperature",
  );
  return hit ? { entity_id: hit.entity_id } : null;
}

function norm(name: string | null | undefined): string {
  return (name ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Même règle de nom que le backend (§3.6) : avec ou sans le suffixe « Group » de Tuya. */
function sameRoomName(room: FleetRoom, name: string | null): boolean {
  const key = norm(name);
  return key !== "" && (key === norm(room.name) || key === norm(room.name.replace(/ Group$/, "")));
}

/**
 * Relais liés à la pièce. Relais du compte : par l'identifiant de pièce Tuya quand il est
 * connu (pièce d'une tête), sinon par le nom, seulement s'il est unique des deux côtés.
 * Relais d'un coordinateur : par les pièces que publie son entité « cible » ; l'état montré
 * est celui que le relais RAPPORTE, jamais la cible.
 */
function relaySources(hass: HassLike, home: FleetHome, room: FleetRoom): NamedSource[] {
  const out: NamedSource[] = [];
  for (const relay of home.relays) {
    const rooms = relay.rooms ?? [];
    const matches = room.room_id
      ? rooms.filter((r) => r.room_id === room.room_id)
      : rooms.filter((r) => sameRoomName(room, r.name));
    const unique =
      matches.length === 1 &&
      (Boolean(room.room_id) ||
        home.rooms.filter((r) => sameRoomName(r, matches[0]!.name)).length === 1);
    if (unique && matches[0]!.linked) {
      const source = byKey(ownEntities(hass, relay.device_id), "binary_sensor", "boiler_relay");
      out.push({ id: relay.device_id, name: relay.name, source });
    }
  }
  const entries = Object.values(hass.entities ?? {}).filter((e) => e.platform === ALLY_PLATFORM);
  for (const target of entries) {
    if (target.translation_key !== "coordinator_relay_target" || !target.device_id) {
      continue;
    }
    const rooms = hass.states?.[target.entity_id]?.attributes.rooms;
    const linked =
      Array.isArray(rooms) &&
      rooms.some((r: { room_id?: unknown } | null) => String(r?.room_id ?? "") === room.id);
    if (linked) {
      const device = hass.devices?.[target.device_id];
      out.push({
        id: target.device_id,
        name: device?.name_by_user || device?.name || "",
        source: byKey(
          entries.filter((e) => e.device_id === target.device_id && !e.hidden),
          "binary_sensor",
          "coordinator_relay_reported",
        ),
      });
    }
  }
  return out;
}

/** Toutes les mesures d'une pièce de la vue d'ensemble. */
export function roomSources(
  hass: HassLike,
  home: FleetHome,
  room: FleetRoom,
  rooms: readonly Room[],
): RoomSources {
  const single = room.kind === "single_head";
  const heads = roomHeads(room, rooms);
  let climate = rooms.find((r) => r.id === room.id)?.climate_entity_id ?? null;
  if (single) {
    climate =
      ownEntities(hass, heads[0]!.id).find((e) => e.entity_id.startsWith("climate."))?.entity_id ??
      null;
  }
  return {
    heads: heads.map(({ id, name, head }) => {
      const own = ownEntities(hass, id);
      const reading = (key: "temperature" | "valve_opening" | "heat_required"): Source | null => {
        const entity_id = head?.reading_entities?.[key];
        return entity_id ? { entity_id } : null;
      };
      return {
        id,
        name,
        temperature:
          reading("temperature") ??
          temperatureOf(hass, own) ??
          // Tête seule sur Zigbee2MQTT : la vue d'ensemble ne donne pas ses entités, mais son
          // thermostat porte la température qu'elle lit.
          (single && climate ? { entity_id: climate, attribute: "current_temperature" } : null),
        valve: byKey(own, "sensor", "valve_opening") ?? reading("valve_opening"),
        demand: reading("heat_required") ?? byKey(own, "binary_sensor", "heat_required"),
      };
    }),
    sensors: roomSensors(home, room.id).map((s) => ({
      id: s.device_id,
      name: s.name,
      source: temperatureOf(hass, ownEntities(hass, s.device_id)),
    })),
    setpoint: climate ? { entity_id: climate, attribute: "temperature" } : null,
    exercise: climate && !single ? { entity_id: climate, attribute: "valve_exercise" } : null,
    relays: relaySources(hass, home, room),
  };
}
