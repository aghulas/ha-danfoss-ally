/**
 * Mise en place de la page de démonstration hors Home Assistant.
 *
 * Fournit un faux objet `hass` et des données d'essai SYNTHÉTIQUES (aucune
 * donnée réelle d'installation : « Salle 1 / 2 », group_id 13000000…). Permet de
 * développer la carte sans instance HA. Démarrage : `npm run demo`.
 */
import "../src/main";
import { HEATING_ROOMS, demoAnalysis, demoCircuits, demoProbes, demoVolumes } from "./heating";
import { demoJournal } from "./journal";
import { demoHistory, demoStatistics } from "./history";
import type { DanfossAllyPanel } from "../src/panel";
import type { DanfossAllyRoomCard } from "../src/room-card";
import type { DanfossAllyScheduleCard } from "../src/schedule-card";
import type { DanfossAllyScheduleCardEditor } from "../src/schedule-card-editor";
import type {
  DayKey,
  FleetOverview,
  HassLike,
  HeatingRequest,
  Info,
  Room,
  Schedule,
  TimeRange,
  WriteJob,
} from "../src/types";
import { validateDays } from "../src/validate";

// `ha-card` factice : la démo n'a pas les composants de Home Assistant. Défini
// globalement, il est aussi « upgradé » à l'intérieur du shadow DOM de la carte,
// ce qui donne un rendu proche de celui dans HA.
if (!customElements.get("ha-card")) {
  class HaCard extends HTMLElement {
    connectedCallback(): void {
      const header = this.getAttribute("header") ?? "";
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `
        <style>
          :host {
            display: block;
            background: var(--card-background-color, #fff);
            border-radius: var(--ha-card-border-radius, 12px);
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
            overflow: hidden;
          }
          .header {
            padding: 16px;
            font-size: 1.3rem;
            font-weight: 400;
            color: var(--primary-text-color, #212121);
          }
        </style>
        ${header ? `<div class="header">${header}</div>` : ""}
        <slot></slot>
      `;
    }
  }
  customElements.define("ha-card", HaCard);
}

// --- Données d'essai synthétiques (contrat §3.3 / §3.4) ---
const ROOMS: Room[] = [
  {
    id: "13000000",
    name: "Salle 1",
    home: "Maison",
    product_id: "03wvrwpv",
    comfort: 21.0,
    setback: 14.0,
    temperature: 20.4,
    setpoint: 21.0,
    mode: "at_home",
    heating: true,
    online: true,
    writable: true,
    climate_entity_id: "climate.salle_1",
    heads: [
      {
        device_id: "head-synth-1",
        name: "Salle 1 #1",
        room_id: "13000000",
        online: true,
        mode_displayed: "at_home",
        schedule_active: true,
        preheat: false,
        mounting: false,
        inconsistent: false,
        battery: 92,
        valve_opening: 45,
        heat_request: true,
        window_open: false,
        window_detection: true,
        child_lock: false,
        faults: [],
      },
      {
        device_id: "head-synth-2",
        name: "Salle 1 #2",
        room_id: "13000000",
        online: true,
        mode_displayed: "at_home",
        schedule_active: true,
        preheat: false,
        mounting: false,
        inconsistent: false,
        battery: 15,
        valve_opening: 30,
        heat_request: true,
        window_open: true,
        window_detection: true,
        child_lock: false,
        faults: [{ code: "E14", bit: 13, label: "low battery" }],
      },
    ],
  },
  {
    id: "13000001",
    name: "Salle 2",
    home: "Maison",
    product_id: "03wvrwpv",
    comfort: 20.5,
    setback: 15.0,
    temperature: 19.8,
    setpoint: 15.0,
    mode: "leaving_home",
    heating: false,
    online: true,
    writable: true,
    climate_entity_id: "climate.salle_2",
    heads: [
      {
        device_id: "head-synth-3",
        name: "Salle 2 #1",
        room_id: "13000001",
        online: true,
        mode_displayed: "manual",
        schedule_active: false,
        preheat: null,
        mounting: false,
        inconsistent: true,
        battery: 80,
        valve_opening: 0,
        heat_request: false,
        window_open: false,
        window_detection: false,
        child_lock: true,
        faults: [],
      },
      {
        device_id: "head-synth-4",
        name: "Salle 2 #2",
        room_id: "13000001",
        online: false,
        mode_displayed: "at_home",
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
      },
    ],
  },
  {
    // Pièce Zigbee2MQTT d'un coordinateur, en vacances : tête en consigne fixe, voulu.
    id: "salle_5",
    name: "Salle 5",
    home: "Maison",
    product_id: "",
    comfort: 21.0,
    setback: 14.0,
    temperature: 11.1,
    setpoint: 5.0,
    mode: "holiday",
    heating: false,
    online: true,
    writable: true,
    climate_entity_id: "climate.salle_5",
    heads: [
      {
        device_id: "head-synth-z2m",
        name: "Salle 5 #1",
        room_id: "salle_5",
        online: true,
        mode_displayed: null,
        schedule_active: false,
        preheat: false,
        mounting: false,
        inconsistent: false,
        battery: 64,
        valve_opening: 1,
        heat_request: false,
        window_open: false,
        window_detection: true,
        child_lock: true,
        faults: [],
        reading_entities: {
          temperature: "sensor.salle_5_1_temperature_2",
          window: "sensor.salle_5_1_window_open_internal",
          battery: "sensor.salle_5_1_battery_2",
          heat_required: "binary_sensor.salle_5_1_heat_required_2",
        },
      },
    ],
  },
];

