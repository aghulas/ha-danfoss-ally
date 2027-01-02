/**
 * Types partagés avec le backend. Formes figées par docs/archive/interface-contract.md
 * (sections 3 et 5.3). Ne pas diverger du contrat sans le modifier d'abord.
 */

/** Cible d'un programme : une pièce (`room`) ou une tête isolée (`device`). */
export interface Target {
  type: "room" | "device";
  id: string;
}

/** Défaut décodé d'une tête (contrat §3.3, table DP 45/184). */
export interface Fault {
  code: string;
  bit?: number;
  label?: string;
  action?: string;
}

/** État d'une tête (contrat §3.3). */
export interface HeadState {
  device_id: string;
  name: string;
  room_id: string | null;
  online: boolean;
  /** Mode propre à la tête (DP 2) ; `null` pour une tête Zigbee2MQTT, qui n'en a pas. */
  mode_displayed: string | null;
  schedule_active: boolean | null;
  preheat: boolean | null;
  mounting: boolean;
  inconsistent: boolean;
  // Champs d'état (lecture seule, ajoutés en 0.6.0 / axe D) ; `null` si le DP est absent.
  battery: number | null;
  valve_opening: number | null;
  heat_request: boolean | null;
  /** Demande due au seul exercice de vanne, prouvé par le coordinateur (absent : backend ancien). */
  valve_exercise?: boolean;
  window_open: boolean | null;
  window_detection: boolean | null;
  /** Mode « radiateur couvert » : la tête ne détecte pas une fenêtre ouverte (absent : backend ancien). */
  radiator_covered?: boolean | null;
  child_lock: boolean | null;
  faults: Fault[];
  /**
   * Entités de mesure créées par Zigbee2MQTT pour cette tête (contrat §3.3) ; absent pour
   * une tête d'une autre source, dont les mesures sont des entités de cette intégration.
   */
  reading_entities?: Partial<Record<ReadingKey, string>>;
}

/** Mesures d'une tête (contrat §3.3, `reading_entities`). */
export type ReadingKey = "temperature" | "valve_opening" | "window" | "battery" | "heat_required";

/** Pièce (contrat §3.4). */
export interface Room {
  id: string;
  name: string;
  home?: string;
  product_id: string;
  heads: HeadState[];
  comfort: number | null;
  setback: number | null;
  // Climat vivant + droits d'écriture (lecture seule, axe D) ; optionnels pour rester
  // compatibles avec un backend 0.5.x qui ne les renvoie pas encore.
  temperature?: number | null;
  setpoint?: number | null;
  mode?: string | null;
  heating?: boolean | null;
  /** Exercice de vanne prouvé : `heating` est alors faux (absent : backend ancien). */
  valve_exercise?: boolean;
  online?: boolean;
  writable?: boolean;
  climate_entity_id?: string | null;
}

/** Jours de la semaine, lundi d'abord (contrat §3). */
export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** Plage de confort d'un jour : heures `HH:MM` sur 24 h (contrat §3.2). */
export interface TimeRange {
  start: string;
  end: string;
}

/** Programme hebdomadaire d'une cible (contrat §3.2). */
export interface Schedule {
  target: Target;
  name: string;
  comfort: number | null;
  setback: number | null;
  /** Toujours les sept jours ; liste vide = jour entièrement en réduit. */
  days: Record<DayKey, TimeRange[]>;
  max_transitions_per_day: number;
  source: string;
  /** Horodatage ISO de la dernière lecture (contrat §3.2). */
  read_at: string | null;
}

/** Réponse de `danfoss_ally_cloud/info` (contrat §5.3). */
export interface Info {
  version: string;
  local_enabled: boolean;
  is_admin: boolean;
}

/** État d'une tête dans le suivi d'un lot d'écriture (contrat §3.5). */
export interface JobHead {
  device_id: string;
  status: "pending" | "applied" | "mismatch" | "unreachable" | "unverified";
  detail: string | null;
}

/** Suivi d'une écriture de programme (contrat §3.5). */
export interface WriteJob {
  job_id: string;
  kind: string;
  target: Target;
  status: "sent" | "applied" | "partial" | "unverified" | "failed";
  created_at: string;
  heads: JobHead[];
}

