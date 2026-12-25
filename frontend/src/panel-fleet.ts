/** Pure Lit templates for the fleet overview and "other areas" sections of the panel. */
import { type TemplateResult, html, nothing } from "lit";

import { type AreaClimates, areaClimateLine, areaSummary, areasWithClimates, roomHeadDevices } from "./area";
import { roundedReading, unplacedSensors } from "./element";
import {
  type Trouble,
  climateLine,
  headNameHint,
  isHealthy,
  isSingleHead,
  offlineSensors,
  roomDemand,
  singleHeadText,
  troubles,
} from "./fleet";
import { language, t } from "./localize";
import { type PanelNav, elementPath, roomPath } from "./nav";
import { formatDayTime } from "./schedule";
import type { FleetHome, FleetOverview, FleetRelay, FleetRoom, HassLike, Room } from "./types";

export function renderStat(value: number, label: string, kind: string): TemplateResult {
  return html`
    <div class="stat ${kind}">
      <span class="stat-value">${value}</span>
      <span class="stat-label">${label}</span>
    </div>
  `;
}

/** Lignes montrées d'emblée ; au-delà (un pont entier en panne), le reste est replié. */
const TROUBLES_SHOWN = 8;

/** « À vérifier », en tête du bâtiment : rien si tout va bien. */
export function renderTroubles(
  hass: HassLike | undefined,
  nav: PanelNav,
  overview: FleetOverview,
): TemplateResult | typeof nothing {
  const items = troubles(overview);
  if (items.length === 0) {
    return nothing;
  }
  const several = overview.homes.length > 1;
  const line = (item: Trouble): TemplateResult => html`
    <li>
      <a href=${nav.href(item.path)} @click=${(ev: Event) => nav.navigate(item.path, ev)}
        >${item.name}</a
      >
      <span>${troubleText(hass, item, several)}</span>
    </li>
  `;
  const rest = items.slice(TROUBLES_SHOWN);
  return html`
    <section class="troubles" aria-labelledby="troubles-title">
      <h2 id="troubles-title">${t(hass, "troubles_title", { n: items.length })}</h2>
      <ul>
        ${items.slice(0, TROUBLES_SHOWN).map(line)}
      </ul>
      ${rest.length > 0
        ? html`<details>
            <summary>${t(hass, "troubles_more", { n: rest.length })}</summary>
            <ul>
              ${rest.map(line)}
            </ul>
          </details>`
        : nothing}
    </section>
  `;
}

/** « tête hors ligne depuis le 24 déc., 11:33 », puis où la trouver. */
export function troubleText(
  hass: HassLike | undefined,
  item: Trouble,
  severalHomes: boolean,
): string {
  if (item.kind === "faults") {
    const text = t(hass, "trouble_heads_faults", { n: item.count });
    return severalHomes ? `${text} · ${item.home}` : text;
  }
  const { kind, room, home, since, since_exact } = item.device;
  const date = formatDayTime(since, language(hass));
  const state = [
    t(hass, `trouble_${kind}`),
    date === null ? "" : t(hass, since_exact ? "trouble_since" : "trouble_since_least", { date }),
  ]
    .filter(Boolean)
    .join(" ");
  const place = [room !== item.name ? room : null, severalHomes ? home : null];
  const line = [state, ...place].filter(Boolean).join(" · ");
  return kind === "relay" ? `${line}. ${t(hass, "trouble_relay_effect")}` : line;
}

/** « Vacances », avec le compte si une partie seulement des pièces l'est, et la fin si connue. */
export function homeHolidayLabel(hass: HassLike | undefined, home: FleetHome): string {
  const count = home.holiday_rooms ?? null;
  const label =
    count !== null && count < home.rooms.length
      ? t(hass, "holiday_some", { n: `${count}/${home.rooms.length}` })
      : t(hass, "holiday_active");
  const date = formatDayTime(home.holiday_end, language(hass));
  return date === null ? label : `${label} ${t(hass, "holiday_until", { date })}`;
}

