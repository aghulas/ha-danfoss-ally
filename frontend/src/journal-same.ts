/**
 * La comparaison qui a motivé un réglage, refaite avant et après (contrat §3.8, §8.7). Des faits
 * côte à côte : jamais « c'est mieux », et le verdict est toujours celui de l'intégration.
 */
import { type TemplateResult, html, nothing } from "lit";

import { reasonText } from "./heating-reading";
import { degreesText, gapText, openingText, renderConfidence } from "./heating-text";
import { type StringKey, numberText, t } from "./localize";
import type {
  ComparisonFields,
  ComparisonReading,
  HassLike,
  NotedComparison,
  SameComparison,
  SameSide,
} from "./types";

const NB = "\u00a0";

/** « Salle 1 : ses radiateurs », ou « Salle 1 ↔ Salle 2 ». */
export function comparisonTitle(
  hass: HassLike | undefined,
  { places }: Pick<ComparisonFields | NotedComparison | SameComparison, "places">,
): string {
  return places.length === 1
    ? t(hass, "heat_cmp_inside", { room: places[0]!.name })
    : places.map((p) => p.name).join(" ↔ ");
}

const READING: Record<ComparisonReading, StringKey> = {
  uneven: "jrn_cmp_uneven",
  no_spare: "jrn_cmp_no_spare",
  short_alike: "jrn_cmp_short_alike",
  harmless: "jrn_cmp_harmless",
  even: "jrn_cmp_even",
  all_open: "jrn_cmp_all_open",
  not_confirmed: "jrn_cmp_not_confirmed",
  setpoints_differ: "jrn_cmp_setpoints",
  unknown: "jrn_cmp_unknown",
};

/** Nom d'un radiateur, ou d'un des deux lieux, au jour de la saisie. */
export function nameOf({ places }: Pick<SameComparison, "places">, key: string | number): string {
  return typeof key === "number"
    ? (places[key]?.name ?? "?")
    : (places.flatMap((p) => p.heads).find((h) => h.head_id === key)?.name ?? "?");
}

/** Verdict d'un côté ; le mieux servi peut ne plus être le même après. */
export function findingText(
  hass: HassLike | undefined,
  same: SameComparison,
  side: SameSide,
): string {
  const reading = t(hass, READING[side.reading] ?? "jrn_cmp_unknown");
  return side.favoured === null || side.short === null
    ? reading
    : t(hass, "jrn_cmp_who", {
        reading,
        a: nameOf(same, side.favoured),
        b: nameOf(same, side.short),
      });
}

type Metric = "valve_mean" | "gap" | "head_temperature";

export interface SameRow {
  /** Radiateur ou lieu ; `null` : la différence entre les deux. */
  key: string | number | null;
  before: number | null;
  after: number | null;
}

/** Les deux que l'on compare, puis leur différence ; tous les radiateurs s'ils sont plus de deux. */
export function sameRows({ pair, before, after }: SameComparison, metric: Metric): SameRow[] {
  const items = (before ?? after)?.items ?? [];
  const keys = pair ?? items.map((i) => i.key);
  const value = (side: SameSide | null, key: string | number): number | null =>
    side?.items.find((i) => i.key === key)?.[metric] ?? null;
  const rows: SameRow[] = keys.map((key) => ({
    key,
    before: value(before, key),
    after: value(after, key),
  }));
  if (before?.difference || after?.difference) {
    rows.push({
      key: null,
      before: before?.difference?.[metric] ?? null,
      after: after?.difference?.[metric] ?? null,
    });
  }
  return rows;
}