// Vue d'ensemble synthétique (contrat §3.6).
const OVERVIEW: FleetOverview = {
  homes: [
    {
      gid: "home-synth",
      name: "Maison",
      holiday_active: true,
      holiday_rooms: 1,
      holiday_end: "2027-01-03T00:00:00+01:00",
      gateways: [{ device_id: "gw-synth", name: "Passerelle", online: true }],
      rooms: [
        {
          id: "13000000",
          name: "Salle 1",
          kind: "group",
          head_count: 2,
          online: true,
          temperature: 20.4,
          setpoint: 21,
          offline: 0,
          low_battery: 1,
          heating: true,
          window_open: true,
          inconsistent: 0,
          faults: 1,
        },
        {
          id: "13000001",
          name: "Salle 2",
          head_count: 2,
          offline: 1,
          low_battery: 0,
          heating: false,
          window_open: false,
          inconsistent: 1,
          faults: 0,
        },
        {
          id: "salle_5",
          name: "Salle 5",
          kind: "group",
          head_count: 1,
          online: true,
          temperature: 11.1,
          setpoint: 5,
          offline: 0,
          low_battery: 0,
          heating: false,
          window_open: false,
          inconsistent: 0,
          faults: 0,
        },
        {
          id: "dev-single-1",
          name: "Salle 3",
          kind: "single_head",
          name_source: "room",
          room_id: "140000003",
          head_id: "dev-single-1",
          head_name: "Salle 3 fenêtre",
          head_count: 1,
          online: true,
          offline: 0,
          low_battery: 1,
          heating: false,
          window_open: false,
          inconsistent: 0,
          faults: 0,
          temperature: 19.5,
          setpoint: 19,
        },
        {
          id: "dev-single-2",
          name: "Local 4",
          kind: "single_head",
          name_source: "head",
          room_id: null,
          // Vrai écart de nom entre la tête et la pièce de l'app.
          app_room_name: "Local 14",
          head_id: "dev-single-2",
          head_name: "Local 4",
          head_count: 1,
          online: true,
          offline: 0,
          low_battery: 0,
          heating: true,
          window_open: false,
          inconsistent: 0,
          faults: 0,
          temperature: 18,
          setpoint: 20,
        },
      ],
      sensors: [
        {
          device_id: "sensor-synth-1",
          name: "Capteur Salle 1",
          online: true,
          room_id: "13000000",
          temperature: 20.1,
          humidity: 47,
          battery: 88,
        },
        {
          device_id: "sensor-synth-2",
          name: "Capteur couloir",
          online: false,
          room_id: null,
          temperature: null,
          humidity: null,
          battery: 52,
          // Servi par le pont cloud : dans aucune pièce Danfoss, plaçable (sensor_room).
          cloud_room: null,
          cloud_rooms: [
            { room_id: "71", name: "Couloir", sensor_id: null },
            { room_id: "70", name: "Salle 1", sensor_id: "sensor-synth-1" },
          ],
          room_writable: true,
        },
      ],
      relays: [
        {
          device_id: "relay-synth",
          name: "Relais chaudière",
          on: true,
          online: true,
          linked_rooms: 1,
          rooms: [
            { room_id: "70", name: "Salle 1", linked: true },
            { room_id: "71", name: "Couloir", linked: false },
          ],
        },
        // Hors ligne : montre « À vérifier » en tête du bâtiment.
        { device_id: "relay-synth-2", name: "Relais annexe", on: false, online: false, linked_rooms: 2 },
      ],
    },
  ],
  offline: [
    {
      kind: "relay", device_id: "relay-synth-2", name: "Relais annexe", home: "Maison", room: null,
      since: "2026-12-24T11:33:00+01:00", since_exact: true,
    },
    {
      kind: "head", device_id: "head-synth-4", name: "Salle 2 #2", home: "Maison", room: "Salle 2",
      since: "2026-12-24T18:05:00+01:00", since_exact: false,
    },
    {
      kind: "sensor", device_id: "sensor-synth-2", name: "Capteur couloir", home: "Maison", room: null,
      since: null, since_exact: false,
    },
  ],
  totals: {
    homes: 1,
    gateways: 1,
    rooms: 5,
    heads: 7,
    offline: 1,
    low_battery: 2,
    heating: 2,
    faults: 1,
    relays_on: 1,
  },
};

