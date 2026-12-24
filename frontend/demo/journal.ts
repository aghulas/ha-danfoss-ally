/**
 * Journal des réglages SYNTHÉTIQUE de la démo (contrat §3.8) : réglages et chiffres inventés, gardés
 * en mémoire. Un cas de chaque : comparable, deux réglages mêlés, trop tôt, relu en moyennes par
 * heure. `&heat=none`, `denied`, `old`, `slow` valent aussi ici ; `disk` : écriture refusée ; `&user=1` : pas administrateur.
 */
import type {
  ChangeFields,
  CircuitReading,
  HeadReading,
  JournalChange,
  JournalComparison,
  JournalSide,
} from "../src/types";
import { demoCircuits } from "./heating";

const RELAY = "relay:relay-synth";

function day(ago: number): string {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const at = (ago: number, time: string): string => new Date(`${day(ago)}T${time}`).toISOString();

const base = { circuit: RELAY, targets: null, circuit_name: "Relais chaudière", exclude_days: [] };

let changes: JournalChange[] = [
  { ...base, id: "c4", at: at(1, "14:20"), kind: "radiator", head_id: "h3", head_name: "Salle 2 #1", value_before: "3 tours", value_after: "2 tours et demi", note: "" },
  { ...base, id: "c3", at: at(9, "10:05"), kind: "radiator", head_id: "h8", head_name: "Salle 6 #1", value_before: "1 tour", value_after: "3 tours", note: "Té presque fermé.\nEntrée du radiateur tiède avant, chaude après." },
  { ...base, id: "c2", at: at(30, "09:00"), kind: "radiator", head_id: "h5", head_name: "Salle 3", value_before: "", value_after: "ouvert à fond", note: "" },
  { ...base, id: "c1", at: at(33, "16:45"), kind: "curve", head_id: null, head_name: null, value_before: "20", value_after: "19", note: "Un cran, après l'équilibrage." },
];

const weekdays = (from: number, to: number): string[] =>
  Array.from({ length: from - to + 1 }, (_, i) => day(from - i)).filter(
    (d) => ![0, 6].includes(new Date(`${d}T12:00`).getDay()),
  );

function side(
  [from, to]: [number, number],
  reading: CircuitReading,
  [closed, full, median, cold, short]: [number, number, number, number, number],
  reasons: string[],
  head: JournalSide["head"],
  exclude: string[],
  leftOut: string[] = [],
): JournalSide {
  const confidence = { level: "medium" as const, reasons };
  return {
    first_day: day(from),
    last_day: day(to),
    days: weekdays(from, to).filter((d) => !exclude.includes(d) && !leftOut.includes(d)),
    start_hour: 8,
    end_hour: 17,
    left_out_days: leftOut,
    circuit: {
      reading, confidence, judged_heads: 11, short_heads: short, setpoint: 20.6, suspect_days: [],
      nearly_closed_share: closed, regulating_share: 1 - closed - full, full_open_share: full,
      valve_median: median, cold_share: cold,
    },
    head,
  };
}

const head = (
  reading: HeadReading,
  [temperature, valve, full, short, rise]: [number, number, number, number, number],
  reasons: string[],
): JournalSide["head"] => ({
  reading,
  confidence: { level: "medium", reasons },
  days: 7,
  temperature_source: "head",
  setpoint: 21,
  temperature,
  gap: temperature - 21,
  valve_mean: valve,
  full_open_share: full,
  short_share: short,
  rise,
});

function compare(change: JournalChange): JournalComparison {
  const site = ["no_room_sensor", "not_verified_on_site"];
  const water = ["outdoor_and_water_temperature_unknown", "not_verified_on_site"];
  const ago = Math.round((Date.now() - new Date(change.at).getTime()) / 86_400_000);
  const exclude = change.exclude_days;
  const own = (h: JournalSide["head"]): JournalSide["head"] => (change.kind === "radiator" ? h : null);
  const cold = head("short_net", [19.1, 96, 0.88, 0.81, 0.4], site);
  const common = { change_id: change.id, other_changes: [], cut: false, recorder_keep_days: 10 };
  if (ago <= 3) {
    return {
      ...common,
      step: "15min",
      status: "unknown",
      confidence: { level: "none", reasons: ["too_early"] },
      before: side([ago + 9, ago + 1], "imbalance", [0.17, 0.22, 43, 0.1, 3], water, own(head("well_served", [20.9, 14, 0, 0, 1.9], site)), exclude),
      after: ago > 1 ? side([ago - 1, 1], "unknown", [0, 0, 0, 0, 0], ["not_enough_data"], own(null), exclude) : null,
      more_until: day(ago - 14),
    };
  }
  const old = ago > 20;
  const reasons = [...(old ? ["hourly_means"] : []), ...(change.kind === "radiator" ? site : water)];
  const others = old ? changes.filter((c) => c.id !== change.id && Math.abs(Date.parse(c.at) - Date.parse(change.at)) < 6e8) : [];
  const status = others.length > 0 ? "not_attributable" : "comparable";
  return {
    ...common,
    step: old ? "hour" : "15min",
    status,
    confidence: {
      level: others.length > 0 ? "none" : old || change.kind === "curve" ? "low" : "medium",
      reasons: [...(others.length > 0 ? ["other_change"] : []), "weather_not_corrected", ...reasons],
    },
    before: side([ago + (old ? 14 : 9), ago + 1], "imbalance", [0.17, 0.22, 43, 0.1, 3], reasons, own(cold), exclude, old ? [] : [weekdays(ago + 9, ago + 1)[2]!]),
    after: side([ago - 1, Math.max(1, ago - 14)], old ? "no_clear_sign" : "imbalance", old ? [0.12, 0.26, 49, 0.12, 2] : [0.16, 0.2, 42, 0.09, 2], reasons, own(head("normal", [20.8, 61, 0.18, 0.06, 1.1], site)), exclude),
    other_changes: others.map((c) => c.id),
    more_until: ago > 14 ? null : day(ago - 14),
  };
}

export async function demoJournal(mode: string | null, msg: Record<string, unknown>): Promise<unknown> {
  await demoCircuits(mode); // mêmes refus que les autres commandes
  const id = String(msg.change ?? "");
  const found = changes.find((c) => c.id === id);
  if (mode === "disk" && /(add|update|delete)$/.test(String(msg.type))) {
    throw { code: "journal_not_saved", message: "" };
  }
  switch (String(msg.type).split("/journal")[1]) {
    case "":
      return { changes: mode === "none" ? changes.slice(0, 0) : changes };
    case "/compare":
      await new Promise((r) => setTimeout(r, mode === "slow" ? 20_000 : 500));
      if (!found) {
        throw { code: "unknown_change", message: "" };
      }
      return compare(found);
    case "/delete":
      changes = changes.filter((c) => c.id !== id);
      return { id };
    default: {
      const f = msg as unknown as ChangeFields;
      const { circuits } = await demoCircuits(null);
      const room = circuits[0]!.rooms.find((r) => r.head_ids.includes(f.head ?? ""));
      const n = (room?.head_ids.indexOf(f.head ?? "") ?? 0) + 1;
      const change: JournalChange = {
        id: found?.id ?? `c${Date.now()}`,
        at: f.at,
        kind: f.kind,
        circuit: f.circuit ?? null,
        targets: f.targets ?? null,
        head_id: f.head ?? null,
        circuit_name: f.circuit ? base.circuit_name : null,
        head_name: f.head ? (found?.head_id === f.head ? found.head_name : room ? `${room.name}${room.head_ids.length > 1 ? ` #${n}` : ""}` : f.head) : null,
        value_before: f.value_before,
        value_after: f.value_after,
        note: f.note,
        exclude_days: f.exclude_days,
      };
      changes = [...changes.filter((c) => c.id !== change.id), change].sort((a, b) => b.at.localeCompare(a.at));
      return { change };
    }
  }
}
