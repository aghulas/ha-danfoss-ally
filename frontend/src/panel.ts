/**
 * Panneau latéral `danfoss-ally-panel` (axe D, contrat §8.2) — vue d'ensemble du
 * bâtiment / de la flotte, en LECTURE SEULE.
 *
 * Par maison : badge vacances, passerelles et leur état, grille des pièces (santé :
 * têtes, hors ligne, batterie faible, demande de chauffe, fenêtre, incohérence,
 * défauts, température → consigne), relais de chaudière. Les pièces d'une seule
 * tête (sans groupe, contrat §3.6) sont dans la même grille, marquées « 1× » et
 * « tête seule ». Un bandeau de totaux donne la santé du bâtiment d'un coup d'œil.
 * N'appelle que la commande WebSocket `overview` (§5.3), jamais le cloud, et se
 * dégrade proprement.
 *
 * Navigation (§8.2) : chaque tuile de pièce est un lien vers la page de la pièce
 * (`/room/<id>` sous le préfixe du panneau), avec un fil d'Ariane pour revenir. La
 * page d'une pièce groupée embarque la carte pièce (§8.1) telle quelle : le panneau
 * n'ajoute AUCUN chemin d'écriture, les seules actions sont celles de cette carte,
 * avec ses règles. Une pièce d'une seule tête n'a pas de réglage de pièce : sa page
 * est en lecture seule.
 *
 * Éléments (§8.2) : la page d'une pièce liste ses têtes ; têtes, relais et passerelles
 * ont chacun une page (`/device/<id>`) avec leur état connu et les entités de leur
 * appareil Home Assistant, par groupe (commandes et mesures, réglages, diagnostic).
 * Une ligne d'entité n'écrit rien : elle ouvre la fenêtre d'entité de Home Assistant
 * (`hass-more-info`), où l'entité garde ses propres règles.
 *
 * Seule exception d'écriture propre au panneau : la page d'un relais de chaudière liste
 * ses pièces, liées ou non, et permet de lier / délier une pièce (`relay/link_room`,
 * contrat companion §3) SEULEMENT quand le pont annonce `room_link` pour ce relais et que
 * l'utilisateur est administrateur ; sinon la liste est en lecture seule. Chaque geste
 * est confirmé (il change la demande de chauffe de la chaudière) et l'état affiché reste
 * celui relu par le pont : la pièce est « en attente » jusqu'à ce que `bridge/relays` change.
 * De même, la page d'un capteur de pièce servi par le pont cloud montre sa pièce Danfoss et
 * permet de l'y placer / l'en retirer (`sensor/set_room`, `sensor_room`) aux mêmes conditions
 * (annonce du pont, administrateur, confirmation, état relu par le pont).
 *
 * Onglets (§8.2, §8.4) : « Bâtiment » (tout ce qui précède) et « Pièce » (`/history/<id>`,
 * élément `danfoss-ally-room-history`) : l'historique d'une pièce, en lecture seule. Puis
 * « Équilibrage » et « Loi d'eau » (§8.5, §8.6, élément `danfoss-ally-heating`) : indicateurs
 * de chauffage, en lecture seule, lus seulement quand un de ces onglets est ouvert. Enfin
 * « Journal » (§8.7, élément `danfoss-ally-journal`) : les réglages faits à la main, notés par
 * un administrateur dans Home Assistant ; rien n'est envoyé à un appareil.
 *
 * Sous les pièces de l'intégration, une section « autres zones » (§8.3, affichable
 * ou non par un bouton, affichée par défaut) résume, zone HA par zone, les `climate`
 * des AUTRES intégrations (p. ex. des têtes appairées à Zigbee2MQTT), lus dans les
 * registres du frontend. Lecture seule, comme le reste du panneau.
 */
import { LitElement, type TemplateResult, html, nothing } from "lit";
import { climateLine, headNameHint, isSingleHead, offlineCount, offlineSensors } from "./fleet";
import { renderHome, renderOtherAreas, renderRoomFlags, renderStat, renderTroubles } from "./panel-fleet";
import { panelStyles } from "./panel-styles";
import { property, state } from "lit/decorators.js";
import { customElement } from "./define";

import {
  ENTITY_GROUPS,
  type EntityRow,
  type PanelElement,
  deviceEntities,
  entityCount,
  findElement,
  haDeviceId,
  withHeadReadings,
  roomDeviceIdent,
  roomHeads,
  roundedReading,
  roomSensors,
} from "./element";
import { modeLabel, numberText, t } from "./localize";
import {
  BALANCING_PATH,
  CURVE_PATH,
  FLEET_PATH,
  JOURNAL_PATH,
  PANEL_TABS,
  type PanelNav,
  type PanelRoute,
  type PanelView,
  elementPath,
  findRoom,
  historyPath,
  parsePath,
  roomPath,
  showMenuButton,
  tabOf,
} from "./nav";
import "./heating";
import "./heating-journal";
import { HeatingSession } from "./heating-session";
import { type NoteDetail, newDraft } from "./journal";
import { JournalSession } from "./journal-session";
import { headMode, heldByHoliday } from "./room";
import { type RelayPending, pendingConfirmed, relayRoomRows } from "./relay";
import {
  type SensorRoomPending,
  sensorPendingConfirmed,
  sensorRoomAction,
  sensorRoomChoices,
} from "./sensor-room";
import "./room-card";
import "./room-history";
import type {
  FleetHome,
  FleetOverview,
  FleetRelay,
  FleetRelayRoom,
  FleetRoom,
  FleetSensor,
  HassLike,
  HeadState,
  Room,
  RoomCardConfig,
} from "./types";
import { CARD_VERSION } from "./version";
import { fetchOverview, fetchRooms, linkRelayRoom, setSensorRoom } from "./ws";

