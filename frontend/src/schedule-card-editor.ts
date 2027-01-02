/**
 * Éditeur de configuration de `danfoss-ally-schedule-card` (lot 3).
 *
 * Choix de la pièce parmi `danfoss_ally_cloud/rooms`. Utilise un `<select>`
 * natif pour rester sans dépendance aux composants HA (la carte doit aussi
 * fonctionner dans la page de démo hors Home Assistant). Émet `config-changed`
 * comme attendu par l'éditeur de tableau de bord Lovelace.
 */
import { LitElement, html, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { customElement } from "./define";

import { editorBaseStyles, emitConfigChanged, renderRoomPicker } from "./editor-shared";
import type { HassLike, Room, ScheduleCardConfig } from "./types";
import { fetchRooms } from "./ws";

@customElement("danfoss-ally-schedule-card-editor")
export class DanfossAllyScheduleCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HassLike;

  @state() private _config: ScheduleCardConfig = {};
  @state() private _rooms: Room[] = [];
  @state() private _loaded = false;

  public setConfig(config: ScheduleCardConfig): void {
    this._config = { ...config };
  }

  protected updated(changed: Map<string, unknown>): void {
    if (changed.has("hass") && this.hass && !this._loaded) {
      this._loaded = true;
      void this._load();
    }
  }

  private async _load(): Promise<void> {
    if (this.hass) {
      this._rooms = await fetchRooms(this.hass);
    }
  }

  private _roomChanged(ev: Event): void {
    const value = (ev.target as HTMLSelectElement).value;
    const config: ScheduleCardConfig = { ...this._config, room_id: value };
    this._config = config;
    emitConfigChanged(this, config);
  }

  protected render(): TemplateResult {
    return html`
      <div class="editor">
        ${renderRoomPicker(this.hass, this._rooms, this._config.room_id, this._roomChanged)}
      </div>
    `;
  }

  static styles = editorBaseStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "danfoss-ally-schedule-card-editor": DanfossAllyScheduleCardEditor;
  }
}
