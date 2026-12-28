/**
 * Accès aux commandes WebSocket de l'intégration (contrat §5.3).
 *
 * Règle du contrat : l'interface n'appelle QUE ces commandes, jamais le cloud. Seule autre
 * lecture : l'historique et les statistiques de Home Assistant (`history-data.ts`, §8.4).
 * Les commandes `info` et `rooms` ne seront implémentées qu'au lot 2 ; en leur
 * absence, ces fonctions se dégradent proprement (null / liste vide) au lieu de
 * remonter une erreur bloquante.
 */
import type {
  ChangeFields,
  DayKey,
  FleetOverview,
  HassLike,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingRequest,
  HeatingVolume,
  Info,
  JournalChange,
  JournalComparison,
  Room,
  Schedule,
  Target,
  TimeRange,
  ValidateResponse,
  WriteJob,
} from "./types";

/** Récupère la version/les droits côté serveur, ou `null` si la commande manque. */
export async function fetchInfo(hass: HassLike): Promise<Info | null> {
  try {
    return await hass.callWS<Info>({ type: "danfoss_ally_cloud/info" });
  } catch {
    return null;
  }
}

/** « Salle #2 » avant « Salle #10 ». */
const naturalOrder = new Intl.Collator(undefined, { numeric: true });

let tickets = 0;

/** Rang d'une lecture, pris à son départ : une réponse plus ancienne ne remplace pas une plus récente. */
export const readTicket = (): number => (tickets += 1);

/** Liste les pièces, têtes rangées par nom, ou `[]` si la commande manque (lot 2 non déployé). */
export async function fetchRooms(hass: HassLike): Promise<Room[]> {
  return (await readRooms(hass)) ?? [];
}

/** Comme `fetchRooms`, mais un échec donne `null` : à ne pas confondre avec « aucune pièce ». */
export async function readRooms(hass: HassLike): Promise<Room[] | null> {
  try {
    const res = await hass.callWS<{ rooms?: Room[] }>({
      type: "danfoss_ally_cloud/rooms",
    });
    return (res?.rooms ?? []).map((room) => ({
      ...room,
      heads: [...(room.heads ?? [])].sort((a, b) => naturalOrder.compare(a.name, b.name)),
    }));
  } catch {
    return null;
  }
}

/**
 * Vue d'ensemble de la flotte (contrat §5.3 `overview`, §3.6). Renvoie `null` si
 * la commande manque (backend 0.5.x) ou échoue : le panneau se dégrade proprement.
 */
export async function fetchOverview(hass: HassLike): Promise<FleetOverview | null> {
  try {
    return await hass.callWS<FleetOverview>({ type: "danfoss_ally_cloud/overview" });
  } catch {
    return null;
  }
}

/** Retrouve une pièce par son `group_id`, ou `undefined`. */
export function pickRoom(rooms: Room[], roomId: string | undefined): Room | undefined {
  if (!roomId) {
    return undefined;
  }
  return rooms.find((room) => room.id === roomId);
}

/**
 * Lit le programme d'une cible (contrat §5.3 `schedule/get`). `refresh` force une
 * relecture côté cloud. Renvoie `null` si la commande manque (lot 2 non déployé) ou
 * échoue : la carte se dégrade proprement.
 */
export async function fetchSchedule(
  hass: HassLike,
  target: Target,
  refresh = false,
): Promise<Schedule | null> {
  try {
    return await hass.callWS<Schedule>({
      type: "danfoss_ally_cloud/schedule/get",
      target,
      refresh,
    });
  } catch {
    return null;
  }
}

/** Erreur typée d'une commande d'écriture (code stable du contrat §5.4). */
export class ScheduleCommandError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "ScheduleCommandError";
  }
}

function toCommandError(err: unknown): ScheduleCommandError {
  // Home Assistant renvoie `{ code, message }` sur un échec de commande WS.
  if (err && typeof err === "object" && "code" in err) {
    const e = err as { code?: unknown; message?: unknown };
    return new ScheduleCommandError(
      typeof e.code === "string" ? e.code : "unknown",
      typeof e.message === "string" ? e.message : String(e.code),
    );
  }
  return new ScheduleCommandError("unknown", err instanceof Error ? err.message : String(err));
}

/**
 * Valide un ensemble de jours côté serveur (contrat §5.3 `schedule/validate`).
 * Renvoie `null` si la commande manque : l'interface retombe alors sur sa
 * validation locale (R1 portée en TS).
 */