/** Réponse de `danfoss_ally_cloud/schedule/validate` (contrat §5.3 / §5.4). */
export interface ValidateResponse {
  valid: boolean;
  errors: { code: string; message: string; day: string | null }[];
  transitions: Record<string, number>;
}

/**
 * Sous-ensemble de l'objet `hass` de Home Assistant dont la carte a besoin.
 * Volontairement minimal pour rester testable et utilisable par la page de démo.
 */
export interface HassLike {
  callWS<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  /**
   * Appel de service HA (p. ex. `climate.set_temperature`). Optionnel : absent de
   * la démo et des tests. La carte pièce ne l'utilise que pour réutiliser un
   * service DÉJÀ validé (jamais un nouveau chemin d'écriture, contrat §8.1).
   */
  callService?: (
    domain: string,
    service: string,
    data?: Record<string, unknown>,
  ) => Promise<unknown>;
  /**
   * État d'une entité mis en forme et traduit par Home Assistant (« Arrêt », « 21,5 °C »).
   * Optionnelle (absente des vieux frontends, de la démo et des tests) : repli sur l'état brut.
   */
  formatEntityState?: (stateObj: HassEntityState) => string;
  /** Barre latérale de HA : « always_hidden » la masque même sur grand écran. */
  dockedSidebar?: "docked" | "always_hidden" | "auto";
  /** Mode kiosque de HA : aucun accès au menu. */
  kioskMode?: boolean;
  /** Application mobile qui fournit elle-même le menu (`hasSidebar`). */
  auth?: { external?: { config?: { hasSidebar?: boolean } } };
  // Fonction de localisation du frontend HA (clé -> texte). Optionnelle : repli en dur.
  localize?: (key: string, ...args: unknown[]) => string;
  /**
   * États et registres du frontend HA (optionnels : absents de la démo et des vieux
   * tests). Lus pour la carte par zone et la section « autres zones » du panneau.
   */
  states?: Record<string, HassEntityState>;
  entities?: Record<string, HassEntityEntry>;
  devices?: Record<string, HassDeviceEntry>;
  areas?: Record<string, HassAreaEntry>;
  /** Utilisateur courant ; `is_admin` garde l'écriture d'un climate hors Ally. */
  user?: { is_admin?: boolean };
  language?: string;
  /** Thème de Home Assistant ; il peut différer de celui du système. */
  themes?: { darkMode?: boolean };
  /**
   * Connexion WebSocket de Home Assistant, pour les commandes à abonnement
   * (`jobs/subscribe`). Optionnelle : absente dans la démo et les tests, auquel
   * cas l'abonnement se dégrade en « rien » (unsubscribe sans effet).
   */
  connection?: {
    subscribeMessage<T = unknown>(
      callback: (message: T) => void,
      subscription: Record<string, unknown>,
    ): Promise<() => void>;
  };
}

/** Configuration de la carte `danfoss-ally-schedule-card`. */
export interface ScheduleCardConfig {
  type?: string;
  /** `group_id` de la pièce (en chaîne), cf. contrat §1. */
  room_id?: string;
}

/** Configuration de la carte `danfoss-ally-room-card` (axe D). */
export interface RoomCardConfig {
  type?: string;
  /** `group_id` de la pièce (en chaîne). */
  room_id?: string;
  /**
   * Zone Home Assistant (`area_id`) : la carte montre tous les `climate` de la zone,
   * quelle que soit leur intégration, et la pièce Danfoss Ally qui s'y trouve (§8.1).
   */
  area_id?: string;
  /**
   * Avec `area_id` : propose ± (`climate.set_temperature`) sur les climates d'AUTRES
   * intégrations, pour un administrateur. Désactivé par défaut : la carte est alors en
   * lecture seule pour eux. Jamais pour une tête Ally vue par une autre intégration.
   */
  allow_foreign_writes?: boolean;
}

// --- Registres du frontend HA (sous-ensemble lu par la carte et le panneau, §8.3). ---

/** État d'une entité (`hass.states[entity_id]`). */
export interface HassEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