export function renderHome(
  hass: HassLike | undefined,
  nav: PanelNav,
  home: FleetHome,
): TemplateResult {
  const onlineGw = home.gateways.filter((g) => g.online).length;
  return html`
    <section class="home">
      <div class="home-head">
        <h2>${home.name}</h2>
        <span class="tags">
          ${home.holiday_active
            ? html`<span class="tag holiday">${homeHolidayLabel(hass, home)}</span>`
            : nothing}
          ${home.gateways.length > 0
            ? html`<span class="tag ${onlineGw === home.gateways.length ? "" : "warn"}">
                ${t(hass, "gateway_online", {
                  n: `${onlineGw}/${home.gateways.length}`,
                })}
              </span>`
            : nothing}
        </span>
      </div>
      <div class="rooms">${home.rooms.map((room) => renderRoomTile(hass, nav, room, offlineSensors(home, room)))}</div>
      ${home.relays.length > 0
        ? html`<div class="relays">${home.relays.map((relay) => renderRelayTile(hass, nav, relay))}</div>`
        : nothing}
      ${home.gateways.length > 0
        ? html`<div class="relays">
            ${home.gateways.map((gw) =>
              renderChip(
                nav,
                gw.device_id,
                gw.online ? "on-ok" : "offline",
                gw.name,
                t(hass, gw.online ? "head_online" : "head_offline"),
                !gw.online,
              ),
            )}
          </div>`
        : nothing}
      ${unplacedSensors(home).length > 0
        ? html`<div class="relays">
            ${unplacedSensors(home).map((sensor) =>
              renderChip(
                nav,
                sensor.device_id,
                sensor.online ? "on-ok" : "offline",
                sensor.name,
                sensor.online && sensor.temperature !== null
                  ? t(hass, "el_temperature", { value: roundedReading(hass, sensor.temperature) })
                  : t(hass, sensor.online ? "head_online" : "head_offline"),
                !sensor.online,
                t(hass, "el_kind_sensor"),
              ),
            )}
          </div>`
        : nothing}
    </section>
  `;
}

export function renderRoomTile(
  hass: HassLike | undefined,
  nav: PanelNav,
  room: FleetRoom,
  sensorsOffline = 0,
): TemplateResult {
  const healthy = isHealthy(room) && sensorsOffline === 0;
  const single = isSingleHead(room);
  const hint = headNameHint(room);
  const climate = climateLine(hass, room);
  const title = hint ? `${room.name} — ${hint}` : room.name;
  const kind = single ? singleHeadText(hass, room) : "";
  const path = roomPath(room.id);
  return html`
    <a
      class="room link ${healthy ? "ok" : "attn"} ${single ? "single" : ""}"
      href=${nav.href(path)}
      @click=${(ev: Event) => nav.navigate(path, ev)}
    >
      <div class="room-top">
        <span class="room-name" title=${title}>${room.name}</span>
        <span class="heads-count">${room.head_count}×</span>
      </div>
      ${hint ? html`<div class="room-sub" title=${hint}>${hint}</div>` : nothing}
      ${single
        ? html`<div class="room-sub kind" title=${kind}>${kind}</div>`
        : nothing}
      ${climate ? html`<div class="room-climate">${climate}</div>` : nothing}
      ${renderRoomFlags(hass, room, sensorsOffline)}
    </a>
  `;
}

export function renderRoomFlags(
  hass: HassLike | undefined,
  room: FleetRoom,
  sensorsOffline = 0,
): TemplateResult {
  const demand = roomDemand(room);
  return html`
    <div class="flags">
      ${demand
        ? html`<span class="flag ${demand === "room_calling" ? "hot" : ""}">${t(hass, demand)}</span>`
        : nothing}
      ${room.window_open ? html`<span class="flag warn">${t(hass, "room_window")}</span>` : nothing}
      ${room.offline ? html`<span class="flag warn">${t(hass, "room_offline_n", { n: room.offline })}</span>` : nothing}
      ${room.low_battery ? html`<span class="flag warn">${t(hass, "room_low_battery_n", { n: room.low_battery })}</span>` : nothing}
      ${room.faults ? html`<span class="flag bad">${t(hass, "room_faults_n", { n: room.faults })}</span>` : nothing}
      ${sensorsOffline ? html`<span class="flag warn">${t(hass, "room_sensor_offline")}</span>` : nothing}
      ${isHealthy(room) && sensorsOffline === 0 ? html`<span class="flag ok">${t(hass, "room_ok")}</span>` : nothing}
    </div>
  `;
}

