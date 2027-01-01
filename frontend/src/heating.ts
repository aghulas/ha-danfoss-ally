/**
 * Onglets « Équilibrage » et « Loi d'eau » du panneau (contrat §8.5 et §8.6), en LECTURE SEULE.
 *
 * Partie commune : choix du circuit ou des pièces, de la période, des jours et des heures, états
 * de chargement et d'erreur. Les choix et l'analyse sont dans la `HeatingSession` du panneau. Les
 * écrans montrent et expliquent ; aucun réglage n'est fait ni proposé à l'envoi. Un administrateur
 * peut partir d'ici pour noter dans le journal un réglage fait à la main (§8.7).
 */
import { LitElement, type TemplateResult, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import "./heating-balancing";
import "./heating-weather";
import { renderCurve } from "./heating-curve";
import { beyondKept, errorKey } from "./heating-reading";
import {
  HEATING_PERIODS,
  type HeatingChoice,
  type HeatingPeriod,
  chooseDays,
  isWeekday,
  readyOf,
  readyTime,
  settingsProblem,
  usable,
} from "./heating-request";
import type { HeatingSession } from "./heating-session";
import { heatingStyles } from "./heating-styles";
import { dayText } from "./heating-text";
import { scopeOf } from "./heating-volumes";
import { type StringKey, t } from "./localize";
import type { PanelNav } from "./nav";
import { roomHistoryStyles } from "./room-history-styles";
import { noteChange } from "./journal";
import type { FleetOverview, HassLike, HeatingAnalysis } from "./types";
import { ScheduleCommandError, saveProbes } from "./ws";

/** Valeur de la liste des circuits qui veut dire « pièces choisies à la main ». */
const BY_HAND = "";

/** Saisie en cours des jours et des heures : rien ne part avant « Appliquer ». */
interface Draft {
  days: Set<string>;
  start: number | null;
  end: number | null;
  step: HeatingChoice["step"];
  ready: string | null;
}

@customElement("danfoss-ally-heating")
export class DanfossAllyHeating extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public overview: FleetOverview | null = null;
  @property({ attribute: false }) public session!: HeatingSession;
  @property({ attribute: false }) public nav!: PanelNav;
  @property({ attribute: false }) public tab: "balancing" | "curve" = "balancing";
  /** Change à chaque appui sur « Actualiser » du panneau : force une relecture. */
  @property({ attribute: false }) public refreshKey = 0;
  @property({ type: Boolean, reflect: true }) public dark = false;

  @state() private _draft: Draft | null = null;
  @state() private _problem: StringKey | null = null;
  /** L'heure « prêt à » part vers Home Assistant. */
  @state() private _saving = false;
  /** Pièces cochées, pas encore analysées. */
  @state() private _rooms: Set<string> | null = null;
  /** Analyse d'où vient la saisie : une autre analyse la remet à zéro. */
  private _draftOf: HeatingAnalysis | null = null;

  /** `hass` change à chaque état de la maison : seuls sa langue et son thème comptent ici. */
  protected shouldUpdate(changed: Map<string, unknown>): boolean {
    if (this._dirty || changed.size > 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass") as HassLike | undefined;
    return (
      !old ||
      old.language !== this.hass?.language ||
      old.themes?.darkMode !== this.hass?.themes?.darkMode
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._attach();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.session.onChange === this._changed) {
      this.session.onChange = undefined;
    }
  }

  /** La session a changé : à dessiner même si `hass` arrive au même moment. */
  private _dirty = false;

  private _changed = (): void => {
    this._dirty = true;
    this.requestUpdate();
  };

  private _attach(): void {
    this.session.onChange = this._changed;
    if (this.hass) {
      this.session.update(this.hass, this.overview, this.refreshKey);
    }
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    this._dirty = false;
    this.dark =
      this.hass?.themes?.darkMode ??
      globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ??
      false;
    if (["hass", "overview", "refreshKey", "session"].some((k) => changed.has(k))) {
      this._attach();
    }
    if (this.session.analysis !== this._draftOf) {
      this._draftOf = this.session.analysis;
      this._draft = null;
      this._problem = null;
    }
  }

  // --- Rendu ---------------------------------------------------------------------------------

  protected render(): TemplateResult {
    const s = this.session;
    return html`
      <section>
        <h2>${t(this.hass, this.tab === "curve" ? "heat_curve_title" : "heat_bal_title")}</h2>
        <p class="lead">${t(this.hass, this.tab === "curve" ? "heat_curve_lead" : "heat_bal_lead")}</p>
        ${s.circuits ? this._renderFilters() : nothing}
        ${s.circuits && s.choice.circuit === null ? this._renderRooms() : nothing}
        ${s.circuits ? this._renderUnresolved() : nothing}
        ${s.error !== null && !s.busy ? this._renderError(s.error) : nothing}
        ${s.busy ? html`<p class="note" role="status">${t(this.hass, "heat_loading")}</p>` : nothing}
        ${s.analysis
          ? // Cachée et non retirée : la comparaison choisie et les saisies en cours y restent.
            html`<div class=${s.busy ? "busy" : ""} aria-busy=${s.busy} ?hidden=${s.outdated}>
              ${this._renderAnalysis(s.analysis)}
            </div>`
          : nothing}
      </section>
    `;
  }

  private _renderAnalysis(a: HeatingAnalysis): TemplateResult {
    return html`
      ${this._renderSettings(a)} ${this._renderSuspects(a)} ${this._renderLeftOut(a)}
      ${this.tab === "curve"
        ? html`${renderCurve(this.hass, this.nav, a, this._canNote() ? () => noteChange(this, "curve") : null)}
            <danfoss-ally-probes
              .hass=${this.hass}
              .analysis=${a}
              .dark=${this.dark}
              .canEdit=${this._canNote()}
              .busy=${this.session.busy}
              .saved=${() => this.session.probesChanged()}
              @probes-open=${this._changed}
            ></danfoss-ally-probes>`
        : html`<danfoss-ally-balancing
            .hass=${this.hass}
            .overview=${this.overview}
            .nav=${this.nav}
            .analysis=${a}
            .dark=${this.dark}
            .canNote=${this._canNote()}
            .busy=${this.session.busy}
            @volumes-changed=${() => this.session.volumesChanged()}
          ></danfoss-ally-balancing>`}
    `;
  }

  /** Noter un réglage dans le journal (§8.7) est réservé aux administrateurs. */
  private _canNote(): boolean {
    return this.hass?.user?.is_admin === true;
  }

  private _renderError(code: string): TemplateResult {
    return html`<div class="reading alert" role="alert">
      <b>${t(this.hass, "heat_error")}</b>
      ${t(this.hass, errorKey(code))}
      <div class="actions">
        <button @click=${() => this.session.retry()}>${t(this.hass, "heat_retry")}</button>
      </div>
    </div>`;
  }

  private _renderFilters(): TemplateResult {
    const { choice, circuits } = this.session;
    return html`
      <div class="filters">
        <select
          aria-label=${t(this.hass, "heat_circuit")}
          @change=${(ev: Event) => this._pickCircuit((ev.target as HTMLSelectElement).value)}
        >
          ${(circuits ?? []).map(
            (c) => html`<option value=${c.id ?? BY_HAND} .selected=${c.id === choice.circuit}>
              ${t(this.hass, "heat_circuit_n", {
                name: c.name ?? t(this.hass, "hist_relay"),
                n: c.rooms.length,
              })}
            </option>`,
          )}
          <option value=${BY_HAND} .selected=${choice.circuit === null}>
            ${t(this.hass, "heat_by_hand")}
          </option>
        </select>
        <span class="group" role="group" aria-label=${t(this.hass, "hist_period")}>
          ${HEATING_PERIODS.map(
            (days) => html`<button
              aria-pressed=${days === choice.period ? "true" : "false"}
              @click=${() => this._pickPeriod(days)}
            >
              ${t(this.hass, "hist_days_n", { n: days })}
            </button>`,
          )}
        </span>
      </div>
      ${(circuits ?? []).length === 0
        ? html`<p class="note">${t(this.hass, "heat_no_relay")}</p>`
        : nothing}
    `;
  }

  private _pickCircuit(value: string): void {
    this.session.choose({ ...this.session.choice, circuit: value === BY_HAND ? null : value });
  }

  /** Une autre période a d'autres jours : ceux donnés un par un ne valent plus. */
  private _pickPeriod(period: HeatingPeriod): void {
    if (period !== this.session.choice.period) {
      this.session.choose({ ...this.session.choice, period, days: null });
    }
  }

  /** Pièces liées au relais dont aucune tête n'est reconnue. */
  private _renderUnresolved(): TemplateResult | typeof nothing {
    const circuit = this.session.circuits?.find((c) => c.id === this.session.choice.circuit);
    if (!circuit || (usable(circuit) && circuit.unresolved_rooms.length === 0)) {
      return nothing;
    }
    const names = circuit.unresolved_rooms.map((r) => r.name ?? "?").join(", ");
    return html`<div class=${usable(circuit) ? "note" : "reading alert"}>
      ${usable(circuit)
        ? t(this.hass, "heat_unresolved", { names })
        : html`<b>${t(this.hass, "heat_no_rooms")}</b>
            ${names ? t(this.hass, "heat_unresolved", { names }) : nothing}
            <div class="actions">
              <button @click=${() => this._pickCircuit(BY_HAND)}>
                ${t(this.hass, "heat_by_hand")}
              </button>
            </div>`}
    </div>`;
  }

  private _renderRooms(): TemplateResult {
    const homes = (this.overview?.homes ?? []).filter((h) => h.rooms.length > 0);
    const picked = this._rooms ?? new Set(this.session.choice.rooms);
    if (homes.length === 0) {
      return html`<p class="note">${t(this.hass, "hist_no_rooms")}</p>`;
    }
    return html`
      <details class="settings" ?open=${this.session.choice.rooms.length === 0}>
        <summary>${t(this.hass, "heat_rooms_n", { n: picked.size })}</summary>
        <p class="note">${t(this.hass, "heat_rooms_help")}</p>
        ${homes.map(
          (home) => html`<fieldset>
            <legend>${home.name}</legend>
            <div class="choices">
              ${home.rooms.map(
                (room) => html`<label>
                  <input
                    type="checkbox"
                    .checked=${picked.has(room.id)}
                    @change=${() => {
                      const now = this._rooms ?? new Set(this.session.choice.rooms);
                      this._rooms = toggled(now, room.id);
                    }}
                  />
                  ${room.name}
                </label>`,
              )}
            </div>
          </fieldset>`,
        )}
        <button class="primary" ?disabled=${picked.size === 0} @click=${() => this._applyRooms(picked)}>
          ${t(this.hass, "heat_analyse")}
        </button>
      </details>
    `;
  }

  private _applyRooms(picked: Set<string>): void {
    this._rooms = null;
    this.session.choose({ ...this.session.choice, rooms: [...picked].sort() });
  }

  // --- Jours et heures -------------------------------------------------------------------------

  private _currentDraft(a: HeatingAnalysis): Draft {
    const { hours, step } = this.session.choice;
    return (
      this._draft ?? {
        days: new Set(a.occupancy.days),
        start: hours?.start ?? null,
        end: hours?.end ?? null,
        step,
        ready: readyOf(this.session.choice, a),
      }
    );
  }

  private _renderSettings(a: HeatingAnalysis): TemplateResult {
    const occ = a.occupancy;
    const known = occ.days.length > 0 && occ.start_hour !== null && occ.end_hour !== null;
    const { calendar, choice } = this.session;
    const draft = this._currentDraft(a);
    const suspects = new Set([
      ...a.indicators.suspect_days,
      ...a.indicators.left_out_days.map((d) => d.day),
    ]);
    const edit = (change: Partial<Draft>): void => {
      this._draft = { ...this._currentDraft(a), ...change };
    };
    const given = choice.days !== null || choice.exclude.length > 0 || choice.hours !== null;
    return html`
      ${known
        ? nothing
        : html`<div class="reading alert">
            <b>${t(this.hass, "heat_no_occupancy")}</b> ${t(this.hass, "heat_no_occupancy_help")}
          </div>`}
      <details class="settings" ?open=${!known}>
        <summary>
          ${known
            ? t(this.hass, occ.days.length === 1 ? "heat_window_one" : "heat_window", {
                n: occ.days.length,
                from: dayText(this.hass, occ.days[0]!),
                to: dayText(this.hass, occ.days[occ.days.length - 1]!),
                start: occ.start_hour!,
                end: occ.end_hour!,
              })
            : t(this.hass, "heat_settings")}
        </summary>
        <p class="note">
          ${given
            ? t(this.hass, "heat_source_given")
            : known
              ? t(this.hass, "heat_source_setpoints")
              : nothing}
          ${beyondKept(a.window, choice.period)
            ? t(this.hass, a.window.step === "hour" ? "heat_kept_hour" : "heat_kept", {
                n: a.window.recorder_keep_days,
              })
            : nothing}
        </p>
        <fieldset>
          <legend>${t(this.hass, "heat_days")}</legend>
          <div class="choices">
            ${calendar.map(
              (day) => html`<label>
                <input
                  type="checkbox"
                  .checked=${draft.days.has(day)}
                  @change=${() => edit({ days: toggled(this._currentDraft(a).days, day) })}
                />
                <span
                  >${dayText(this.hass, day)}
                  ${suspects.has(day)
                    ? html`<span class="mark">⚠ ${t(this.hass, "heat_suspect")}</span>`
                    : nothing}</span
                >
              </label>`,
            )}
          </div>
          <button @click=${() => edit({ days: new Set(calendar.filter(isWeekday)) })}>
            ${t(this.hass, "heat_weekdays")}
          </button>
        </fieldset>
        <fieldset>
          <legend>${t(this.hass, "heat_hours")}</legend>
          <span class="hours">
            ${this._renderHour("heat_from", draft.start, 0, (start) => edit({ start }))}
            ${this._renderHour("heat_to", draft.end, 1, (end) => edit({ end }))}
          </span>
        </fieldset>
        <fieldset>
          <legend>${t(this.hass, "heat_ready")}</legend>
          <input
            type="time"
            aria-label=${t(this.hass, "heat_ready")}
            .value=${draft.ready ?? ""}
            @change=${(ev: Event) => edit({ ready: readyTime((ev.target as HTMLInputElement).value) })}
          />
          <p class="note">${t(this.hass, "heat_ready_help")}
            ${t(this.hass, this._readyNote(a, draft.ready))}</p>
        </fieldset>
        <fieldset>
          <legend>${t(this.hass, "heat_step")}</legend>
          <select
            aria-label=${t(this.hass, "heat_step")}
            @change=${(ev: Event) =>
              edit({ step: (ev.target as HTMLSelectElement).value as Draft["step"] })}
          >
            <option value="15min" .selected=${draft.step === "15min"}>
              ${t(this.hass, "heat_step_15min")}
            </option>
            <option value="hour" .selected=${draft.step === "hour"}>
              ${t(this.hass, "heat_step_hour")}
            </option>
          </select>
        </fieldset>
        ${this._problem
          ? html`<p class="problem" role="alert">${t(this.hass, this._problem)}</p>`
          : nothing}
        <div class="actions">
          <button class="primary" ?disabled=${this._saving || this.session.busy} @click=${() => this._applySettings(a, draft)}>
            ${t(this.hass, "heat_apply")}
          </button>
          ${given
            ? html`<button
                @click=${() =>
                  this.session.choose({ ...choice, days: null, exclude: [], hours: null })}
              >
                ${t(this.hass, "heat_auto")}
              </button>`
            : nothing}
        </div>
      </details>
    `;
  }

  private _renderHour(
    label: "heat_from" | "heat_to",
    value: number | null,
    first: 0 | 1,
    pick: (hour: number | null) => void,
  ): TemplateResult {
    return html`<label>
      ${t(this.hass, label)}
      <select
        @change=${(ev: Event) => {
          const v = (ev.target as HTMLSelectElement).value;
          pick(v === "" ? null : Number(v));
        }}
      >
        <option value="" .selected=${value === null}>${t(this.hass, "heat_hour_auto")}</option>
        ${Array.from({ length: 24 }, (_, i) => i + first).map(
          (h) => html`<option value=${h} .selected=${h === value}>
            ${t(this.hass, "heat_hour", { h })}
          </option>`,
        )}
      </select>
    </label>`;
  }

  /** L'heure « prêt à » peut être gardée : par un administrateur, si le fichier est lisible. */
  private _keepsReady(a: HeatingAnalysis): boolean {
    return this._canNote() && a.ready_at !== undefined && a.probes !== null;
  }

  /** Ce que devient l'heure affichée : déjà gardée, à garder par « Appliquer », ou pour la visite. */
  private _readyNote(a: HeatingAnalysis, ready: string | null): StringKey {
    if (ready !== null && ready === a.ready_at) {
      return "heat_ready_kept";
    }
    return this._keepsReady(a) ? "heat_ready_apply" : "heat_ready_visit";
  }

  private async _applySettings(a: HeatingAnalysis, draft: Draft): Promise<void> {
    const days = [...draft.days].sort();
    // Des heures trouvées dans les consignes le seront encore ; données à la main, non.
    const found = a.occupancy.hours_source === "setpoints" || this.session.choice.hours !== null;
    const problem = settingsProblem(days, draft.start, draft.end, found);
    this._problem = problem ? (`heat_problem_${problem}` as const) : null;
    if (problem || !this.hass || this._saving) {
      return;
    }
    const { start, end, step, ready } = draft;
    const { session } = this;
    if (session.busy) {
      return; // L'analyse affichée va changer : son heure n'est peut-être plus celle qui est gardée.
    }
    const asked = (): string => JSON.stringify({ ...session.choice, ready: undefined });
    const before = asked();
    const change = ready !== (a.ready_at ?? null);
    const save = change && this._keepsReady(a);
    if (save) {
      this._saving = true;
      try {
        await saveProbes(this.hass, { ...scopeOf(a), ready_at: ready });
      } catch (err) {
        this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
        return;
      } finally {
        this._saving = false;
      }
    }
    const kept = { ready: change && !save ? ready : undefined };
    if (asked() !== before) {
      // Autre chose a été demandé pendant l'enregistrement : ces jours ne sont plus les siens.
      session.choose({ ...session.choice, ...kept }, save);
      return;
    }
    session.choose(
      {
        ...chooseDays(session.choice, a.occupancy, days),
        hours: start === null || end === null ? null : { start, end },
        step,
        ...kept,
      },
      save,
    );
  }

  private _renderSuspects(a: HeatingAnalysis): TemplateResult | typeof nothing {
    const days = a.indicators.suspect_days;
    if (days.length === 0) {
      return nothing;
    }
    const kept = a.occupancy.days.filter((d) => !days.includes(d));
    return html`<div class="reading alert">
      <b>⚠ ${t(this.hass, "heat_suspect_title", {
        days: days.map((d) => dayText(this.hass, d)).join(", "),
      })}</b>
      ${t(this.hass, "heat_suspect_text")}
      ${kept.length > 0
        ? html`<div class="actions">
            <button
              @click=${() =>
                this.session.choose(chooseDays(this.session.choice, a.occupancy, kept))}
            >
              ${t(this.hass, "heat_suspect_exclude")}
            </button>
          </div>`
        : nothing}
    </div>`;
  }

  /** Jours écartés d'office : dits, et comptés si l'utilisateur le demande. */
  private _renderLeftOut(a: HeatingAnalysis): TemplateResult | typeof nothing {
    const days = a.indicators.left_out_days.map((d) => d.day);
    if (days.length === 0) {
      return nothing;
    }
    const all = [...a.occupancy.days, ...days];
    return html`<div class="reading">
      <b>${t(this.hass, "heat_left_out_title", {
        days: days.map((d) => dayText(this.hass, d)).join(", "),
      })}</b>
      ${t(this.hass, "heat_left_out_text")}
      <div class="actions">
        <button
          @click=${() => this.session.choose(chooseDays(this.session.choice, a.occupancy, all))}
        >
          ${t(this.hass, "heat_left_out_count")}
        </button>
      </div>
    </div>`;
  }

  static styles = [roomHistoryStyles, heatingStyles];
}

function toggled(set: ReadonlySet<string>, item: string): Set<string> {
  const out = new Set(set);
  if (!out.delete(item)) {
    out.add(item);
  }
  return out;
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-heating": DanfossAllyHeating;
  }
}