/** Entrée du registre des entités telle que le frontend la publie (`hass.entities`). */
export interface HassEntityEntry {
  entity_id: string;
  device_id?: string | null;
  area_id?: string | null;
  platform?: string;
  translation_key?: string | null;
  entity_category?: string | null;
  hidden?: boolean;
  name?: string | null;
}

/** Entrée du registre des appareils (`hass.devices`). */
export interface HassDeviceEntry {
  id: string;
  area_id?: string | null;
  name?: string | null;
  name_by_user?: string | null;
  /** Paires `[domaine, identifiant]` ; relie un appareil du panneau à son appareil HA. */
  identifiers?: [string, string][];
}

/** Entrée du registre des zones (`hass.areas`). */
export interface HassAreaEntry {
  area_id: string;
  name: string;
}

// --- Vue d'ensemble de la flotte (contrat §3.6, axe D) : lecture seule. ---

/** Passerelle dans la vue d'ensemble. */
export interface FleetGateway {
  device_id: string;
  name: string;
  online: boolean;
  /** Ce que la passerelle porte (optionnels : absents d'un backend plus ancien). */
  head_count?: number;
  relay_count?: number;
}

/**
 * Santé agrégée d'une pièce dans la vue d'ensemble. `kind` distingue une pièce
 * groupée (groupe-programme, ≥ 2 têtes) d'une pièce d'une seule tête, sans groupe
 * (contrat §3.6). Les champs ajoutés après 1.2.0 sont optionnels : un backend plus
 * ancien ne les envoie pas.
 */
export interface FleetRoom {
  id: string;
  name: string;
  kind?: "group" | "single_head";
  /** Pièce d'une tête : nom tiré de la pièce de l'app (`room`) ou, à défaut, de la tête (`head`). */
  name_source?: "room" | "head";
  room_id?: string | null;
  /**
   * Nom de la pièce de l'app où se trouve la tête, retrouvée par son identifiant (Companion).
   * `null` : inconnu. Absent : cloud direct (la pièce est cherchée par son nom) ou backend ancien.
   */
  app_room_name?: string | null;
  head_id?: string;
  head_name?: string;
  head_count: number;
  online?: boolean;
  offline: number;
  low_battery: number;
  heating: boolean;
  /** Exercice de vanne prouvé : `heating` est alors faux (absent : backend ancien). */
  valve_exercise?: boolean;
  window_open: boolean;
  /** Têtes en mode « radiateur couvert », sans détection de fenêtre (absent : backend ancien). */
  window_blind?: number;
  inconsistent: number;
  faults: number;
  temperature?: number | null;
  setpoint?: number | null;
}

/** Relais de chaudière dans la vue d'ensemble. */
export interface FleetRelay {
  device_id: string;
  name: string;
  on: boolean | null;
  online: boolean;
  /** `null` : relais sur Zigbee2MQTT, sans liaison de pièces dans le compte (rien à compter). */
  linked_rooms: number | null;
  /** Noms des pièces liées (optionnel : absent d'un backend plus ancien). Texte seulement. */
  linked_room_names?: string[];
  /** Toutes les pièces éligibles, liées ou non, telles que le pont les a relues (optionnel). */
  rooms?: FleetRelayRoom[];
  /** Le pont accepte `room_link` pour ce relais maintenant (optionnel, faux par défaut). */
  room_link_writable?: boolean;
}

/** Pièce éligible d'un relais (`bridge/relays`) : identifiant de pièce Tuya, pas un groupe. */
export interface FleetRelayRoom {
  room_id: string;
  name: string | null;
  linked: boolean;
}

/**
 * Capteur de pièce dans la vue d'ensemble (contrat §3.6). `room_id` : la pièce qu'il
 * mesure quand le backend connaît le lien, sinon `null` (jamais deviné). Hors ligne,
 * température et humidité sont `null` (dernière valeur périmée, non montrée).
 */
export interface FleetSensor {
  device_id: string;
  name: string;
  online: boolean;
  room_id: string | null;
  temperature: number | null;
  humidity: number | null;
  battery: number | null;
  /**
   * Pièce Danfoss (Tuya) du capteur telle que le pont l'a relue (`bridge/sensor_rooms`),
   * `null` = dans aucune pièce. Absent : le pont ne la publie pas (backend plus ancien).
   */
  cloud_room?: { room_id: string; name: string | null } | null;
  /** Pièces de sa maison où il peut être placé (optionnel, même source). */
  cloud_rooms?: FleetSensorRoom[];
  /** Le pont accepte `sensor_room` pour ce capteur maintenant (optionnel, faux par défaut). */
  room_writable?: boolean;
}

