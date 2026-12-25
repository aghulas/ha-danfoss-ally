/**
 * Contenu de l'onglet « Équilibrage » (contrat §8.5) : un point par radiateur, le classement, et
 * ce qu'il faut vérifier sur place avant de toucher à un té de réglage. L'écran ne règle rien.
 */
import { LitElement, type TemplateResult, html, nothing, svg } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import { type Plot, type PlotPoint, nearest, plot, plottable } from "./heating-chart";
import {
  HEAD_GROUPS,
  type HeadGroup,
  type HeatingRoom,
  balanceHeadline,
  countGroups,
  groupOf,
  groupRooms,
  headCheck,
  headText,
  isShort,
  medianRise,
} from "./heating-reading";
import { heatingStyles } from "./heating-styles";
import {
  degreesText,
  gapText,
  openingText,
  partText,
  renderConfidence,
} from "./heating-text";
import { noteChange } from "./journal";
import { numberText, t } from "./localize";
import { CURVE_PATH, type PanelNav, findRoom, historyPath } from "./nav";
import { roomHistoryStyles } from "./room-history-styles";
import type { FleetOverview, HassLike, HeatingAnalysis, HeatingHead } from "./types";

const HEIGHT = 300;

/** Forme d'une classe, centrée sur `(x, y)` : jamais la couleur seule. */
function shape(group: HeadGroup, x: number, y: number, cls = `mark-${group}`) {
  switch (group) {
    case "net":
      return svg`<path class=${cls} d="M${x} ${y - 6}L${x + 6.5} ${y + 5}H${x - 6.5}Z"></path>`;
    case "sometimes":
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

  @state() private _width = 600;
  /** Radiateur montré sous le graphique : survolé, ou choisi (il reste alors affiché). */
  @state() private _shown: string | null = null;
  private _pinned = false;
  private _observer?: ResizeObserver;

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this._observe();
    }
  }

  protected firstUpdated(): void {
    this._observe();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._observer?.disconnect();
  }

  private _observe(): void {
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    this._observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry?.contentRect.width ?? 0);
      if (width > 0) {
        this._width = width;
      }
    });
    this._observer.observe(this.renderRoot.querySelector(".measure")!);
  }

  protected willUpdate(changed: Map<string, unknown>): void {
    if (changed.has("analysis")) {
      this._shown = null;
      this._pinned = false;
    }
  }

  protected render(): TemplateResult {
    const rooms = groupRooms(this.analysis);
    const heads = rooms.flatMap((r) => r.heads);
    const counts = countGroups(heads);
    const headline = balanceHeadline(counts);
    const drawn = plot(heads, this._width, HEIGHT);
    const absent = heads.filter((h) => !plottable(h)).length;
    const everywhere = this.analysis.indicators.reading === "water_too_cold";
    return html`
      <div class="reading ${counts.net > 0 ? "net" : counts.sometimes > 0 ? "alert" : ""}">
        <b>${t(this.hass, headline, {
          rooms: t(this.hass, "heat_n_rooms", { n: rooms.filter((r) => r.short).length }),
          radiators: t(this.hass, "heat_n_radiators", { n: heads.filter(isShort).length }),
        })}</b>
        ${t(this.hass, `${headline}_text`)}
        ${everywhere
          ? html`<p>
              ${t(this.hass, "heat_bal_everywhere")}
              <a
                href=${this.nav.href(CURVE_PATH)}
                @click=${(ev: Event) => this.nav.navigate(CURVE_PATH, ev)}
                >${t(this.hass, "tab_curve")}</a
              >
            </p>`
          : nothing}
      </div>
      <ul class="counts" aria-label=${t(this.hass, "heat_groups")}>
        ${HEAD_GROUPS.filter((g) => counts[g] > 0).map(
          (g) => html`<li class="tag">
            ${this._renderShape(g)}<span>${t(this.hass, `heat_group_${g}`)}</span><b>${counts[g]}</b>
          </li>`,
        )}
      </ul>
      <div class="measure"></div>
      ${drawn
        ? html`<h3>${t(this.hass, "heat_chart_title")}</h3>
            ${this._renderPlot(drawn)} ${this._renderDetail(heads)}`
        : nothing}
      ${absent > 0
        ? html`<p class="note">${t(this.hass, "heat_not_drawn", { n: absent })}</p>`
        : nothing}
      ${heads.length > 0 ? this._renderTable(rooms, heads) : nothing}
      ${counts.net + counts.sometimes > 0 ? this._renderCauses() : nothing} ${this._renderMethod()}
    `;
  }

  private _renderShape(group: HeadGroup): TemplateResult {
    return html`<svg class="shape" viewBox="0 0 14 14" aria-hidden="true">${shape(group, 7, 7)}</svg>`;
  }

  // --- Graphique -------------------------------------------------------------------------------

  private _renderPlot(p: Plot): TemplateResult {
    const picked = p.points.find((q) => q.head.head_id === this._shown);
    // Les classes les plus pressantes sont dessinées en dernier, donc au-dessus.
    const order = [...p.points].sort(
      (a, b) => HEAD_GROUPS.indexOf(groupOf(b.head)) - HEAD_GROUPS.indexOf(groupOf(a.head)),
    );
    return html`<svg
      class="plot"
      height=${p.height}
      viewBox="0 0 ${p.width} ${p.height}"
      role="img"
      tabindex="0"
      aria-label=${t(this.hass, "heat_chart_aria")}
      @pointermove=${(ev: PointerEvent) => this._onMove(ev, p)}
      @click=${(ev: MouseEvent) => this._onClick(ev, p)}
      @keydown=${(ev: KeyboardEvent) => this._onKey(ev, p)}
    >
      ${p.rows.map(
        ({ value, y }) => svg`<line class=${value === 0 ? "zero" : "grid"} x1=${p.left} x2=${p.right}
            y1=${y} y2=${y}></line>
          <text x=${p.left - 6} y=${y + 4} text-anchor="end">${value > 0 ? `+${value}` : value}</text>
          ${
            value === 0
              ? svg`<text x=${p.right} y=${y - 5} text-anchor="end">${t(this.hass, "heat_at_setpoint")}</text>`
              : nothing
          }`,
      )}
      ${p.columns.map(
        ({ value, x }) => svg`<line class="grid" x1=${x} x2=${x} y1="12" y2=${p.bottom}></line>
          <text x=${x} y=${p.bottom + 15} text-anchor="middle">${value}</text>`,
      )}
      <text x=${(p.left + p.right) / 2} y=${p.height - 4} text-anchor="middle">
        ${t(this.hass, "heat_axis_valve")}
      </text>
      ${order.map(({ head, x, y }) => {
        const group = groupOf(head);
        return svg`<g>${shape(group, x, y, "ring")}${shape(group, x, y)}</g>`;
      })}
      ${picked ? svg`<circle class="picked" cx=${picked.x} cy=${picked.y} r="11"></circle>` : nothing}
    </svg>`;
  }

  private _at(ev: MouseEvent, p: Plot): PlotPoint | null {
    const box = (ev.currentTarget as SVGElement).getBoundingClientRect();
    return nearest(p.points, ev.clientX - box.left, ev.clientY - box.top);
  }

  private _onMove(ev: PointerEvent, p: Plot): void {
    if (this._pinned || ev.pointerType === "touch") {
      return;
    }
    const point = this._at(ev, p);
    if (point) {
      this._shown = point.head.head_id;
    }
  }

  private _onClick(ev: MouseEvent, p: Plot): void {
    const point = this._at(ev, p);
    this._pinned = point !== null;
    this._shown = point?.head.head_id ?? null;
  }

  private _onKey(ev: KeyboardEvent, p: Plot): void {
    const dir = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : 0;
    if (dir === 0) {
      return;
    }
    ev.preventDefault();
    const at = p.points.findIndex((q) => q.head.head_id === this._shown);
    const next = at < 0 ? (dir > 0 ? 0 : p.points.length - 1) : at + dir;
    this._pinned = true;
    this._shown = p.points[Math.min(Math.max(next, 0), p.points.length - 1)]!.head.head_id;
  }

  /** Le radiateur montré, sous le graphique : rien ne couvre les points, même sur téléphone. */
  private _renderDetail(heads: HeatingHead[]): TemplateResult {
    const head = heads.find((h) => h.head_id === this._shown);
    return html`<div class="detail" role="status">
      ${head
        ? html`<p><b>${this._renderName(head)}</b></p>
            <p class="tag">${this._renderShape(groupOf(head))}${t(this.hass, headText(head))}</p>
            <p>
              ${t(this.hass, "heat_detail", {
                temperature: degreesText(this.hass, head.temperature),
                setpoint: degreesText(this.hass, head.setpoint),
                gap: gapText(this.hass, head.gap),
                valve: openingText(head.valve_mean),
              })}
            </p>`
        : html`<p class="note">${t(this.hass, "heat_detail_none")}</p>`}
    </div>`;
  }

  // --- Tableau ---------------------------------------------------------------------------------

  /** Nom du radiateur, lien vers sa pièce dans l'onglet « Pièce » quand elle est connue. */
  private _renderName(head: HeatingHead): TemplateResult {
    const found = findRoom(this.overview, head.target.id);
    if (!found) {
      return html`${head.name}`;
    }
    const path = historyPath(found.room.id);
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
    return html`
      <h3>${t(this.hass, "heat_table_title")}</h3>
      <p class="note">${t(this.hass, "heat_table_order")}</p>
      ${median === null
        ? nothing
        : html`<p class="note">
            ${t(this.hass, "heat_rise_median", { value: `${numberText(this.hass, median)} °C/h` })}
          </p>`}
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
          ${check
            ? html`<p><b>${t(this.hass, "heat_to_check")}</b> ${t(this.hass, check)}</p>`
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
