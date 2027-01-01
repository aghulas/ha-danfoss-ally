/**
 * Lecture des indicateurs de chauffage (contrat §3.7) pour l'écran : classement des radiateurs,
 * jours, et clés de texte. Logique pure : les codes viennent de l'intégration, rien n'est rejugé
 * ici. Un code inconnu (intégration plus récente) garde un texte neutre.
 */
import type { StringKey } from "./localize";
import type {
  CircuitReading,
  HeadReading,
  HeatingAnalysis,
  HeatingConfidence,
  HeatingDay,
  HeatingHead,
} from "./types";

/** Classes de radiateurs, de la plus pressante à la moins pressante. */
export const HEAD_GROUPS = ["net", "sometimes", "late", "check", "ample", "normal", "off", "unknown"] as const;
export type HeadGroup = (typeof HEAD_GROUPS)[number];

const GROUP_OF: Record<HeadReading, HeadGroup> = {
  short_net: "net",
  short_sometimes: "sometimes",
  catching_up: "late",
  always_open: "check",
  closed_setpoint_unknown: "check",
  well_served: "ample",
  normal: "normal",
  not_heated: "off",
  unknown: "unknown",
};

export function groupOf(head: Pick<HeatingHead, "reading">): HeadGroup {
  return GROUP_OF[head.reading] ?? "unknown";
}

/** Le radiateur manque de chaleur, nettement ou par moments. */
export function isShort(head: Pick<HeatingHead, "reading">): boolean {
  const group = groupOf(head);
  return group === "net" || group === "sometimes";
}

/**
 * L'écart à la consigne est fiable. Il ne l'est pas sans lecture (l'intégration donne parfois un
 * écart tiré de quelques heures) ni avec une température suspecte (tête couverte ou mal placée).
 */
function measured(head: HeatingHead): boolean {
  return (
    head.gap !== null &&
    groupOf(head) !== "unknown" &&
    head.confidence.level !== "none" &&
    !head.confidence.reasons.includes("suspect_temperature")
  );
}

/** Degrés manquants (consigne moins mesure) d'un radiateur en manque ; `null` : on ne sait pas. */
function missingOf(head: HeatingHead): number | null {
  return isShort(head) && measured(head) ? Math.max(0, -head.gap!) : null;
}

/** Les manques d'abord, puis les autres classes, puis tout ce qui n'a pas de mesure fiable. */
function rankOf(head: HeatingHead): number {
  if (isShort(head)) {
    return 0;
  }
  const group = HEAD_GROUPS.indexOf(groupOf(head));
  return measured(head) ? group : HEAD_GROUPS.length + group;
}

interface Place {
  rank: number;
  missing: number | null;
  group: number;
  name: string;
  id: string;
}