/** Pièce Danfoss où un capteur peut être placé ; `sensor_id` : l'autre capteur déjà dedans. */
export interface FleetSensorRoom {
  room_id: string;
  name: string | null;
  sensor_id: string | null;
}

/** Une maison (account "home") dans la vue d'ensemble. */
export interface FleetHome {
  gid: string;
  name: string;
  /** Vacances en cours : celles du compte, ou d'au moins une pièce d'un coordinateur. */
  holiday_active: boolean;
  /** Pièces en vacances par un coordinateur ; `null` si le compte y met toute la maison. */
  holiday_rooms?: number | null;
  /** Fin des vacances (ISO), si elle est la même pour toutes ces pièces. */
  holiday_end?: string | null;
  gateways: FleetGateway[];
  rooms: FleetRoom[];
  relays: FleetRelay[];
  /** Capteurs de pièce (optionnel : absent d'un backend plus ancien). */
  sensors?: FleetSensor[];
}

/** Totaux à l'échelle du bâtiment. */
export interface FleetTotals {
  homes: number;
  gateways: number;
  rooms: number;
  heads: number;
  offline: number;
  low_battery: number;
  heating: number;
  faults: number;
  relays_on: number;
  /** Capteurs de pièce (optionnel : absent d'un backend plus ancien). */
  sensors?: number;
}

/** Appareil hors ligne. `since` (ISO) : vu par Home Assistant ; un minimum si non `since_exact`. */
export interface FleetOffline {
  kind: "relay" | "gateway" | "head" | "sensor";
  device_id: string;
  name: string;
  home: string;
  room: string | null;
  since: string | null;
  since_exact: boolean;
}

/** Réponse de `danfoss_ally_cloud/overview` (contrat §3.6). */
export interface FleetOverview {
  homes: FleetHome[];
  totals: FleetTotals;
  /** Appareils hors ligne, tous genres (optionnel : absent d'un backend plus ancien). */
  offline?: FleetOffline[];
}

// --- Indicateurs de chauffage (contrat §3.7) : lecture seule. ---

/** Pièces servies par un relais, ou pièces choisies à la main (`kind: "rooms"`, `id` nul). */
export interface HeatingCircuit {
  id: string | null;
  kind: "relay" | "rooms";
  source: "cloud" | "coordinator" | "request";
  name: string | null;
  rooms: { target: Target; name: string; head_ids: string[] }[];
  /** Pièces liées au relais dont aucune tête n'a été retrouvée. */
  unresolved_rooms: { room_id: string; name: string | null }[];
}

export type HeadReading =
  | "short_net"
  | "short_sometimes"
  | "catching_up"
  | "always_open"
  | "well_served"
  | "normal"
  | "closed_setpoint_unknown"
  | "not_heated"
  | "unknown";

export type CircuitReading =
  | "water_too_cold"
  | "imbalance"
  | "water_too_hot"
  | "water_too_hot_by_day"
  | "no_clear_sign"
  | "unknown";

export interface HeatingConfidence {
  level: "none" | "low" | "medium";
  reasons: string[];
}

/** Ce que font les vannes un jour donné. Eau et dehors : 2.15.0, absents sans sonde choisie. */
export interface HeatingDay extends ValveFigures {
  day: string;
  /** Moyenne des heures occupées, en °C ; `null` : pas de mesure. L'eau : relais en marche. */
  water?: number | null;
  outdoor?: number | null;
}

/** Les jours froids, ou les jours doux, ensemble (contrat §3.11). */
export interface HeatingSide {
  days: string[];
  outdoor: number;
  water: number | null;
  valve_median: number;
  full_open_share: number;
  cold_share: number;
}

export interface HeatingSlope {
  reading: "even" | "too_flat" | "too_steep" | "unknown";
  reasons: string[];
  colder: HeatingSide | null;
  milder: HeatingSide | null;
}