OVERVIEW.homes[0]!.rooms.push(...HEATING_ROOMS);
OVERVIEW.totals.rooms += HEATING_ROOMS.length;
OVERVIEW.totals.heads += HEATING_ROOMS.reduce((n, r) => n + r.head_count, 0);

// Programmes d'essai synthétiques (contrat §3.2). Heures HH:MM, jours mon..sun.
const SCHEDULES: Record<string, Schedule> = {
  "13000000": {
    target: { type: "room", id: "13000000" },
    name: "Salle 1",
    comfort: 21.0,
    setback: 14.0,
    days: {
      mon: [{ start: "08:30", end: "12:00" }, { start: "13:30", end: "17:30" }],
      tue: [{ start: "08:30", end: "17:30" }],
      wed: [{ start: "08:30", end: "12:00" }],
      thu: [{ start: "08:30", end: "17:30" }],
      fri: [{ start: "08:30", end: "16:00" }],
      sat: [],
      sun: [],
    },
    max_transitions_per_day: 6,
    source: "cloud",
    read_at: "2026-11-16T15:36:00+01:00",
  },
  "13000001": {
    target: { type: "room", id: "13000001" },
    name: "Salle 2",
    comfort: 20.5,
    setback: 15.0,
    days: {
      mon: [{ start: "07:00", end: "19:00" }],
      tue: [{ start: "07:00", end: "19:00" }],
      wed: [{ start: "07:00", end: "19:00" }],
      thu: [{ start: "07:00", end: "19:00" }],
      fri: [{ start: "07:00", end: "19:00" }],
      sat: [{ start: "09:00", end: "12:00" }],
      sun: [],
    },
    max_transitions_per_day: 6,
    source: "cloud",
    read_at: "2026-11-16T15:36:00+01:00",
  },
};

// is_admin true → la démo montre l'édition (lot 5). Mettre false pour voir la
// carte en lecture seule.
const INFO: Info = { version: "0.1.0", local_enabled: false, is_admin: true };

// Abonnés à `jobs/subscribe` (simulation locale, pas de vrai WebSocket).
const jobListeners: ((job: WriteJob) => void)[] = [];
let jobSeq = 0;

function emit(job: WriteJob): void {
  for (const cb of jobListeners) {
    cb(job);
  }
}

