/**
 * Contenu de l'onglet « Équilibrage » (contrat §8.5) : des comparaisons courtes, entre les
 * radiateurs d'un volume ou entre deux volumes (une pièce, ou le découpage de l'utilisateur), avec un verdict et une marche à suivre. Les chiffres
 * de tous les radiateurs restent plus bas, repliés. L'écran ne règle rien.
 */
import { LitElement, type TemplateResult, html, nothing, svg } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import {
  type Choice,
  type CompareCase,
  type CompareRow,
  FIRST_CASES,
  choiceOf,
  compared,
  comparisonFields,
  currentChoice,
  divisionKey,
  hasSeveral,
  isPicked,
  mayAdjust,
  placesOf,
  knowsVolumes,
  readCase,
  roomNames,
  steps,
  verdictText,
  verdictTone,
} from "./heating-pairs";
import {
  type HeadGroup,
  type HeatingRoom,
  groupOf,
  groupRooms,
  isShort,
  calibrationDoubt,
  notHeating,
  notRegulating,
  regulationUnknown,
  headCheck,
  headText,
  medianRise,
} from "./heating-reading";
import { heatingStyles } from "./heating-styles";
import "./heating-volumes";
import {
  dayText,
  degreesText,
  gapText,
  openingText,
  partText,
  renderConfidence,
} from "./heating-text";
import { noteChange } from "./journal";
import { numberText, t } from "./localize";
import { CURVE_PATH, type PanelNav, findRoom, roomPath } from "./nav";
import { roomHistoryStyles } from "./room-history-styles";
import type {
  FleetOverview,
  HassLike,
  HeatingAnalysis,
  HeatingComparisons,
  HeatingHead,
} from "./types";

/** Pleine longueur d'une barre : vanne en %, température lue par une tête en °C. */
const FULL_VALVE = 100;
const FULL_TEMPERATURE = 35;

/** Forme d'une classe, centrée sur `(x, y)` : jamais la couleur seule. */
function shape(group: HeadGroup, x: number, y: number, cls = `mark-${group}`) {
  switch (group) {
    case "net":
      return svg`<path class=${cls} d="M${x} ${y - 6}L${x + 6.5} ${y + 5}H${x - 6.5}Z"></path>`;
    case "sometimes":
    case "late":
      return svg`<path class=${cls} d="M${x} ${y - 6.5}L${x + 6.5} ${y}L${x} ${y + 6.5}L${x - 6.5} ${y}Z"></path>`;
    case "check":
      return svg`<rect class=${cls} x=${x - 4.5} y=${y - 4.5} width="9" height="9"></rect>`;
    default:
      return svg`<circle class=${cls} cx=${x} cy=${y} r="5"></circle>`;
  }
}