/** Sonde choisie ; `entity_id` nul : elle n'existe plus. */
export interface HeatingProbe {
  entity_id: string | null;
  name: string | null;
}

/** Ce que font les vannes, sur un jour ou sur toute la période. Parts de 0 à 1. */
export interface ValveFigures {
  readings: number;
  nearly_closed_share: number | null;
  regulating_share: number | null;
  full_open_share: number | null;
  valve_median: number | null;
  cold_share: number | null;
}

export interface HeatingHead {
  head_id: string;
  name: string;
  target: Target;
  temperature_source: "head" | "room_sensor";
  reading: HeadReading;
  confidence: HeatingConfidence;
  days: number;
  coverage: number | null;
  setpoint: number | null;
  temperature: number | null;
  /** Température moins consigne, en °C. */
  gap: number | null;
  valve_mean: number | null;
  full_open_share: number | null;
  nearly_closed_share: number | null;
  short_share: number | null;
  /** La part de `short_share` où la pièce ne montait pas non plus ; absent d'une intégration plus ancienne. */
  stalled_share?: number | null;
  /** La pièce monte-t-elle quand les autres montent (contrat §3.7) ; `null` : non jugé. */
  no_rise?: { days: number; failed_days: string[]; not_heating: boolean } | null;
  /**
   * La tête suit-elle sa consigne (contrat §3.7). `days` nul : non jugée, `reasons` dit pourquoi ;
   * `null` : rien à juger ; absent d'une intégration plus ancienne.
   */
  regulation?: {
    code: "open_while_warm" | "closed_while_cold" | null;
    days: number;
    flagged_days: string[];
    reasons: string[];
  } | null;
  rise: { c_per_h: number | null; mornings: number; relay_checked: boolean };
  throttle_candidate: boolean;
  /** La tête connaît-elle la course de sa vanne, aujourd'hui ; `null` : elle ne le dit pas. */
  calibration?: "none" | "in_progress" | "found" | "lost" | null;
  /** Ce que lit la tête elle-même, même quand une sonde de pièce la remplace (2.12.0). */
  head_temperature?: number | null;
  /** Période ancienne, puis récente (2.12.0). */
  parts?: (ComparePart | null)[];
}

/** Chiffres d'un radiateur, ou d'une pièce, sur une des deux périodes (contrat §3.9). */
export interface ComparePart {
  valve_mean: number;
  gap: number;
  head_temperature: number | null;
}

export type ComparisonReading =
  | "uneven"
  | "no_spare"
  | "short_alike"
  | "harmless"
  | "even"
  | "all_open"
  | "not_confirmed"
  | "setpoints_differ"
  | "unknown";

/** `favoured` : le mieux servi ; `short` : l'autre. Une tête, ou la place d'une pièce. */
export interface Comparison<Id = string | number> {
  reading: ComparisonReading;
  favoured: Id | null;
  short: Id | null;
  doubts: string[];
}

/** Volume défini par l'utilisateur (contrat §3.10) : des radiateurs qui partagent le même air. */
export interface HeatingVolume {
  id: string;
  name: string;
  /** `room` : `id` de la pièce Danfoss du radiateur, le jour de l'enregistrement. */
  heads: { head_id: string; name: string; room: string }[];
}

/**
 * Un volume : une pièce Danfoss, ce qu'il en reste, ou un volume défini par l'utilisateur. Les
 * champs facultatifs manquent dans la réponse d'une intégration 2.12.0 : une pièce est un volume.
 */
export interface ComparedPlace extends Comparison<string> {
  /** `null` pour un volume défini par l'utilisateur. */
  target: Target | null;
  judged_heads: string[];
  setpoint: number | null;
  parts: (ComparePart | null)[];
  /** `id` du volume défini par l'utilisateur, `null` pour une pièce. */
  volume?: string | null;
  name?: string;
  head_ids?: string[];
  /** Radiateurs du volume que ce circuit n'a pas ; `known` : la tête existe ailleurs. */
  absent?: { head_id: string; name: string; known: boolean }[];
  /** Radiateurs qui ont changé de pièce Danfoss depuis ; ils restent dans le volume. */
  moved?: string[];
}

