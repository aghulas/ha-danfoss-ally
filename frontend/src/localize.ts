/**
 * Localisation minimale de la carte (fr / en), le temps que le lot 4 câble la
 * carte sur le mécanisme de localisation du frontend HA. Aucun texte visible
 * n'est écrit en dur dans les composants : tout passe par `t()`.
 */
import type { DayKey, HassLike } from "./types";

type Dict = Record<string, string>;

import { en } from "./locales/en";
import { fr } from "./locales/fr";

const STRINGS = { en, fr };

function lang(hass: HassLike | undefined): "en" | "fr" {
  const code = (hass?.language ?? "en").toLowerCase();
  return code.startsWith("fr") ? "fr" : "en";
}

export type StringKey = keyof (typeof STRINGS)["en"];

/** Traduit une clé, avec substitution `{nom}` -> valeur. */
export function t(
  hass: HassLike | undefined,
  key: StringKey,
  vars: Record<string, string | number> = {},
): string {
  const dict: Dict = STRINGS[lang(hass)];
  let text = dict[pluralKey(dict, lang(hass), key, vars.n)] ?? STRINGS.en[key] ?? String(key);
  for (const [name, value] of Object.entries(vars)) {
    text = text
      .split(`{${name}}`)
      .join(typeof value === "number" ? numberText(hass, value, 2) : value);
  }
  return text;
}

/** `clé_one` quand `n` est au singulier dans la langue (en français, 0 aussi) et qu'elle existe. */
function pluralKey(dict: Dict, code: string, key: string, n: string | number | undefined): string {
  const one = `${key}_one`;
  return typeof n === "number" && one in dict && new Intl.PluralRules(code).select(n) === "one"
    ? one
    : key;
}

/** Nombre arrondi, sans zéro inutile, avec le séparateur décimal de la langue ; `null` → « – ». */
export function numberText(hass: HassLike | undefined, value: number | null, digits = 1): string {
  if (value === null) {
    return "–";
  }
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor || 0; // jamais « -0 »
  return rounded.toLocaleString(lang(hass), { maximumFractionDigits: digits, useGrouping: false });
}

const DAY_LABEL_KEYS: Record<DayKey, StringKey> = {
  mon: "day_mon",
  tue: "day_tue",
  wed: "day_wed",
  thu: "day_thu",
  fri: "day_fri",
  sat: "day_sat",
  sun: "day_sun",
};

/** Libellé court et localisé d'un jour (`mon` → « Lun » / « Mon »). */
export function dayLabel(hass: HassLike | undefined, day: DayKey): string {
  return t(hass, DAY_LABEL_KEYS[day]);
}

/** Langue effective ('en' ou 'fr') pour formater dates et nombres. */
export function language(hass: HassLike | undefined): "en" | "fr" {
  return lang(hass);
}

const MODE_KEYS: Record<string, StringKey> = {
  at_home: "mode_at_home",
  leaving_home: "mode_leaving_home",
  manual: "mode_manual",
  pause: "mode_pause",
  holiday: "mode_holiday",
  holiday_sat: "mode_holiday",
  // Pièce d'un coordinateur : suit son programme.
  schedule: "mode_schedule",
  auto: "mode_schedule",
};

/** Libellé localisé d'un mode (DP 2). Un mode inconnu retombe sur sa valeur brute. */
export function modeLabel(hass: HassLike | undefined, mode: string | null | undefined): string {
  const key = mode ? MODE_KEYS[mode] : undefined;
  return key ? t(hass, key) : (mode ?? "—");
}

const ACTION_KEYS: Record<string, StringKey> = {
  heating: "action_heating",
  preheating: "action_preheating",
  idle: "action_idle",
  off: "action_off",
};

/** Libellé localisé d'un `hvac_action` ; une valeur inconnue retombe sur sa valeur brute. */
export function actionLabel(hass: HassLike | undefined, action: string): string {
  const key = ACTION_KEYS[action];
  return key ? t(hass, key) : action;
}

const ERROR_KEYS = new Set<StringKey>([
  "err_invalid_time",
  "err_empty_or_reversed",
  "err_overlap",
  "err_too_many_transitions",
  "err_unknown_target",
  "err_grouped_device",
  "err_not_admin",
  "err_cloud_refused",
  "err_session_expired",
  "err_unknown",
]);

/**
 * Texte traduit d'un code d'erreur du contrat (§5.4). Les codes inconnus
 * retombent sur `err_unknown`, pour ne jamais afficher un code brut.
 */
export function errorText(
  hass: HassLike | undefined,
  code: string,
  vars: Record<string, string | number> = {},
): string {
  const key = `err_${code}` as StringKey;
  return t(hass, ERROR_KEYS.has(key) ? key : "err_unknown", vars);
}
