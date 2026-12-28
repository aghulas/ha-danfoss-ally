/**
 * Contenu de l'onglet « Loi d'eau » (contrat §8.6) : ce que font les vannes du circuit, jour par
 * jour, et le sens dans lequel chercher. Jamais une valeur de pente ; l'équilibrage d'abord.
 */
import { type TemplateResult, html, nothing } from "lit";

import { circuitText, curveDays, excludedHeads, reasonText } from "./heating-reading";
import { dayText, degreesText, openingText, partText, renderConfidence } from "./heating-text";
import { renderSlope } from "./heating-weather";
import { t } from "./localize";
import { BALANCING_PATH, type PanelNav } from "./nav";
import type { HassLike, HeatingAnalysis, ValveFigures } from "./types";

const PARTS = [
  { cls: "b1", key: "nearly_closed_share", label: "heat_nearly_closed" },
  { cls: "b2", key: "regulating_share", label: "heat_regulating" },
  { cls: "b3", key: "full_open_share", label: "heat_full_open" },
] as const;

export function renderCurve(
  hass: HassLike | undefined,
  nav: PanelNav,
  a: HeatingAnalysis,
  note: (() => void) | null,
): TemplateResult {
  const c = a.indicators;
  const text = circuitText(c.reading);
  const short = c.short_heads.length;
  const late = c.late_heads?.length ?? 0;
  const necks = a.comparisons?.bottlenecks?.places.length ?? 0;
  const excluded = excludedHeads(a);
  const tone = { water_too_hot: "ample", water_too_hot_by_day: "alert", water_too_cold: "net", imbalance: "alert" } as const;
  return html`
    <div class="reading ${tone[c.reading as keyof typeof tone] ?? ""}">
      <b>${t(hass, text.title)}</b>
      ${t(hass, text.text)}
      ${c.valve_median !== null
        ? html`<p>
            ${t(hass, "heat_curve_figures", {
              n: c.judged_heads,
              median: openingText(c.valve_median),
              closed: partText(c.nearly_closed_share),
              full: partText(c.full_open_share),
              cold: partText(c.cold_share),
            })}
          </p>`
        : nothing}
      ${renderMorning(hass, a)}
      ${short > 0
        ? html`<p>
            ${t(hass, "heat_curve_short", { n: short })}
            <a href=${nav.href(BALANCING_PATH)} @click=${(ev: Event) => nav.navigate(BALANCING_PATH, ev)}
              >${t(hass, "heat_curve_to_balancing")}</a
            >
          </p>`
        : nothing}
      ${necks > 0 && c.reading !== "water_too_cold"
        ? html`<p>
            ${t(hass, "heat_curve_necks", { n: necks })}
            <a href=${nav.href(BALANCING_PATH)} @click=${(ev: Event) => nav.navigate(BALANCING_PATH, ev)}
              >${t(hass, "heat_curve_to_balancing")}</a
            >
          </p>`
        : nothing}
      ${late > 0 ? html`<p>${t(hass, "heat_curve_late", { n: late })}</p>` : nothing}
      ${renderConfidence(hass, c.confidence, c.reading === "unknown")}
    </div>
    ${renderSlope(hass, c.slope)}
    <div class="reading">
      <b>${t(hass, "heat_rule_title")}</b>
      <ul>
        <li>${t(hass, "heat_rule_order")}</li>
        <li>${t(hass, knowsWeather(a) ? "heat_rule_direction_known" : "heat_rule_direction")}</li>
        <li>${t(hass, "heat_rule_step")}</li>
      </ul>
      ${note
        ? html`<div class="actions">
            <button @click=${note}>${t(hass, "jrn_note_curve")}</button>
          </div>`
        : nothing}
    </div>
    ${renderDays(hass, a)}
    ${excluded.length > 0
      ? html`<details>
          <summary>
            ${t(hass, "heat_excluded_n", { n: c.excluded.length, total: a.heads.length })}
          </summary>
          <ul>
            ${excluded.map(
              ({ reason, names }) => html`<li>
                ${t(hass, reasonText(reason), { code: reason })} ${names.join(", ")}
              </li>`,
            )}
          </ul>
        </details>`
      : nothing}
  `;
}

