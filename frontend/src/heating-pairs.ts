/**
 * Comparaisons de l'onglet « Équilibrage » (contrat §3.9, §8.5) : laquelle montrer, ses lignes, ses
 * textes. Logique pure : les verdicts viennent de l'intégration, rien n'est rejugé ici.
 */
import type { StringKey } from "./localize";
import type {
  ComparedPlace,
  ComparisonFields,
  ComparePart,
  Comparison,
  ComparisonReading,
  HeatingAnalysis,
  HeatingComparisons,
} from "./types";

/** Un volume (ses radiateurs entre eux) ou deux, par leur place dans `comparisons.rooms`. */
export type Choice = readonly [number] | readonly [number, number];

/** Cas montrés d'emblée ; les suivants sont derrière un bouton. */
export const FIRST_CASES = 5;

export interface CompareRow {
  id: string;
  name: string;
  setpoint: number | null;
  /** Période ancienne, puis récente. */
  parts: (ComparePart | null)[];
}

export interface CompareCase {
  choice: Choice;
  result: Comparison;
  /** Du mieux servi au moins bien servi. */
  rows: CompareRow[];
  /** Noms du mieux servi et de l'autre, quand l'intégration les désigne. */
  favoured: string | null;
  short: string | null;
  /** Têtes réglées sur une sonde commune : seule leur propre température les distingue. */
  byHeadTemperature: boolean;
  /** Radiateur à noter dans le journal : celui que l'on freinerait, s'il est seul en cause. */
  noteHead: string | null;
  /** Radiateurs de plusieurs pièces Danfoss : rien ne dit qu'ils ont la même tuyauterie. */
  severalRooms: boolean;
  /** La pièce qui a de la marge a plusieurs radiateurs : dire de choisir lequel. */
  severalToGive: boolean;
}

const NOT_KNOWN: Comparison = { reading: "unknown", favoured: null, short: null, doubts: [] };

const same = (a: Choice, b: Choice): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Le choix en cours, s'il existe encore dans cette analyse ; sinon le premier cas à regarder. */
export function currentChoice(all: HeatingComparisons, picked: Choice | null): Choice | null {
  if (picked && picked.every((i) => i < all.rooms.length)) {
    return picked;
  }
  return all.to_look_at[0] ?? null;
}

export function isPicked(a: Choice, b: Choice | null): boolean {
  return b !== null && same(a, b);
}

/** Volumes comparés. Une intégration 2.12.0 ne les nomme pas : ce sont les pièces du circuit. */
export function placesOf(
  analysis: HeatingAnalysis,
): (ComparedPlace & Required<Pick<ComparedPlace, "name" | "head_ids">>)[] {
  return (analysis.comparisons?.rooms ?? []).map((place, i) => ({
    ...place,
    name: place.name ?? analysis.circuit.rooms[i]?.name ?? "?",
    head_ids: place.head_ids ?? analysis.circuit.rooms[i]?.head_ids ?? [],
  }));
}

/** Découpage des radiateurs : une place dans la liste ne vaut que pour lui. */
export function divisionKey(analysis: HeatingAnalysis): string {
  return JSON.stringify([
    analysis.circuit.rooms.map((r) => r.target.id),
    placesOf(analysis).map((p) => [p.volume ?? null, p.head_ids]),
  ]);
}

/** Volumes dont les radiateurs peuvent se comparer entre eux. */
export function hasSeveral(analysis: HeatingAnalysis, place: number): boolean {
  return (placesOf(analysis)[place]?.head_ids.length ?? 0) > 1;
}

/**
 * Noms des volumes, par leur place ; `homeOf` distingue les pièces qui portent le même, `rest` dit
 * d'une pièce qu'une partie de ses radiateurs est dans un autre volume.
 */
export function roomNames(
  analysis: HeatingAnalysis,
  homeOf: (roomId: string) => string | undefined = () => undefined,
  rest: (name: string) => string = (name) => name,
): string[] {
  const { rooms } = analysis.circuit;
  return placesOf(analysis).map((place) => {
    const room = rooms.find((r) => r.target.id === place.target?.id);
    if (!room) {
      return place.name;
    }
    const twin = rooms.some((other) => other !== room && other.name === room.name);
    const home = twin ? homeOf(room.target.id) : undefined;
    const name = home ? `${room.name} (${home})` : room.name;
    return place.head_ids.length < room.head_ids.length ? rest(name) : name;
  });
}