// Simule le cycle d'un lot d'écriture (envoyé → appliqué, tête par tête).
function simulateJob(roomId: string, kind: string): WriteJob {
  jobSeq += 1;
  const heads = (ROOMS.find((r) => r.id === roomId)?.heads ?? []).map((h) => ({
    device_id: h.device_id,
    status: "pending" as const,
    detail: null,
  }));
  const job: WriteJob = {
    job_id: `demo-${jobSeq}`,
    kind,
    target: { type: "room", id: roomId },
    status: "sent",
    created_at: new Date().toISOString(),
    heads: heads.map((h) => ({ ...h })),
  };
  // Après un instant, chaque tête « en ligne » passe à appliqué.
  heads.forEach((h, i) => {
    setTimeout(
      () => {
        const online = ROOMS.find((r) => r.id === roomId)?.heads.find(
          (x) => x.device_id === h.device_id,
        )?.online;
        job.heads[i] = {
          device_id: h.device_id,
          status: online ? "applied" : "unreachable",
          detail: null,
        };
        const allApplied = job.heads.every((x) => x.status === "applied");
        const anyApplied = job.heads.some((x) => x.status === "applied");
        job.status = allApplied ? "applied" : anyApplied ? "partial" : "unverified";
        emit({ ...job, heads: job.heads.map((x) => ({ ...x })) });
      },
      800 * (i + 1),
    );
  });
  return { ...job, heads: job.heads.map((x) => ({ ...x })) };
}

// Pour voir la bannière de rechargement : mettre une version différente de celle
// injectée au build, p. ex. `{ ...INFO, version: "9.9.9" }`.
// Registres synthétiques : l'appareil HA d'une tête et celui de la pièce, avec quelques entités
// (dont une indisponible), pour la page élément du panneau.
const demoEntity = (
  entity_id: string,
  device_id: string,
  name: string,
  state: string,
  unit: string | null,
  category: string | null,
  translation_key: string | null = null,
  platform = "danfoss_ally_cloud",
) => ({
  entry: { entity_id, device_id, platform, entity_category: category, translation_key },
  state: {
    entity_id,
    state,
    attributes: {
      friendly_name: name,
      ...(unit ? { unit_of_measurement: unit } : {}),
      ...(unit === "°C" && entity_id.startsWith("sensor.") ? { device_class: "temperature", state_class: "measurement" } : {}),
    },
  },
});
const DEMO_ENTITIES = [
  demoEntity("sensor.outdoor_temperature", "dev-boiler", "Température extérieure", "9.4", "°C", null, null, "mqtt"),
  demoEntity("sensor.circuit_1_flow", "dev-boiler", "Circuit 1 départ", "48.2", "°C", null, null, "mqtt"),
  demoEntity("climate.salle_1_1", "dev-h1", "Salle 1 #1", "heat", null, null),
  demoEntity("sensor.salle_1_1_battery", "dev-h1", "Salle 1 #1 Batterie", "86", "%", "diagnostic"),
  demoEntity("sensor.salle_1_1_valve", "dev-h1", "Salle 1 #1 Ouverture de vanne", "35", "%", null, "valve_opening"),
  demoEntity("sensor.salle_1_1_temperature", "dev-h1", "Salle 1 #1 Température", "20.6", "°C", null),
  demoEntity("binary_sensor.salle_1_1_heat", "dev-h1", "Salle 1 #1 Demande de chauffe", "on", null, "diagnostic", "heat_required"),
  demoEntity("sensor.salle_1_2_temperature", "dev-h2", "Salle 1 #2 Température", "20.2", "°C", null),
  demoEntity("sensor.salle_1_2_valve", "dev-h2", "Salle 1 #2 Ouverture de vanne", "30", "%", null, "valve_opening"),
  demoEntity("binary_sensor.salle_1_2_heat", "dev-h2", "Salle 1 #2 Demande de chauffe", "on", null, "diagnostic", "heat_required"),
  demoEntity("sensor.capteur_salle_1_temperature", "dev-s1", "Capteur Salle 1 Température", "20.1", "°C", null),
  demoEntity("binary_sensor.relais", "dev-r", "Relais chaudière", "on", null, null, "boiler_relay"),
  // Pièce d'une seule tête : son thermostat est sur l'appareil de la tête.
  demoEntity("climate.salle_3", "dev-h3", "Salle 3", "heat", null, null),
  demoEntity("sensor.salle_3_valve", "dev-h3", "Salle 3 Ouverture de vanne", "10", "%", null, "valve_opening"),
  demoEntity("number.salle_1_1_offset", "dev-h1", "Salle 1 #1 Décalage de consigne", "0.5", "°C", "config"),
  demoEntity("switch.salle_1_1_child_lock", "dev-h1", "Salle 1 #1 Verrouillage enfant", "off", null, "config"),
  demoEntity("switch.salle_1_1_preheat", "dev-h1", "Salle 1 #1 Préchauffe", "unavailable", null, "config"),
  demoEntity("climate.salle_1", "dev-room", "Salle 1", "heat", null, null),
  demoEntity("select.salle_1_mode", "dev-room", "Salle 1 Mode", "at_home", null, "config"),
  demoEntity("switch.salle_5_1_child_lock", "dev-h5", "Salle 5 #1 Verrouillage enfant", "on", null, "config"),
  demoEntity("climate.salle_5", "dev-room5", "Salle 5", "heat", null, null),
  demoEntity("sensor.salle_5_1_valve", "dev-h5", "Salle 5 #1 Ouverture de vanne", "1", "%", null, "valve_opening"),
  // Appareil de Zigbee2MQTT (pas celui de cette intégration) : les mesures de la tête.
  demoEntity("sensor.salle_5_1_temperature_2", "dev-z5", "Salle 5 #1 Temperature", "11.1", "°C", null, null, "mqtt"),
  demoEntity("sensor.salle_5_1_pi_heating_demand", "dev-z5", "Salle 5 #1 PI heating demand", "1", "%", "diagnostic", null, "mqtt"),
  demoEntity("sensor.salle_5_1_window_open_internal", "dev-z5", "Salle 5 #1 Window open internal", "closed", null, "diagnostic", null, "mqtt"),
  demoEntity("sensor.salle_5_1_battery_2", "dev-z5", "Salle 5 #1 Battery", "64", "%", "diagnostic", null, "mqtt"),
  demoEntity("binary_sensor.salle_5_1_heat_required_2", "dev-z5", "Salle 5 #1 Heat required", "off", null, "diagnostic", null, "mqtt"),
];