export async function validateSchedule(
  hass: HassLike,
  days: Partial<Record<DayKey, TimeRange[]>>,
): Promise<ValidateResponse | null> {
  try {
    return await hass.callWS<ValidateResponse>({
      type: "danfoss_ally_cloud/schedule/validate",
      days,
    });
  } catch {
    return null;
  }
}

/**
 * Écrit les jours fournis (contrat §5.3 `schedule/set`, administrateur). Lève une
 * `ScheduleCommandError` au code stable en cas de refus (droits, R1, cloud…).
 */
export async function setSchedule(
  hass: HassLike,
  target: Target,
  days: Partial<Record<DayKey, TimeRange[]>>,
): Promise<WriteJob> {
  try {
    return await hass.callWS<WriteJob>({
      type: "danfoss_ally_cloud/schedule/set",
      target,
      days,
    });
  } catch (err) {
    throw toCommandError(err);
  }
}

/** Réécrit les sept jours puis publie `at_home` (contrat §5.3 `schedule/restore`, R4). */
export async function restoreSchedule(hass: HassLike, target: Target): Promise<WriteJob> {
  try {
    return await hass.callWS<WriteJob>({
      type: "danfoss_ally_cloud/schedule/restore",
      target,
    });
  } catch (err) {
    throw toCommandError(err);
  }
}

/**
 * S'abonne au flux des lots d'écriture (contrat §5.3 `jobs/subscribe`). Renvoie
 * une fonction de désabonnement. Sans connexion WS (démo, tests), l'abonnement
 * ne fait rien et la fonction renvoyée est un no-op.
 */
export async function subscribeJobs(
  hass: HassLike,
  callback: (job: WriteJob) => void,
): Promise<() => void> {
  if (!hass.connection) {
    return () => {};
  }
  try {
    return await hass.connection.subscribeMessage<WriteJob>(callback, {
      type: "danfoss_ally_cloud/jobs/subscribe",
    });
  } catch {
    return () => {};
  }
}

/** Réponse de `sensor/set_room` : la demande est partie vers le pont, pas encore appliquée. */
export interface SensorRoomSent {
  sensor: string;
  room_id: string | null;
  status: "sent";
}

/**
 * Demande au pont de placer un capteur de pièce dans une pièce Danfoss (`roomId`), ou de
 * l'en retirer (`null`) (contrat companion §3, `sensor/set_room`, administrateur).
 * ⚠ Change la mesure sur laquelle les têtes de la pièce régulent. Lève une
 * `ScheduleCommandError` au code stable en cas de refus ; un succès veut dire « envoyé ».
 */
export async function setSensorRoom(
  hass: HassLike,
  sensor: string,
  roomId: string | null,
): Promise<SensorRoomSent> {
  try {
    return await hass.callWS<SensorRoomSent>({
      type: "danfoss_ally_cloud/sensor/set_room",
      sensor,
      room_id: roomId,
    });
  } catch (err) {
    throw toCommandError(err);
  }
}

/** Réponse de `relay/link_room` : la demande est partie vers le pont, pas encore appliquée. */
export interface RelayLinkSent {
  relay: string;
  room_id: string;
  linked: boolean;
  status: "sent";
}

/**
 * Demande au pont de lier / délier une pièce d'un relais (contrat companion §3,
 * `relay/link_room`, administrateur). ⚠ Change la demande de chauffe de la chaudière.
 * Lève une `ScheduleCommandError` au code stable en cas de refus ; un succès veut dire
 * « envoyé » : le nouvel état n'existe qu'une fois relu dans `overview`.
 */
export async function linkRelayRoom(
  hass: HassLike,
  relay: string,
  roomId: string,
  linked: boolean,
): Promise<RelayLinkSent> {
  try {
    return await hass.callWS<RelayLinkSent>({
      type: "danfoss_ally_cloud/relay/link_room",
      relay,
      room_id: roomId,
      linked,
    });
  } catch (err) {
    throw toCommandError(err);
  }
}

/**
 * Circuits de chauffage connus par les relais (contrat §3.7). Contrairement aux autres
 * lectures, un échec lève une `ScheduleCommandError` : l'onglet doit dire pourquoi.
 */