/** Comparaison à montrer après l'enregistrement d'un volume : le sien, sinon avec le reste de la pièce. */
export function choiceOf(analysis: HeatingAnalysis, volume: string): Choice | null {
  const all = placesOf(analysis);
  const at = all.findIndex((p) => p.volume === volume);
  if (at < 0) {
    return null;
  }
  if (all[at]!.head_ids.length > 1) {
    return [at];
  }
  const room = analysis.heads.find((h) => h.head_id === all[at]!.head_ids[0])?.target.id;
  const rest = all.findIndex((p) => p.target?.id === room);
  return rest < 0 ? null : [rest, at];
}

/** Radiateurs chauffés du circuit, et combien ont pu être comparés. */
export function compared(analysis: HeatingAnalysis): { judged: number; missing: number } {
  const judged = new Set(analysis.comparisons?.rooms.flatMap((r) => r.judged_heads));
  const heated = analysis.heads.filter((h) => h.reading !== "not_heated");
  return { judged: judged.size, missing: heated.filter((h) => !judged.has(h.head_id)).length };
}

const mean = (row: CompareRow, key: "valve_mean" | "head_temperature"): number | null => {
  const found = row.parts.flatMap((p) => p?.[key] ?? []);
  return found.length > 0 ? found.reduce((sum, v) => sum + v, 0) / found.length : null;
};

/** Le mieux servi en tête et l'autre en dernier, comme le dit le verdict ; le reste selon la mesure. */
function sortRows(
  rows: CompareRow[],
  hottestFirst: boolean,
  { favoured, short }: Comparison,
): CompareRow[] {
  const key = hottestFirst ? "head_temperature" : "valve_mean";
  const place = (row: CompareRow): number => {
    if (favoured !== null && row.id === String(favoured)) {
      return -Infinity;
    }
    if (short !== null && row.id === String(short)) {
      return Number.MAX_VALUE;
    }
    const value = mean(row, key);
    return value === null ? Infinity : hottestFirst ? -value : value;
  };
  return rows
    .map((row) => ({ row, at: place(row) }))
    .sort(
      (a, b) =>
        (a.at === b.at ? 0 : a.at - b.at) ||
        a.row.name.localeCompare(b.row.name, undefined, { numeric: true }),
    )
    .map(({ row }) => row);
}

export function readCase(
  analysis: HeatingAnalysis,
  choice: Choice,
  names: string[] = roomNames(analysis),
): CompareCase {
  const all = analysis.comparisons!;
  if (choice.length === 1) {
    const room = all.rooms[choice[0]]!;
    const ids = new Set(placesOf(analysis)[choice[0]]!.head_ids);
    const heads = analysis.heads.filter((h) => ids.has(h.head_id));
    const nameOf = (id: string | null): string | null =>
      heads.find((h) => h.head_id === id)?.name ?? null;
    const judged = heads.filter((h) => room.judged_heads.includes(h.head_id));
    const byHeadTemperature =
      judged.length > 1 && judged.some((h) => h.temperature_source === "room_sensor");
    return {
      choice,
      result: room,
      rows: sortRows(
        heads.map((h) => ({
          id: h.head_id,
          name: h.name,
          setpoint: h.setpoint,
          parts: h.parts ?? [null, null],
        })),
        byHeadTemperature,
        room,
      ),
      favoured: nameOf(room.favoured),
      short: nameOf(room.short),
      byHeadTemperature,
      noteHead: room.reading === "uneven" ? room.favoured : null,
      severalRooms: new Set(heads.map((h) => h.target.id)).size > 1,
      severalToGive: false,
    };
  }
  const [low, high] = [Math.min(...choice), Math.max(...choice)];
  // Une paire absente de la réponse : pas assez de mesures pour l'une des deux.
  const pair = all.pairs.find((p) => p.rooms[0] === low && p.rooms[1] === high) ?? NOT_KNOWN;
  const nameOf = (i: number | string | null): string | null =>
    typeof i === "number" ? (names[i] ?? null) : null;
  const giver =
    pair.reading === "uneven" && typeof pair.favoured === "number"
      ? placesOf(analysis)[pair.favoured]!.head_ids
      : [];
  const byHeadTemperature = "by_head" in pair && pair.by_head === true;
  return {
    choice,
    result: pair,
    rows: sortRows(
      choice.map((i) => ({
        id: String(i),
        name: names[i] ?? "?",
        setpoint: all.rooms[i]!.setpoint,
        parts: all.rooms[i]!.parts,
      })),
      byHeadTemperature,
      pair,
    ),
    favoured: nameOf(pair.favoured),
    short: nameOf(pair.short),
    byHeadTemperature,
    severalRooms: true,
    noteHead: giver.length === 1 ? giver[0]! : null,
    severalToGive: giver.length > 1,
  };
}

