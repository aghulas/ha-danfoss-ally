/**
 * Lecture de l'historique d'une pièce (contrat §8.4) par la connexion Home Assistant du
 * navigateur : `history/history_during_period` et `recorder/statistics_during_period`, deux
 * commandes de Home Assistant en LECTURE. Aucun appel au cloud, aucune écriture.
 */
import type { HeadSources, RoomSources, Source } from "./history-entities";
import {
  type HistoryState,
  RECENT_DAYS,
  type Span,
  type StatisticRow,
  type TimeWindow,
  attributeState,
  binaryState,
  flagState,
  numericState,
  spansFromHistory,
  spansFromStatistics,
  withExercise,
  withOlderStatistics,
} from "./history-series";
import type { HassLike } from "./types";

/**
 * Pourquoi une série est vide : aucune entité, lecture en échec, ou rien d'enregistré sur la
 * période. `ok` : au moins une mesure (la série peut encore avoir des trous).
 */
export type SeriesStatus = "ok" | "no_entity" | "error" | "empty";

export interface Series {
  id: string;
  name: string;
  status: SeriesStatus;
  spans: Span[];
}

export interface RoomHistory {
  window: TimeWindow;
  temperatures: Series[];
  sensors: Series[];
  setpoint: Series;
  valves: Series[];
  /** 1 : demande, 0 : pas de demande, `EXERCISE` : exercice de vanne enregistré comme tel. */
  demands: Series[];
  relays: Series[];
}

type Batch<T> = { rows: Record<string, T[]>; failed: Set<string> };

/**
 * Une commande pour toutes les entités ; si elle échoue, une par entité, pour qu'une seule
 * série illisible (base abîmée) n'efface pas les autres.
 */
async function readBatch<T>(
  ids: readonly string[],
  call: (ids: string[]) => Promise<Record<string, T[]>>,
): Promise<Batch<T>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return { rows: {}, failed: new Set() };
  }
  try {
    return { rows: (await call(unique)) ?? {}, failed: new Set() };
  } catch {
    const out: Batch<T> = { rows: {}, failed: new Set() };
    if (unique.length === 1) {
      out.failed.add(unique[0]!);
      return out;
    }
    await Promise.all(
      unique.map(async (id) => {
        try {
          Object.assign(out.rows, await call([id]));
        } catch {
          out.failed.add(id);
        }
      }),
    );
    return out;
  }
}

/** Entités d'une pièce, en une clé : une relecture n'est utile que si elle change. */
export function sourcesKey(sources: RoomSources): string {
  return JSON.stringify(sources);
}

export async function fetchRoomHistory(
  hass: HassLike,
  sources: RoomSources,
  days: number,
  win: TimeWindow,
): Promise<RoomHistory> {
  const start_time = new Date(win.start).toISOString();
  const end_time = new Date(win.until).toISOString();
  const ids = (list: (Source | null)[]): string[] =>
    list.filter((s): s is Source => s !== null).map((s) => s.entity_id);

  const temperatures = sources.heads.map((h) => h.temperature);
  const all = [...temperatures, ...sources.sensors.map((s) => s.source)];
  const numeric = ids([...all.filter((s) => !s?.attribute), ...sources.heads.map((h) => h.valve)]);
  const attributes = ids([sources.setpoint, sources.exercise, ...all.filter((s) => s?.attribute)]);
  const binary = ids([
    ...sources.heads.map((h) => h.demand),
    ...sources.relays.map((r) => r.source),
  ]);

  const history = (light: boolean) => (entity_ids: string[]) =>
    hass.callWS<Record<string, HistoryState[]>>({
      type: "history/history_during_period",
      start_time,
      end_time,
      entity_ids,
      minimal_response: light,
      no_attributes: light,
    });

  const recent = days <= RECENT_DAYS;
  const [stats, states, climates] = await Promise.all([
    readBatch<StatisticRow>(numeric, (statistic_ids) =>
      hass.callWS<Record<string, StatisticRow[]>>({
        type: "recorder/statistics_during_period",
        start_time,
        end_time,
        statistic_ids,
        period: "hour",
        types: ["mean", "min", "max"],
      }),
    ),
    readBatch<HistoryState>(recent ? [...numeric, ...binary] : binary, history(true)),
    readBatch<HistoryState>(attributes, history(false)),
  ]);
  if (!recent) {
    // Entité sans statistiques longues : ce qui reste de l'historique vaut mieux que rien.
    const missing = numeric.filter((id) => !stats.rows[id]?.length);
    const extra = await readBatch<HistoryState>(missing, history(true));
    Object.assign(states.rows, extra.rows);
    extra.failed.forEach((id) => states.failed.add(id));
  }

  const build = (
    id: string,
    name: string,
    source: Source | null,
    read: (st: HistoryState) => number | null,
  ): Series => {
    if (source === null) {
      return { id, name, status: "no_entity", spans: [] };
    }
    const key = source.entity_id;
    const from = source.attribute ? climates : states;
    const spans = withOlderStatistics(
      spansFromHistory(from.rows[key] ?? [], win, source.attribute ? attributeState(source.attribute) : read),
      source.attribute ? [] : spansFromStatistics(stats.rows[key] ?? [], win),
    );
    const failed = from.failed.has(key) || (!source.attribute && stats.failed.has(key));
    const status = spans.some((s) => s.value !== null) ? "ok" : failed ? "error" : "empty";
    return { id, name, status, spans };
  };
  const perHead = (
    key: "temperature" | "valve" | "demand",
    read: (st: HistoryState) => number | null,
  ): Series[] => sources.heads.map((h: HeadSources) => build(h.id, h.name, h[key], read));

  const exercise = sources.exercise
    ? spansFromHistory(
        climates.rows[sources.exercise.entity_id] ?? [],
        win,
        flagState(sources.exercise.attribute!),
      )
    : [];

  return {
    window: win,
    temperatures: perHead("temperature", numericState),
    sensors: sources.sensors.map((s) => build(s.id, s.name, s.source, numericState)),
    setpoint: build("setpoint", "", sources.setpoint, numericState),
    valves: perHead("valve", numericState),
    demands: perHead("demand", binaryState).map((s) => ({
      ...s,
      spans: withExercise(s.spans, exercise),
    })),
    relays: sources.relays.map((r) => build(r.id, r.name, r.source, binaryState)),
  };
}
