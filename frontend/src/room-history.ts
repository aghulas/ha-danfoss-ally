/**
 * Onglet « Pièce » du panneau (contrat §8.4), en LECTURE SEULE : pour une pièce et une période,
 * la température de chaque tête et de la sonde de pièce, la consigne, l'ouverture des vannes,
 * la demande de chauffe et l'état du relais, sur le même axe du temps.
 *
 * Un trou de mesure reste un trou, une mesure absente est dite absente. L'onglet montre ; il ne
 * règle rien et ne conseille rien. Calculs : `history-series`, `history-reading`,
 * `history-chart` ; entités : `history-entities` ; lecture : `history-data`.
 */
import { LitElement, type TemplateResult, html, nothing, svg } from "lit";
import { property, state } from "lit/decorators.js";

import { customElement } from "./define";
import { type Scale, bandBlocks, linePath, linear, niceAxis, timeTicks } from "./history-chart";
import {
  type RoomHistory,
  type Series,
  fetchRoomHistory,
  sourcesKey,
} from "./history-data";
import { roomSources } from "./history-entities";
import { FULL_VALVE, roomReading, shareText } from "./history-reading";
import {
  EXERCISE,
  PERIODS,
  type PeriodDays,
  RECENT_DAYS,
  type Span,
  coverage,
  shareOfTime,
  spanStats,
  timeWindow,
  valueAt,
} from "./history-series";
import { language, t } from "./localize";
import { findRoom } from "./nav";
import { roomHistoryStyles } from "./room-history-styles";
import type { FleetOverview, HassLike, Room } from "./types";

const COLORS = 8;
const LEFT = 34;
const RIGHT = 8;
const TIP_WIDTH = 210;
/** Au-dessous de cette part mesurée, la série est citée comme incomplète. */
const COMPLETE = 0.98;

interface Mark {
  series: Series;
  /** Classe ou couleur du trait ; `dash` au-delà de huit têtes, plutôt qu'une teinte répétée seule. */
  color: string;
  dash: string;
  cls: string;
}

