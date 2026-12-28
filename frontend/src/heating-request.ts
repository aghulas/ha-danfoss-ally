/**
 * Choix de l'utilisateur pour les onglets « Équilibrage » et « Loi d'eau » (contrat §8.5) :
 * circuit ou pièces, période, jours, heures, et la demande `heating/analysis` qui en sort.
 * Logique pure.
 */
import { isSingleHead } from "./fleet";
import type {
  FleetOverview,
  FleetRoom,
  HeatingAnalysis,
  HeatingCircuit,
  HeatingRequest,
  Target,
} from "./types";

export const HEATING_PERIODS = [7, 14, 28] as const;
export type HeatingPeriod = (typeof HEATING_PERIODS)[number];

export interface HeatingChoice {
  /** `id` du circuit ; `null` : les pièces choisies à la main. */
  circuit: string | null;
  /** Pièces choisies (`id` de la vue d'ensemble). */
  rooms: readonly string[];
  period: HeatingPeriod;
  step: "15min" | "hour";
  /** Jours donnés à la main, à la place de ceux trouvés dans les consignes. */
  days: readonly string[] | null;
  exclude: readonly string[];
  hours: { start: number; end: number } | null;
  /**
   * Heure (`HH:MM`) où les pièces doivent être prêtes, pour cette visite ; `null` : le matin n'est
   * pas contrôlé ; absente : celle que garde Home Assistant.
   */
  ready?: string | null;
}

export const DEFAULT_CHOICE: HeatingChoice = {
  circuit: null,
  rooms: [],
  period: 14,
  step: "15min",
  days: null,
  exclude: [],
  hours: null,
};

/** Cible d'une pièce : son groupe, ou sa seule tête quand elle n'a pas de groupe. */
export function targetOf(room: FleetRoom): Target {
  return isSingleHead(room)
    ? { type: "device", id: room.head_id ?? room.id }
    : { type: "room", id: room.id };
}

/** Le circuit a au moins une pièce dont les têtes sont connues : il peut être analysé. */
export function usable(circuit: HeatingCircuit): boolean {
  return circuit.rooms.length > 0;
}

/** Demande à envoyer, ou `null` quand il manque un choix (aucun circuit lisible, aucune pièce). */
export function buildRequest(
  choice: HeatingChoice,
  circuits: readonly HeatingCircuit[],
  overview: FleetOverview | null,
): HeatingRequest | null {
  const what: Pick<HeatingRequest, "circuit" | "targets"> = {};
  if (choice.circuit !== null) {
    const circuit = circuits.find((c) => c.id === choice.circuit);
    if (!circuit || !usable(circuit)) {
      return null;
    }
    what.circuit = choice.circuit;
  } else {
    const wanted = new Set(choice.rooms);
    const rooms = (overview?.homes ?? []).flatMap((h) => h.rooms).filter((r) => wanted.has(r.id));
    if (rooms.length === 0) {
      return null;
    }
    what.targets = rooms.map(targetOf);
  }
  return {
    ...what,
    step: choice.step,
    period_days: choice.period,
    ...(choice.days ? { days: [...choice.days] } : {}),
    ...(choice.exclude.length > 0 ? { exclude_days: [...choice.exclude] } : {}),
    ...(choice.hours ? { start_hour: choice.hours.start, end_hour: choice.hours.end } : {}),
    ...(choice.ready !== undefined ? { ready_at: choice.ready } : {}),
  };
}

/** `HH:MM` valide, ou `null`. */
export function readyTime(value: string | null | undefined): string | null {
  return value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

const READY_KEY = "danfoss-ally-heating-ready";

/**
 * Heure « prêt à » qu'un navigateur gardait lui-même avant la 2.17.0. Elle sert tant que Home
 * Assistant n'en garde pas ; plus rien n'y est écrit.
 */
export function browserReady(): string | undefined {
  try {
    return readyTime(globalThis.localStorage?.getItem(READY_KEY)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function forgetBrowserReady(): void {
  try {
    globalThis.localStorage?.removeItem(READY_KEY);
  } catch {
    // Stockage refusé par le navigateur : il n'y avait rien à oublier.
  }
}

/** Heure qui vaut pour l'analyse affichée : celle de la visite, sinon celle de Home Assistant. */
export function readyOf(choice: HeatingChoice, analysis: HeatingAnalysis): string | null {
  return choice.ready !== undefined ? choice.ready : (analysis.ready_at ?? null);
}

/** `AAAA-MM-JJ` à minuit, heure du navigateur (`new Date("…")` le lirait en temps universel). */
export function localDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d);
}

function isoDay(date: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Tous les jours de la période lue, y compris ceux qui n'ont pas servi. */
export function windowDays(window: HeatingAnalysis["window"]): string[] {
  const out: string[] = [];
  const last = localDay(window.last_day).getTime();
  for (const d = localDay(window.first_day); d.getTime() <= last; d.setDate(d.getDate() + 1)) {
    out.push(isoDay(d));
  }
  return out;
}

export function isWeekday(day: string): boolean {
  return ![0, 6].includes(localDay(day).getDay());
}

/**
 * Choix qui garde exactement les jours cochés. Tant qu'ils font partie des jours trouvés dans
 * les consignes, on se contente d'exclure les autres : les jours suivants seront trouvés seuls.
 * Sinon les jours sont donnés un par un.
 */
export function chooseDays(
  choice: HeatingChoice,
  occupancy: HeatingAnalysis["occupancy"],
  selected: readonly string[],
): HeatingChoice {
  const kept = new Set(selected);
  if (choice.days === null) {
    const found = new Set([...occupancy.days, ...choice.exclude]);
    if (selected.every((d) => found.has(d))) {
      return { ...choice, exclude: [...found].filter((d) => !kept.has(d)).sort() };
    }
  }
  return { ...choice, days: [...kept].sort(), exclude: [] };
}

/** Ce qui manque à une saisie de jours et d'heures avant de pouvoir l'appliquer. */
export type SettingsProblem = "days" | "hours_needed" | "hours_pair" | "hours_order";

export function settingsProblem(
  selected: readonly string[],
  start: number | null,
  end: number | null,
  hoursKnown: boolean,
): SettingsProblem | null {
  if (selected.length === 0) {
    return "days";
  }
  if ((start === null) !== (end === null)) {
    return "hours_pair";
  }
  if (start === null || end === null) {
    return hoursKnown ? null : "hours_needed";
  }
  return start < end ? null : "hours_order";
}
