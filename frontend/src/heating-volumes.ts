/**
 * Volumes de l'onglet « Équilibrage » (contrat §3.10, §8.5) : quels radiateurs partagent le même
 * air. Un seul formulaire pour séparer ou réunir : un nom et des radiateurs cochés. N'écrit que
 * dans le fichier des volumes ; aucune pièce Danfoss ni aucune tête n'est touchée.
 */
import { LitElement, type TemplateResult, css, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import { type Choice, placesOf } from "./heating-pairs";
import { errorKey } from "./heating-reading";
import { heatingStyles } from "./heating-styles";
import { type StringKey, t } from "./localize";
import { roomHistoryStyles } from "./room-history-styles";
import type { HassLike, HeatingAnalysis, HeatingRequest } from "./types";
import { ScheduleCommandError, deleteVolumes, saveVolume } from "./ws";

export interface VolumeDraft {
  /** `null` : un nouveau volume. */
  volume: string | null;
  name: string;
  heads: ReadonlySet<string>;
  /** Radiateurs montrés d'abord : ceux de la comparaison d'où l'on vient, même si elle change. */
  near: ReadonlySet<string>;
}

/** Saisie de départ : le volume donné, ou un nouveau avec les radiateurs des lieux à réunir. */
export function volumeDraft(analysis: HeatingAnalysis, choice: Choice, volume: string | null): VolumeDraft {
  const all = placesOf(analysis);
  const own = all.find((p) => volume !== null && p.volume === volume);
  const near = new Set([...choice.flatMap((i) => all[i]!.head_ids), ...(own?.head_ids ?? [])]);
  if (own) {
    const absent = (own.absent ?? []).map((h) => h.head_id);
    return { volume, name: own.name, heads: new Set([...own.head_ids, ...absent]), near };
  }
  // Un seul lieu : on vient le séparer, à l'utilisateur de dire lesquels.
  const joined = choice.length === 2 ? choice.flatMap((i) => all[i]!.head_ids) : [];
  return { volume: null, name: "", heads: new Set(joined), near };
}

export interface HeadChoice {
  id: string;
  name: string;
  /** Volume défini par l'utilisateur où il est aujourd'hui, autre que celui de la saisie. */
  elsewhere: string | null;
}

export interface RoomChoice {
  id: string;
  name: string;
  /** Au moins un de ses radiateurs est dans la comparaison affichée ou dans la saisie d'origine. */
  near: boolean;
  heads: HeadChoice[];
}

/** Radiateurs du circuit par pièce Danfoss, celles des radiateurs `shown` d'abord. */
export function roomChoices(
  analysis: HeatingAnalysis,
  shown: ReadonlySet<string>,
  volume: string | null,
): RoomChoice[] {
  const all = placesOf(analysis);
  const names = new Map(analysis.heads.map((h) => [h.head_id, h.name]));
  return analysis.circuit.rooms
    .filter((r) => r.head_ids.length > 0)
    .map((room) => ({
      id: room.target.id,
      name: room.name,
      near: room.head_ids.some((h) => shown.has(h)),
      heads: room.head_ids
        .map((id) => {
          const at = all.find((p) => p.volume && p.volume !== volume && p.head_ids.includes(id));
          return { id, name: names.get(id) ?? room.name, elsewhere: at?.name ?? null };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    }))
    .sort(
      (a, b) =>
        Number(b.near) - Number(a.near) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
}

/** Le circuit de l'analyse, tel que les commandes l'attendent. */
export function scopeOf({ circuit }: HeatingAnalysis): Pick<HeatingRequest, "circuit" | "targets"> {
  return circuit.id !== null
    ? { circuit: circuit.id }
    : { targets: circuit.rooms.map((r) => r.target) };
}

@customElement("danfoss-ally-volumes")
export class DanfossAllyVolumes extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public analysis!: HeatingAnalysis;
  /** Noms affichés des lieux, par leur place. */
  @property({ attribute: false }) public names: string[] = [];
  @property({ attribute: false }) public choice: Choice | null = null;
  @property({ attribute: false }) public canEdit = false;
  /** Une analyse est en cours : le découpage affiché n'est peut-être plus le bon. */
  @property({ attribute: false }) public busy = false;
  @property({ type: Boolean, reflect: true }) public dark = false;

  @state() private _draft: VolumeDraft | null = null;
  @state() private _saving = false;
  @state() private _problem: StringKey | null = null;
  /** Lieu perdu dont le bouton a échoué ; `null` : la saisie, ou les boutons du panneau replié. */
  private _problemAt: string | null = null;

  protected willUpdate(changed: Map<string, unknown>): void {
    // L'utilisateur montre une autre comparaison, ou un autre circuit : la saisie ne porte plus
    // dessus. Une relecture qui change la première à regarder, elle, n'efface rien.
    const { analysis, choice } = this;
    const oldChoice = changed.has("choice") ? (changed.get("choice") as Choice | null) : choice;
    const old = (changed.get("analysis") as HeatingAnalysis | undefined) ?? analysis;
    const chosen = !changed.has("analysis") && String(oldChoice) !== String(choice);
    if (chosen || JSON.stringify(scopeOf(old)) !== JSON.stringify(scopeOf(analysis))) {
      this._draft = null;
      this._problem = null;
    }
  }

  protected render(): TemplateResult {
    const all = this.analysis.comparisons;
    const lost = all?.lost_volumes ?? [];
    return html`
      ${all?.volumes_unavailable
        ? html`<p class="reading alert">${t(this.hass, "heat_vol_unavailable")}</p>`
        : nothing}
      ${lost.map(
        (v) => html`<div class="note">
          ${t(this.hass, "heat_vol_lost", { name: v.name, names: v.heads.join(", ") })}
          ${this.canEdit
            ? html`<button
                  ?disabled=${this._saving || this.busy}
                  @click=${() => this._delete(v.volume, v.name, v.volume)}
                >
                  ${t(this.hass, "heat_vol_delete", { name: v.name })}
                </button>
                ${this._renderProblem(v.volume)}`
            : nothing}
        </div>`,
      )}
      ${this.choice && all && !all.volumes_unavailable ? this._renderPanel(this.choice) : this._renderProblem()}
    `;
  }

  /** Le refus se dit à côté du bouton utilisé. */
  private _renderProblem(at: string | null = null): TemplateResult | typeof nothing {
    return this._problem && this._problemAt === at
      ? html`<p class="problem" role="alert">${t(this.hass, this._problem)}</p>`
      : nothing;
  }

  private _renderPanel(choice: Choice): TemplateResult {
    return html`<details class="settings">
      <summary>${t(this.hass, "heat_vol_title")}</summary>
      <p class="note">${t(this.hass, "heat_vol_help")}</p>
      ${!this.canEdit
        ? html`<p class="note">${t(this.hass, "heat_vol_admin")}</p>`
        : this._draft
          ? this._renderForm(this._draft)
          : this._renderButtons(choice)}
    </details>`;
  }

  private _renderButtons(choice: Choice): TemplateResult {
    const all = placesOf(this.analysis);
    const custom = all.filter((p) => p.volume);
    const here = choice.map((i) => all[i]!).filter((p) => p.volume);
    const off = this._saving || this.busy;
    return html`${this._renderProblem()}
      <div class="actions">
        ${here.map(
          (p) => html`<button ?disabled=${off} @click=${() => this._edit(choice, p.volume!)}>
              ${t(this.hass, "heat_vol_change", { name: p.name })}
            </button>
            <button ?disabled=${off} @click=${() => this._delete(p.volume!, p.name)}>
              ${t(this.hass, "heat_vol_delete", { name: p.name })}
            </button>`,
        )}
        <button ?disabled=${off} @click=${() => this._edit(choice, null)}>
          ${t(this.hass, "heat_vol_new")}
        </button>
        ${custom.length > 0
          ? html`<button ?disabled=${off} @click=${() => this._reset()}>
              ${t(this.hass, "heat_vol_reset")}
            </button>`
          : nothing}
      </div>`;
  }

  private _edit(choice: Choice, volume: string | null): void {
    this._problem = null;
    this._draft = volumeDraft(this.analysis, choice, volume);
  }

  private _renderForm(draft: VolumeDraft): TemplateResult {
    const rooms = roomChoices(this.analysis, draft.near, draft.volume);
    const near = rooms.filter((r) => r.near);
    const others = rooms.filter((r) => !r.near);
    const own = placesOf(this.analysis).find((p) => draft.volume !== null && p.volume === draft.volume);
    const gone = (own?.absent ?? []).map((h) => ({ id: h.head_id, name: h.name, elsewhere: null }));
    const off = this._saving || this.busy;
    return html`<form
      @submit=${(ev: Event) => {
        ev.preventDefault();
        void this._save();
      }}
    >
      <label class="name">
        ${t(this.hass, "heat_vol_name")}
        <input
          type="text"
          maxlength="60"
          placeholder=${t(this.hass, "heat_vol_example")}
          .value=${draft.name}
          @input=${(ev: Event) => this._set({ name: (ev.target as HTMLInputElement).value })}
        />
      </label>
      <p class="heads-title">${t(this.hass, "heat_vol_heads")}</p>
      ${near.map((room) => this._renderHeads(room.name, room.heads))}
      ${gone.length > 0 ? this._renderHeads(t(this.hass, "heat_vol_gone"), gone) : nothing}
      ${others.length > 0
        ? html`<details class="others">
            <summary>${t(this.hass, "heat_vol_others")}</summary>
            ${others.map((room) => this._renderHeads(room.name, room.heads))}
          </details>`
        : nothing}
      ${this._renderProblem()}
      <div class="actions">
        <button class="primary" type="submit" ?disabled=${off}>${t(this.hass, "jrn_save")}</button>
        <button type="button" @click=${() => ((this._draft = null), (this._problem = null))}>
          ${t(this.hass, "jrn_cancel")}
        </button>
      </div>
    </form>`;
  }

  private _renderHeads(title: string, heads: HeadChoice[]): TemplateResult {
    return html`<fieldset>
      <legend>${title}</legend>
      <div class="choices">
        ${heads.map(
          (h) => html`<label>
            <input
              type="checkbox"
              .checked=${this._draft!.heads.has(h.id)}
              @change=${(ev: Event) => {
                const now = new Set(this._draft!.heads);
                (ev.target as HTMLInputElement).checked ? now.add(h.id) : now.delete(h.id);
                this._set({ heads: now });
              }}
            />
            <span
              >${h.name}
              ${h.elsewhere
                ? html`<span class="mark">${t(this.hass, "heat_vol_in", { name: h.elsewhere })}</span>`
                : nothing}</span
            >
          </label>`,
        )}
      </div>
    </fieldset>`;
  }

  private _set(change: Partial<VolumeDraft>): void {
    if (this._draft) {
      this._draft = { ...this._draft, ...change };
    }
  }

  private async _save(): Promise<void> {
    const { hass, _draft: draft } = this;
    if (!hass || !draft || this._saving || this.busy) {
      return;
    }
    this._problemAt = null;
    const here = new Set(this.analysis.circuit.rooms.flatMap((r) => r.head_ids));
    this._problem =
      draft.name.trim() === ""
        ? "heat_vol_err_name"
        : [...draft.heads].some((h) => here.has(h))
          ? null
          : "heat_vol_none";
    if (this._problem) {
      return;
    }
    await this._write(
      async () =>
        (
          await saveVolume(hass, {
            ...scopeOf(this.analysis),
            ...(draft.volume !== null ? { volume: draft.volume } : {}),
            name: draft.name.trim(),
            heads: [...draft.heads],
          })
        ).id,
    );
  }

  private _delete(volume: string, name: string, at: string | null = null): void {
    this._remove([volume], t(this.hass, "heat_vol_confirm_delete", { name }), at);
  }

  private _reset(): void {
    const all = placesOf(this.analysis).filter((p) => p.volume);
    const names = all.map((p) => p.name).join(", ");
    this._remove(all.map((p) => p.volume!), t(this.hass, "heat_vol_confirm_reset", { names }));
  }

  private _remove(volumes: string[], question: string, at: string | null = null): void {
    const { hass } = this;
    if (hass && typeof globalThis.confirm === "function" && globalThis.confirm(question)) {
      void this._write(async () => {
        await deleteVolumes(hass, volumes);
        return null;
      }, at);
    }
  }

  /** Une écriture à la fois. Faite, l'analyse est à refaire : elle ne suit plus le découpage. */
  private async _write(send: () => Promise<string | null>, at: string | null = null): Promise<void> {
    if (this._saving) {
      return;
    }
    this._saving = true;
    this._problem = null;
    this._problemAt = at;
    try {
      const volume = await send();
      this._draft = null;
      this.dispatchEvent(
        new CustomEvent("volumes-changed", { detail: { volume }, bubbles: true, composed: true }),
      );
    } catch (err) {
      this._problem = errorKey(err instanceof ScheduleCommandError ? err.code : "unknown");
    } finally {
      this._saving = false;
    }
  }

  static styles = [
    roomHistoryStyles,
    heatingStyles,
    css`
      .name {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-width: 420px;
        margin: 8px 0 12px;
        font-size: max(12px, 0.85rem);
      }
      .name input {
        box-sizing: border-box;
        width: 100%;
        min-height: 40px;
        padding: 6px 10px;
        border: 1px solid var(--axis);
        border-radius: 8px;
        background: var(--surface);
        color: var(--ink);
        /* 16 px : sinon Safari agrandit la page quand on entre dans le champ. */
        font: inherit;
        font-size: 1rem;
      }
      .heads-title {
        margin: 0 0 8px;
        font-weight: 600;
      }
      legend {
        font-size: max(12px, 0.85rem);
        font-weight: 500;
        color: var(--ink2);
      }
      .others {
        margin-bottom: 12px;
      }
      .others summary {
        padding: 10px 0;
      }
      @media (max-width: 600px), (pointer: coarse) {
        .name input {
          min-height: 44px;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-volumes": DanfossAllyVolumes;
  }
}