@customElement("danfoss-ally-room-history")
export class DanfossAllyRoomHistory extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ attribute: false }) public overview: FleetOverview | null = null;
  @property({ attribute: false }) public rooms: Room[] = [];
  /** `id` de la pièce dans la vue d'ensemble ; sans lui, la première. */
  @property({ attribute: false }) public roomId?: string;
  /** Change à chaque appui sur « Actualiser » du panneau : force une relecture. */
  @property({ attribute: false }) public refreshKey = 0;
  @property({ type: Boolean, reflect: true }) public dark = false;

  @state() private _days: PeriodDays = 1;
  /** Nombre de périodes en arrière (0 = celle qui finit aujourd'hui). */
  @state() private _back = 0;
  @state() private _history: RoomHistory | null = null;
  @state() private _busy = false;
  @state() private _width = 600;
  /** Unité des températures telles que Home Assistant les donne (°C, ou °F selon ses réglages). */
  private _unit = "°C";
  /** Instant sous le curseur, commun à tous les graphiques. */
  @state() private _cursor: number | null = null;

  /** Ce que montre `_history`, ou ce qui est en cours de lecture. */
  private _key = "";
  private _shownRoom = "";
  private _observer?: ResizeObserver;

  /** `hass` change à chaque état de la maison : seuls ses registres et son thème comptent ici. */
  protected shouldUpdate(changed: Map<string, unknown>): boolean {
    if (changed.size > 1 || !changed.has("hass")) {
      return true;
    }
    const old = changed.get("hass") as HassLike | undefined;
    return (
      !old ||
      old.entities !== this.hass?.entities ||
      old.devices !== this.hass?.devices ||
      old.language !== this.hass?.language ||
      old.themes?.darkMode !== this.hass?.themes?.darkMode
    );
  }

  protected willUpdate(): void {
    this.dark =
      this.hass?.themes?.darkMode ??
      globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ??
      false;
    void this._load();
  }

  protected firstUpdated(): void {
    this._observe();
  }

  public connectedCallback(): void {
    super.connectedCallback();
    globalThis.document?.addEventListener("pointerdown", this._onOutside);
    if (this.hasUpdated) {
      this._observe();
    }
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

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._observer?.disconnect();
    globalThis.document?.removeEventListener("pointerdown", this._onOutside);
  }

  private _found(): ReturnType<typeof findRoom> {
    const first = this.overview?.homes.find((h) => h.rooms.length > 0)?.rooms[0]?.id;
    const id = this.roomId ?? first;
    return id === undefined ? null : findRoom(this.overview, id);
  }

  /** Relit l'historique si la pièce, la période, ses entités ou `refreshKey` ont changé. */
  private async _load(): Promise<void> {
    const found = this._found();
    if (!this.hass || !found) {
      return;
    }
    const sources = roomSources(this.hass, found.home, found.room, this.rooms);
    const win = timeWindow(this._days, this._back, Date.now());
    // `win.start` : une page laissée ouverte passe minuit, ses dates et ses courbes ensemble.
    const key = [found.room.id, this._days, win.start, this.refreshKey, sourcesKey(sources)].join("|");
    if (key === this._key) {
      return;
    }
    this._key = key;
    this._busy = true;
    this._cursor = null;
    const probe = sources.heads.find((h) => h.temperature && !h.temperature.attribute)?.temperature;
    const unit = probe ? this.hass.states?.[probe.entity_id]?.attributes.unit_of_measurement : null;
    this._unit = typeof unit === "string" ? unit : "°C";
    if (this._shownRoom !== found.room.id) {
      // Jamais les courbes d'une pièce sous le nom d'une autre.
      this._history = null;
      this._shownRoom = found.room.id;
    }
    const history = await fetchRoomHistory(this.hass, sources, this._days, win);
    if (key === this._key) {
      this._history = history;
      this._busy = false;
    }
  }

  // --- Mise en forme -------------------------------------------------------------------------

  private _number(value: number, digits = 1): string {
    return value.toLocaleString(language(this.hass), { maximumFractionDigits: digits });
  }

  private _share(value: number): string {
    return shareText(value);
  }

  private _date(ms: number, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(language(this.hass), options).format(ms);
  }

  // --- Rendu ---------------------------------------------------------------------------------

  protected render(): TemplateResult {
    const homes = (this.overview?.homes ?? []).filter((h) => h.rooms.length > 0);
    const found = this._found();
    const history = this._history;
    return html`
      <section>
        <h2>${t(this.hass, "hist_title")}</h2>
        ${homes.length === 0
          ? html`<p class="note">${t(this.hass, "hist_no_rooms")}</p>`
          : this._renderFilters(homes, found?.room.id)}
        <div class="measure"></div>
        ${homes.length > 0 && !found
          ? html`<p class="note">${t(this.hass, "nav_room_not_found")}</p>`
          : nothing}
        ${found && !history
          ? html`<p class="note" role="status">${t(this.hass, "hist_loading")}</p>`
          : nothing}
        ${found && history
          ? html`<div class=${this._busy ? "busy" : ""} aria-busy=${this._busy}>
              ${this._renderHistory(history)}
            </div>`
          : nothing}
      </section>
    `;
  }

  private _renderFilters(homes: FleetOverview["homes"], current: string | undefined): TemplateResult {
    const win = timeWindow(this._days, this._back, Date.now());
    const day: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };
    const from = this._date(win.start, day);
    const to = this._date(win.end - 1, day);
    return html`
      <div class="filters">
        <select
          aria-label=${t(this.hass, "hist_room")}
          @change=${(ev: Event) => this._pickRoom((ev.target as HTMLSelectElement).value)}
        >
          ${homes.map((home) => {
            const options = home.rooms.map(
              (r) => html`<option value=${r.id} .selected=${r.id === current}>${r.name}</option>`,
            );
            return homes.length > 1
              ? html`<optgroup label=${home.name}>${options}</optgroup>`
              : options;
          })}
        </select>
        <span class="group" role="group" aria-label=${t(this.hass, "hist_period")}>
          ${PERIODS.map(
            (days) => html`<button
              aria-pressed=${days === this._days ? "true" : "false"}
              @click=${() => this._pickPeriod(days)}
            >
              ${days === 1 ? t(this.hass, "hist_day") : t(this.hass, "hist_days_n", { n: days })}
            </button>`,
          )}
        </span>
        <span class="group">
          <button aria-label=${t(this.hass, "hist_previous")} @click=${() => (this._back += 1)}>‹</button>
          <span class="dates">${from === to ? from : `${from} – ${to}`}</span>
          <button
            aria-label=${t(this.hass, "hist_next")}
            ?disabled=${this._back === 0}
            @click=${() => (this._back -= 1)}
          >
            ›
          </button>
        </span>
      </div>
    `;
  }

  private _pickPeriod(days: PeriodDays): void {
    this._days = days;
    this._back = 0;
  }

  /** Le panneau possède l'adresse : il change de pièce, puis redonne `roomId`. */
  private _pickRoom(roomId: string): void {
    this.dispatchEvent(new CustomEvent("room-picked", { detail: { roomId } }));
  }

  private _renderHistory(h: RoomHistory): TemplateResult {
    const unit = this._unit;
    const heads = (list: Series[]): Mark[] =>
      list.map((series, i) => ({
        series,
        color: `var(--s${i % COLORS})`,
        dash: i < COLORS ? "" : "2 4",
        cls: "",
      }));
    const setpoint: Mark = {
      series: { ...h.setpoint, name: t(this.hass, "hist_setpoint") },
      color: "var(--ink2)",
      dash: "6 4",
      cls: "setpoint",
    };
    const temperatures: Mark[] = [
      setpoint,
      ...heads(h.temperatures),
      ...h.sensors.map((series, i) => ({
        series: { ...series, name: series.name || t(this.hass, "hist_sensor") },
        color: "var(--ink)",
        dash: i === 0 ? "" : "2 4",
        cls: "sensor",
      })),
    ];
    const valves = heads(h.valves);
    const demands = heads(h.demands);
    const relays = h.relays.map((series) => ({
      series: { ...series, name: series.name || t(this.hass, "hist_relay") },
      color: "var(--ink2)",
      dash: "",
      cls: "",
    }));
    const values = temperatures.flatMap(({ series }) => {
      const s = spanStats(series.spans);
      return s ? [s.min, s.max] : [];
    });
    const degrees = (v: number): string => `${this._number(v)} ${unit}`;
    const percent = (v: number): string => `${Math.round(v)} %`;
    const onOff = (v: number): string =>
      t(this.hass, v === EXERCISE ? "valve_exercise" : v > 0 ? "hist_on" : "hist_off");
    const temperatureTitle = t(this.hass, "hist_temperature", { unit });
    return html`
      ${this._renderReading(h, unit)}
      <div
        class="charts"
        @pointerleave=${this._onLeave}
        @pointercancel=${() => (this._cursor = null)}
      >
        <h3>${temperatureTitle}</h3>
        ${this._renderLegend(temperatures)}
        ${values.length > 0
          ? this._renderLines(h, temperatures, niceAxis(Math.min(...values), Math.max(...values)), 180, temperatureTitle)
          : nothing}
        ${this._renderAbsent(temperatures)}
        ${h.sensors.length === 0
          ? html`<p class="absent">${t(this.hass, "hist_no_sensor")}</p>`
          : nothing}

        <h3>${t(this.hass, "hist_valve")}</h3>
        ${this._renderLegend(valves)}
        ${valves.some((m) => m.series.status === "ok")
          ? this._renderLines(h, valves, { lo: 0, hi: 100, step: 25 }, 130, t(this.hass, "hist_valve"))
          : nothing}
        ${this._renderAbsent(valves)}

        ${this._renderBands(h, "hist_demand", demands)}
        ${relays.length > 0
          ? this._renderBands(h, "hist_relay", relays)
          : html`<h3>${t(this.hass, "hist_relay")}</h3>
              <p class="absent">${t(this.hass, "hist_no_relay")}</p>`}
        ${this._renderTip(h, [
          { title: "", marks: temperatures, format: degrees },
          { title: t(this.hass, "hist_valve"), marks: valves, format: percent },
          { title: t(this.hass, "hist_demand"), marks: demands, format: onOff },
          { title: t(this.hass, "hist_relay"), marks: relays, format: onOff },
        ])}
      </div>
      ${this._days > RECENT_DAYS
        ? html`<p class="note">
            ${t(this.hass, "hist_hourly")} ${t(this.hass, "hist_recent_only")}
          </p>`
        : nothing}
      <p class="note">${t(this.hass, "hist_head_note")}</p>
      ${this._renderTable(h, [
        { title: temperatureTitle, marks: temperatures, digits: 1, binary: false },
        { title: t(this.hass, "hist_valve"), marks: valves, digits: 0, binary: false },
        { title: t(this.hass, "hist_demand"), marks: demands, digits: 0, binary: true },
        { title: t(this.hass, "hist_relay"), marks: relays, digits: 0, binary: true },
      ])}
    `;
  }

  /** Lecture de la période : seulement ce que les mesures montrent, et ce qui leur manque. */
  private _renderReading(h: RoomHistory, unit: string): TemplateResult {
    const margin = unit === "°F" ? 1 : 0.5;
    const r = roomReading(h, margin);
    const deg = (v: number): string => `${this._number(v)} ${unit}`;
    const facts: string[] = [];
    if (r.temperature) {
      facts.push(
        t(this.hass, r.temperature.from === "sensor" ? "hist_read_sensor" : "hist_read_heads", {
          mean: deg(r.temperature.mean),
          min: deg(r.temperature.min),
          max: deg(r.temperature.max),
        }),
      );
    }
    if (r.below !== null) {
      facts.push(t(this.hass, "hist_read_below", { margin: deg(margin), share: this._share(r.below) }));
    }
    if (r.valve) {
      facts.push(t(this.hass, "hist_read_valve", { mean: `${Math.round(r.valve.mean)} %` }));
      if (r.valve.full !== null) {
        facts.push(
          t(this.hass, "hist_read_full", {
            full: `${FULL_VALVE} %`,
            share: this._share(r.valve.full),
          }),
        );
      }
    }
    if (r.relay !== null) {
      facts.push(t(this.hass, "hist_read_relay", { share: this._share(r.relay) }));
    }
    const groups: [string, Series[]][] = [
      [t(this.hass, "reading_temperature"), h.temperatures],
      [t(this.hass, "hist_sensor"), h.sensors],
      [t(this.hass, "hist_setpoint"), [h.setpoint]],
      [t(this.hass, "reading_valve_opening"), h.valves],
      [t(this.hass, "hist_demand"), h.demands],
      [t(this.hass, "hist_relay"), h.relays],
    ];
    const missing = groups.filter(([, list]) => !list.some((s) => s.status === "ok"));
    const partial = groups.flatMap(([name, list]) => {
      const known = list.filter((s) => s.status === "ok");
      if (known.length === 0) {
        return [];
      }
      // La moins complète des séries du groupe ; une série absente compte pour zéro.
      const worst = Math.min(...list.map((s) => coverage(s.spans, h.window)));
      return worst < COMPLETE
        ? [t(this.hass, "hist_gap_item", { name: name.toLowerCase(), share: this._share(worst) })]
        : [];
    });
    return html`
      <div class="reading">
        <b>${t(this.hass, "hist_reading")}</b>
        ${facts.length > 0 ? facts.join(" ") : t(this.hass, "hist_read_nothing")}
        ${missing.length > 0
          ? html`<p>
              ${t(this.hass, "hist_missing", { list: missing.map(([n]) => n.toLowerCase()).join(", ") })}
            </p>`
          : nothing}
        ${partial.length > 0
          ? html`<p>${t(this.hass, "hist_gaps", { list: partial.join(", ") })}</p>`
          : nothing}
        ${facts.length > 0
          ? html`<p class="note">
              ${t(this.hass, "hist_read_caveat")}
              ${this._days > RECENT_DAYS ? t(this.hass, "hist_read_hourly") : nothing}
            </p>`
          : nothing}
      </div>
    `;
  }

  private _renderKey(m: Mark): TemplateResult {
    return html`<svg class="key" viewBox="0 0 18 4" aria-hidden="true">
      <line x1="0" x2="18" y1="2" y2="2" style="stroke:${m.color};stroke-width:3" stroke-dasharray=${m.dash || nothing}></line>
    </svg>`;
  }

  private _renderLegend(marks: Mark[]): TemplateResult {
    return html`<div class="legend">
      ${marks
        .filter((m) => m.series.status === "ok")
        .map((m) => html`<span>${this._renderKey(m)}${m.series.name}</span>`)}
    </div>`;
  }

  /** Une ligne par mesure absente, avec sa raison. */
  private _renderAbsent(marks: Mark[]): TemplateResult[] {
    return marks.flatMap(({ series: { status, name } }) =>
      status === "ok"
        ? []
        : [html`<p class="absent">${t(this.hass, `hist_status_${status}`, { name })}</p>`],
    );
  }

  private _x(h: RoomHistory): Scale {
    return linear(h.window.start, h.window.end, LEFT, this._width - RIGHT);
  }

  private _renderTimeAxis(h: RoomHistory, x: Scale, bottom: number, height: number) {
    return timeTicks(h.window, this._width - LEFT - RIGHT).map(({ t: at, midnight }) => {
      const px = x(at);
      const label =
        this._days === 1
          ? this._date(at, { hour: "2-digit", minute: "2-digit" })
          : midnight
            ? this._date(at, { day: "numeric", month: "short" })
            : this._date(at, { hour: "2-digit", minute: "2-digit" });
      const edge = px > this._width - 24;
      return svg`<line class="grid" x1=${px} x2=${px} y1="4" y2=${bottom}></line>
        <text x=${edge ? this._width : px} y=${height - 4} text-anchor=${edge ? "end" : "middle"}>${label}</text>`;
    });
  }

  private _renderCursor(x: Scale, bottom: number) {
    return this._cursor === null
      ? nothing
      : svg`<line class="cursor" x1=${x(this._cursor)} x2=${x(this._cursor)} y1="4" y2=${bottom}></line>`;
  }

  private _renderLines(
    h: RoomHistory,
    marks: Mark[],
    axis: { lo: number; hi: number; step: number },
    height: number,
    title: string,
  ): TemplateResult {
    const bottom = height - 20;
    const x = this._x(h);
    const y = linear(axis.lo, axis.hi, bottom, 8);
    const rows: number[] = [];
    for (let v = axis.lo; v <= axis.hi; v += axis.step) {
      rows.push(v);
    }
    return html`<svg
      height=${height}
      viewBox="0 0 ${this._width} ${height}"
      role="img"
      tabindex="0"
      aria-label=${t(this.hass, "hist_chart_aria", { title })}
      @pointermove=${this._onPointer}
      @pointerdown=${this._onPointer}
      @keydown=${this._onKey}
      @blur=${() => (this._cursor = null)}
    >
      ${rows.map(
        (v) => svg`<line class="grid" x1=${LEFT} x2=${this._width - RIGHT} y1=${y(v)} y2=${y(v)}></line>
          <text x=${LEFT - 6} y=${y(v) + 4} text-anchor="end">${v}</text>`,
      )}
      ${this._renderTimeAxis(h, x, bottom, height)}
      ${marks.map(
        (m) => svg`<path class="line ${m.cls}" d=${linePath(m.series.spans, x, y)}
          style=${m.cls ? "" : `stroke:${m.color}`} stroke-dasharray=${m.dash || nothing}></path>`,
      )}
      ${this._renderCursor(x, bottom)}
    </svg>`;
  }

  /** Une bande par série : marche en couleur, arrêt en gris, pas de mesure en hachures. */
  private _renderBands(
    h: RoomHistory,
    titleKey: "hist_demand" | "hist_relay",
    marks: Mark[],
  ): TemplateResult {
    const known = marks.filter((m) => m.series.status === "ok");
    const x = this._x(h);
    const pitch = 30;
    const bottom = known.length * pitch;
    const height = bottom + 20;
    const title = t(this.hass, titleKey);
    const id = `hatch-${titleKey}`;
    const exercised = known.some((m) => m.series.spans.some((s) => s.value === EXERCISE));
    const pattern = svg`<defs><pattern id=${id} width="6" height="6" patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"><line class="hatch" x1="0" x2="0" y1="0" y2="6"></line></pattern></defs>`;
    return html`
      <h3>${title}</h3>
      ${known.length === 0
        ? nothing
        : html`<div class="legend">
              <span
                >${known.map(
                  (m) => html`<svg class="swatch" aria-hidden="true">
                    <rect width="14" height="10" style="fill:${m.color}"></rect>
                  </svg>`,
                )}${t(this.hass, "hist_on")}</span
              >
              <span
                ><svg class="swatch" aria-hidden="true"><rect class="off" width="14" height="10"></rect></svg
                >${t(this.hass, "hist_off")}</span
              >
              ${exercised
                ? html`<span
                    ><svg class="swatch" aria-hidden="true"><rect class="exercise" width="14" height="10"></rect></svg
                    >${t(this.hass, "valve_exercise")}</span
                  >`
                : nothing}
              <span
                ><svg class="swatch" aria-hidden="true">
                  <rect class="hatch-box" width="14" height="10" fill="url(#${id})"></rect></svg
                >${t(this.hass, "hist_unknown")}</span
              >
            </div>
            <svg
              height=${height}
              viewBox="0 0 ${this._width} ${height}"
              role="img"
              tabindex="0"
              aria-label=${t(this.hass, "hist_chart_aria", { title })}
              @pointermove=${this._onPointer}
              @pointerdown=${this._onPointer}
              @keydown=${this._onKey}
              @blur=${() => (this._cursor = null)}
            >
              ${pattern} ${this._renderTimeAxis(h, x, bottom, height)}
              ${known.map(
                (m, i) => svg`<text x=${LEFT} y=${i * pitch + 12}>${m.series.name}</text>
                  ${bandBlocks(m.series.spans, h.window).map(
                    (b) => svg`<rect x=${x(b.start)} y=${i * pitch + 16}
                      width=${Math.max(0.5, x(b.end) - x(b.start))} height="10"
                      class=${b.state === "off" || b.state === "exercise" ? b.state : b.state === "unknown" ? "hatch-box" : ""}
                      style=${b.state === "on" ? `fill:${m.color}` : ""}
                      fill=${b.state === "unknown" ? `url(#${id})` : nothing}></rect>`,
                  )}`,
              )}
              ${this._renderCursor(x, bottom)}
            </svg>`}
      ${this._renderAbsent(marks)}
    `;
  }

  private _onPointer = (ev: PointerEvent): void => {
    const h = this._history;
    if (!h) {
      return;
    }
    const box = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const at = linear(LEFT, this._width - RIGHT, h.window.start, h.window.end)(ev.clientX - box.left);
    this._cursor = Math.min(Math.max(at, h.window.start), h.window.until - 1);
  };

  /** Un appui hors des graphiques ferme les valeurs. */
  private _onOutside = (ev: Event): void => {
    const onChart = ev
      .composedPath()
      .some((n) => n instanceof Element && n.matches(".charts svg[role=img]"));
    if (!onChart) {
      this._cursor = null;
    }
  };

  /**
   * Au doigt, les valeurs restent une fois le doigt levé, jusqu'à un appui ailleurs ; un
   * défilement commencé sur un graphique les ferme (`pointercancel`).
   */
  private _onLeave = (ev: PointerEvent): void => {
    if (ev.pointerType !== "touch") {
      this._cursor = null;
    }
  };

  private _onKey = (ev: KeyboardEvent): void => {
    const h = this._history;
    const dir = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : 0;
    if (!h || dir === 0) {
      return;
    }
    ev.preventDefault();
    const step = ((h.window.end - h.window.start) / 96) * dir;
    const at = (this._cursor ?? h.window.until) + step;
    this._cursor = Math.min(Math.max(at, h.window.start), h.window.until - 1);
  };

  private _renderTip(
    h: RoomHistory,
    groups: { title: string; marks: Mark[]; format: (v: number) => string }[],
  ): TemplateResult | typeof nothing {
    const at = this._cursor;
    if (at === null) {
      return nothing;
    }
    const px = this._x(h)(at);
    const narrow = this._width < 2 * TIP_WIDTH + 60;
    const left = px + 12 + TIP_WIDTH > this._width ? Math.max(0, px - 12 - TIP_WIDTH) : px + 12;
    const when = this._date(at, {
      weekday: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const line = (m: Mark, format: (v: number) => string): TemplateResult => {
      const v = valueAt(m.series.spans, at);
      return html`<div>
        ${this._renderKey(m)}<span class="name">${m.series.name}</span><b>${v === null ? "–" : format(v)}</b>
      </div>`;
    };
    // Écran étroit : une barre en bas de l'écran, pour ne pas couvrir les courbes.
    return html`<div class="tip ${narrow ? "dock" : ""}" role="status" style=${narrow ? "" : `left:${left}px`}>
      <strong>${when}</strong>
      ${groups.map((g) => {
        const known = g.marks.filter((m) => m.series.status === "ok");
        return known.length === 0
          ? nothing
          : html`${g.title ? html`<div class="note">${g.title}</div>` : nothing}
            ${known.map((m) => line(m, g.format))}`;
      })}
    </div>`;
  }

  /** Les mêmes données en chiffres, pour qui ne lit pas les courbes. */
  private _renderTable(
    h: RoomHistory,
    groups: { title: string; marks: Mark[]; digits: number; binary: boolean }[],
  ): TemplateResult {
    const cells = (spans: Span[], digits: number, binary: boolean): string[] => {
      const s = spanStats(spans);
      if (!s) {
        return ["–", "–", "–", "–"];
      }
      if (binary) {
        // L'exercice est dit à part : sans lui, son temps passerait pour un arrêt.
        const exercise = shareOfTime(spans, (v) => v === EXERCISE) ?? 0;
        const on = this._share(shareOfTime(spans, (v) => v > 0) ?? 0);
        return [
          "–",
          "–",
          "–",
          exercise > 0 ? `${on} (${t(this.hass, "valve_exercise")} ${this._share(exercise)})` : on,
        ];
      }
      return [this._number(s.mean, digits), this._number(s.min, digits), this._number(s.max, digits), "–"];
    };
    return html`<details>
      <summary>${t(this.hass, "hist_table")}</summary>
      <div class="table">
        <table>
          <thead>
            <tr>
              ${(["series", "mean", "min", "max", "on", "coverage"] as const).map(
                (c) => html`<th scope="col">${t(this.hass, `hist_col_${c}`)}</th>`,
              )}
            </tr>
          </thead>
          <tbody>
            ${groups.flatMap((g) =>
              g.marks.map(
                (m) => html`<tr>
                  <th scope="row">${g.title} · ${m.series.name}</th>
                  ${cells(m.series.spans, g.digits, g.binary).map((c) => html`<td>${c}</td>`)}
                  <td>${this._share(coverage(m.series.spans, h.window))}</td>
                </tr>`,
              ),
            )}
          </tbody>
        </table>
      </div>
    </details>`;
  }

  static styles = roomHistoryStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-room-history": DanfossAllyRoomHistory;
  }
}
