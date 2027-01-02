import { css, html, nothing, type TemplateResult } from "lit";

import { t } from "./localize";
import type { HassLike, Room } from "./types";

export const editorBaseStyles = css`
  :host {
    display: block;
  }
  .editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 0;
  }
  label {
    font-weight: 500;
    color: var(--primary-text-color);
  }
  select {
    padding: 8px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, #ccc);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #000);
    font: inherit;
  }
  .hint {
    color: var(--secondary-text-color);
    font-size: 0.9rem;
  }
`;

export function emitConfigChanged<T>(host: HTMLElement, config: T): void {
  host.dispatchEvent(
    new CustomEvent("config-changed", {
      detail: { config },
      bubbles: true,
      composed: true,
    }),
  );
}

export function renderRoomPicker(
  hass: HassLike | undefined,
  rooms: Room[],
  selectedRoomId: string | undefined,
  onChange: (ev: Event) => void,
): TemplateResult {
  return html`
    <label for="room">${t(hass, "pick_room")}</label>
    <select id="room" @change=${onChange}>
      <option value="" ?selected=${!selectedRoomId}>—</option>
      ${rooms.map(
        (room) => html`
          <option value=${room.id} ?selected=${room.id === selectedRoomId}>${room.name}</option>
        `,
      )}
    </select>
    ${rooms.length === 0
      ? html`<div class="hint">${t(hass, "rooms_unavailable")}</div>`
      : nothing}
  `;
}