/** Relecture de la vue d'ensemble après une demande `room_link` : tous les 3 s, 2 min au plus. */
export const RELAY_WATCH_MS = 3000;
export const RELAY_WATCH_TRIES = 40;

@customElement("danfoss-ally-panel")
export class DanfossAllyPanel extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;
  @property({ type: Boolean }) public narrow = false;
  /** Route donnée par Home Assistant (`{ prefix, path }`) ; absente dans la démo. */
  @property({ attribute: false }) public route?: PanelRoute;

  @state() private _overview: FleetOverview | null = null;
  /** Pièces et leurs têtes (`rooms`) : alimente les pages de pièce et d'élément. */
  @state() private _rooms: Room[] = [];
  @state() private _loaded = false;
  @state() private _refreshing = false;
  @state() private _showOtherAreas = readShowOtherAreas();
  /** `path` courant sous le préfixe du panneau (suit `route`, ou la navigation interne). */
  @state() private _path = FLEET_PATH;
  /** La première lecture est finie, réussie ou non. */
  @state() private _ready = false;
  /** Appuis sur « Actualiser » : l'onglet « Pièce » relit alors son historique. */
  @state() private _refreshes = 0;
  /** Onglet déjà amené à l'écran. */
  private _shownTab: string | null = null;
  /** Dernière pièce vue dans l'onglet « Pièce », retrouvée en y revenant. */
  private _historyRoom?: string;
  /** Choix et dernière analyse des onglets « Équilibrage » et « Loi d'eau ». */
  private readonly _heating = new HeatingSession();
  /** Journal des réglages : liste, saisie en cours et comparaisons. */
  private readonly _journal = new JournalSession();
  /** Un seul objet : les onglets ne se redessinent pas parce que le panneau l'a fait. */
  private readonly _nav: PanelNav = {
    href: (path) => this._href(path),
    navigate: (path, ev) => this._navigate(path, ev),
  };
  /** Demande `room_link` envoyée au pont, pas encore relue (une à la fois). */
  @state() private _relayPending: RelayPending | null = null;
  /** Dernier refus ou délai dépassé d'une demande `room_link`, affiché sur la page du relais. */
  @state() private _relayNote: string | null = null;
  /** Demande `sensor_room` envoyée au pont, pas encore relue (une à la fois). */
  @state() private _sensorPending: SensorRoomPending | null = null;
  /** Dernier refus ou délai dépassé d'une demande `sensor_room`. */
  @state() private _sensorNote: string | null = null;
  /** Pièce choisie dans la liste, pour placer le capteur. */
  @state() private _sensorChoice = "";
  /** Attente entre deux relectures (remplaçable dans les tests). */
  private _sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));
  /** Carte pièce embarquée dans la page d'une pièce, et la pièce qu'elle montre. */
  private _roomCard?: EmbeddedRoomCard;
  private _roomCardId?: string;

  protected willUpdate(changed: Map<string, unknown>): void {
    if (changed.has("route")) {
      this._path = this.route?.path ?? FLEET_PATH;
    }
    if (changed.has("_path")) {
      // Le choix de pièce d'un capteur ne suit pas l'utilisateur d'une page à l'autre.
      this._sensorChoice = "";
      this._sensorNote = null;
    }
  }

  protected updated(changed: Map<string, unknown>): void {
    const tab = tabOf(parsePath(this._path));
    if (tab !== this._shownTab) {
      // Écran étroit : la rangée d'onglets défile, l'onglet ouvert doit rester visible.
      this._shownTab = tab;
      this.renderRoot
        .querySelector('.tab[aria-current="page"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (changed.has("hass") && this.hass && !this._loaded) {
      this._loaded = true;
      void this._load();
    }
  }

  private async _load(): Promise<void> {
    if (this.hass) {
      const [overview, rooms] = await Promise.all([fetchOverview(this.hass), fetchRooms(this.hass)]);
      this._overview = overview;
      this._rooms = rooms;
      this._ready = true;
    }
  }

  private async _refresh(): Promise<void> {
    if (!this.hass || this._refreshing) {
      return;
    }
    this._refreshing = true;
    this._refreshes += 1;
    try {
      const [overview, rooms] = await Promise.all([
        fetchOverview(this.hass),
        fetchRooms(this.hass),
      ]);
      if (overview) {
        this._overview = overview;
        this._rooms = rooms;
      }
    } finally {
      this._refreshing = false;
    }
  }

  /** Adresse d'un niveau, pour l'attribut `href` (clic milieu, copie du lien). */
  private _href(path: string): string {
    return this.route ? `${this.route.prefix}${path}` : "#";
  }

  /**
   * Va à un niveau du panneau. Dans Home Assistant : entrée d'historique + événement
   * `location-changed`, que le routeur de HA traduit en nouvelle `route` (le bouton
   * retour du navigateur marche donc). Hors HA (démo, tests) : état interne seul.
   */
  private _navigate(path: string, ev?: Event): void {
    const mouse = ev as MouseEvent | undefined;
    if (mouse && (mouse.ctrlKey || mouse.metaKey || mouse.shiftKey || mouse.button > 0)) {
      return; // nouvel onglet / fenêtre : laisser faire le navigateur
    }
    ev?.preventDefault();
    if (path === this._path) {
      return;
    }
    this._path = path;
    if (this.route && typeof history !== "undefined" && typeof window !== "undefined") {
      history.pushState(null, "", `${this.route.prefix}${path}`);
      window.dispatchEvent(
        new CustomEvent("location-changed", {
          detail: { replace: false },
          bubbles: true,
          composed: true,
        }),
      );
      // Une page s'ouvre en haut. Après `pushState` seulement : la page quittée garde ainsi sa
      // position, que le navigateur rend avec le bouton retour.
      window.scrollTo(0, 0);
    }
  }

  private _toggleOtherAreas(): void {
    this._showOtherAreas = !this._showOtherAreas;
    writeShowOtherAreas(this._showOtherAreas);
  }

  /** Ouvre ou ferme le menu latéral, par l'événement qu'écoute Home Assistant. */
  private _toggleMenu(): void {
    this.dispatchEvent(
      new CustomEvent("hass-toggle-menu", { detail: {}, bubbles: true, composed: true }),
    );
  }

  private _title(): string {
    const tab = tabOf(parsePath(this._path));
    return tab === "building" ? t(this.hass, "panel_title") : `Danfoss Ally — ${t(this.hass, `tab_${tab}`)}`;
  }

  /** Barre du haut avec le bouton de menu, comme celle des autres panneaux de HA. */
  private _renderToolbar(): TemplateResult {
    return html`
      <div class="toolbar">
        <button class="menu" aria-label=${t(this.hass, "panel_menu")} @click=${this._toggleMenu}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path fill="currentColor" d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z" />
          </svg>
        </button>
        <h1>${this._title()}</h1>
      </div>
    `;
  }

  protected render(): TemplateResult {
    const overview = this._overview;
    const toolbar = showMenuButton(this.hass, this.narrow);
    const view = parsePath(this._path);
    if (view.view !== "room") {
      this._roomCard = undefined;
      this._roomCardId = undefined;
    }
    if (view.view === "history" && view.roomId) {
      this._historyRoom = view.roomId;
    }
    return html`
      ${toolbar ? this._renderToolbar() : nothing}
      <div class="page">
        <header class="bar">
          ${toolbar ? nothing : html`<h1>${this._title()}</h1>`}
          <span class="bar-actions">
            ${view.view === "fleet"
              ? html`<button
                  class="refresh toggle ${this._showOtherAreas ? "on" : ""}"
                  role="switch"
                  aria-checked=${this._showOtherAreas ? "true" : "false"}
                  @click=${this._toggleOtherAreas}
                >
                  ${t(this.hass, "panel_show_other_areas")}
                </button>`
              : nothing}
            <button class="refresh" @click=${this._refresh} ?disabled=${this._refreshing}>
              ${t(this.hass, "refresh")}
            </button>
          </span>
        </header>
        ${this._renderTabs(view)}
        ${view.view === "history"
          ? this._renderHistoryPage(overview, view.roomId ?? this._historyRoom)
          : view.view === "balancing" || view.view === "curve"
          ? this._renderHeating(overview, view.view)
          : view.view === "journal"
          ? this._renderJournal(overview)
          : view.view === "room"
          ? this._renderRoomPage(overview, view.roomId)
          : view.view === "element"
            ? this._renderElementPage(overview, view.deviceId)
            : html`${overview ? this._renderBody(overview) : this._renderUnavailable()}
            ${this._showOtherAreas ? this._renderOtherAreas() : nothing}`}
        <footer class="foot">${t(this.hass, "version", { version: CARD_VERSION })}</footer>
      </div>
    `;
  }

  /** Onglets : des liens, pour garder une adresse et le bouton retour. */
  private _renderTabs(view: PanelView): TemplateResult {
    const current = tabOf(view);
    // Depuis la page d'une pièce ou de sa tête, l'onglet « Pièce » s'ouvre sur cette pièce.
    const room = ("roomId" in view ? view.roomId : undefined) ?? this._historyRoom;
    const paths = {
      building: FLEET_PATH,
      history: historyPath(room),
      balancing: BALANCING_PATH,
      curve: CURVE_PATH,
      journal: JOURNAL_PATH,
    };
    return html`
      <nav class="tabs" aria-label=${t(this.hass, "tabs_label")}>
        ${PANEL_TABS.map(
          (tab) => html`<a
            class="tab"
            href=${this._href(paths[tab])}
            aria-current=${tab === current ? "page" : nothing}
            @click=${(ev: Event) => this._navigate(paths[tab], ev)}
            >${t(this.hass, `tab_${tab}`)}</a
          >`,
        )}
      </nav>
    `;
  }

  /** Onglet « Pièce » (§8.4) : historique d'une pièce, en lecture seule. */
  private _renderHistoryPage(
    overview: FleetOverview | null,
    roomId: string | undefined,
  ): TemplateResult {
    if (!overview) {
      return this._ready
        ? this._renderUnavailable()
        : html`<div class="unavailable">${t(this.hass, "loading")}</div>`;
    }
    return html`<danfoss-ally-room-history
      .hass=${this.hass}
      .overview=${overview}
      .rooms=${this._rooms}
      .roomId=${roomId}
      .refreshKey=${this._refreshes}
      @room-picked=${(ev: CustomEvent<{ roomId: string }>) =>
        this._navigate(historyPath(ev.detail.roomId))}
    ></danfoss-ally-room-history>`;
  }

  /** Onglets « Équilibrage » et « Loi d'eau » (§8.5, §8.6) : un seul élément, une seule analyse. */
  private _renderHeating(
    overview: FleetOverview | null,
    tab: "balancing" | "curve",
  ): TemplateResult {
    if (!overview) {
      return this._ready
        ? this._renderUnavailable()
        : html`<div class="unavailable">${t(this.hass, "loading")}</div>`;
    }
    return html`<danfoss-ally-heating
      .hass=${this.hass}
      .overview=${overview}
      .session=${this._heating}
      .nav=${this._nav}
      .tab=${tab}
      .refreshKey=${this._refreshes}
      @note-change=${this._noteChange}
    ></danfoss-ally-heating>`;
  }

  /** Depuis un radiateur ou la loi d'eau : le journal s'ouvre sur une saisie déjà remplie. */
  private _noteChange(ev: CustomEvent<NoteDetail>): void {
    const { kind, head } = ev.detail;
    this._journal.edit(newDraft(this._journal.changes ?? [], this._heating, kind, head));
    this._navigate(JOURNAL_PATH);
  }

  /** Onglet « Journal » (§8.7) : réglages faits à la main, et comparaison avant / après. */
  private _renderJournal(overview: FleetOverview | null): TemplateResult {
    if (!overview) {
      return this._ready
        ? this._renderUnavailable()
        : html`<div class="unavailable">${t(this.hass, "loading")}</div>`;
    }
    return html`<danfoss-ally-journal
      .hass=${this.hass}
      .overview=${overview}
      .rooms=${this._rooms}
      .session=${this._journal}
      .heating=${this._heating}
      .refreshKey=${this._refreshes}
    ></danfoss-ally-journal>`;
  }

  private _renderUnavailable(): TemplateResult {
    return html`<div class="unavailable">${t(this.hass, "overview_unavailable")}</div>`;
  }

  private _renderBody(overview: FleetOverview): TemplateResult {
    const tot = overview.totals;
    const offline = offlineCount(overview);
    return html`
      ${renderTroubles(this.hass, this._nav, overview)}
      <section class="totals">
        ${renderStat(tot.rooms, t(this.hass, "fleet_rooms", { n: tot.rooms }), "")}
        ${renderStat(tot.heads, t(this.hass, "fleet_heads", { n: tot.heads }), "")}
        ${tot.gateways > 0
          ? // Aucune avec les ponts MQTT, qui n'en publient pas : un « 0 » y ferait croire à une panne.
            renderStat(tot.gateways, t(this.hass, "fleet_gateways", { n: tot.gateways }), "")
          : nothing}
        ${renderStat(offline, t(this.hass, "fleet_offline"), offline ? "warn" : "")}
        ${renderStat(tot.low_battery, t(this.hass, "fleet_low_battery"), tot.low_battery ? "warn" : "")}
        ${renderStat(tot.heating, t(this.hass, "fleet_heating"), tot.heating ? "hot" : "")}
        ${renderStat(tot.faults, t(this.hass, "fleet_faults", { n: tot.faults }), tot.faults ? "bad" : "")}
        ${renderStat(tot.relays_on, t(this.hass, "fleet_relays_on", { n: tot.relays_on }), "")}
      </section>
      ${overview.homes.map((home) => renderHome(this.hass, this._nav, home))}
    `;
  }

  /** Fil d'Ariane : bâtiment (lien) › maison › pièce. */
  private _renderCrumbs(trail: Crumb[]): TemplateResult {
    return html`
      <nav class="crumbs" aria-label=${t(this.hass, "nav_breadcrumb")}>
        <a
          class="crumb-link"
          href=${this._href(FLEET_PATH)}
          @click=${(ev: Event) => this._navigate(FLEET_PATH, ev)}
          >${t(this.hass, "nav_building")}</a
        >
        ${trail.map((crumb, i) => {
          const path = crumb.path;
          return html`<span class="crumb-sep" aria-hidden="true">›</span>
            ${path !== undefined
              ? html`<a
                  class="crumb-link"
                  href=${this._href(path)}
                  @click=${(ev: Event) => this._navigate(path, ev)}
                  >${crumb.label}</a
                >`
              : html`<span class="crumb" aria-current=${i === trail.length - 1 ? "page" : nothing}
                  >${crumb.label}</span
                >`}`;
        })}
      </nav>
    `;
  }

  /** Page d'une pièce (§8.2) : fil d'Ariane, santé, puis la carte pièce (§8.1) si elle a un groupe. */
  private _renderRoomPage(overview: FleetOverview | null, roomId: string): TemplateResult {
    if (!overview) {
      return html`${this._renderCrumbs([])}${this._renderUnavailable()}`;
    }
    const found = findRoom(overview, roomId);
    if (!found) {
      return html`${this._renderCrumbs([])}
        <div class="unavailable">${t(this.hass, "nav_room_not_found")}</div>`;
    }
    const { home, room } = found;
    const single = isSingleHead(room);
    const hint = headNameHint(room);
    const climate = climateLine(this.hass, room);
    return html`
      ${this._renderCrumbs([{ label: home.name }, { label: room.name }])}
      <section class="home room-page">
        <div class="home-head">
          <h2>${room.name}</h2>
          <span class="heads-count">${t(this.hass, "nav_heads_n", { n: room.head_count })}</span>
        </div>
        ${hint ? html`<div class="room-sub">${hint}</div>` : nothing}
        ${climate ? html`<div class="room-climate">${climate}</div>` : nothing}
        ${renderRoomFlags(this.hass, room, offlineSensors(home, room))}
        ${single
          ? html`<div class="room-sub wrap note">${t(this.hass, "nav_single_head_note")}</div>`
          : nothing}
        <a
          class="crumb-link history-link"
          href=${this._href(historyPath(room.id))}
          @click=${(ev: Event) => this._navigate(historyPath(room.id), ev)}
          >${t(this.hass, "hist_open")}</a
        >
      </section>
      ${single ? nothing : html`<div class="room-card-slot">${this._embeddedRoomCard(room.id)}</div>`}
      ${this._renderRoomElements(home, room)}
      ${single
        ? nothing
        : this._renderEntities(haDeviceId(this.hass, roomDeviceIdent(room.id)), "el_room_entities", false)}
    `;
  }

  /** Résumé d'un capteur de pièce : mesures (si connues), batterie. */
  private _sensorFlags(sensor: FleetSensor): TemplateResult {
    return html`
      ${sensor.online
        ? html`<span class="flag ok">${t(this.hass, "head_online")}</span>`
        : html`<span class="flag warn">${t(this.hass, "head_offline")}</span>`}
      ${sensor.temperature !== null
        ? html`<span class="flag"
            >${t(this.hass, "el_temperature", { value: roundedReading(this.hass, sensor.temperature) })}</span
          >`
        : nothing}
      ${sensor.humidity !== null
        ? html`<span class="flag"
            >${t(this.hass, "el_humidity", { value: roundedReading(this.hass, sensor.humidity, 0) })}</span
          >`
        : nothing}
      ${sensor.battery !== null
        ? html`<span class="flag">${t(this.hass, "head_battery", { value: sensor.battery })}</span>`
        : nothing}
    `;
  }

  /** Têtes et capteurs de la pièce, chacun un lien vers sa page. */
  private _renderRoomElements(home: FleetHome, room: FleetRoom): TemplateResult | typeof nothing {
    const heads = roomHeads(room, this._rooms);
    const sensors = roomSensors(home, room.id);
    if (heads.length === 0 && sensors.length === 0) {
      return nothing;
    }
    return html`
      <section class="home">
        <div class="home-head"><h2>${t(this.hass, "el_elements")}</h2></div>
        <div class="rooms">
          ${heads.map((h) => {
            const path = elementPath(h.id, room.id);
            const head = h.head;
            return html`
              <a
                class="room link ${h.online ? "ok" : "attn"}"
                href=${this._href(path)}
                @click=${(ev: Event) => this._navigate(path, ev)}
              >
                <div class="room-top">
                  <span class="room-name" title=${h.name}>${h.name}</span>
                </div>
                <div class="room-sub">${t(this.hass, "el_kind_head")}</div>
                <div class="flags">
                  ${h.online
                    ? html`<span class="flag ok">${t(this.hass, "head_online")}</span>`
                    : html`<span class="flag warn">${t(this.hass, "head_offline")}</span>`}
                  ${head && head.battery !== null
                    ? html`<span class="flag">${t(this.hass, "head_battery", { value: head.battery })}</span>`
                    : nothing}
                  ${head?.window_open
                    ? html`<span class="flag warn">${t(this.hass, "head_window_open")}</span>`
                    : nothing}
                  ${head && head.faults.length > 0
                    ? html`<span class="flag bad">${t(this.hass, "room_faults_n", { n: head.faults.length })}</span>`
                    : nothing}
                </div>
              </a>
            `;
          })}
          ${sensors.map((sensor) => {
            const path = elementPath(sensor.device_id);
            return html`
              <a
                class="room link ${sensor.online ? "ok" : "attn"}"
                href=${this._href(path)}
                @click=${(ev: Event) => this._navigate(path, ev)}
              >
                <div class="room-top">
                  <span class="room-name" title=${sensor.name}>${sensor.name}</span>
                </div>
                <div class="room-sub">${t(this.hass, "el_kind_sensor")}</div>
                <div class="flags">${this._sensorFlags(sensor)}</div>
              </a>
            `;
          })}
        </div>
      </section>
    `;
  }

  /** Page d'un élément (§8.2) : fil d'Ariane, état connu, entités de son appareil HA. */
  private _renderElementPage(
    overview: FleetOverview | null,
    deviceId: string,
  ): TemplateResult {
    if (!overview) {
      return html`${this._renderCrumbs([])}${this._renderUnavailable()}`;
    }
    const el = findElement(overview, this._rooms, deviceId);
    if (!el) {
      return html`${this._renderCrumbs([])}
        <div class="unavailable">${t(this.hass, "nav_element_not_found")}</div>`;
    }
    const trail: Crumb[] = [{ label: el.home.name }];
    if (el.kind === "head") {
      // La pièce de la tête fait foi, pas celle de l'adresse (lien périmé, tête déplacée).
      trail.push({ label: el.room.name, path: roomPath(el.room.id) });
    } else if (el.kind === "sensor" && el.room) {
      trail.push({ label: el.room.name, path: roomPath(el.room.id) });
    }
    trail.push({ label: el.name });
    const kindKey = (
      {
        head: "el_kind_head",
        sensor: "el_kind_sensor",
        relay: "el_kind_relay",
        gateway: "el_kind_gateway",
      } as const
    )[el.kind];
    return html`
      ${this._renderCrumbs(trail)}
      <section class="home room-page">
        <div class="home-head">
          <h2>${el.name}</h2>
          <span class="heads-count">${t(this.hass, kindKey)}</span>
        </div>
        <div class="flags">${this._elementFlags(el)}</div>
      </section>
      ${el.kind === "relay" ? this._renderRelayRooms(el.relay) : nothing}
      ${el.kind === "sensor" ? this._renderSensorRoom(el.sensor) : nothing}
      ${this._renderEntities(
        haDeviceId(this.hass, el.id),
        "el_state",
        true,
        el.kind === "head" ? el.head : null,
      )}
    `;
  }

  /**
   * Pièces d'un relais. Avec la liste complète (`rooms`, backend récent) : chaque pièce,
   * liée ou non, et — si le pont annonce `room_link` et que l'utilisateur est
   * administrateur — un bouton pour la lier / délier. Sinon, les noms des pièces liées
   * (backend plus ancien), en texte. Rien si le backend ne donne rien.
   */
  private _renderRelayRooms(relay: FleetRelay): TemplateResult | typeof nothing {
    if (relay.rooms !== undefined && relay.rooms.length > 0) {
      return this._renderRelayRoomList(relay);
    }
    const names = relay.linked_room_names ?? [];
    if (names.length === 0) {
      return nothing;
    }
    return html`
      <section class="home">
        <div class="home-head">
          <h2>${t(this.hass, "el_relay_rooms")}</h2>
          <span class="heads-count">${names.length}</span>
        </div>
        <div class="flags">${names.map((name) => html`<span class="flag">${name}</span>`)}</div>
      </section>
    `;
  }

  /** Le relais accepte un geste maintenant : pont qui annonce `room_link` + administrateur. */
  private _relayWritable(relay: FleetRelay): boolean {
    return relay.room_link_writable === true && this.hass?.user?.is_admin === true;
  }

  private _renderRelayRoomList(relay: FleetRelay): TemplateResult {
    const writable = this._relayWritable(relay);
    const rows = relayRoomRows(relay, writable, this._relayPending);
    return html`
      <section class="home">
        <div class="home-head">
          <h2>${t(this.hass, "relay_rooms_all")}</h2>
          <span class="heads-count"
            >${t(this.hass, "rooms_linked", { n: rows.filter((r) => r.linked).length })}</span
          >
        </div>
        ${writable
          ? html`<div class="relay-warning" role="note">${t(this.hass, "relay_rooms_warning")}</div>`
          : html`<div class="room-sub wrap note">${t(this.hass, "relay_rooms_read_only")}</div>`}
        ${this._relayNote ? html`<div class="relay-note" role="alert">${this._relayNote}</div>` : nothing}
        <ul class="relay-room-list">
          ${rows.map(
            (row) => html`
              <li class="relay-room ${row.linked ? "linked" : ""}">
                <span class="relay-room-name">${row.name ?? row.room_id}</span>
                <span class="flag ${row.linked ? "ok" : ""}"
                  >${t(this.hass, row.linked ? "relay_room_linked" : "relay_room_unlinked")}</span
                >
                ${row.pending
                  ? html`<span class="flag warn">${t(this.hass, "relay_room_pending")}</span>`
                  : nothing}
                ${writable && row.last_linked
                  ? html`<span class="room-sub">${t(this.hass, "relay_room_last")}</span>`
                  : nothing}
                ${row.action
                  ? html`<button
                      class="relay-room-action"
                      @click=${() => void this._toggleRelayRoom(relay, row)}
                    >
                      ${t(this.hass, row.action === "link" ? "relay_room_link" : "relay_room_unlink")}
                    </button>`
                  : nothing}
              </li>
            `,
          )}
        </ul>
      </section>
    `;
  }

  /**
   * Lie / délie une pièce : confirmation, envoi au pont, puis relecture de la vue
   * d'ensemble jusqu'à ce que `bridge/relays` montre l'état demandé (ou délai dépassé).
   * Rien n'est affiché comme fait avant cette relecture.
   */
  private async _toggleRelayRoom(relay: FleetRelay, room: FleetRelayRoom): Promise<void> {
    if (!this.hass || this._relayPending !== null || !this._relayWritable(relay)) {
      return;
    }
    const linked = !room.linked;
    const question = t(this.hass, linked ? "relay_rooms_confirm_link" : "relay_rooms_confirm_unlink", {
      room: room.name ?? room.room_id,
      relay: relay.name,
    });
    if (typeof globalThis.confirm !== "function" || !globalThis.confirm(question)) {
      return;
    }
    this._relayNote = null;
    try {
      await linkRelayRoom(this.hass, relay.device_id, room.room_id, linked);
    } catch (err) {
      this._relayNote = t(this.hass, "relay_rooms_error", {
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    const pending: RelayPending = { relay: relay.device_id, room_id: room.room_id, linked };
    this._relayPending = pending;
    try {
      for (let i = 0; i < RELAY_WATCH_TRIES; i += 1) {
        await this._sleep(RELAY_WATCH_MS);
        const overview = await fetchOverview(this.hass);
        if (overview) {
          this._overview = overview;
          if (pendingConfirmed(overview, pending)) {
            return;
          }
        }
      }
      this._relayNote = t(this.hass, "relay_rooms_timeout");
    } finally {
      this._relayPending = null;
    }
  }

  /** Le capteur accepte un geste maintenant : pont qui annonce `sensor_room` + administrateur. */
  private _sensorWritable(sensor: FleetSensor): boolean {
    return sensor.room_writable === true && this.hass?.user?.is_admin === true;
  }

  /**
   * Pièce Danfoss d'un capteur servi par le pont cloud (`bridge/sensor_rooms`) : la pièce
   * relue par le pont et, si le pont annonce `sensor_room` et que l'utilisateur est
   * administrateur, les gestes possibles (placer ou déplacer dans une pièce sans capteur, ou
   * retirer).
   * Rien si le backend ne publie pas la pièce Danfoss du capteur.
   */
  private _renderSensorRoom(sensor: FleetSensor): TemplateResult | typeof nothing {
    if (sensor.cloud_room === undefined) {
      return nothing;
    }
    const writable = this._sensorWritable(sensor);
    const action = sensorRoomAction(sensor, writable, this._sensorPending);
    const choices = sensorRoomChoices(sensor);
    const pending = this._sensorPending?.sensor === sensor.device_id;
    const current = sensor.cloud_room;
    return html`
      <section class="home">
        <div class="home-head">
          <h2>${t(this.hass, "sensor_room_title")}</h2>
          <span class="heads-count"
            >${current
              ? (current.name ?? current.room_id)
              : t(this.hass, "sensor_room_none")}</span
          >
        </div>
        ${writable
          ? html`<div class="relay-warning" role="note">${t(this.hass, "sensor_room_warning")}</div>`
          : html`<div class="room-sub wrap note">${t(this.hass, "sensor_room_read_only")}</div>`}
        ${this._sensorNote
          ? html`<div class="relay-note" role="alert">${this._sensorNote}</div>`
          : nothing}
        ${pending ? html`<span class="flag warn">${t(this.hass, "relay_room_pending")}</span>` : nothing}
        ${action === "remove"
          ? html`<button
              class="relay-room-action"
              @click=${() => void this._changeSensorRoom(sensor, null)}
            >
              ${t(this.hass, "sensor_room_remove")}
            </button>`
          : nothing}
        ${action !== null && choices.length > 0
          ? html`<div class="sensor-room-pick">
              <select
                aria-label=${t(this.hass, "sensor_room_title")}
                @change=${(ev: Event) => {
                  this._sensorChoice = (ev.target as HTMLSelectElement).value;
                }}
              >
                <option value="" ?selected=${this._sensorChoice === ""}>
                  ${t(this.hass, "sensor_room_choose")}
                </option>
                ${choices.map(
                  (room) =>
                    html`<option value=${room.room_id} ?selected=${this._sensorChoice === room.room_id}>
                      ${room.name ?? room.room_id}
                    </option>`,
                )}
              </select>
              <button
                class="relay-room-action"
                ?disabled=${this._sensorChoice === ""}
                @click=${() => void this._changeSensorRoom(sensor, this._sensorChoice)}
              >
                ${t(this.hass, action === "remove" ? "sensor_room_move" : "sensor_room_assign")}
              </button>
            </div>`
          : nothing}
        ${action === "assign" && choices.length === 0
          ? html`<div class="room-sub wrap note">${t(this.hass, "sensor_room_no_choice")}</div>`
          : nothing}
      </section>
    `;
  }

  /**
   * Place le capteur dans une pièce (`roomId`) ou l'en retire (`null`) : confirmation, envoi
   * au pont, puis relecture de la vue d'ensemble jusqu'à ce que `bridge/sensor_rooms` montre
   * la pièce demandée (ou délai dépassé). Rien n'est affiché comme fait avant cette relecture.
   */
  private async _changeSensorRoom(sensor: FleetSensor, roomId: string | null): Promise<void> {
    if (!this.hass || this._sensorPending !== null || !this._sensorWritable(sensor)) {
      return;
    }
    if (roomId === "") {
      return;
    }
    const target = roomId === null ? sensor.cloud_room : sensor.cloud_rooms?.find((r) => r.room_id === roomId);
    const roomName = target ? (target.name ?? target.room_id) : (roomId ?? "");
    const moving = roomId !== null && sensor.cloud_room;
    const question = t(
      this.hass,
      roomId === null
        ? "sensor_room_confirm_remove"
        : moving
          ? "sensor_room_confirm_move"
          : "sensor_room_confirm_assign",
      {
        sensor: sensor.name,
        room: roomName,
        from: sensor.cloud_room ? (sensor.cloud_room.name ?? sensor.cloud_room.room_id) : "",
      },
    );
    if (typeof globalThis.confirm !== "function" || !globalThis.confirm(question)) {
      return;
    }
    this._sensorNote = null;
    try {
      await setSensorRoom(this.hass, sensor.device_id, roomId);
    } catch (err) {
      this._sensorNote = t(this.hass, "relay_rooms_error", {
        message: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    const pending: SensorRoomPending = { sensor: sensor.device_id, room_id: roomId };
    this._sensorPending = pending;
    try {
      for (let i = 0; i < RELAY_WATCH_TRIES; i += 1) {
        await this._sleep(RELAY_WATCH_MS);
        const overview = await fetchOverview(this.hass);
        if (overview) {
          this._overview = overview;
          if (sensorPendingConfirmed(overview, pending)) {
            this._sensorChoice = "";
            return;
          }
        }
      }
      this._sensorNote = t(this.hass, "sensor_room_timeout");
    } finally {
      this._sensorPending = null;
    }
  }

  /** État connu d'un élément, tiré de `overview` / `rooms` (jamais supposé). */
  private _elementFlags(el: PanelElement): TemplateResult {
    const online = el.online
      ? html`<span class="flag ok">${t(this.hass, "head_online")}</span>`
      : html`<span class="flag warn">${t(this.hass, "head_offline")}</span>`;
    if (el.kind === "sensor") {
      return this._sensorFlags(el.sensor);
    }
    if (el.kind === "relay") {
      // Hors ligne, le marche/arrêt est le dernier état connu : il n'est pas affiché.
      return html`${online}
        ${el.online && el.relay.on !== null
          ? html`<span class="flag ${el.relay.on ? "hot" : ""}"
              >${t(this.hass, el.relay.on ? "relay_on" : "relay_off")}</span
            >`
          : nothing}
        ${el.relay.linked_rooms !== null
          ? html`<span class="flag"
              >${t(this.hass, "rooms_linked", { n: el.relay.linked_rooms })}</span
            >`
          : nothing}`;
    }
    if (el.kind === "gateway") {
      const gw = el.gateway;
      return html`${online}
        ${gw.head_count !== undefined || gw.relay_count !== undefined
          ? html`<span class="flag"
              >${t(this.hass, "el_carries", {
                heads: t(this.hass, "nav_heads_n", { n: gw.head_count ?? 0 }),
                relays: t(this.hass, "el_relays_n", { n: gw.relay_count ?? 0 }),
              })}</span
            >`
          : nothing}`;
    }
    const head = el.head;
    if (!head) {
      return html`${online}`;
    }
    const room = this._rooms.find((r) => r.id === el.room.id);
    return html`${online}
      <span class="flag">${modeLabel(this.hass, headMode(head, room))}</span>
      ${head.schedule_active === null || heldByHoliday(head, room)
        ? nothing
        : html`<span class="flag ${head.schedule_active ? "" : "warn"}"
            >${t(this.hass, head.schedule_active ? "head_schedule_on" : "head_schedule_off")}</span
          >`}
      ${head.inconsistent
        ? html`<span class="flag warn">${t(this.hass, "head_inconsistent")}</span>`
        : nothing}
      ${head.mounting ? html`<span class="flag warn">${t(this.hass, "head_mounting")}</span>` : nothing}
      ${head.battery !== null
        ? html`<span class="flag">${t(this.hass, "head_battery", { value: head.battery })}</span>`
        : nothing}
      ${head.valve_opening !== null
        ? html`<span class="flag">${t(this.hass, "head_valve", { value: head.valve_opening })}</span>`
        : nothing}
      ${head.heat_request === null && !head.valve_exercise
        ? nothing
        : html`<span class="flag ${head.heat_request && !head.valve_exercise ? "hot" : ""}"
            >${t(
              this.hass,
              head.valve_exercise
                ? "valve_exercise"
                : head.heat_request
                  ? "el_heat_request"
                  : "el_no_heat_request",
            )}</span
          >`}
      ${head.window_open === null
        ? nothing
        : html`<span class="flag ${head.window_open ? "warn" : ""}"
            >${t(this.hass, head.window_open ? "head_window_open" : "el_window_closed")}</span
          >`}
      ${head.child_lock ? html`<span class="flag">${t(this.hass, "head_child_lock")}</span>` : nothing}
      ${head.faults.map(
        (f) =>
          html`<span class="flag bad" title=${f.action ?? ""}
            >${t(this.hass, "head_fault", { code: f.code })}${f.label ? ` — ${f.label}` : ""}</span
          >`,
      )}`;
  }

  /**
   * Entités d'un appareil HA, par groupe. `explain` : dit pourquoi il n'y a rien (pas
   * d'appareil, pas d'entité) ; sinon la section est simplement absente.
   */
  private _renderEntities(
    deviceId: string | null,
    titleKey: "el_state" | "el_room_entities",
    explain: boolean,
    head: HeadState | null = null,
  ): TemplateResult | typeof nothing {
    const groups = deviceId
      ? withHeadReadings(this.hass, deviceEntities(this.hass, deviceId), head)
      : null;
    if (!groups || entityCount(groups) === 0) {
      return explain
        ? html`<div class="unavailable">
            ${t(this.hass, deviceId ? "el_no_entities" : "el_no_device")}
          </div>`
        : nothing;
    }
    const titled = titleKey === "el_room_entities";
    return html`
      ${titled ? html`<h2 class="section-title">${t(this.hass, titleKey)}</h2>` : nothing}
      <div class="room-sub wrap">${t(this.hass, "el_entities_hint")}</div>
      ${ENTITY_GROUPS.filter((g) => groups[g].length > 0).map(
        (g) => html`
          <section class="home">
            <div class="home-head"><h2>${t(this.hass, `el_group_${g}`)}</h2></div>
            <div class="ent-list">${groups[g].map((row) => this._renderEntityRow(row))}</div>
          </section>
        `,
      )}
    `;
  }

  private _renderEntityRow(row: EntityRow): TemplateResult {
    const stateObj = this.hass?.states?.[row.entity_id];
    const value = !row.available
      ? t(this.hass, "el_unavailable")
      : row.text !== undefined
        ? row.text
        : stateObj && this.hass?.formatEntityState
          ? this.hass.formatEntityState(stateObj)
          : row.unit && Number.isFinite(Number(row.state))
            ? `${numberText(this.hass, Number(row.state), 2)} ${row.unit}`
            : `${row.state}${row.unit ? ` ${row.unit}` : ""}`;
    return html`
      <button
        class="ent-row ${row.available ? "" : "ent-off"}"
        @click=${() => this._moreInfo(row.entity_id)}
      >
        <span class="ent-name">${row.name}</span>
        <span class="ent-state">${value}</span>
      </button>
    `;
  }

  /** Ouvre la fenêtre d'entité de Home Assistant (lecture, et réglage par l'entité elle-même). */
  private _moreInfo(entityId: string): void {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Carte pièce de la page : une seule instance par pièce affichée (créée à la main car
   * sa configuration passe par `setConfig`), à qui `hass` est repassé à chaque rendu.
   */
  private _embeddedRoomCard(roomId: string): EmbeddedRoomCard | typeof nothing {
    if (typeof document === "undefined") {
      return nothing;
    }
    if (!this._roomCard || this._roomCardId !== roomId) {
      const card = document.createElement("danfoss-ally-room-card") as EmbeddedRoomCard;
      card.setConfig({ room_id: roomId });
      this._roomCard = card;
      this._roomCardId = roomId;
    }
    this._roomCard.hass = this.hass;
    return this._roomCard;
  }

  private _renderOtherAreas(): TemplateResult {
    return renderOtherAreas(this.hass, this._rooms);
  }

  static styles = panelStyles;
}

/**
 * Préférence locale du bouton « autres zones » (confort par navigateur). Défaut :
 * masquée, car sur une installation où une autre intégration pilote aussi les têtes Ally,
 * la section les montrerait toutes une seconde fois.
 */
const OTHER_AREAS_KEY = "danfoss-ally-panel.show-other-areas";

export function readShowOtherAreas(): boolean {
  try {
    return globalThis.localStorage?.getItem(OTHER_AREAS_KEY) === "1";
  } catch {
    return false;
  }
}

function writeShowOtherAreas(show: boolean): void {
  try {
    globalThis.localStorage?.setItem(OTHER_AREAS_KEY, show ? "1" : "0");
  } catch {
    // Stockage indisponible (navigation privée) : le choix vaut pour la session.
  }
}

/** Maillon du fil d'Ariane ; sans `path`, c'est du texte (maison, niveau courant). */
interface Crumb {
  label: string;
  path?: string;
}

type EmbeddedRoomCard = HTMLElement & {
  hass?: HassLike;
  setConfig(config: RoomCardConfig): void;
};

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-panel": DanfossAllyPanel;
  }
}
