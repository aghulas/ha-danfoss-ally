/**
 * Logique pure de la carte pièce (axe D). Aucune dépendance au DOM ni à Home
 * Assistant : testable par Vitest. La carte n'écrit QUE via des services déjà
 * validés (contrat §8.1) ; ce module décide seulement QUAND proposer une action.
 */
import type { HeadState, Room } from "./types";

/** Modes où le thermostat de pièce accepte une écriture de consigne (R3, climate). */
export const ADJUSTABLE_MODES: ReadonlySet<string> = new Set(["at_home", "leaving_home"]);

/** Pas de consigne (°C), aligné sur le thermostat (contrat §3). */
export const SETPOINT_STEP = 0.5;

/** Seuil de batterie faible (%), partagé avec les climates hors Ally (carte par zone). */
export const LOW_BATTERY_PERCENT = 10;

/** Une tête est en batterie faible si un défaut E14/E15 est posé, ou batterie ≤ 10 %. */
export function isLowBattery(head: Pick<HeadState, "battery" | "faults">): boolean {
  if ((head.faults ?? []).some((f) => f.code === "E14" || f.code === "E15")) {
    return true;
  }
  return head.battery != null && head.battery <= LOW_BATTERY_PERCENT;
}

/**
 * La consigne de la pièce est-elle réglable depuis la carte ? Vrai seulement si le
 * produit est vérifié, l'entité climate connue, le mode confort/réduit et une
 * consigne présente — sinon le thermostat refuserait proprement (on n'affiche pas
 * un bouton qui ment).
 */
export function canAdjustSetpoint(room: Room): boolean {
  return Boolean(
    room.writable &&
      room.climate_entity_id &&
      room.mode &&
      ADJUSTABLE_MODES.has(room.mode) &&
      room.setpoint != null,
  );
}

/** Consigne suivante après un pas (± SETPOINT_STEP), arrondie au pas. */
export function steppedSetpoint(current: number, direction: 1 | -1): number {
  const next = current + direction * SETPOINT_STEP;
  return Math.round(next / SETPOINT_STEP) * SETPOINT_STEP;
}

/** Consigne demandée avec ±, que la lecture de la pièce ne montre pas encore. */
export interface SetpointRequest {
  value: number;
  /** Consignes lues ou demandées avant : les relire ne dit rien du sort de la demande. */
  before: readonly number[];
}

/** Demande `value` quand la pièce montre `current`, à la suite d'une demande encore en attente. */
export function requestSetpoint(
  pending: SetpointRequest | null,
  current: number,
  value: number,
): SetpointRequest {
  return { value, before: [...(pending ? [...pending.before, pending.value] : []), current] };
}

/** La lecture répond à la demande : elle la montre, ou une autre consigne est passée depuis. */
export function requestAnswered(
  request: SetpointRequest,
  setpoint: number | null | undefined,
): boolean {
  return setpoint != null && (setpoint === request.value || !request.before.includes(setpoint));
}

const HOLIDAY_MODES: ReadonlySet<string> = new Set(["holiday", "holiday_sat"]);

/** Mode à afficher pour une tête : le sien, sinon celui de sa pièce (tête Zigbee2MQTT). */
export function headMode(
  head: Pick<HeadState, "mode_displayed">,
  room: Pick<Room, "mode"> | null | undefined,
): string | null {
  return head.mode_displayed ?? room?.mode ?? null;
}

/**
 * Tête tenue en consigne fixe par les vacances de sa pièce : le coordinateur sort une tête
 * Zigbee2MQTT de son programme pour la durée des vacances, c'est voulu. Une tête Danfoss
 * (qui a son propre mode) n'est jamais concernée.
 */
export function heldByHoliday(
  head: Pick<HeadState, "mode_displayed" | "schedule_active">,
  room: Pick<Room, "mode"> | null | undefined,
): boolean {
  return (
    head.schedule_active === false &&
    head.mode_displayed === null &&
    HOLIDAY_MODES.has(room?.mode ?? "")
  );
}

/**
 * Une tête de la pièce ne suit plus son programme (propose « revenir au programme », R4).
 * Pas pendant les vacances d'une pièce Zigbee : ce geste l'en ferait sortir.
 */
export function roomNeedsRestore(room: Room): boolean {
  return room.heads.some((h) => h.schedule_active === false && !heldByHoliday(h, room));
}
