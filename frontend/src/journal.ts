/**
 * Journal des réglages faits à la main (contrat §8.7) : saisie, objets proposés et lignes de la
 * comparaison avant / après. Logique pure ; les lectures et la confiance viennent de l'intégration.
 */
import { isSingleHead } from "./fleet";
import { type HeatingChoice, targetOf, usable } from "./heating-request";
import type { StringKey } from "./localize";
import type {
  ChangeFields,
  ChangeKind,
  ComparisonFields,
  FleetOverview,
  HeatingCircuit,
  HeatingRequest,
  JournalChange,
  JournalSide,
  NotedComparison,
  Room,
  Target,
} from "./types";

/** Ce que les onglets « Équilibrage » et « Loi d'eau » donnent au journal. */
export interface NoteDetail {
  kind: ChangeKind;
  head?: string;
  /** Comparaison qui a motivé le réglage. */
  comparison?: ComparisonFields;
}

/** Demande au panneau d'ouvrir le journal sur ce radiateur, ou sur cette loi d'eau. */
export function noteChange(
  from: EventTarget,
  kind: ChangeKind,
  head?: string,
  comparison?: ComparisonFields,
): void {
  from.dispatchEvent(
    new CustomEvent<NoteDetail>("note-change", {
      detail: { kind, head, comparison },
      bubbles: true,
      composed: true,
    }),
  );
}

/** Saisie en cours. `id` : le réglage que l'on corrige. */
export interface Draft {
  id: string | null;
  kind: ChangeKind;
  /** `id` du circuit ; `null` : les pièces de `targets`, choisies à la main. */
  circuit: string | null;
  targets: Target[] | null;
  head: string | null;
  /** `AAAA-MM-JJTHH:MM`, heure du navigateur. */
  when: string;
  before: string;
  after: string;
  note: string;
  exclude: string[];
  /** Comparaison qui a motivé le réglage. */
  comparison: ComparisonFields | null;
  /** Circuit de cette comparaison, ou ses pièces : ailleurs, l'intégration ne les lie pas. */
  origin: Pick<Draft, "circuit" | "targets">;
}

/** Radiateurs d'une comparaison, tous lieux confondus. */
const headsOf = (comparison: ComparisonFields): string[] =>
  comparison.places.flatMap((p) => p.heads);

const asFields = (noted: NotedComparison | null | undefined): ComparisonFields | null =>
  noted
    ? {
        places: noted.places.map((p) => ({ name: p.name, heads: p.heads.map((h) => h.head_id) })),
        pair: noted.pair,
      }
    : null;

const scopeKey = ({ circuit, targets }: Draft["origin"]): string =>
  JSON.stringify([circuit, targets?.map((t) => [t.type, t.id]) ?? null]);

/** Le réglage saisi porte sur un radiateur de la comparaison, dans son circuit : ils sont liés. */
export function linked({ kind, circuit, targets, head, comparison, origin }: Draft): boolean {
  return (
    kind === "radiator" &&
    comparison !== null &&
    head !== null &&
    headsOf(comparison).includes(head) &&
    scopeKey({ circuit, targets }) === scopeKey(origin)
  );
}

/** Le circuit choisi dans les deux autres onglets. */
export interface HeatingContext {
  choice: HeatingChoice;
  request(): HeatingRequest | null;
}