const signed = (hass: HassLike | undefined, metric: Metric, value: number | null): string => {
  if (value === null) {
    return "–";
  }
  if (metric !== "valve_mean") {
    return gapText(hass, Math.round(value * 10) / 10 + 0);
  }
  const points = Math.round(value);
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${numberText(hass, Math.abs(points), 0)}${NB}${t(hass, "jrn_points")}`;
};

function valueText(hass: HassLike | undefined, metric: Metric, row: SameRow, value: number | null): string {
  if (row.key === null) {
    return signed(hass, metric, value);
  }
  return metric === "valve_mean"
    ? openingText(value)
    : metric === "gap"
      ? signed(hass, metric, value)
      : degreesText(hass, value);
}

const LABEL: Record<Metric, StringKey> = {
  valve_mean: "jrn_cmp_valve",
  gap: "jrn_cmp_gap",
  head_temperature: "jrn_cmp_own",
};

function renderTable(hass: HassLike | undefined, same: SameComparison): TemplateResult {
  const byHead = same.before?.by_head || same.after?.by_head;
  const metrics: Metric[] = ["valve_mean", "gap", ...(byHead ? (["head_temperature"] as const) : [])];
  return html`<div class="table compare">
    <table>
      <thead>
        <tr>
          <td></td>
          ${(["jrn_before", "jrn_after", "jrn_difference"] as const).map(
            (key) => html`<th scope="col">${t(hass, key)}</th>`,
          )}
        </tr>
      </thead>
      ${metrics.map(
        (metric) => html`<tbody>
          <tr>
            <th scope="rowgroup" colspan="4" class="metric">${t(hass, LABEL[metric])}</th>
          </tr>
          ${sameRows(same, metric).map(
            (row) => html`<tr class=${row.key === null ? "between" : ""}>
              <th scope="row">
                ${row.key === null ? t(hass, "jrn_cmp_between") : nameOf(same, row.key)}
              </th>
              <td>${valueText(hass, metric, row, row.before)}</td>
              <td>${valueText(hass, metric, row, row.after)}</td>
              <td>
                ${signed(
                  hass,
                  metric,
                  row.before === null || row.after === null ? null : row.after - row.before,
                )}
              </td>
            </tr>`,
          )}
        </tbody>`,
      )}
    </table>
  </div>`;
}

function renderFinding(hass: HassLike | undefined, same: SameComparison): TemplateResult {
  const { before, after, status, confidence } = same;
  const one = before && findingText(hass, same, before);
  const two = after && findingText(hass, same, after);
  if (status === "unknown") {
    const early = confidence.reasons.includes("too_early") && !confidence.reasons.includes("before_unknown");
    return html`<div class="reading">
      <b>${t(hass, early ? "jrn_early" : "jrn_unknown")}</b>
      ${one && !two ? t(hass, "jrn_cmp_before_only", { before: one }) : nothing}
      <ul>
        ${confidence.reasons.map(
          (r) => html`<li>
            ${t(hass, r === "too_early" ? "jrn_cmp_early" : reasonText(r), { code: r })}
          </li>`,
        )}
      </ul>
    </div>`;
  }
  const sentence =
    one === two
      ? t(hass, "jrn_cmp_same", { reading: one ?? "?" })
      : t(hass, "jrn_cmp_changed", { before: one ?? "?", after: two ?? "?" });
  const alone = status === "comparable";
  return html`<div class="reading ${alone ? "ample" : "alert"}">
    ${alone ? nothing : html`<b>${t(hass, "jrn_mixed")}</b>`} ${sentence}
    ${renderConfidence(hass, confidence)}
  </div>`;
}

export function renderSame(hass: HassLike | undefined, same: SameComparison): TemplateResult {
  const { pair, left_out: left } = same;
  const shown = same.before ?? same.after;
  return html`
    ${renderFinding(hass, same)}
    ${shown
      ? html`${renderTable(hass, same)}
          <p class="note">
            ${t(hass, "jrn_cmp_note")}
            ${pair && shown.difference
              ? t(hass, "jrn_cmp_sign", { a: nameOf(same, pair[0]), b: nameOf(same, pair[1]) })
              : nothing}
            ${left.length > 0
              ? t(hass, "jrn_cmp_left_out", { names: left.map((h) => nameOf(same, h)).join(", ") })
              : nothing}
          </p>`
      : nothing}
  `;
}
