/**
 * Onglet « Journal » (contrat §8.7) : les réglages de chauffage faits à la main (té d'un radiateur,
 * loi d'eau d'un circuit), et ce que les indicateurs disent avant et après.
 *
 * Écrire dans le journal est réservé aux administrateurs, et n'écrit que là : rien n'est envoyé à
 * une tête, un relais ou une chaudière.
 */
import { LitElement, type TemplateResult, css, html, noChange, nothing } from "lit";
import { property } from "lit/decorators.js";
import { live } from "lit/directives/live.js";

import { customElement } from "./define";
import { errorKey } from "./heating-reading";
import type { HeatingSession } from "./heating-session";
import { heatingStyles } from "./heating-styles";
import { dayText } from "./heating-text";
import { type Draft, changeDraft, editDraft, linked, newDraft, radiators, usableCircuits, withTargets } from "./journal";
import { renderComparison } from "./journal-comparison";
import { comparisonTitle } from "./journal-same";
import type { JournalSession, WritePlace } from "./journal-session";
import { language, t } from "./localize";
import { roomHistoryStyles } from "./room-history-styles";
import type { FleetOverview, HassLike, JournalChange, JournalComparison, Room } from "./types";

/** Valeur de la liste des circuits qui veut dire « pièces choisies à la main ». */
const BY_HAND = "";

