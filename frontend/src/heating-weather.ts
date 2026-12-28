/**
 * Eau et dehors de l'onglet « Loi d'eau » (contrat §3.11, §8.6) : ce que font les vannes les jours
 * froids et les jours doux, et le choix des deux sondes. Un sens de réglage, jamais une valeur. Le
 * choix n'écrit que dans le fichier des sondes ; rien n'est réglé dans le chauffage.
 */
import { LitElement, type TemplateResult, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import { errorKey } from "./heating-reading";
import { heatingStyles } from "./heating-styles";
import { degreesText, openingText, partText } from "./heating-text";
import { scopeOf } from "./heating-volumes";
import { type StringKey, t } from "./localize";
import { roomHistoryStyles } from "./room-history-styles";
import type { HassLike, HeatingAnalysis, HeatingProbe, HeatingSide, HeatingSlope } from "./types";
import { ScheduleCommandError, saveProbes } from "./ws";

const SLOPE_TEXT: Record<string, { title: StringKey; text: StringKey }> = {
  even: { title: "heat_slope_even", text: "heat_slope_even_text" },
  too_flat: { title: "heat_slope_flat", text: "heat_slope_flat_text" },
  too_steep: { title: "heat_slope_steep", text: "heat_slope_steep_text" },
};
const SLOPE_WHY: Record<string, StringKey> = {
  circuit_unknown: "heat_slope_why_circuit",
  outdoor_not_read: "heat_slope_why_outdoor",
  weather_alike: "heat_slope_why_alike",
  valves_at_their_limit: "heat_slope_why_limit",
  suspect_days: "heat_slope_why_suspect",
  against_circuit: "heat_slope_why_against",
};

/** Titre et phrase de la comparaison jours froids / jours doux ; un code inconnu reste neutre. */
export function slopeText(slope: HeatingSlope): { title: StringKey; text: StringKey } {
  return (
    SLOPE_TEXT[slope.reading] ?? {
      title: "heat_slope_unknown",
      text: SLOPE_WHY[slope.reasons[0] ?? ""] ?? "heat_slope_why_other",
    }
  );
}

/** Rien sans sonde du dehors, ni avec une intégration plus ancienne que cet écran. */
export function renderSlope(
  hass: HassLike | undefined,
  slope: HeatingSlope | null | undefined,
): TemplateResult | typeof nothing {
  if (!slope) {
    return nothing;
  }
  const { title, text } = slopeText(slope);
  const side = (label: StringKey, s: HeatingSide): TemplateResult => html`<li>
    ${t(hass, label, { n: s.days.length, outdoor: degreesText(hass, s.outdoor) })}
    ${s.water === null ? nothing : t(hass, "heat_slope_water", { water: degreesText(hass, s.water) })}
    ${t(hass, "heat_slope_valves", {
      median: openingText(s.valve_median),
      full: partText(s.full_open_share),
      cold: partText(s.cold_share),
    })}
  </li>`;
  return html`<div class="reading">
    <b>${t(hass, title)}</b>
    ${t(hass, text)}
    ${slope.colder && slope.milder
      ? html`<ul>
          ${side("heat_slope_colder", slope.colder)} ${side("heat_slope_milder", slope.milder)}
        </ul>`
      : nothing}
    ${slope.reasons.includes("few_days") ? html`<p>${t(hass, "heat_slope_few")}</p>` : nothing}
  </div>`;
}

export interface ProbeOption {
  id: string;
  name: string;
}

/** Sondes de température dont Home Assistant garde l'historique, sans celles des têtes. */
export function probeOptions(hass: HassLike | undefined): ProbeOption[] {
  return Object.values(hass?.states ?? {})
    .filter(
      ({ entity_id: id, attributes: a }) =>
        id.startsWith("sensor.") &&
        a.state_class === "measurement" &&
        ["°C", "°F", "K"].includes(String(a.unit_of_measurement)) &&
        hass?.entities?.[id]?.platform !== "danfoss_ally_cloud",
    )
    .map((s) => ({ id: s.entity_id, name: String(s.attributes.friendly_name ?? s.entity_id) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || (a.id < b.id ? -1 : 1));
}

type Kind = "outdoor" | "water";
/** Valeur de la liste pour une sonde supprimée depuis : ni « aucune », ni une autre. */
const GONE = "?";
const valueOf = (probe: HeatingProbe | null): string => (probe ? (probe.entity_id ?? GONE) : "");

@customElement("danfoss-ally-probes")
export class DanfossAllyProbes extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public analysis!: HeatingAnalysis;
  @property({ attribute: false }) public canEdit = false;
  /** Une analyse est en cours : les sondes affichées ne sont peut-être plus les bonnes. */
  @property({ attribute: false }) public busy = false;
  @property({ type: Boolean, reflect: true }) public dark = false;
  /** Prévenu même si l'onglet a été quitté pendant l'enregistrement : un événement se perdrait. */
  @property({ attribute: false }) public saved?: () => void;

  @state() private _draft: Partial<Record<Kind, string>> = {};
  @state() private _saving = false;
  @state() private _problem: StringKey | null = null;

  protected willUpdate(changed: Map<string, unknown>): void {
    const old = changed.get("analysis") as HeatingAnalysis | undefined;
    if (old && JSON.stringify(scopeOf(old)) !== JSON.stringify(scopeOf(this.analysis))) {
      this._draft = {};
      this._problem = null;
    } else if (old && this._changes() === null) {
      this._draft = {};
    }
  }

  protected render(): TemplateResult | typeof nothing {
    const { probes, circuit } = this.analysis;
    if (probes === undefined) {
      return nothing;
    }
    if (probes === null) {
      return html`<p class="reading alert">${t(this.hass, "heat_probe_err_file")}</p>`;
    }
    const off = this._saving || this.busy;
    return html`<details class="settings" @toggle=${(ev: Event) => this._opened(ev)}>
      <summary>${t(this.hass, "heat_probe_title")}</summary>
      <p class="note">${t(this.hass, "heat_probe_help")}</p>
      ${this._renderProbe("outdoor", probes.outdoor)}
      ${circuit.id === null
        ? html`<p class="note">${t(this.hass, "heat_probe_by_hand")}</p>`
        : this._renderProbe("water", probes.water)}
      ${this._problem
        ? html`<p class="problem" role="alert">${t(this.hass, this._problem)}</p>`
        : nothing}
      ${this.canEdit
        ? html`<div class="actions">
            <button class="primary" ?disabled=${off || !this._changes()} @click=${() => this._save()}>
              ${t(this.hass, "jrn_save")}
            </button>
          </div>`
        : html`<p class="note">${t(this.hass, "heat_probe_admin")}</p>`}
    </details>`;
  }

  /** Une sonde créée depuis l'ouverture de la page doit être dans la liste. */
  private _opened(ev: Event): void {
    if ((ev.target as HTMLDetailsElement).open) {
      this.dispatchEvent(new CustomEvent("probes-open"));
    }
  }

  private _renderProbe(kind: Kind, probe: HeatingProbe | null): TemplateResult {
    const label = t(this.hass, kind === "water" ? "heat_probe_water" : "heat_probe_outdoor");
    const gone = t(this.hass, "heat_probe_gone");
    const none = t(this.hass, "heat_probe_none");
    if (!this.canEdit) {
      return html`<p>${label} : ${probe ? (probe.name ?? gone) : none}</p>`;
    }
    const now = valueOf(probe);
    const picked = this._draft[kind] ?? now;
    const options = [{ id: "", name: none }, ...probeOptions(this.hass)];
    // Celle d'aujourd'hui reste dans la liste, même supprimée ou sans mesure en ce moment.
    if (!options.some((o) => o.id === now)) {
      options.push({ id: now, name: probe?.name ?? gone });
    }
    return html`<fieldset>
      <legend>${label}</legend>
      <select
        aria-label=${label}
        ?disabled=${this._saving}
        @change=${(ev: Event) =>
          (this._draft = { ...this._draft, [kind]: (ev.target as HTMLSelectElement).value })}
      >
        ${options.map(
          (o) => html`<option value=${o.id} .selected=${o.id === picked}>
            ${o.id === "" || o.id === GONE || o.name === o.id ? o.name : `${o.name} (${o.id})`}
          </option>`,
        )}
      </select>
    </fieldset>`;
  }

  /** Ce qui change vraiment ; `null` : rien. Une sonde laissée telle quelle n'est pas envoyée. */
  private _changes(): Partial<Record<Kind, string | null>> | null {
    const { probes } = this.analysis;
    const out: Partial<Record<Kind, string | null>> = {};
    for (const kind of ["outdoor", "water"] as const) {
      const picked = this._draft[kind];
      if (probes && picked !== undefined && picked !== valueOf(probes[kind])) {
        out[kind] = picked === "" ? null : picked;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  }

  private async _save(): Promise<void> {
    const { hass } = this;
    const changes = this._changes();
    if (!hass || !changes || this._saving || this.busy) {
      return;
    }
    this._saving = true;
    this._problem = null;
    try {
      await saveProbes(hass, { ...scopeOf(this.analysis), ...changes });
      // La saisie reste affichée jusqu'à l'analyse suivante : l'effacer montrerait l'ancienne sonde.
      this.saved?.();
    } catch (err) {
      this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
    } finally {
      this._saving = false;
    }
  }

  static styles = [roomHistoryStyles, heatingStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-probes": DanfossAllyProbes;
  }
}
