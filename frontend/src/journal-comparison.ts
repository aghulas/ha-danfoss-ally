/** Comparaison avant / après d'un réglage (contrat §8.7) : des faits, jamais « c'est mieux ». */
import { type TemplateResult, html, nothing } from "lit";

import { comparisonTitle, renderSame } from "./journal-same";
import { type Row, comparisonRows } from "./journal";
import { circuitText, headText, reasonText } from "./heating-reading";
import {
  dayText,
  degreesText,
  gapText,
  openingText,
  partText,
  renderConfidence,
} from "./heating-text";
import { type StringKey, numberText, t } from "./localize";
import type { ChangeKind, HassLike, JournalChange, JournalComparison, JournalSide } from "./types";

const NB = "\u00a0";

function valueText(hass: HassLike | undefined, row: Row, value: number | null): string {
  switch (row.format) {
    case "degrees":
      return degreesText(hass, value);
    case "opening":
      return openingText(value);
    case "part":
      return partText(value);
    case "rise":
      return numberText(hass, value);
    default:
      return numberText(hass, value, 0);
  }
}

/** Différence signée ; une part se compare en points, pas en pour cent d'un pour cent. */
export function changeText(hass: HassLike | undefined, row: Row): string {
  const { change, format } = row;
  if (change === null) {
    return "–";
  }
  if (format === "degrees") {
    // Même arrondi que les valeurs affichées : jamais « −0 ».
    return gapText(hass, Math.round(change * 10) / 10 + 0);
  }
  const digits = format === "rise" ? 1 : 0;
  const scale = 10 ** digits;
  const value = Math.round((format === "part" ? change * 100 : change) * scale) / scale;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const unit = format === "count" || format === "rise" ? "" : `${NB}${t(hass, "jrn_points")}`;
  return `${sign}${numberText(hass, Math.abs(value), digits)}${unit}`;
}

/** Une date abrégée finit déjà par un point : « 9 déc.. » n'en garde qu'un. */
const oneStop = (sentence: string): string => sentence.replace(/\.\.$/, ".");

function readingKey(kind: ChangeKind, side: JournalSide): StringKey {
  return kind === "radiator" ? headText(side.head ?? { reading: "unknown" }) : circuitText(side.circuit.reading).title;
}

/** Attendre ne sert à rien si c'est l'avant qui manque : ses jours ne changeront plus. */
export function waitingHelps(c: JournalComparison): boolean {
  return (
    !c.confidence.reasons.includes("before_unknown") && c.before.head?.reading !== "not_heated"
  );
}

function renderHeadline(
  hass: HassLike | undefined,
  kind: ChangeKind,
  c: JournalComparison,
  others: readonly string[],
): TemplateResult {
  if (c.status === "unknown") {
    const own = (side: JournalSide | null): string[] =>
      (kind === "radiator" ? side?.head : side?.circuit)?.confidence.reasons ?? [];
    const why = [...c.confidence.reasons];
    if (why.includes("before_unknown")) {
      why.push(...own(c.before));
    }
    if (why.includes("after_unknown")) {
      why.push(...own(c.after));
    }
    return html`<div class="reading">
      <b>${t(hass, c.confidence.reasons.includes("too_early") && waitingHelps(c) ? "jrn_early" : "jrn_unknown")}</b>
      <ul>
        ${[...new Set(why)].map((r) => html`<li>${t(hass, reasonText(r), { code: r })}</li>`)}
      </ul>
    </div>`;
  }
  const one = t(hass, readingKey(kind, c.before)).replace(/\.$/, "");
  const two = t(hass, readingKey(kind, c.after!)).replace(/\.$/, "");
  const sentence =
    one === two
      ? t(hass, "jrn_same", { reading: one })
      : t(hass, "jrn_changed", { before: one, after: two });
  const alone = c.status === "comparable";
  return html`<div class="reading ${alone ? "ample" : "alert"}">
    <b>${alone ? sentence : t(hass, "jrn_mixed")}</b>
    ${alone
      ? t(hass, kind === "radiator" ? "jrn_witness" : "jrn_no_witness")
      : html`${t(hass, "jrn_mixed_text")}
          <ul>
            ${others.map((other) => html`<li>${other}</li>`)}
          </ul>
          <p>${sentence}</p>`}
    ${renderConfidence(hass, c.confidence)}
  </div>`;
}