/** L'eau et le dehors sont connus tous les deux, au moins un jour. */
function knowsWeather(a: HeatingAnalysis): boolean {
  return (["water", "outdoor"] as const).every((k) => a.indicators.days.some((d) => d[k] != null));
}

/** Le matin, à l'heure où les pièces doivent être prêtes ; sans cette heure, dire quoi donner. */
function renderMorning(hass: HassLike | undefined, a: HeatingAnalysis): TemplateResult | typeof nothing {
  const { morning, reading } = a.indicators;
  if (!morning) {
    return morning === null && reading === "water_too_hot"
      ? html`<p>${t(hass, "heat_morning_unset")}</p>`
      : nothing;
  }
  if (morning.mornings === 0) {
    return html`<p>${t(hass, "heat_morning_none", { time: morning.ready_at })}</p>`;
  }
  return html`<p>
    ${t(hass, "heat_morning", {
      time: morning.ready_at,
      full: partText(morning.full_open_share),
      cold: partText(morning.cold_share),
      tight: morning.tight_mornings,
      n: morning.mornings,
    })}
  </p>`;
}

function renderDays(hass: HassLike | undefined, a: HeatingAnalysis): TemplateResult | typeof nothing {
  const days = curveDays(a);
  if (days.length === 0) {
    return nothing;
  }
  // Une colonne sans aucune mesure ne dirait rien.
  const degrees = (
    [
      ["outdoor", "heat_col_outdoor"],
      ["water", "heat_col_water"],
    ] as const
  ).filter(([key]) => days.some((d) => d.figures?.[key] != null));
  return html`
    <h3>${t(hass, "heat_days_title")}</h3>
    <div class="legend">
      ${PARTS.map(
        (p) => html`<span
          ><svg class="swatch" aria-hidden="true"><rect class=${p.cls} width="14" height="10"></rect></svg
          >${t(hass, p.label)}</span
        >`,
      )}
    </div>
    <div class="table days">
      <table>
        <thead>
          <tr>
            <th scope="col">${t(hass, "hist_day")}</th>
            <th scope="col" class="split">${t(hass, "heat_col_split")}</th>
            <th scope="col">${t(hass, "heat_col_median")}</th>
            <th scope="col">${t(hass, "heat_col_cold")}</th>
            ${degrees.map(([, label]) => html`<th scope="col">${t(hass, label)}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${days.map(
            ({ day, figures, suspect }) => html`<tr>
              <th scope="row">
                ${dayText(hass, day)}
                ${suspect ? html`<span class="sub suspect">⚠ ${t(hass, "heat_suspect")}</span>` : nothing}
              </th>
              <td class="split">
                ${figures ? renderSplit(figures) : t(hass, "hist_unknown")}
              </td>
              <td data-label=${t(hass, "heat_col_median")}>
                ${openingText(figures?.valve_median ?? null)}
              </td>
              <td data-label=${t(hass, "heat_col_cold")}>${partText(figures?.cold_share ?? null)}</td>
              ${degrees.map(
                ([key, label]) => html`<td data-label=${t(hass, label)}>
                  ${degreesText(hass, figures?.[key] ?? null)}
                </td>`,
              )}
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <p class="note">
      ${t(hass, "heat_cold_note")} ${degrees.length > 0 ? t(hass, "heat_degrees_note") : nothing}
    </p>
  `;
}

/** Barre des trois parts, avec leurs chiffres dans le même ordre. */
function renderSplit(f: ValveFigures): TemplateResult {
  return html`<div class="bar" aria-hidden="true">
      ${PARTS.map((p) =>
        (f[p.key] ?? 0) > 0
          ? html`<i class=${p.cls} style="flex:${f[p.key]} 0 0"></i>`
          : nothing,
      )}
    </div>
    <span class="sub">${PARTS.map((p) => partText(f[p.key])).join(" · ")}</span>`;
}
