/**
 * Navigation du panneau (contrat §8.2) : logique pure, sans DOM ni Home Assistant.
 *
 * Le panneau a une adresse par niveau, sous son préfixe (`/danfoss-ally-cloud`) :
 * `""` ou `/` = le bâtiment (vue d'ensemble), `/room/<id>` = une pièce,
 * `/device/<id>` = un élément (tête, relais, passerelle), `/room/<id>/device/<id>` = une
 * tête atteinte depuis sa pièce (même page, le fil d'Ariane garde la pièce). `/history/<id>`,
 * l'ancien onglet « Pièce », mène à la page de la pièce (liens enregistrés). `/balancing` =
 * « Équilibrage » (§8.5), `/heating-curve` = « Loi d'eau » (§8.6), `/journal` = le journal
 * des réglages faits à la main (§8.7). Home Assistant
 * donne au panneau sa `route` (`{ prefix, path }`) ; ce module ne fait que lire et
 * écrire le `path`, et retrouver une pièce dans la vue d'ensemble.
 */
import type { FleetHome, FleetOverview, FleetRoom, HassLike } from "./types";

/** Route que Home Assistant passe à un panneau personnalisé. */
export interface PanelRoute {
  prefix: string;
  path: string;
}

/**
 * Le panneau doit-il montrer le bouton qui ouvre le menu de Home Assistant ? Un panneau
 * personnalisé n'a pas d'en-tête fourni par HA. Même règle que ses propres panneaux
 * (`ha-menu-button`) : barre latérale repliée (écran étroit) ou toujours masquée, sauf en
 * mode kiosque ou si l'application mobile a son propre menu.
 */
export function showMenuButton(
  hass: Pick<HassLike, "dockedSidebar" | "kioskMode" | "auth"> | undefined,
  narrow: boolean,
): boolean {
  if (!hass || hass.kioskMode || hass.auth?.external?.config?.hasSidebar) {
    return false;
  }
  return narrow || hass.dockedSidebar === "always_hidden";
}

/** Niveau affiché par le panneau. */
export type PanelView =
  | { view: "fleet" }
  | { view: "room"; roomId: string }
  | { view: "element"; deviceId: string; roomId?: string }
  | { view: "balancing" }
  | { view: "curve" }
  | { view: "journal" };

/** Onglets du panneau, dans l'ordre. */
export const PANEL_TABS = ["building", "balancing", "curve", "journal"] as const;
export type PanelTab = (typeof PANEL_TABS)[number];

/** Onglet d'une vue : les pages de pièce et d'élément sont celles du bâtiment. */
export function tabOf(view: PanelView): PanelTab {
  return view.view === "fleet" || view.view === "room" || view.view === "element"
    ? "building"
    : view.view;
}

/** Lit un `path` de panneau. Tout chemin inconnu ou mal formé retombe sur le bâtiment. */
export function parsePath(path: string | undefined | null): PanelView {
  const parts = (path ?? "").split("/").filter((p) => p !== "");
  try {
    const ids = parts.map((p, i) => (i % 2 === 1 ? decodeURIComponent(p) : p));
    if (ids.length === 2 && (ids[0] === "room" || ids[0] === "history") && ids[1]) {
      return { view: "room", roomId: ids[1] };
    }
    if (ids.length === 1 && ids[0] === "balancing") {
      return { view: "balancing" };
    }
    if (ids.length === 1 && ids[0] === "heating-curve") {
      return { view: "curve" };
    }
    if (ids.length === 1 && ids[0] === "journal") {
      return { view: "journal" };
    }
    if (ids.length === 2 && ids[0] === "device" && ids[1]) {
      return { view: "element", deviceId: ids[1] };
    }
    if (ids.length === 4 && ids[0] === "room" && ids[2] === "device" && ids[1] && ids[3]) {
      return { view: "element", roomId: ids[1], deviceId: ids[3] };
    }
  } catch {
    // Encodage invalide : bâtiment.
  }
  return { view: "fleet" };
}

/** `path` du bâtiment. */
export const FLEET_PATH = "";
/** `path` des onglets « Équilibrage », « Loi d'eau » et « Journal ». */
export const BALANCING_PATH = "/balancing";
export const CURVE_PATH = "/heating-curve";
export const JOURNAL_PATH = "/journal";

/** Liens du panneau, donnés à ses onglets : une vraie adresse, et le clic qui y mène. */
export interface PanelNav {
  href(path: string): string;
  navigate(path: string, ev?: Event): void;
}

/** `path` d'une pièce (`id` de la vue d'ensemble : groupe, ou tête pour une pièce d'une tête). */
export function roomPath(roomId: string): string {
  return `/room/${encodeURIComponent(roomId)}`;
}

/** `path` d'un élément ; avec `roomId`, la tête garde sa pièce dans le fil d'Ariane. */
export function elementPath(deviceId: string, roomId?: string): string {
  const tail = `/device/${encodeURIComponent(deviceId)}`;
  return roomId ? `${roomPath(roomId)}${tail}` : tail;
}

/** Retrouve une pièce et sa maison dans la vue d'ensemble, ou `null`. */
export function findRoom(
  overview: FleetOverview | null,
  roomId: string,
): { home: FleetHome; room: FleetRoom } | null {
  for (const home of overview?.homes ?? []) {
    const room = home.rooms.find((r) => r.id === roomId);
    if (room) {
      return { home, room };
    }
  }
  return null;
}

/** Pièces d'avant et d'après, dans l'ordre du bâtiment, en boucle ; `null` s'il n'y en a pas d'autre. */
export function roomNeighbours(
  overview: FleetOverview,
  roomId: string,
): { previous: FleetRoom; next: FleetRoom } | null {
  const rooms = overview.homes.flatMap((h) => h.rooms);
  const i = rooms.findIndex((r) => r.id === roomId);
  if (i < 0 || rooms.length < 2) {
    return null;
  }
  return {
    previous: rooms[(i + rooms.length - 1) % rooms.length]!,
    next: rooms[(i + 1) % rooms.length]!,
  };
}