const params = new URLSearchParams(location.search);

// `&live=offline|fail|empty` : 8 s après l'ouverture, une tête passe hors ligne, ou les lectures
// du panneau échouent, ou reviennent vides ; Home Assistant annonce un changement d'état.
let liveEvent = "";
if (params.has("live")) {
  setTimeout(() => {
    liveEvent = params.get("live") ?? "";
    if (liveEvent === "offline") {
      const head = ROOMS[0]!.heads[0]!;
      head.online = false;
      OVERVIEW.homes[0]!.rooms[0]!.offline = 1;
      OVERVIEW.offline?.unshift({
        kind: "head", device_id: head.device_id, name: head.name, home: "Maison", room: "Salle 1",
        since: new Date().toISOString(), since_exact: true,
      });
    }
    const id = "sensor.salle_1_1_battery";
    fakeHass.states = { ...fakeHass.states, [id]: { ...fakeHass.states![id]! } };
    pushHass();
  }, 8000);
}

const fakeHass: HassLike = {
  language: params.get("lang") ?? "fr",
  themes: { darkMode: params.has("dark") },
  user: { is_admin: !params.has("user") },
  devices: {
    "dev-h1": { id: "dev-h1", name: "Salle 1 #1", identifiers: [["danfoss_ally_cloud", "head-synth-1"]] },
    "dev-h2": { id: "dev-h2", name: "Salle 1 #2", identifiers: [["danfoss_ally_cloud", "head-synth-2"]] },
    "dev-h3": { id: "dev-h3", name: "Salle 3", identifiers: [["danfoss_ally_cloud", "dev-single-1"]] },
    "dev-s1": { id: "dev-s1", name: "Capteur Salle 1", identifiers: [["danfoss_ally_cloud", "sensor-synth-1"]] },
    "dev-r": { id: "dev-r", name: "Relais chaudière", identifiers: [["danfoss_ally_cloud", "relay-synth"]] },
    "dev-h5": { id: "dev-h5", name: "Salle 5 #1", identifiers: [["danfoss_ally_cloud", "head-synth-z2m"]] },
    "dev-room": { id: "dev-room", name: "Salle 1", identifiers: [["danfoss_ally_cloud", "group_13000000"]] },
  },
  entities: Object.fromEntries(DEMO_ENTITIES.map((e) => [e.entry.entity_id, e.entry])),
  states: Object.fromEntries(DEMO_ENTITIES.map((e) => [e.state.entity_id, e.state])),
  connection: {
    async subscribeMessage<T>(
      cb: (msg: T) => void,
      _sub: Record<string, unknown>,
    ): Promise<() => void> {
      const typed = cb as unknown as (job: WriteJob) => void;
      jobListeners.push(typed);
      return () => {
        const i = jobListeners.indexOf(typed);
        if (i >= 0) {
          jobListeners.splice(i, 1);
        }
      };
    },
  },
  async callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
  ): Promise<unknown> {
    await new Promise((r) => setTimeout(r, 120));
    // Simule climate.set_temperature.
    if (domain === "climate" && service === "set_temperature") {
      const entity = String(data?.entity_id ?? "");
      const room = ROOMS.find((r) => r.climate_entity_id === entity);
      if (room) {
        // Comme en vrai : la consigne n'est relue que plus tard, et HA pousse alors le nouvel état.
        setTimeout(() => {
          room.setpoint = Number(data?.temperature);
          const old = fakeHass.states?.[entity];
          fakeHass.states = {
            ...fakeHass.states,
            [entity]: { ...old!, attributes: { ...old?.attributes, temperature: room.setpoint } },
          };
          pushHass();
        }, 5000);
      }
    }
    return undefined;
  },
  async callWS<T>(msg: Record<string, unknown>): Promise<T> {
    // Simule la latence et les commandes du contrat §5.3.
    await new Promise((r) => setTimeout(r, 120));
    if (msg.type === "danfoss_ally_cloud/info") {
      return INFO as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/rooms") {
      // Têtes en désordre, comme le backend peut les donner.
      // Une copie, comme par le réseau : le panneau reçoit un nouvel objet à chaque lecture.
      return structuredClone({
        rooms: liveEvent === "empty" ? [] : ROOMS.map((r) => ({ ...r, heads: [...r.heads].reverse() })),
      }) as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/overview") {
      if (liveEvent === "fail") {
        throw new Error("lecture en échec (démo)");
      }
      return structuredClone(liveEvent === "empty" ? { ...OVERVIEW, homes: [] } : OVERVIEW) as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/sensor/set_room") {
      // Simule le pont : la pièce relue n'apparaît qu'après quelques secondes.
      const sensor = OVERVIEW.homes.flatMap((h) => h.sensors ?? []).find((x) => x.device_id === msg.sensor);
      const roomId = msg.room_id as string | null;
      setTimeout(() => {
        if (sensor) {
          const room = sensor.cloud_rooms?.find((r) => r.room_id === roomId);
          sensor.cloud_room = room ? { room_id: room.room_id, name: room.name } : null;
        }
      }, 4000);
      return { sensor: msg.sensor, room_id: roomId, status: "sent" } as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/schedule/get") {
      const target = msg.target as { id?: string } | undefined;
      const schedule = target?.id ? SCHEDULES[target.id] : undefined;
      if (!schedule) {
        throw new Error("pièce inconnue");
      }
      return (
        msg.refresh ? { ...schedule, read_at: new Date().toISOString() } : schedule
      ) as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/schedule/validate") {
      const days = msg.days as Record<string, TimeRange[]>;
      const res = validateDays(days ?? {});
      return {
        valid: res.valid,
        transitions: res.transitions,
        errors: res.errors.map((e) => ({ code: e.code, message: e.code, day: e.day })),
      } as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/schedule/set") {
      const target = msg.target as { id?: string };
      const days = msg.days as Partial<Record<DayKey, TimeRange[]>>;
      const schedule = target.id ? SCHEDULES[target.id] : undefined;
      if (!schedule) {
        throw { code: "unknown_target", message: "pièce inconnue" };
      }
      // Applique les jours envoyés au programme simulé.
      for (const [day, ranges] of Object.entries(days) as [DayKey, TimeRange[]][]) {
        schedule.days[day] = ranges.map((r) => ({ ...r }));
      }
      schedule.read_at = new Date().toISOString();
      return simulateJob(target.id!, "set_schedule") as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/schedule/restore") {
      const target = msg.target as { id?: string };
      return simulateJob(target.id!, "restore_schedule") as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/heating/circuits") {
      return (await demoCircuits(params.get("heat"))) as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/heating/analysis") {
      return (await demoAnalysis(params.get("heat"), msg as unknown as HeatingRequest)) as unknown as T;
    }
    if (msg.type === "danfoss_ally_cloud/heating/probes/save") {
      return demoProbes(params.get("heat"), msg, (id) =>
        String(fakeHass.states?.[id]?.attributes.friendly_name ?? id),
      ) as T;
    }
    if (String(msg.type).startsWith("danfoss_ally_cloud/heating/volumes")) {
      return (await demoVolumes(params.get("heat"), msg)) as unknown as T;
    }
    if (String(msg.type).startsWith("danfoss_ally_cloud/heating/journal")) {
      return (await demoJournal(params.get("heat"), msg)) as unknown as T;
    }
    if (msg.type === "history/history_during_period") {
      return demoHistory(msg.entity_ids as string[], String(msg.start_time), String(msg.end_time)) as unknown as T;
    }
    if (msg.type === "recorder/statistics_during_period") {
      return demoStatistics(msg.statistic_ids as string[], String(msg.start_time), String(msg.end_time)) as unknown as T;
    }
    throw new Error(`commande non simulée : ${String(msg.type)}`);
  },
};