export interface Bottleneck {
  place: number;
  reading: "clear" | "sometimes";
  /** Part du temps comparé où ce lieu manquait de chaleur. */
  share: number;
  hours: number;
  days: number;
  held_days: number;
}

export interface HeatingComparisons {
  periods: [string[], string[]];
  rooms: ComparedPlace[];
  /** Les paires sans assez de mesures n'y sont pas. `by_head` : têtes d'une même pièce à sonde. */
  pairs: (Comparison<number> & { rooms: [number, number]; by_head?: boolean })[];
  /** Une pièce, ou celle qui peut céder puis celle qui manque ; le plus grand manque d'abord. */
  to_look_at: ([number] | [number, number])[];
  /** Pièces qui manquent de chaleur, sans lieu à leur comparer. */
  short_alone: number[];
  /**
   * Lieux qui manquent de chaleur pendant que la plupart des autres ont de la marge, le plus
   * souvent d'abord. Absent : intégration plus ancienne.
   */
  bottlenecks?: { compared: number; places: Bottleneck[] };
  /** Volumes dont plus aucun radiateur n'est connu. */
  lost_volumes?: { volume: string; name: string; heads: string[] }[];
  /** Le fichier des volumes est illisible : les pièces Danfoss ont servi. */
  volumes_unavailable?: boolean;
}

/** Ce que font les vannes à l'heure où les pièces doivent être prêtes (contrat §3.7). */
export interface HeatingMorning {
  /** `HH:MM`. */
  ready_at: string;
  mornings: number;
  tight_mornings: number;
  /** `null` : trop peu de matins pour le dire. */
  tight: boolean | null;
  full_open_share: number | null;
  cold_share: number | null;
  days: { day: string; full_open_share: number; cold_share: number; tight: boolean }[];
}

/** Réponse de `heating/analysis`. Jours au format `AAAA-MM-JJ`, températures en °C. */
export interface HeatingAnalysis {
  circuit: HeatingCircuit;
  window: {
    first_day: string;
    last_day: string;
    step: "15min" | "hour";
    recorder_keep_days: number;
  };
  occupancy: {
    days: string[];
    start_hour: number | null;
    end_hour: number | null;
    days_source: "request" | "setpoints" | "unknown";
    hours_source: "request" | "setpoints" | "unknown";
  };
  indicators: ValveFigures & {
    reading: CircuitReading;
    confidence: HeatingConfidence;
    judged_heads: number;
    excluded: { head_id: string; reason: string }[];
    short_heads: string[];
    /** Froids, vanne à fond, mais qui montent ; absent d'une intégration plus ancienne. */
    late_heads?: string[];
    days: HeatingDay[];
    /** Jours où la chaudière était sans doute arrêtée, mais comptés. */
    suspect_days: string[];
    /** Les mêmes, écartés d'office : absents de `occupancy.days` et des chiffres. */
    left_out_days: HeatingDay[];
    /** À l'heure où les pièces doivent être prêtes ; `null` : heure non donnée. */
    morning?: HeatingMorning | null;
    /** Jours froids et jours doux comparés ; `null` : pas de sonde du dehors (2.15.0). */
    slope?: HeatingSlope | null;
  };
  heads: HeatingHead[];
  /** Absent d'une intégration plus ancienne que cet écran. */
  comparisons?: HeatingComparisons;
  /** Sondes choisies (2.15.0) ; `null` : leur fichier est illisible. */
  probes?: { outdoor: HeatingProbe | null; water: HeatingProbe | null } | null;
  /** Heure « prêt à » gardée par Home Assistant (2.17.0) ; `null` : aucune. */
  ready_at?: string | null;
}

/** Demande de `heating/analysis` : un circuit OU des pièces. */
export interface HeatingRequest {
  circuit?: string;
  targets?: Target[];
  step: "15min" | "hour";
  period_days: number;
  days?: string[];
  exclude_days?: string[];
  start_hour?: number;
  end_hour?: number;
  /** `HH:MM` ; `null` : ne pas contrôler le matin ; absent : l'heure gardée par Home Assistant. */
  ready_at?: string | null;
}