/** Un réglage peut suivre : il manque de la chaleur, et un té est peut-être en cause. */
export function mayAdjust({ result }: CompareCase): boolean {
  return verdictTone(result) === "alert";
}

/** L'intégration connaît les volumes ; une plus ancienne les refuse, comme la comparaison d'un réglage. */
export function knowsVolumes(all: HeatingComparisons): boolean {
  return all.rooms.some((room) => room.volume !== undefined);
}

/**
 * La comparaison telle que le journal la garde : ses radiateurs, un par un, et les deux que le
 * verdict désigne. Un volume redécoupé ensuite ne la change pas. Rien pour une intégration plus
 * ancienne, qui refuserait le réglage entier.
 */
export function comparisonFields(
  analysis: HeatingAnalysis,
  { choice, result }: CompareCase,
  names: string[],
): ComparisonFields | undefined {
  if (!analysis.comparisons || !knowsVolumes(analysis.comparisons)) {
    return undefined;
  }
  const all = placesOf(analysis);
  const { favoured, short } = result;
  const named = favoured !== null && short !== null;
  const order = choice.length === 2 && named ? [Number(favoured), Number(short)] : choice;
  return {
    places: order.map((i) => ({ name: names[i] ?? "?", heads: all[i]!.head_ids })),
    ...(choice.length === 1 && named ? { pair: [String(favoured), String(short)] } : {}),
  };
}

const VERDICT: Record<ComparisonReading, StringKey> = {
  uneven: "heat_cmp_uneven",
  no_spare: "heat_cmp_no_spare",
  short_alike: "heat_cmp_short_alike",
  harmless: "heat_cmp_harmless",
  even: "heat_cmp_even",
  all_open: "heat_cmp_all_open",
  not_confirmed: "heat_cmp_not_confirmed",
  setpoints_differ: "heat_cmp_setpoints",
  unknown: "heat_cmp_unknown",
};

/** Mêmes verdicts, pour des têtes qui suivent une sonde de pièce : le manque est celui de la pièce. */
const VERDICT_SENSOR: Partial<Record<ComparisonReading, StringKey>> = {
  uneven: "heat_cmp_uneven_sensor",
  no_spare: "heat_cmp_no_spare_sensor",
  harmless: "heat_cmp_harmless_sensor",
};

export function verdictText(c: CompareCase): StringKey {
  const sensor = c.byHeadTemperature ? VERDICT_SENSOR[c.result.reading] : undefined;
  if (sensor) {
    return sensor;
  }
  return VERDICT[c.result.reading] ?? "heat_cmp_unknown";
}

/** Ton de l'encadré : seul un manque de chaleur attire l'œil. */
export function verdictTone({ reading, doubts }: Comparison): "alert" | "fine" | "" {
  if (reading === "uneven" || reading === "no_spare" || reading === "short_alike") {
    return "alert";
  }
  return (reading === "even" || reading === "harmless") && doubts.length === 0 ? "fine" : "";
}

const DOUBT: Record<string, StringKey> = {
  very_cold: "heat_cmp_doubt_cold",
  mixed_sources: "heat_cmp_doubt_sources",
  suspect_temperature: "heat_cmp_doubt_head",
};

/** Quoi faire, dans l'ordre. Vide : rien à faire. Freiner ne vient qu'après les vérifications. */
export function steps(c: CompareCase): StringKey[] {
  const { reading, doubts } = c.result;
  const first = doubts.flatMap((d) => DOUBT[d] ?? []);
  if (reading === "short_alike") {
    return [...first, "heat_cmp_step_check_all", "heat_cmp_step_elsewhere"];
  }
  if (reading !== "uneven" && reading !== "no_spare") {
    return first;
  }
  if (reading === "no_spare") {
    return [...first, "heat_cmp_step_check", "heat_cmp_step_elsewhere"];
  }
  return [
    ...first,
    "heat_cmp_step_check",
    "heat_cmp_step_touch",
    ...(c.severalRooms ? (["heat_cmp_step_pipes"] as const) : []),
    c.severalToGive ? "heat_cmp_step_throttle_room" : "heat_cmp_step_throttle",
    "heat_cmp_step_wait",
  ];
}