const panel = document.createElement("danfoss-ally-panel") as DanfossAllyPanel;
// Une copie : `fakeHass` est modifié sur place, alors que Home Assistant ne touche jamais l'ancien `hass`.
panel.hass = { ...fakeHass };
// `?panel` : le panneau seul, en pleine largeur ; `&dark` : thème sombre ; `&lang=en` ;
// `&path=/history/13000000` : une page précise (l'adresse suit alors la navigation).
if (params.has("panel")) {
  document.body.classList.add("panel-only");
  const keep = ["dark", "lang", "heat", "user", "live"].filter((k) => params.has(k)).map((k) => `&${k}=${params.get(k)}`);
  const prefix = `${location.pathname}?panel${keep.join("")}&path=`;
  const sync = (): void => {
    panel.route = { prefix, path: new URLSearchParams(location.search).get("path") ?? "" };
  };
  sync();
  window.addEventListener("popstate", sync);
}
document.body.classList.toggle("dark", params.has("dark"));
document.getElementById("panel")?.appendChild(panel);

/** Home Assistant donne un nouvel objet `hass` à chaque changement d'état. */
function pushHass(): void {
  const next = { ...fakeHass };
  for (const el of [panel, roomCard, card]) {
    el.hass = next;
  }
}

const roomCard = document.createElement("danfoss-ally-room-card") as DanfossAllyRoomCard;
roomCard.setConfig({ room_id: "13000000" });
roomCard.hass = { ...fakeHass };
document.getElementById("room")?.appendChild(roomCard);

const card = document.createElement("danfoss-ally-schedule-card") as DanfossAllyScheduleCard;
card.setConfig({ room_id: "13000000" });
card.hass = { ...fakeHass };
document.getElementById("app")?.appendChild(card);

const editor = document.createElement(
  "danfoss-ally-schedule-card-editor",
) as DanfossAllyScheduleCardEditor;
editor.setConfig({ room_id: "13000000" });
editor.hass = { ...fakeHass };
editor.addEventListener("config-changed", (ev) => {
  const config = (ev as CustomEvent).detail.config;
  card.setConfig(config);
  card.requestUpdate();
});
document.getElementById("editor")?.appendChild(editor);