export function localTime(date: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}`
  );
}

/** Dernière valeur notée pour ce radiateur, ou pour cette loi d'eau : c'est la valeur « avant ». */
export function lastValue(
  changes: readonly JournalChange[],
  { kind, head, circuit }: Pick<Draft, "kind" | "head" | "circuit">,
): string {
  const last = changes.find((c) =>
    kind === "radiator"
      ? head !== null && c.head_id === head
      : c.kind === "curve" && circuit !== null && c.circuit === circuit,
  );
  return last?.value_after ?? "";
}

/** Nouvelle saisie, sur le circuit des autres onglets ; « avant » reprend le dernier « après ». */
export function newDraft(
  changes: readonly JournalChange[],
  heating: HeatingContext,
  kind: ChangeKind = "radiator",
  head: string | null = null,
  now = new Date(),
  comparison: ComparisonFields | null = null,
): Draft {
  const { circuit, exclude } = heating.choice;
  const targets = circuit === null ? (heating.request()?.targets ?? null) : null;
  return {
    id: null,
    kind,
    circuit,
    targets,
    head,
    when: localTime(now),
    before: lastValue(changes, { kind, head, circuit }),
    after: "",
    note: "",
    exclude: [...exclude],
    comparison,
    origin: { circuit, targets },
  };
}

/** Change la saisie. Autre radiateur ou autre circuit : la valeur « avant » proposée suit. */
export function changeDraft(
  changes: readonly JournalChange[],
  draft: Draft,
  change: Partial<Draft>,
): Draft {
  const next = { ...draft, ...change };
  const proposed = draft.id === null && draft.before === lastValue(changes, draft);
  return proposed && change.before === undefined
    ? { ...next, before: lastValue(changes, next) }
    : next;
}

export function editDraft(change: JournalChange): Draft {
  return {
    id: change.id,
    kind: change.kind,
    circuit: change.circuit,
    targets: change.targets,
    head: change.head_id,
    when: localTime(new Date(change.at)),
    before: change.value_before,
    after: change.value_after,
    note: change.note,
    exclude: change.exclude_days,
    comparison: asFields(change.comparison),
    origin: { circuit: change.circuit, targets: change.targets },
  };
}

/** Sans relais, les pièces choisies entre-temps dans « Équilibrage » deviennent le circuit. */
export function withTargets(draft: Draft, heating: HeatingContext): Draft {
  const targets = heating.request()?.targets;
  return draft.circuit === null && !draft.targets && targets ? { ...draft, targets } : draft;
}

/** Ce qui manque à la saisie, ou `null`. */
export function draftProblem(draft: Draft, now = new Date()): StringKey | null {
  if (draft.circuit === null && !draft.targets?.length) {
    return "jrn_problem_circuit";
  }
  if (draft.kind === "radiator" && !draft.head) {
    return "jrn_problem_radiator";
  }
  const at = new Date(draft.when);
  // Même borne que l'intégration : une année plus ancienne est une faute de frappe.
  if (Number.isNaN(at.getTime()) || at > now || at.getFullYear() < 2000) {
    return "jrn_problem_date";
  }
  return draft.after.trim() === "" ? "jrn_problem_value" : null;
}

export function draftFields(draft: Draft): ChangeFields {
  return {
    kind: draft.kind,
    at: new Date(draft.when).toISOString(),
    ...(draft.circuit !== null ? { circuit: draft.circuit } : { targets: draft.targets ?? [] }),
    ...(draft.kind === "radiator" && draft.head ? { head: draft.head } : {}),
    value_before: draft.before.trim(),
    value_after: draft.after.trim(),
    note: draft.note.trim(),
    exclude_days: draft.exclude,
    // Corrigé, un réglage garde sa comparaison sans la renvoyer : les noms restent ceux du jour.
    ...(draft.id === null && draft.comparison && linked(draft)
      ? { comparison: draft.comparison }
      : {}),
  };
}

export interface Option {
  id: string;
  name: string;
}

/** Radiateurs du circuit de la saisie, par nom. */
export function radiators(
  draft: Pick<Draft, "circuit" | "targets">,
  circuits: readonly HeatingCircuit[],
  overview: FleetOverview | null,
  rooms: readonly Room[],
): Option[] {
  const known = (overview?.homes ?? []).flatMap((h) => h.rooms);
  const names = new Map(rooms.flatMap((r) => r.heads.map((h) => [h.device_id, h.name] as const)));
  for (const room of known.filter(isSingleHead)) {
    names.set(room.head_id ?? room.id, room.head_name ?? room.name);
  }
  const heads: Option[] = [];
  if (draft.circuit !== null) {
    for (const room of circuits.find((c) => c.id === draft.circuit)?.rooms ?? []) {
      room.head_ids.forEach((id, i) => {
        const own = room.head_ids.length > 1 ? `${room.name} #${i + 1}` : room.name;
        heads.push({ id, name: names.get(id) ?? own });
      });
    }
  } else {
    const wanted = new Set((draft.targets ?? []).map((t) => t.id));
    for (const room of known.filter((r) => wanted.has(targetOf(r).id))) {
      const ids = isSingleHead(room)
        ? [room.head_id ?? room.id]
        : (rooms.find((r) => r.id === room.id)?.heads ?? []).map((h) => h.device_id);
      heads.push(...ids.map((id) => ({ id, name: names.get(id) ?? room.name })));
    }
  }
  return heads.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function usableCircuits(circuits: readonly HeatingCircuit[]): HeatingCircuit[] {
  return circuits.filter((c) => c.id !== null && usable(c));
}

// --- Comparaison ---------------------------------------------------------------------------------

export type RowFormat = "degrees" | "opening" | "part" | "rise" | "count";

export interface Row {
  label: StringKey;
  format: RowFormat;
  before: number | null;
  after: number | null;
  /** Après moins avant ; `null` si l'un des deux manque. */
  change: number | null;
}

type RowSource = readonly [StringKey, RowFormat, (s: JournalSide) => number | null | undefined];

const HEAD_ROWS: readonly RowSource[] = [
  ["jrn_row_temperature", "degrees", (s) => s.head?.temperature],
  ["jrn_row_setpoint", "degrees", (s) => s.head?.setpoint],
  ["jrn_row_valve", "opening", (s) => s.head?.valve_mean],
  ["jrn_row_full", "part", (s) => s.head?.full_open_share],
  ["jrn_row_short", "part", (s) => s.head?.short_share],
  ["jrn_row_rise", "rise", (s) => s.head?.rise],
];

const CIRCUIT_ROWS: readonly RowSource[] = [
  ["jrn_row_median", "opening", (s) => s.circuit.valve_median],
  ["jrn_row_closed", "part", (s) => s.circuit.nearly_closed_share],
  ["jrn_row_circuit_full", "part", (s) => s.circuit.full_open_share],
  ["jrn_row_cold", "part", (s) => s.circuit.cold_share],
  ["jrn_row_short_heads", "count", (s) => s.circuit.short_heads],
  ["jrn_row_judged", "count", (s) => s.circuit.judged_heads],
];

/** Chiffres côte à côte ; une ligne sans aucun chiffre est retirée. */
export function comparisonRows(
  what: "head" | "circuit",
  before: JournalSide,
  after: JournalSide | null,
): Row[] {
  return (what === "head" ? HEAD_ROWS : CIRCUIT_ROWS)
    .map(([label, format, pick]) => {
      const one = pick(before) ?? null;
      const two = after ? (pick(after) ?? null) : null;
      const change = one === null || two === null ? null : two - one;
      return { label, format, before: one, after: two, change };
    })
    .filter((row) => row.before !== null || row.after !== null);
}