/** Jours d'un côté qui demandent un mot : écartés, ou comptés malgré un doute. */
export function daysTold(
  side: JournalSide,
  exclude: readonly string[],
): (readonly [StringKey, string[]])[] {
  const byHand = exclude.filter((d) => side.first_day <= d && d <= side.last_day);
  return (
    [
      ["jrn_left_out", side.left_out_days],
      ["jrn_by_user", byHand],
      ["jrn_suspect", side.circuit.suspect_days],
    ] as const
  ).filter(([, days]) => days.length > 0);
}

function renderSide(
  hass: HassLike | undefined,
  label: StringKey,
  side: JournalSide | null,
  exclude: readonly string[],
): TemplateResult {
  const days = side?.days ?? [];
  return html`<li>
    <b>${t(hass, label)}</b>
    ${side && days.length > 0 && side.start_hour !== null && side.end_hour !== null
      ? t(hass, days.length === 1 ? "jrn_side_one" : "jrn_side", {
          n: days.length,
          from: dayText(hass, days[0]!),
          to: dayText(hass, days[days.length - 1]!),
          start: side.start_hour,
          end: side.end_hour,
        })
      : t(hass, side ? "jrn_side_none" : "jrn_side_empty")}
    ${side ? daysTold(side, exclude).map(
      ([key, told]) => html`<span class="sub"
        >${oneStop(t(hass, key, { days: told.map((d) => dayText(hass, d)).join(", ") }))}</span
      >`,
    ) : nothing}
  </li>`;
}

function renderRows(hass: HassLike | undefined, title: StringKey, rows: Row[]): TemplateResult {
  return html`
    <h3>${t(hass, title)}</h3>
    <div class="table compare">
      <table>
        <thead>
          <tr>
            <td></td>
            ${(["jrn_before", "jrn_after", "jrn_difference"] as const).map(
              (key) => html`<th scope="col">${t(hass, key)}</th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            (row) => html`<tr>
              <th scope="row">${t(hass, row.label)}</th>
              <td>${valueText(hass, row, row.before)}</td>
              <td>${valueText(hass, row, row.after)}</td>
              <td>${changeText(hass, row)}</td>
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
  `;
}

/** `others` : les autres réglages qui tombent dans les jours comparés, déjà en clair. */
export function renderComparison(
  hass: HassLike | undefined,
  { kind, exclude_days: exclude }: Pick<JournalChange, "kind" | "exclude_days">,
  c: JournalComparison,
  others: readonly string[],
): TemplateResult {
  const { before, after } = c;
  const head = kind === "radiator" ? comparisonRows("head", before, after) : [];
  const circuit = comparisonRows("circuit", before, after);
  return html`
    ${renderHeadline(hass, kind, c, others)}
    <p class="weather"><b>${t(hass, "jrn_weather")}</b> ${t(hass, "jrn_weather_text")}</p>
    <ul class="sides">
      ${renderSide(hass, "jrn_before", before, exclude)}
      ${renderSide(hass, "jrn_after", after, exclude)}
    </ul>
    <p class="note">
      ${t(hass, "jrn_day_itself")}
      ${c.cut ? t(hass, "jrn_cut") : nothing}
      ${c.more_until && waitingHelps(c) ? oneStop(t(hass, "jrn_more", { day: dayText(hass, c.more_until) })) : nothing}
      ${c.step === "hour" ? t(hass, "jrn_hourly", { n: c.recorder_keep_days }) : nothing}
    </p>
    ${c.comparison
      ? html`<h3>${t(hass, "jrn_cmp_title", { what: comparisonTitle(hass, c.comparison) })}</h3>
          ${c.comparison.step === "hour" && c.step !== "hour"
            ? html`<p class="note">${t(hass, "jrn_hourly", { n: c.recorder_keep_days })}</p>`
            : nothing}
          ${renderSame(hass, c.comparison)}`
      : nothing}
    ${head.length > 0 ? renderRows(hass, "jrn_table_head", head) : nothing}
    ${circuit.length > 0
      ? renderRows(hass, kind === "radiator" ? "jrn_table_witness" : "jrn_table_circuit", circuit)
      : nothing}
  `;
}