export async function fetchCircuits(hass: HassLike): Promise<HeatingCircuit[]> {
  try {
    const res = await hass.callWS<{ circuits?: HeatingCircuit[] }>({
      type: "danfoss_ally_cloud/heating/circuits",
    });
    return res?.circuits ?? [];
  } catch (err) {
    throw toCommandError(err);
  }
}

/**
 * Indicateurs d'un circuit (contrat §3.7), comparés selon les volumes de l'utilisateur (§3.10).
 * Lecture lente : l'enregistreur est relu en entier.
 */
export async function fetchHeatingAnalysis(
  hass: HassLike,
  request: HeatingRequest,
): Promise<HeatingAnalysis> {
  const message = { type: "danfoss_ally_cloud/heating/analysis", ...request };
  try {
    return await hass.callWS<HeatingAnalysis>({ ...message, volumes: true });
  } catch (err) {
    const refused = toCommandError(err);
    if (refused.code !== "invalid_format") {
      throw refused;
    }
  }
  // Intégration d'avant les volumes (mise à jour sans redémarrage) : elle refuse ce champ.
  try {
    return await hass.callWS<HeatingAnalysis>(message);
  } catch (err) {
    throw toCommandError(err);
  }
}

/** Définit un volume, ou change celui donné (administrateur). Ne change aucune pièce Danfoss. */
export async function saveVolume(
  hass: HassLike,
  fields: Pick<HeatingRequest, "circuit" | "targets"> & {
    volume?: string;
    name: string;
    heads: string[];
  },
): Promise<HeatingVolume> {
  try {
    const res = await hass.callWS<{ volume: HeatingVolume }>({
      type: "danfoss_ally_cloud/heating/volumes/save",
      ...fields,
    });
    return res.volume;
  } catch (err) {
    throw toCommandError(err);
  }
}

/** Rend à leur pièce Danfoss les radiateurs de ces volumes (administrateur). */
export async function deleteVolumes(hass: HassLike, volumes: string[]): Promise<void> {
  try {
    await hass.callWS({ type: "danfoss_ally_cloud/heating/volumes/delete", volumes });
  } catch (err) {
    throw toCommandError(err);
  }
}

/**
 * Choisit les sondes du dehors et de l'eau, et l'heure « prêt à » (administrateur) ; `null` n'en garde aucune, un champ
 * absent ne change pas. Ne règle rien dans le chauffage.
 */
export async function saveProbes(
  hass: HassLike,
  fields: Pick<HeatingRequest, "circuit" | "targets"> & {
    outdoor?: string | null;
    water?: string | null;
    ready_at?: string | null;
  },
): Promise<void> {
  try {
    await hass.callWS({ type: "danfoss_ally_cloud/heating/probes/save", ...fields });
  } catch (err) {
    throw toCommandError(err);
  }
}

const JOURNAL = "danfoss_ally_cloud/heating/journal";

/** Appelle une commande du journal des réglages ; un refus lève une `ScheduleCommandError`. */
async function callJournal<T>(
  hass: HassLike,
  command: "" | "/add" | "/update" | "/delete" | "/compare",
  fields: object = {},
): Promise<T> {
  try {
    return await hass.callWS<T>({ type: `${JOURNAL}${command}`, ...fields });
  } catch (err) {
    throw toCommandError(err);
  }
}

/** Réglages notés à la main (contrat §3.8), du plus récent au plus ancien. */
export async function fetchJournal(hass: HassLike): Promise<JournalChange[]> {
  return (await callJournal<{ changes: JournalChange[] }>(hass, "")).changes;
}

/** Note un réglage, ou corrige celui donné (administrateur). N'écrit que dans le journal. */
export async function saveChange(
  hass: HassLike,
  fields: ChangeFields,
  change?: string,
): Promise<JournalChange> {
  const res = await (change
    ? callJournal<{ change: JournalChange }>(hass, "/update", { ...fields, change })
    : callJournal<{ change: JournalChange }>(hass, "/add", fields));
  return res.change;
}

/** Supprime un réglage du journal (administrateur). */
export async function deleteChange(hass: HassLike, change: string): Promise<void> {
  await callJournal(hass, "/delete", { change });
}

/** Avant / après un réglage. Lecture lente : l'historique est relu. */
export async function compareChange(hass: HassLike, change: string): Promise<JournalComparison> {
  return callJournal<JournalComparison>(hass, "/compare", { change });
}
