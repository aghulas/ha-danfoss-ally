import { css } from "lit";

/*
 * Lisibilité (§8.2) : la couleur d'état va au bord et au fond teinté, jamais au texte, qui garde
 * la couleur de texte du thème (4,5:1 au moins en clair comme en sombre) ; l'état est toujours
 * écrit en mots. Tailles en rem avec un plancher : la base de Home Assistant est de 14 px.
 */

export const panelStyles = css`
  :host {
    display: block;
    background: var(--primary-background-color, #f2f3f5);
    min-height: 100%;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    min-height: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px));
    padding: var(--safe-area-inset-top, 0px) 12px 0 4px;
    background: var(--app-header-background-color, var(--primary-color, #03a9f4));
    color: var(--app-header-text-color, var(--text-primary-color, #fff));
    border-bottom: var(--app-header-border-bottom, none);
  }
  .toolbar h1 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: inherit;
    font-size: 1.25rem;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .menu {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .menu:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }
  .toolbar + .page .bar {
    margin-bottom: 16px;
  }
  .page {
    max-width: 1100px;
    margin: 0 auto;
    padding: 16px;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  h1 {
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--primary-text-color);
    margin: 8px 0 16px;
  }
  .refresh {
    cursor: pointer;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 16px;
    padding: 6px 14px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
    font-size: max(12px, 0.85rem);
  }
  .tabs {
    display: flex;
    gap: 4px;
    margin: 0 0 16px;
    overflow-x: auto;
    border-bottom: 1px solid var(--divider-color, #e0e0e0);
  }
  .tab {
    flex: none;
    padding: 12px 16px;
    border-bottom: 2px solid transparent;
    color: var(--secondary-text-color);
    text-decoration: none;
    white-space: nowrap;
  }
  @media (max-width: 480px) {
    .tabs {
      gap: 2px;
    }
    .tab {
      padding: 12px 5px;
      font-size: 0.9rem;
    }
  }
  .tab[aria-current="page"] {
    border-bottom-color: var(--primary-color, #03a9f4);
    color: var(--primary-text-color);
    font-weight: 500;
  }
  .tab:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: -2px;
  }
  .bar-actions {
    display: inline-flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .toggle.on {
    background: var(--primary-text-color);
    border-color: var(--primary-text-color);
    color: var(--card-background-color, #fff);
  }
  .room-sub.wrap {
    white-space: normal;
    margin: -4px 0 10px;
  }
  .refresh:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .read-at {
    margin: 0 0 12px;
    color: var(--secondary-text-color);
    font-size: max(12px, 0.8rem);
  }
  .read-at span {
    display: block;
  }
  .read-at.failed {
    padding: 8px 12px;
    border-left: 4px solid var(--warning-color, #ffa600);
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
  }
  .unavailable {
    color: var(--secondary-text-color);
    padding: 24px 0;
  }
  .totals {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 10px;
    margin-bottom: 20px;
  }
  .stat {
    border-left: 4px solid transparent;
    background: var(--card-background-color, #fff);
    border-radius: 12px;
    padding: 12px 14px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stat-value {
    font-size: 1.6rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }
  .stat-label {
    font-size: max(12px, 0.78rem);
    color: var(--secondary-text-color);
  }
  .stat.warn {
    border-left-color: var(--warning-color, #ffa600);
  }
  .stat.bad {
    border-left-color: var(--error-color, #c62828);
  }
  .stat.hot {
    border-left-color: var(--danfoss-comfort-color, #ff8a33);
  }
  .home {
    background: var(--card-background-color, #fff);
    border-radius: 12px;
    padding: 14px 16px;
    margin-bottom: 16px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
  .home-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 1.1rem;
    font-weight: 500;
    color: var(--primary-text-color);
    margin: 0 0 10px;
  }
  .tags {
    display: inline-flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .home-head .tags {
    margin-bottom: 10px;
  }
  .tag {
    border: 1px solid transparent;
    font-size: max(12px, 0.72rem);
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--secondary-background-color, #eee);
    color: var(--primary-text-color);
  }
  .tag.holiday {
    border-color: var(--info-color, #039be5);
    background: color-mix(in srgb, var(--info-color, #039be5) 22%, var(--card-background-color, #fff));
  }
  .tag.warn {
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
  }
  .rooms {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 8px;
  }
  .room {
    border: 1px solid var(--divider-color, #e8e8e8);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .room.attn {
    border-color: var(--warning-color, #ffa600);
  }
  a.room.link {
    display: block;
    text-decoration: none;
    color: inherit;
    cursor: pointer;
    transition: box-shadow 0.12s ease;
  }
  a.room.link:hover {
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
  }
  a.relay.chip {
    text-decoration: none;
    border: 1px solid var(--divider-color, #e8e8e8);
    border-radius: 14px;
    padding: 3px 10px;
    cursor: pointer;
  }
  a.relay.chip:hover {
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
  }
  .relay-dot.on-ok {
    background: var(--success-color, #2e7d32);
  }
  .ent-list {
    display: flex;
    flex-direction: column;
  }
  .ent-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 9px 4px;
    border: 0;
    border-top: 1px solid var(--divider-color, #eee);
    background: none;
    color: var(--primary-text-color);
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    cursor: pointer;
  }
  .ent-row:first-child {
    border-top: 0;
  }
  .ent-row:hover {
    background: var(--secondary-background-color, #f5f5f5);
  }
  .ent-state {
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
    text-align: right;
  }
  .ent-off .ent-state {
    color: var(--primary-text-color);
    font-style: italic;
  }
  a.room.link:focus-visible,
  a.relay.chip:focus-visible,
  .troubles a:focus-visible,
  .troubles summary:focus-visible,
  .ent-row:focus-visible,
  .crumb-link:focus-visible,
  .room-picker select:focus-visible,
  .room-step:focus-visible,
  .entities > summary:focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .crumbs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin: 0 0 12px;
    font-size: 0.9rem;
    color: var(--secondary-text-color);
  }
  .crumb-link {
    color: var(--primary-text-color);
    text-decoration: underline;
  }
  .crumb[aria-current="page"] {
    color: var(--primary-text-color);
    font-weight: 500;
  }
  .room-page h2 {
    margin-bottom: 4px;
  }
  .room-sub.note {
    margin: 10px 0 0;
  }
  .room-now {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 12px;
  }
  .room-now .room-climate {
    margin: 0;
    font-size: 1.5rem;
  }
  .room-now .room-sub {
    font-size: 0.9rem;
  }
  .room-card-slot,
  danfoss-ally-room-history {
    display: block;
    margin-bottom: 16px;
  }
  .room-picker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }
  .room-picker select,
  .room-step {
    box-sizing: border-box;
    min-height: 36px;
    border: 1px solid var(--divider-color, #e0e0e0);
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font: inherit;
  }
  .room-picker select {
    flex: 0 1 auto;
    min-width: 0;
    padding: 4px 8px;
    font-weight: 500;
  }
  .room-step {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    min-width: 36px;
    text-decoration: none;
  }
  .entities > summary {
    padding: 8px 0;
    color: var(--primary-text-color);
    font-size: 1.1rem;
    font-weight: 500;
    cursor: pointer;
  }
  .entities > .room-sub {
    margin: 0 0 10px;
  }
  @media (prefers-reduced-motion: reduce) {
    a.room.link {
      transition: none;
    }
  }
  .room-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .room-name {
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .room.single {
    border-style: dashed;
  }
  .room-sub {
    font-size: max(12px, 0.72rem);
    color: var(--secondary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .room-sub.kind {
    white-space: normal;
    font-style: italic;
  }
  .room-climate {
    font-size: max(12px, 0.8rem);
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    margin-top: 2px;
  }
  .heads-count {
    font-size: max(12px, 0.75rem);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }
  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 6px;
  }
  .flag {
    border: 1px solid transparent;
    font-size: max(12px, 0.68rem);
    padding: 1px 7px;
    border-radius: 9px;
    background: var(--secondary-background-color, #eee);
    color: var(--primary-text-color);
  }
  .flag.ok {
    border-color: var(--success-color, #43a047);
    background: color-mix(in srgb, var(--success-color, #43a047) 22%, var(--card-background-color, #fff));
  }
  .flag.warn {
    border-color: var(--warning-color, #ffa600);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-background-color, #fff));
  }
  .flag.bad {
    border-color: var(--error-color, #db4437);
    background: color-mix(in srgb, var(--error-color, #db4437) 22%, var(--card-background-color, #fff));
  }
  .flag.hot {
    border-color: var(--danfoss-comfort-color, #ff8a33);
    background: color-mix(in srgb, var(--danfoss-comfort-color, #ff8a33) 22%, var(--card-background-color, #fff));
  }
  .troubles {
    margin-bottom: 16px;
    padding: 12px 16px;
    border-radius: var(--ha-card-border-radius, 12px);
    border-left: 4px solid var(--error-color, #c62828);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
  }
  .troubles h2 {
    margin: 0 0 4px;
    font-size: 1rem;
    font-weight: 600;
  }
  .troubles ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .troubles li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 10px;
    font-size: 0.9rem;
  }
  .troubles a {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    font-weight: 500;
    color: inherit;
    text-decoration: underline;
  }
  .troubles summary {
    padding: 8px 0;
    font-size: 0.9rem;
    cursor: pointer;
  }
  .relays {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .relay {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: max(12px, 0.82rem);
    color: var(--primary-text-color);
  }
  .relay-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .relay-dot.on {
    background: var(--danfoss-comfort-color, #ff8a33);
  }
  .relay-dot.off {
    background: var(--disabled-text-color, #9e9e9e);
  }
  .relay-dot.offline {
    background: transparent;
    border: 2px solid var(--warning-color, #ffa600);
    box-sizing: border-box;
  }
  .relay-offline .relay-state {
    font-weight: 600;
  }
  .relay-warning,
  .relay-note {
    margin: 8px 0;
    padding: 8px 12px;
    border-radius: 8px;
    border-left: 4px solid var(--warning-color, #ffa600);
    background: var(--secondary-background-color, rgba(255, 166, 0, 0.08));
  }
  .relay-note {
    border-left-color: var(--error-color, #db4437);
  }
  .relay-room-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .relay-room {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 6px 0;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }
  .relay-room-name {
    flex: 1 1 160px;
    min-width: 0;
  }
  .relay-room-action {
    font: inherit;
    padding: 4px 12px;
    border-radius: 16px;
    border: 1px solid var(--primary-text-color);
    color: var(--primary-text-color);
    background: transparent;
    cursor: pointer;
  }
  .relay-room-action:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .sensor-room-pick {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 8px;
  }
  .sensor-room-pick select {
    font: inherit;
    padding: 4px 8px;
    max-width: 100%;
  }
  .relay-rooms {
    color: var(--secondary-text-color);
    font-size: max(12px, 0.78rem);
  }
  .foot {
    color: var(--secondary-text-color);
    font-size: max(12px, 0.75rem);
    text-align: right;
    margin-top: 12px;
  }
  /* Au doigt : 44 px de haut pour tout ce qui se touche. */
  @media (max-width: 600px), (pointer: coarse) {
    .refresh,
    .tab,
    .ent-row,
    .relay-room-action,
    .sensor-room-pick select,
    .room-picker select,
    .room-step,
    a.relay.chip {
      box-sizing: border-box;
      min-height: 44px;
    }
    .room-step {
      min-width: 44px;
    }
    .entities > summary {
      padding: 12px 0;
    }
    .refresh,
    a.relay.chip {
      border-radius: 22px;
    }
    .troubles a,
    .crumb-link {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .troubles summary {
      padding: 12px 0;
    }
  }
`;