/** À rang égal : le plus de degrés manquants, l'inconnu après, la classe, le nom (#2 avant #10). */
function byPlace(a: Place, b: Place): number {
  return (
    a.rank - b.rank ||
    (b.missing ?? -1) - (a.missing ?? -1) ||
    a.group - b.group ||
    a.name.localeCompare(b.name, undefined, { numeric: true }) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

const placeOf = (head: HeatingHead): Place => ({
  rank: rankOf(head),
  missing: missingOf(head),
  group: HEAD_GROUPS.indexOf(groupOf(head)),
  name: head.name,
  id: head.head_id,
});

export interface HeatingRoom {
  id: string;
  name: string;
  /** Au moins un radiateur manque de chaleur. */
  short: boolean;
  /** Plus grand manque parmi ses radiateurs en manque, en °C ; `null` : aucun n'est fiable. */
  missing: number | null;
  heads: HeatingHead[];
}

/**
 * Radiateurs par pièce, la pièce à qui il manque le plus de degrés d'abord. Une pièce prend la
 * place de son radiateur le plus pressant : un voisin bien servi ne cache pas un manque.
 */
export function groupRooms(analysis: Pick<HeatingAnalysis, "circuit" | "heads">): HeatingRoom[] {
  const key = (target: HeatingHead["target"]): string => `${target.type}:${target.id}`;
  const names = new Map(analysis.circuit.rooms.map((r) => [key(r.target), r.name]));
  const byRoom = new Map<string, HeatingHead[]>();
  for (const head of analysis.heads) {
    const id = key(head.target);
    byRoom.set(id, [...(byRoom.get(id) ?? []), head]);
  }
  return [...byRoom]
    .map(([id, members]) => {
      const heads = members
        .map((head) => ({ head, place: placeOf(head) }))
        .sort((a, b) => byPlace(a.place, b.place));
      const first = heads[0]!;
      const name = names.get(id) ?? first.head.name;
      const { missing } = first.place;
      const room: HeatingRoom = {
        id,
        name,
        short: isShort(first.head),
        missing,
        heads: heads.map((h) => h.head),
      };
      return { room, place: { ...first.place, name, id } };
    })
    .sort((a, b) => byPlace(a.place, b.place))
    .map(({ room }) => room);
}

const HEAD_TEXT: Record<HeadReading, StringKey> = {
  short_net: "heat_read_short_net",
  short_sometimes: "heat_read_short_sometimes",
  catching_up: "heat_read_catching_up",
  always_open: "heat_read_always_open",
  closed_setpoint_unknown: "heat_read_closed",
  well_served: "heat_read_well_served",
  normal: "heat_read_normal",
  not_heated: "heat_read_not_heated",
  unknown: "heat_read_unknown",
};

export function headText(head: Pick<HeatingHead, "reading">): StringKey {
  return HEAD_TEXT[head.reading] ?? "heat_read_unknown";
}

/** Ce qu'il faut vérifier sur place, ou `null` s'il n'y a rien à faire. */
export function headCheck(head: Pick<HeatingHead, "reading" | "throttle_candidate">): StringKey | null {
  switch (head.reading) {
    case "short_net":
    case "short_sometimes":
      return "heat_check_short";
    case "catching_up":
      return "heat_check_late";
    case "always_open":
      return "heat_check_always_open";
    case "closed_setpoint_unknown":
      return "heat_check_closed";
    case "well_served":
      return head.throttle_candidate ? "heat_check_throttle" : null;
    default:
      return null;
  }
}

/** La tête dit ne pas connaître la course de sa vanne : à vérifier avant de croire son ouverture. */
export function calibrationDoubt(head: Pick<HeatingHead, "confidence">): boolean {
  return head.confidence.reasons.includes("valve_not_calibrated");
}

/** Jours où la pièce n'a pas monté, sur les jours où l'on pouvait le voir ; `null` : rien à signaler. */
export function notHeating(head: Pick<HeatingHead, "no_rise">): { failed: number; days: number } | null {
  const told = head.no_rise;
  return told?.not_heating ? { failed: told.failed_days.length, days: told.days } : null;
}

const REGULATION_TEXT: Record<string, StringKey> = {
  open_while_warm: "heat_check_reg_open",
  closed_while_cold: "heat_check_reg_closed",
};

export interface RegulationNotice {
  text: StringKey;
  flagged: number;
  days: number;
  /** L'autre signe a été vu aussi. */
  both: boolean;
  /** Jugée sur une sonde de pièce, et non sur la mesure de la tête. */
  sensor: boolean;
}

/** La tête ne semble pas suivre sa consigne ; `null` : rien à signaler, ou non jugée. */
export function notRegulating(head: Pick<HeatingHead, "regulation">): RegulationNotice | null {
  const told = head.regulation;
  const text = told?.code ? REGULATION_TEXT[told.code] : undefined;
  return told && text
    ? {
        text,
        flagged: told.flagged_days.length,
        days: told.days,
        both: told.reasons.some((r) => r in REGULATION_TEXT),
        sensor: !told.reasons.includes("no_room_sensor"),
      }
    : null;
}

/** Têtes chauffées dont on ne peut pas dire si elles suivent leur consigne. */
export function regulationUnknown(heads: readonly Pick<HeatingHead, "regulation" | "reading">[]): number {
  return heads.filter(
    (h) => h.regulation !== undefined && h.reading !== "not_heated" && !h.regulation?.days,
  ).length;
}

const CIRCUIT_TEXT: Record<CircuitReading, { title: StringKey; text: StringKey }> = {
  water_too_hot: { title: "heat_curve_hot", text: "heat_curve_hot_text" },
  water_too_hot_by_day: { title: "heat_curve_hot_day", text: "heat_curve_hot_day_text" },
  water_too_cold: { title: "heat_curve_cold", text: "heat_curve_cold_text" },
  imbalance: { title: "heat_curve_imbalance", text: "heat_curve_imbalance_text" },
  no_clear_sign: { title: "heat_curve_none", text: "heat_curve_none_text" },
  unknown: { title: "heat_curve_unknown", text: "heat_curve_unknown_text" },
};

export function circuitText(reading: CircuitReading): { title: StringKey; text: StringKey } {
  return CIRCUIT_TEXT[reading] ?? CIRCUIT_TEXT.unknown;
}

const REASON_TEXT: Record<string, StringKey> = {
  few_days: "heat_why_few_days",
  gaps: "heat_why_gaps",
  setpoint_not_read: "heat_why_setpoint_not_read",
  suspect_temperature: "heat_why_suspect_temperature",
  temperature_near_radiator: "heat_why_near_radiator",
  many_heads_excluded: "heat_why_many_excluded",
  hourly_means: "heat_why_hourly",
  suspect_days: "heat_why_suspect_days",
  valve_not_calibrated: "heat_why_calibration",
  morning_not_checked: "heat_why_morning",
  no_room_sensor: "heat_why_no_sensor",
  outdoor_and_water_temperature_unknown: "heat_why_no_water",
  outdoor_temperature_unknown: "heat_why_no_outdoor",
  water_temperature_unknown: "heat_why_no_water_only",
  not_verified_on_site: "heat_why_not_verified",
  occupancy_unknown: "heat_why_occupancy",
  no_valve_history: "heat_why_no_valve",
  no_temperature_history: "heat_why_no_temperature",
  not_enough_data: "heat_why_not_enough",
  too_few_heads: "heat_why_too_few_heads",
  not_heated: "heat_read_not_heated",
  heads_left_out: "jrn_why_heads_left_out",
  volumes_changed: "jrn_why_volumes",
  volumes_unavailable: "jrn_why_volumes_file",
  weather_not_corrected: "jrn_why_weather",
  setpoint_changed: "jrn_why_setpoint",
  sensor_changed: "jrn_why_sensor",
  heads_changed: "jrn_why_heads",
  other_change: "jrn_why_other",
  days_left_out: "jrn_why_left_out",
  too_early: "jrn_why_early",
  before_unknown: "jrn_why_before",
  after_unknown: "jrn_why_after",
};

export function reasonText(reason: string): StringKey {
  return REASON_TEXT[reason] ?? "heat_why_other";
}

const ERROR_TEXT: Record<string, StringKey> = {
  unknown_command: "heat_err_old",
  // Un champ que l'intégration ne connaît pas encore.
  invalid_format: "heat_err_old",
  unauthorized: "heat_err_rights",
  not_admin: "heat_err_rights",
  recorder_unavailable: "heat_err_recorder",
  invalid_period: "heat_err_period",
  unknown_target: "heat_err_target",
  grouped_device: "heat_err_target",
  journal_unavailable: "jrn_err_file",
  journal_not_saved: "jrn_err_disk",
  unknown_change: "jrn_err_gone",
  invalid_date: "jrn_problem_date",
  missing_value: "jrn_problem_value",
  invalid_comparison: "jrn_err_comparison",
  volumes_unavailable: "heat_vol_err_file",
  volumes_not_saved: "jrn_err_disk",
  probes_unavailable: "heat_probe_err_file",
  probes_not_saved: "jrn_err_disk",
  unknown_sensor: "heat_probe_err_gone",
  not_a_temperature: "heat_probe_err_kind",
  unknown_volume: "heat_vol_err_gone",
  missing_name: "heat_vol_err_name",
  name_taken: "heat_vol_err_taken",
};

/** Phrase d'un code d'erreur (§5.4) des commandes `heating/*`. */
export function errorKey(code: string): StringKey {
  return ERROR_TEXT[code] ?? "heat_err_other";
}

const LEVEL_TEXT: Record<HeatingConfidence["level"], StringKey> = {
  none: "heat_level_none",
  low: "heat_level_low",
  medium: "heat_level_medium",
};

export function levelText(level: HeatingConfidence["level"]): StringKey {
  return LEVEL_TEXT[level] ?? "heat_level_low";
}

/** Vitesse de montée médiane du circuit, pour comparer ; `null` sous trois radiateurs mesurés. */
export function medianRise(heads: readonly HeatingHead[]): number | null {
  const all = heads
    .map((h) => h.rise.c_per_h)
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  if (all.length < 3) {
    return null;
  }
  const mid = all.length >> 1;
  return all.length % 2 ? all[mid]! : (all[mid - 1]! + all[mid]!) / 2;
}

export interface CurveDay {
  day: string;
  /** `null` : jour occupé, mais aucun radiateur jugé n'a de mesure. */
  figures: HeatingDay | null;
  suspect: boolean;
}

/**
 * Une ligne par jour occupé, y compris ceux dont il ne reste aucune mesure. Aucune ligne si aucun
 * radiateur n'est compté : leurs mesures existent peut-être, « pas de mesure » serait faux.
 */
export function curveDays(analysis: HeatingAnalysis): CurveDay[] {
  if (analysis.indicators.readings === 0) {
    return [];
  }
  const read = new Map(analysis.indicators.days.map((d) => [d.day, d]));
  const suspect = new Set(analysis.indicators.suspect_days);
  return [...new Set([...analysis.occupancy.days, ...read.keys()])].sort().map((day) => {
    const figures = read.get(day) ?? null;
    return {
      day,
      figures: figures && figures.readings > 0 ? figures : null,
      suspect: suspect.has(day),
    };
  });
}

/** Radiateurs non comptés dans le circuit, regroupés par raison. */
export function excludedHeads(analysis: HeatingAnalysis): { reason: string; names: string[] }[] {
  const names = new Map(analysis.heads.map((h) => [h.head_id, h.name]));
  const out = new Map<string, string[]>();
  for (const { head_id, reason } of analysis.indicators.excluded) {
    out.set(reason, [...(out.get(reason) ?? []), names.get(head_id) ?? head_id]);
  }
  return [...out].map(([reason, list]) => ({ reason, names: list.sort() }));
}

/** La période demandée dépasse ce que Home Assistant garde en détail. */
export function beyondKept(window: HeatingAnalysis["window"], days: number): boolean {
  return days > window.recorder_keep_days;
}