/** Objet d'un réglage fait à la main (contrat §3.8) : un radiateur, ou la loi d'eau du circuit. */
export type ChangeKind = "radiator" | "curve";

/** Comparaison qui a motivé un réglage, à envoyer : un lieu (ses radiateurs) ou deux. */
export interface ComparisonFields {
  places: { name: string; heads: string[] }[];
  /** Un seul lieu : le radiateur le mieux servi, puis l'autre. */
  pair?: [string, string] | null;
}

/** La même, telle que le journal la garde. */
export interface NotedComparison {
  places: { name: string; heads: { head_id: string; name: string }[] }[];
  pair: [string, string] | null;
}

/** Champs saisis d'un réglage. Le circuit est celui d'un relais, OU des pièces choisies. */
export interface ChangeFields {
  kind: ChangeKind;
  at: string;
  circuit?: string;
  targets?: Target[];
  head?: string;
  value_before: string;
  value_after: string;
  note: string;
  exclude_days: string[];
  comparison?: ComparisonFields | null;
}

/** Un réglage du journal. Les noms sont ceux du jour de la saisie. */
export interface JournalChange {
  id: string;
  at: string;
  kind: ChangeKind;
  circuit: string | null;
  targets: Target[] | null;
  head_id: string | null;
  circuit_name: string | null;
  head_name: string | null;
  value_before: string;
  value_after: string;
  note: string;
  exclude_days: string[];
  /** Absente d'une intégration plus ancienne que cet écran. */
  comparison?: NotedComparison | null;
}

/** Les jours d'un côté du réglage, et leurs indicateurs (§3.7). */
export interface JournalSide {
  first_day: string;
  last_day: string;
  days: string[];
  start_hour: number | null;
  end_hour: number | null;
  left_out_days: string[];
  circuit: Omit<ValveFigures, "readings"> & {
    reading: CircuitReading;
    confidence: HeatingConfidence;
    judged_heads: number;
    short_heads: number;
    setpoint: number | null;
    suspect_days: string[];
  };
  /** `null` pour une loi d'eau, ou si le radiateur n'est plus dans le circuit. */
  head:
    | (Pick<
        HeatingHead,
        | "reading"
        | "confidence"
        | "days"
        | "temperature_source"
        | "setpoint"
        | "temperature"
        | "gap"
        | "valve_mean"
        | "full_open_share"
        | "short_share"
      > & { rise: number | null })
    | null;
}

/** Un côté de la comparaison d'origine. `key` : une tête, ou la place (0 ou 1) d'un des deux lieux. */
export interface SameSide extends Comparison {
  by_head: boolean;
  items: {
    key: string | number;
    setpoint: number | null;
    valve_mean: number;
    gap: number;
    head_temperature: number | null;
  }[];
  periods: [string[], string[]];
  /** Premier de `pair` moins second. */
  difference: Record<"valve_mean" | "gap" | "head_temperature", number | null> | null;
}

/** La comparaison qui a motivé le réglage, refaite avant et après (contrat §3.8). */
export interface SameComparison extends Pick<NotedComparison, "places"> {
  /** Peut n'être pas celui du réglage : il lui faut un jour de plus par côté. */
  step: "15min" | "hour";
  pair: [string | number, string | number] | null;
  before: SameSide | null;
  after: SameSide | null;
  /** Têtes laissées hors des deux côtés, faute d'être lues sur l'un des deux. */
  left_out: string[];
  status: "comparable" | "not_attributable" | "unknown";
  confidence: HeatingConfidence;
}

/** Réponse de `heating/journal/compare`. */
export interface JournalComparison {
  change_id: string;
  step: "15min" | "hour";
  status: "comparable" | "not_attributable" | "unknown";
  confidence: HeatingConfidence;
  before: JournalSide;
  /** `null` : aucun jour complet depuis le réglage. */
  after: JournalSide | null;
  /** Autres réglages du même circuit dans les jours comparés, ou le même jour. */
  other_changes: string[];
  /** Un côté a été raccourci pour laisser un autre réglage dehors. */
  cut: boolean;
  /** Dernier jour qui peut encore s'ajouter au côté « après ». */
  more_until: string | null;
  recorder_keep_days: number;
  comparison?: SameComparison | null;
}
