/** Mise en forme commune aux onglets « Équilibrage » et « Loi d'eau » (contrat §8.5). */
import { type TemplateResult, html, nothing } from "lit";

import { localDay } from "./heating-request";
import { levelText, reasonText } from "./heating-reading";
import { shareText } from "./history-reading";
import { language, t } from "./localize";
import type { HassLike, HeatingConfidence } from "./types";

const NONE = "–";
/** Espace insécable : un chiffre ne quitte pas son unité en bout de ligne. */
const NB = "\u00a0";

/** « lun. 5 janv. », jour civil (jamais décalé par le fuseau). */
export function dayText(hass: HassLike | undefined, day: string): string {
  return new Intl.DateTimeFormat(language(hass), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(localDay(day));
}

export function numberText(hass: HassLike | undefined, value: number | null, digits = 1): string {
  return value === null
    ? NONE
    : value.toLocaleString(language(hass), { maximumFractionDigits: digits });
}

export function degreesText(hass: HassLike | undefined, value: number | null): string {
  return value === null ? NONE : `${numberText(hass, value)}${NB}°C`;
}

/** Écart à la consigne, toujours signé. */
export function gapText(hass: HassLike | undefined, value: number | null): string {
  return value === null
    ? NONE
    : `${value > 0 ? "+" : value < 0 ? "−" : ""}${numberText(hass, Math.abs(value))}${NB}°C`;
}

export function openingText(value: number | null): string {
  return value === null ? NONE : `${Math.round(value)}${NB}%`;
}

export function partText(value: number | null): string {
  return value === null ? NONE : shareText(value).replace(/ /g, NB);
}

/** Confiance et ses raisons, une phrase chacune. */
export function renderConfidence(
  hass: HassLike | undefined,
  confidence: HeatingConfidence,
  open = false,
): TemplateResult {
  return html`<details class="why" ?open=${open}>
    <summary>${t(hass, levelText(confidence.level))}</summary>
    ${confidence.reasons.length > 0
      ? html`<ul>
          ${confidence.reasons.map((r) => html`<li>${t(hass, reasonText(r), { code: r })}</li>`)}
        </ul>`
      : nothing}
  </details>`;
}