export function renderChip(
  nav: PanelNav,
  deviceId: string,
  dot: string,
  name: string,
  stateLabel: string,
  offline: boolean,
  extra: string | null = null,
): TemplateResult {
  const path = elementPath(deviceId);
  return html`
    <a
      class="relay chip ${offline ? "relay-offline" : ""}"
      href=${nav.href(path)}
      @click=${(ev: Event) => nav.navigate(path, ev)}
    >
      <span class="relay-dot ${dot}"></span>
      <span class="relay-name">${name}</span>
      <span class="relay-state">${stateLabel}</span>
      ${extra ? html`<span class="relay-rooms">${extra}</span>` : nothing}
    </a>
  `;
}

/** Thermostats des autres intégrations, sans les têtes déjà montrées dans une pièce Ally. */
export function renderOtherAreas(
  hass: HassLike | undefined,
  rooms: readonly Room[],
): TemplateResult {
  const areas = hass ? areasWithClimates(hass, true, roomHeadDevices(hass, rooms)) : [];
  return html`
    <section class="home other-areas">
      <div class="home-head">
        <h2>${t(hass, "panel_other_areas")}</h2>
      </div>
      <div class="room-sub wrap">${t(hass, "panel_other_areas_hint")}</div>
      ${areas.length === 0
        ? html`<div class="unavailable">${t(hass, "panel_no_other_areas")}</div>`
        : html`<div class="rooms">${areas.map((area) => renderArea(hass, area))}</div>`}
    </section>
  `;
}

export function renderArea(hass: HassLike | undefined, area: AreaClimates): TemplateResult {
  const sum = areaSummary(hass as HassLike, area.entity_ids);
  const line = areaClimateLine(hass, sum);
  const healthy = sum.offline === 0 && sum.low_battery === 0 && sum.window_open === 0;
  return html`
    <div class="room ${healthy ? "ok" : "attn"}">
      <div class="room-top">
        <span class="room-name" title=${area.name}>${area.name}</span>
        <span class="heads-count">${sum.count}×</span>
      </div>
      ${line ? html`<div class="room-climate">${line}</div>` : nothing}
      <div class="flags">
        ${sum.heating
          ? html`<span class="flag hot">${t(hass, "area_heating_n", { n: sum.heating })}</span>`
          : nothing}
        ${sum.window_open ? html`<span class="flag warn">${t(hass, "room_window")}</span>` : nothing}
        ${sum.offline ? html`<span class="flag warn">${t(hass, "room_offline_n", { n: sum.offline })}</span>` : nothing}
        ${sum.low_battery ? html`<span class="flag warn">${t(hass, "room_low_battery_n", { n: sum.low_battery })}</span>` : nothing}
        ${healthy ? html`<span class="flag ok">${t(hass, "room_ok")}</span>` : nothing}
      </div>
    </div>
  `;
}

export function renderRelayTile(
  hass: HassLike | undefined,
  nav: PanelNav,
  relay: FleetRelay,
): TemplateResult {
  const offline = relay.online === false;
  const on = !offline && relay.on === true;
  const state = offline ? "offline" : on ? "on" : "off";
  const label = offline ? "relay_offline" : on ? "relay_on" : "relay_off";
  return renderChip(
    nav,
    relay.device_id,
    state,
    relay.name,
    t(hass, label),
    offline,
    relay.linked_rooms === null ? null : t(hass, "rooms_linked", { n: relay.linked_rooms }),
  );
}