@customElement("danfoss-ally-journal")
export class DanfossAllyJournal extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public overview: FleetOverview | null = null;
  @property({ attribute: false }) public rooms: Room[] = [];
  @property({ attribute: false }) public session!: JournalSession;
  /** Choix des onglets « Équilibrage » et « Loi d'eau » : circuit proposé d'abord. */
  @property({ attribute: false }) public heating!: HeatingSession;
  @property({ attribute: false }) public refreshKey = 0;
  @property({ type: Boolean, reflect: true }) public dark = false;

  /** Jours décochés dans la comparaison ouverte, pas encore appliqués. */
  private _excluded: Set<string> | null = null;
  private _excludedOf: JournalComparison | null = null;

  /** `hass` change à chaque état de la maison : seuls langue, thème et droits comptent ici. */
  protected shouldUpdate(changed: Map<string, unknown>): boolean {
    if (this._dirty || changed.size !== 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass") as HassLike | undefined;
    return (
      !old ||
      old.language !== this.hass?.language ||
      old.themes?.darkMode !== this.hass?.themes?.darkMode ||
      old.user?.is_admin !== this.hass?.user?.is_admin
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
      this.session.update(this.hass, this.refreshKey);
    }
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    this._dirty = false;
    this.dark =
      this.hass?.themes?.darkMode ??
      globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ??
      false;
    if (["hass", "refreshKey", "session"].some((k) => changed.has(k))) {
      this._attach();
    }
    if (this.session.comparison !== this._excludedOf) {
      this._excludedOf = this.session.comparison;
      this._excluded = null;
    }
    if (this.session.draft) {
      this.session.draft = withTargets(this.session.draft, this.heating);
    }
  }

  private get _admin(): boolean {
    return this.hass?.user?.is_admin === true;
  }

  // --- Rendu -----------------------------------------------------------------------------------

  protected render(): TemplateResult {
    const s = this.session;
    return html`
      <section>
        <h2>${t(this.hass, "jrn_title")}</h2>
        <p class="lead">${t(this.hass, "jrn_lead")}</p>
        ${s.error !== null
          ? this._renderError("jrn_error", s.error, () => void s.load())
          : s.changes === null
            ? html`<p class="note" role="status">${t(this.hass, "loading")}</p>`
            : nothing}
        ${this._admin ? this._renderEditor() : html`<p class="note">${t(this.hass, "jrn_admin")}</p>`}
        ${this._renderWriteError(null)}
        ${s.changes?.length === 0
          ? html`<p class="note">${t(this.hass, "jrn_empty")}</p>`
          : nothing}
        <ol class="changes">
          ${(s.changes ?? []).map((change) => this._renderChange(change))}
        </ol>
      </section>
    `;
  }

  /** Refus d'une écriture, à côté du bouton qui l'a demandée. */
  private _renderWriteError(at: WritePlace | null): TemplateResult | typeof nothing {
    const { writeError, writeErrorAt } = this.session;
    return writeError !== null && writeErrorAt === at
      ? html`<p class="problem" role="alert">
          ${t(this.hass, "jrn_write_error")} ${t(this.hass, errorKey(writeError))}
        </p>`
      : nothing;
  }

  private _renderError(
    title: "jrn_error" | "jrn_compare_error",
    code: string,
    retry: () => void,
  ): TemplateResult {
    return html`<div class="reading alert" role="alert">
      <b>${t(this.hass, title)}</b> ${t(this.hass, errorKey(code))}
      <div class="actions"><button @click=${retry}>${t(this.hass, "heat_retry")}</button></div>
    </div>`;
  }

  /** Objet du réglage, au nom qu'il portait le jour de la saisie. */
  private _object(change: JournalChange): string {
    const circuit = change.circuit_name ?? t(this.hass, change.circuit === null ? "jrn_by_hand" : "hist_relay");
    return change.kind === "radiator"
      ? (change.head_name ?? "?")
      : t(this.hass, "jrn_curve_of", { circuit });
  }

  private _when(change: JournalChange): string {
    return new Intl.DateTimeFormat(language(this.hass), {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(change.at));
  }

  private _values(change: JournalChange): string {
    return `${change.value_before || t(this.hass, "jrn_not_noted")} → ${change.value_after}`;
  }

  private _renderChange(change: JournalChange): TemplateResult {
    const s = this.session;
    const open = s.open === change.id;
    const named = this._object(change);
    const about = (key: "jrn_compare" | "jrn_close" | "jrn_edit" | "jrn_delete"): string =>
      `${t(this.hass, key)} – ${named}, ${this._when(change)}`;
    return html`<li>
      <p class="when">${this._when(change)}</p>
      <p class="object">${named}</p>
      <p class="values">${this._values(change)}</p>
      ${change.kind === "radiator" && change.circuit_name
        ? html`<p class="note">${t(this.hass, "jrn_circuit_of", { circuit: change.circuit_name })}</p>`
        : nothing}
      ${change.comparison
        ? html`<p class="note">
            ${t(this.hass, "jrn_cmp_from", { what: comparisonTitle(this.hass, change.comparison) })}
          </p>`
        : nothing}
      ${change.note ? html`<p class="text">${change.note}</p>` : nothing}
      <div class="actions">
        <button
          aria-expanded=${open ? "true" : "false"}
          aria-label=${about(open ? "jrn_close" : "jrn_compare")}
          @click=${() => s.toggle(change.id)}
        >
          ${t(this.hass, open ? "jrn_close" : "jrn_compare")}
        </button>
        ${this._admin
          ? html`<button
                aria-label=${about("jrn_edit")}
                ?disabled=${s.saving}
                @click=${() => this._edit(change)}
              >
                ${t(this.hass, "jrn_edit")}
              </button>
              <button
                aria-label=${about("jrn_delete")}
                ?disabled=${s.saving}
                @click=${() => this._delete(change)}
              >
                ${t(this.hass, "jrn_delete")}
              </button>`
          : nothing}
      </div>
      ${this._renderWriteError(`delete:${change.id}`)}
      ${open ? this._renderOpen(change) : nothing}
    </li>`;
  }

  private _renderOpen(change: JournalChange): TemplateResult {
    const s = this.session;
    if (s.comparisonError !== null) {
      return this._renderError("jrn_compare_error", s.comparisonError, () => s.retryComparison());
    }
    const c = s.comparison;
    if (!c) {
      return html`<p class="note" role="status">${t(this.hass, "heat_loading")}</p>`;
    }
    const others = (s.changes ?? [])
      .filter((o) => c.other_changes.includes(o.id))
      .map((o) => `${this._when(o)} – ${this._object(o)}, ${this._values(o)}`);
    return html`<div class="comparison">
      ${renderComparison(this.hass, change, c, others)}
      ${this._admin ? this._renderDays(change, c) : nothing}
    </div>`;
  }

  /** Jours à écarter à la main : congés pendant lesquels les consignes n'ont pas été baissées. */
  private _renderDays(change: JournalChange, c: JournalComparison): TemplateResult | typeof nothing {
    const days = [
      ...new Set([...c.before.days, ...(c.after?.days ?? []), ...change.exclude_days]),
    ].sort();
    if (days.length === 0) {
      return nothing;
    }
    const excluded = this._excluded ?? new Set(change.exclude_days);
    return html`<details class="settings">
      <summary>${t(this.hass, "jrn_days")}</summary>
      <p class="note">${t(this.hass, "jrn_days_help")}</p>
      <div class="choices">
        ${days.map(
          (day) => html`<label>
            <input
              type="checkbox"
              .checked=${!excluded.has(day)}
              @change=${() => {
                const next = new Set(this._excluded ?? change.exclude_days);
                if (!next.delete(day)) {
                  next.add(day);
                }
                this._excluded = next;
                this.requestUpdate();
              }}
            />
            ${dayText(this.hass, day)}
          </label>`,
        )}
      </div>
      <button
        class="primary"
        ?disabled=${this._excluded === null || this.session.saving}
        @click=${() =>
          void this.session.put({
            ...editDraft(change),
            id: change.id,
            exclude: [...excluded].sort(),
          })}
      >
        ${t(this.hass, "heat_apply")}
      </button>
      ${this._renderWriteError(`days:${change.id}`)}
    </details>`;
  }

  private _delete(change: JournalChange): void {
    const question = t(this.hass, "jrn_confirm_delete", {
      what: this._object(change),
      when: this._when(change),
    });
    if (typeof globalThis.confirm === "function" && globalThis.confirm(question)) {
      void this.session.remove(change.id);
    }
  }

  // --- Saisie ------------------------------------------------------------------------------------

  private _edit(change: JournalChange): void {
    this.session.edit(editDraft(change));
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector("form")?.scrollIntoView({ block: "nearest" }),
    );
  }

  private _new(): void {
    const draft = newDraft(this.session.changes ?? [], this.heating);
    const circuits = usableCircuits(this.session.circuits);
    if (draft.circuit === null && !draft.targets) {
      draft.circuit = circuits[0]?.id ?? null;
    }
    this.session.edit(draft);
  }

  private _set(change: Partial<Draft>): void {
    const { draft } = this.session;
    if (draft) {
      this.session.edit(changeDraft(this.session.changes ?? [], draft, change));
    }
  }

  private _renderEditor(): TemplateResult {
    const s = this.session;
    const { draft } = s;
    if (!draft) {
      return html`<div class="actions">
        <button class="primary" ?disabled=${s.changes === null} @click=${() => this._new()}>
          ${t(this.hass, "jrn_new")}
        </button>
      </div>`;
    }
    const heads = radiators(draft, s.circuits, this.overview, this.rooms);
    const old = s.changes?.find((c) => c.id === draft.id);
    if (draft.head && !heads.some((h) => h.id === draft.head)) {
      // Radiateur disparu depuis : son réglage reste corrigeable.
      heads.unshift({ id: draft.head, name: old?.head_name ?? "?" });
    }
    const text = (ev: Event): string => (ev.target as HTMLInputElement).value;
    return html`<form
      @submit=${(ev: Event) => {
        ev.preventDefault();
        void s.save();
      }}
    >
      <h3>${t(this.hass, draft.id ? "jrn_form_edit" : "jrn_form_new")}</h3>
      <fieldset class="all" ?disabled=${s.saving}>
      <p class="note">${t(this.hass, "jrn_form_help")}</p>
      <fieldset>
        <legend>${t(this.hass, "jrn_what")}</legend>
        <div class="kinds">
          ${(["radiator", "curve"] as const).map(
            (kind) => html`<label>
              <input
                type="radio"
                name="kind"
                .checked=${draft.kind === kind}
                @change=${() => this._set({ kind })}
              />
              ${t(this.hass, `jrn_kind_${kind}`)}
            </label>`,
          )}
        </div>
      </fieldset>
      <div class="fields">
        ${this._renderCircuit(draft, old)}
        ${draft.kind === "radiator"
          ? html`<label>
              ${t(this.hass, "heat_col_radiator")}
              <select @change=${(ev: Event) => this._set({ head: text(ev) || null })}>
                <option value="" .selected=${!draft.head}>${t(this.hass, "jrn_pick")}</option>
                ${heads.map(
                  (h) => html`<option value=${h.id} .selected=${h.id === draft.head}>
                    ${h.name}
                  </option>`,
                )}
              </select>
            </label>`
          : nothing}
        <label>
          ${t(this.hass, "jrn_when")}
          <input
            type="datetime-local"
            .value=${
              // Champ incomplet : y réécrire « vide » effacerait toute la date.
              draft.when ? live(draft.when) : noChange
            }
            @change=${(ev: Event) => this._set({ when: text(ev) })}
          />
        </label>
        <label>
          ${t(this.hass, "jrn_value_before")}
          <input
            type="text"
            maxlength="60"
            placeholder=${t(this.hass, draft.kind === "radiator" ? "jrn_example_turns" : "jrn_example_slope")}
            .value=${draft.before}
            @input=${(ev: Event) => this._set({ before: text(ev) })}
          />
        </label>
        <label>
          ${t(this.hass, "jrn_value_after")}
          <input
            type="text"
            maxlength="60"
            .value=${draft.after}
            @input=${(ev: Event) => this._set({ after: text(ev) })}
          />
        </label>
        <label class="wide">
          ${t(this.hass, "jrn_note")}
          <textarea
            rows="2"
            maxlength="2000"
            .value=${draft.note}
            @input=${(ev: Event) => this._set({ note: text(ev) })}
          ></textarea>
        </label>
      </div>
      ${draft.comparison && draft.kind === "radiator" && draft.head
        ? html`<p class="note" role="status">
            ${t(this.hass, linked(draft) ? "jrn_cmp_linked" : "jrn_cmp_not_linked", {
              what: comparisonTitle(this.hass, draft.comparison),
            })}
          </p>`
        : nothing}
      ${s.problem ? html`<p class="problem" role="alert">${t(this.hass, s.problem)}</p>` : nothing}
      <div class="actions">
        <button class="primary" type="submit" ?disabled=${s.saving}>
          ${t(this.hass, "jrn_save")}
        </button>
        <button type="button" @click=${() => s.edit(null)}>${t(this.hass, "jrn_cancel")}</button>
      </div>
      </fieldset>
    </form>`;
  }

  /** Circuit d'un relais, ou les pièces choisies à la main dans l'onglet « Équilibrage ». */
  private _renderCircuit(draft: Draft, old: JournalChange | undefined): TemplateResult {
    const circuits = usableCircuits(this.session.circuits).map((c) => ({
      id: c.id!,
      name: c.name ?? t(this.hass, "hist_relay"),
    }));
    if (draft.circuit !== null && !circuits.some((c) => c.id === draft.circuit)) {
      circuits.unshift({ id: draft.circuit, name: old?.circuit_name ?? "?" });
    }
    const targets = draft.targets ?? this.heating.request()?.targets ?? null;
    if (circuits.length === 0 && !targets) {
      return html`<p class="note wide">${t(this.hass, "jrn_no_circuit")}</p>`;
    }
    return html`<label>
      ${t(this.hass, "heat_circuit")}
      <select
        @change=${(ev: Event) => {
          const id = (ev.target as HTMLSelectElement).value;
          this._set({ circuit: id === BY_HAND ? null : id, targets: id === BY_HAND ? targets : null, head: null });
        }}
      >
        ${circuits.map(
          (c) => html`<option value=${c.id} .selected=${c.id === draft.circuit}>${c.name}</option>`,
        )}
        ${targets
          ? html`<option value=${BY_HAND} .selected=${draft.circuit === null}>
              ${t(this.hass, "heat_rooms_n", { n: targets.length })}
            </option>`
          : nothing}
      </select>
    </label>`;
  }

  static styles = [
    roomHistoryStyles,
    heatingStyles,
    css`
      form {
        margin: 12px 0;
        padding: 4px 14px 14px;
        border: 1px solid var(--axis);
        border-radius: 8px;
      }
      form h3 {
        margin-top: 10px;
        font-size: 1rem;
        color: var(--ink);
      }
      form .all {
        margin: 0;
      }
      form legend {
        padding-top: 8px;
        font-size: max(12px, 0.85rem);
        font-weight: 400;
      }
      .kinds {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 20px;
      }
      .kinds label {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 36px;
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
        gap: 12px;
        margin-bottom: 12px;
        font-size: max(12px, 0.85rem);
      }
      .fields label {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .fields .wide {
        grid-column: 1 / -1;
      }
      .fields input,
      .fields select,
      textarea {
        box-sizing: border-box;
        width: 100%;
        min-height: 40px;
        padding: 6px 10px;
        border: 1px solid var(--axis);
        border-radius: 8px;
        background: var(--surface);
        color: var(--ink);
        color-scheme: light;
        /* 16 px : sinon Safari agrandit la page quand on entre dans le champ. */
        font: inherit;
        font-size: 1rem;
      }
      :host([dark]) .fields input,
      :host([dark]) textarea {
        color-scheme: dark;
      }
      .changes {
        margin: 12px 0 0;
        padding: 0;
        list-style: none;
      }
      .changes > li {
        padding: 14px 0;
        border-top: 1px solid var(--grid);
      }
      .changes p {
        margin: 0 0 2px;
      }
      .when {
        color: var(--ink2);
        font-size: max(12px, 0.8rem);
      }
      .object {
        font-weight: 600;
      }
      .text {
        font-size: 0.9rem;
        white-space: pre-line;
        overflow-wrap: anywhere;
      }
      .values {
        overflow-wrap: anywhere;
      }
      .changes .actions {
        margin-top: 8px;
      }
      .comparison .weather {
        margin: 12px 0;
        font-size: 0.9rem;
        line-height: 1.45;
      }
      .sides {
        margin: 0 0 4px;
        padding: 0;
        font-size: 0.9rem;
        line-height: 1.5;
        list-style: none;
      }
      .sides b {
        display: inline-block;
        min-width: 4em;
      }
      /* Colonnes au même endroit dans les deux tableaux. */
      .compare table {
        table-layout: fixed;
      }
      .compare thead td {
        width: 43%;
      }
      .compare .metric {
        padding-top: 12px;
        font-weight: 600;
        text-align: left;
      }
      .compare .between > * {
        font-weight: 600;
      }
      /* Doigt : 44 px au moins, comme sur les autres pages. */
      @media (max-width: 600px), (pointer: coarse) {
        .kinds label,
        .fields input,
        .fields select,
        textarea {
          min-height: 44px;
        }
      }
      @media (max-width: 480px) {
        .compare th,
        .compare td {
          padding: 6px 3px;
          font-size: max(12px, 0.85rem);
          white-space: normal;
        }
        .compare thead td {
          width: 37%;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-journal": DanfossAllyJournal;
  }
}