@customElement("danfoss-ally-balancing")
export class DanfossAllyBalancing extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public overview: FleetOverview | null = null;
  @property({ attribute: false }) public nav!: PanelNav;
  @property({ attribute: false }) public analysis!: HeatingAnalysis;
  @property({ type: Boolean, reflect: true }) public dark = false;

  /** L'utilisateur peut noter un réglage dans le journal. */
  @property({ attribute: false }) public canNote = false;
  /** Une analyse est en cours : celle affichée va être remplacée. */
  @property({ attribute: false }) public busy = false;

  /** Comparaison choisie ; `null` : la première à regarder. */
  @state() private _picked: Choice | null = null;
  @state() private _allCases = false;
  /** Volume qui vient d'être enregistré : à montrer dès que l'analyse le suit. */
  private _wanted: string | null = null;

  protected willUpdate(changed: Map<string, unknown>): void {
    const old = changed.get("analysis") as HeatingAnalysis | undefined;
    // Un volume est désigné par sa place : elle ne vaut que pour le même découpage.
    if (old && divisionKey(old) !== divisionKey(this.analysis)) {
      this._picked = null;
      this._allCases = false;
    }
    const saved = old && this._wanted ? choiceOf(this.analysis, this._wanted) : null;
    if (saved) {
      this._picked = saved;
      this._wanted = null;
    }
  }

  protected render(): TemplateResult {
    const rooms = groupRooms(this.analysis);
    const heads = rooms.flatMap((r) => r.heads);
    const all = this.analysis.comparisons;
    return html`
      ${this.analysis.indicators.reading === "water_too_cold"
        ? html`<div class="reading alert">
            ${t(this.hass, "heat_bal_everywhere")}
            <a
              href=${this.nav.href(CURVE_PATH)}
              @click=${(ev: Event) => this.nav.navigate(CURVE_PATH, ev)}
              >${t(this.hass, "tab_curve")}</a
            >
          </div>`
        : nothing}
      ${all
        ? this._renderComparisons(all)
        : html`<div class="reading alert">${t(this.hass, "heat_err_old")}</div>`}
      <details class="settings">
        <summary>${t(this.hass, "heat_help_title")}</summary>
        ${this._renderCauses()} ${this._renderMethod()}
      </details>
      ${heads.length > 0
        ? html`<details class="settings">
            <summary>${t(this.hass, "heat_table_title")}</summary>
            ${this._renderTable(rooms, heads)}
          </details>`
        : nothing}
    `;
  }

  private _renderShape(group: HeadGroup): TemplateResult {
    return html`<svg class="shape" viewBox="0 0 14 14" aria-hidden="true">${shape(group, 7, 7)}</svg>`;
  }

  // --- Comparaisons ----------------------------------------------------------------------------

  private _renderComparisons(all: HeatingComparisons): TemplateResult {
    const choice = currentChoice(all, this._picked);
    return html`
      ${this._renderCases(all, choice)} ${this._renderChoice(choice)}
      ${choice ? this._renderCase(all, readCase(this.analysis, choice, this._names)) : nothing}
      ${knowsVolumes(all)
        ? html`<danfoss-ally-volumes
        .hass=${this.hass}
        .analysis=${this.analysis}
        .names=${this._names}
        .choice=${choice}
        .canEdit=${this.canNote}
        .busy=${this.busy}
        ?dark=${this.dark}
        @volumes-changed=${(ev: CustomEvent<{ volume: string | null }>) =>
          (this._wanted = ev.detail.volume)}
      ></danfoss-ally-volumes>`
        : nothing}
    `;
  }

  private get _names(): string[] {
    return roomNames(
      this.analysis,
      (id) => findRoom(this.overview, id)?.home.name,
      (name) => t(this.hass, "heat_vol_rest", { name }),
    );
  }

  private _caseName(choice: Choice): string {
    const all = this._names;
    const names = choice.map((i) => all[i] ?? "?");
    return names.length === 1
      ? t(this.hass, "heat_cmp_inside", { room: names[0]! })
      : names.join(" ↔ ");
  }

  private _renderCases(all: HeatingComparisons, choice: Choice | null): TemplateResult {
    const cases = all.to_look_at;
    const shown = this._allCases ? cases : cases.slice(0, FIRST_CASES);
    const names = this._names;
    const alone = all.short_alone.map((i) => names[i] ?? "?").join(", ");
    return html`
      <h3>${t(this.hass, "heat_cmp_title")}</h3>
      ${cases.length > 0
        ? html`<div class="cases" role="group" aria-label=${t(this.hass, "heat_cmp_title")}>
            ${shown.map(
              (c) => html`<button
                aria-pressed=${isPicked(c, choice) ? "true" : "false"}
                @click=${() => (this._picked = c)}
              >
                ${this._caseName(c)}
              </button>`,
            )}
            ${shown.length < cases.length
              ? html`<button class="more-cases" @click=${() => (this._allCases = true)}>
                  ${t(this.hass, "heat_cmp_more", { n: cases.length - shown.length })}
                </button>`
              : nothing}
          </div>`
        : alone
          ? nothing
          : this._renderNoCase()}
      ${alone ? html`<p class="note">${t(this.hass, "heat_cmp_alone", { names: alone })}</p>` : nothing}
      ${this._renderBottlenecks(all, names)}
    `;
  }

  /** Les lieux qui manquent de chaleur pendant que les autres ont de la marge. */
  private _renderBottlenecks(all: HeatingComparisons, names: string[]): TemplateResult | typeof nothing {
    const places = all.bottlenecks?.places ?? [];
    if (places.length === 0) {
      return nothing;
    }
    return html`<div class="reading alert">
      <b>${t(this.hass, "heat_neck_title")}</b>
      <ul>
        ${places.map(
          (p) => html`<li>
            ${t(this.hass, p.reading === "clear" ? "heat_neck_clear" : "heat_neck_sometimes", {
              name: names[p.place] ?? "?",
              share: partText(p.share),
              n: p.held_days,
              days: p.days,
            })}
          </li>`,
        )}
      </ul>
      ${t(
        this.hass,
        // Tout le circuit manque de chaleur : ne pas dire qu'une eau plus chaude ne servirait qu'à eux.
        this.analysis.indicators.reading === "water_too_cold" ? "heat_neck_text_cold" : "heat_neck_text",
      )}
    </div>`;
  }

  /** Rien à regarder : ne dire « rien à régler » que de ce qui a été comparé, sans démentir le tableau. */
  private _renderNoCase(): TemplateResult {
    const { judged, missing } = compared(this.analysis);
    if (judged === 0) {
      return html`<div class="reading">${t(this.hass, "heat_cmp_unknown")}</div>`;
    }
    const sometimes =
      this.analysis.heads.some(
        (h) => isShort(h) || groupOf(h) === "late" || notHeating(h) !== null || notRegulating(h) !== null,
      ) ||
      (this.analysis.comparisons?.bottlenecks?.places.length ?? 0) > 0;
    return html`<div class="reading ${sometimes || missing > 0 ? "" : "fine"}">
      ${t(this.hass, sometimes ? "heat_cmp_none_sometimes" : "heat_cmp_none")}
      ${missing > 0 ? t(this.hass, "heat_cmp_missing", { n: missing }) : nothing}
    </div>`;
  }

  /** Comparer ce que l'on veut : une pièce, puis ses radiateurs entre eux ou une autre pièce. */
  private _renderChoice(choice: Choice | null): TemplateResult {
    const rooms = this._names.map((name, i) => ({ i, name }));
    rooms.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const first = choice?.[0];
    const second = choice?.[1];
    const pick = (a: number, b: number | null): void => {
      if (b !== null && b !== a) {
        this._picked = [a, b];
      } else if (hasSeveral(this.analysis, a)) {
        this._picked = [a];
      } else {
        const other = rooms.find((r) => r.i !== a);
        this._picked = other ? [a, other.i] : [a];
      }
    };
    return html`<div class="filters compare">
      <label
        >${t(this.hass, "heat_cmp_pick")}
        <select
          @change=${(ev: Event) =>
            pick(Number((ev.target as HTMLSelectElement).value), second ?? null)}
        >
          ${first === undefined
            ? html`<option value="" selected disabled>${t(this.hass, "heat_cmp_pick_room")}</option>`
            : nothing}
          ${rooms.map(
            (r) => html`<option value=${r.i} .selected=${r.i === first}>${r.name}</option>`,
          )}
        </select>
      </label>
      ${first === undefined
        ? nothing
        : html`<label
            >${t(this.hass, "heat_cmp_with")}
            <select
              @change=${(ev: Event) => {
                const { value } = ev.target as HTMLSelectElement;
                pick(first, value === "" ? null : Number(value));
              }}
            >
              ${hasSeveral(this.analysis, first)
                ? html`<option value="" .selected=${second === undefined}>
                    ${t(this.hass, "heat_cmp_own")}
                  </option>`
                : nothing}
              ${rooms
                .filter((r) => r.i !== first)
                .map(
                  (r) => html`<option value=${r.i} .selected=${r.i === second}>${r.name}</option>`,
                )}
            </select>
          </label>`}
    </div>`;
  }

  private _renderCase(all: HeatingComparisons, c: CompareCase): TemplateResult {
    const todo = steps(c);
    const names = { a: c.favoured ?? "?", b: c.short ?? "?" };
    const { noteHead } = c;
    const places = placesOf(this.analysis);
    const list = (all: string[]): string => all.join(", ");
    const period = (days: string[]): string =>
      days.length === 0
        ? "–"
        : t(this.hass, "heat_cmp_period", {
            from: dayText(this.hass, days[0]!),
            to: dayText(this.hass, days[days.length - 1]!),
          });
    return html`<div class="case">
      <h3>${this._caseName(c.choice)}</h3>
      <div class="reading ${verdictTone(c.result)}" role="status">
        ${t(this.hass, verdictText(c), names)}
      </div>
      <p class="note">
        ${t(this.hass, c.byHeadTemperature ? "heat_cmp_metric_head" : "heat_cmp_metric_valve")}
      </p>
      <div class="legend">
        <span><i class="key b1"></i>${period(all.periods[0])}</span>
        <span><i class="key b2"></i>${period(all.periods[1])}</span>
      </div>
      <ul class="rows">
        ${c.rows.map((row) => this._renderRow(row, c.byHeadTemperature))}
      </ul>
      ${todo.length > 0
        ? html`<b>${t(this.hass, "heat_cmp_todo")}</b>
            <ol>
              ${todo.map((key) => html`<li>${t(this.hass, key, names)}</li>`)}
            </ol>`
        : nothing}
      ${this.canNote && mayAdjust(c)
        ? html`<div class="actions">
            <button
              @click=${() =>
                noteChange(
                  this,
                  "radiator",
                  noteHead ?? undefined,
                  comparisonFields(this.analysis, c, this._names),
                )}
            >
              ${noteHead ? t(this.hass, "heat_cmp_note", names) : t(this.hass, "jrn_note_one")}
            </button>
          </div>`
        : nothing}
      ${c.choice.map((i) => {
        const { name, absent = [], moved = [] } = places[i]!;
        return html`${absent.length > 0
          ? html`<p class="note">
              ${t(this.hass, "heat_vol_absent", { name, names: list(absent.map((h) => h.name)) })}
            </p>`
          : nothing}${moved.length > 0
          ? html`<p class="note">
              ${t(this.hass, "heat_vol_moved", { name, names: list(moved) })}
            </p>`
          : nothing}`;
      })}
    </div>`;
  }

  /** Une ligne : la barre des deux périodes, et les mêmes chiffres écrits. */
  private _renderRow(row: CompareRow, byHead: boolean): TemplateResult {
    const recent = row.parts[1] ?? null;
    const value = (i: 0 | 1): number | null =>
      (byHead ? row.parts[i]?.head_temperature : row.parts[i]?.valve_mean) ?? null;
    const text = (v: number | null): string => (byHead ? degreesText(this.hass, v) : openingText(v));
    const width = (v: number | null): string =>
      `width:${Math.min(100, ((v ?? 0) / (byHead ? FULL_TEMPERATURE : FULL_VALVE)) * 100)}%`;
    return html`<li>
      <span class="who">${row.name}</span>
      <span class="bars" aria-hidden="true">
        <i class="b1" style=${width(value(0))}></i><i class="b2" style=${width(value(1))}></i>
      </span>
      <span class="what">
        ${value(0) === null && value(1) === null
          ? t(this.hass, "heat_cmp_not_read")
          : `${text(value(0))} → ${text(value(1))}`}
        ${recent
          ? html`<span class="sub"
              >${byHead ? `${t(this.hass, "heat_col_valve")} ${openingText(recent.valve_mean)}, ` : nothing}${t(
                this.hass,
                "heat_cmp_gap",
                {
                  gap: gapText(this.hass, recent.gap),
                  setpoint: degreesText(this.hass, row.setpoint),
                },
              )}</span
            >`
          : nothing}
      </span>
    </li>`;
  }

  // --- Tableau ---------------------------------------------------------------------------------

  /** Nom du radiateur, lien vers la page de sa pièce quand elle est connue. */
  private _renderName(head: HeatingHead): TemplateResult {
    const found = findRoom(this.overview, head.target.id);
    if (!found) {
      return html`${head.name}`;
    }
    const path = roomPath(found.room.id);
    return html`<a
      href=${this.nav.href(path)}
      title=${t(this.hass, "heat_open_room", { room: found.room.name })}
      @click=${(ev: Event) => this.nav.navigate(path, ev)}
      >${head.name}</a
    >`;
  }

  private _riseText(head: HeatingHead): TemplateResult {
    const { c_per_h, mornings, relay_checked } = head.rise;
    if (c_per_h === null) {
      return html`–<span class="sub">${t(this.hass, "heat_rise_none")}</span>`;
    }
    return html`${numberText(this.hass, c_per_h)} °C/h<span class="sub"
        >${t(this.hass, "heat_rise_mornings", { n: mornings })}${relay_checked
          ? nothing
          : ` ${t(this.hass, "heat_rise_unchecked")}`}</span
      >`;
  }

  /** Titre d'une pièce, avec ce qui lui manque ; rien n'est chiffré sans mesure fiable. */
  private _renderRoom(room: HeatingRoom, columns: number, rooms: HeatingRoom[]): TemplateResult {
    const { missing } = room;
    // Deux pièces du même nom : le nom de leur maison les distingue.
    const twin = rooms.some((other) => other !== room && other.name === room.name);
    const home = twin ? findRoom(this.overview, room.heads[0]!.target.id)?.home.name : undefined;
    return html`<tr class="room">
      <th scope="rowgroup" colspan=${columns}>
        ${room.name}${home ? ` (${home})` : ""}
        ${!room.short
          ? nothing
          : missing === null
            ? html`<span class="sub">${t(this.hass, "heat_missing_unknown")}</span>`
            : missing >= 0.05
              ? html`<span class="sub"
                  >${t(this.hass, "heat_missing", { value: degreesText(this.hass, missing) })}</span
                >`
              : nothing}
      </th>
    </tr>`;
  }

  private _renderTable(rooms: HeatingRoom[], heads: HeatingHead[]): TemplateResult {
    const cols = ["radiator", "reading", "setpoint", "measured", "valve", "full", "rise"] as const;
    const label = (c: (typeof cols)[number]): string => t(this.hass, `heat_col_${c}`);
    const median = medianRise(heads);
    const unknown = regulationUnknown(heads);
    return html`
      <p class="note">${t(this.hass, "heat_table_order")}</p>
      ${median === null
        ? nothing
        : html`<p class="note">
            ${t(this.hass, "heat_rise_median", { value: `${numberText(this.hass, median)} °C/h` })}
          </p>`}
      ${unknown > 1
        ? html`<p class="note">${t(this.hass, "heat_reg_unknown", { n: unknown })}</p>`
        : nothing}
      <div class="table heads">
        <table>
          <thead>
            <tr>
              ${cols.map(
                (c) => html`<th scope="col" class=${c === "reading" ? "what" : ""}>${label(c)}</th>`,
              )}
            </tr>
          </thead>
          ${rooms.map(
            (room) => html`<tbody>
              ${this._renderRoom(room, cols.length, rooms)}
              ${room.heads.map((head) => this._renderHead(head, cols.length, label))}
            </tbody>`,
          )}
        </table>
      </div>
    `;
  }

  /** Les deux lignes d'un radiateur : ses chiffres, puis quoi vérifier et la confiance. */
  private _renderHead(
    head: HeatingHead,
    columns: number,
    label: (column: "setpoint" | "measured" | "valve" | "full" | "rise") => string,
  ): TemplateResult {
    const check = headCheck(head);
    const dead = notHeating(head);
    const astray = notRegulating(head);
    return html`<tr class="head">
        <th scope="row">${this._renderName(head)}</th>
        <td class="what">
          <span class="tag"
            >${this._renderShape(groupOf(head))}${t(this.hass, headText(head))}</span
          >
        </td>
        <td data-label=${label("setpoint")}>${degreesText(this.hass, head.setpoint)}</td>
        <td data-label=${label("measured")}>${degreesText(this.hass, head.temperature)}</td>
        <td data-label=${label("valve")}>${openingText(head.valve_mean)}</td>
        <td data-label=${label("full")}>${partText(head.full_open_share)}</td>
        <td data-label=${label("rise")}>${this._riseText(head)}</td>
      </tr>
      <tr class="more">
        <td colspan=${columns}>
          ${dead
            ? html`<p>
                <b>${t(this.hass, "heat_check_dead_title")}</b>
                ${t(this.hass, "heat_check_dead", { n: dead.failed, days: dead.days })}
              </p>`
            : nothing}
          ${astray
            ? html`<p>
                <b>${t(this.hass, "heat_check_reg_title")}</b>
                ${t(this.hass, astray.text, { n: astray.flagged, days: astray.days })}
                ${astray.both ? t(this.hass, "heat_check_reg_both") : nothing}
                ${t(this.hass, astray.sensor ? "heat_check_reg_sensor" : "heat_check_reg_head")}
              </p>`
            : nothing}
          ${check
            ? html`<p><b>${t(this.hass, "heat_to_check")}</b> ${t(this.hass, check)}</p>`
            : nothing}
          ${calibrationDoubt(head)
            ? html`<p>
                <b>${t(this.hass, "heat_check_calibration_title")}</b>
                ${t(this.hass, "heat_check_calibration")}
              </p>`
            : nothing}
          ${renderConfidence(this.hass, head.confidence, head.reading === "unknown")}
          ${this.canNote
            ? html`<button
                class="link"
                aria-label=${`${t(this.hass, "jrn_note_one")} – ${head.name}`}
                @click=${() => noteChange(this, "radiator", head.head_id)}
              >
                ${t(this.hass, "jrn_note_one")}
              </button>`
            : nothing}
        </td>
      </tr>`;
  }

  /** Ce que la main sent sur le radiateur : les données ne donnent pas la cause. */
  private _renderCauses(): TemplateResult {
    return html`<div class="reading">
      <b>${t(this.hass, "heat_cause_title")}</b>
      ${t(this.hass, "heat_cause_text")}
      <ul>
        ${([1, 2, 3] as const).map((n) => html`<li>${t(this.hass, `heat_cause_${n}`)}</li>`)}
      </ul>
    </div>`;
  }

  /** Marche à suivre avant de tourner un té, toujours la même. */
  private _renderMethod(): TemplateResult {
    return html`<div class="reading">
      <b>${t(this.hass, "heat_method_title")}</b>
      <ol>
        ${([1, 2, 3, 4] as const).map((n) => html`<li>${t(this.hass, `heat_method_${n}`)}</li>`)}
      </ol>
    </div>`;
  }

  static styles = [roomHistoryStyles, heatingStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-balancing": DanfossAllyBalancing;
  }
}
