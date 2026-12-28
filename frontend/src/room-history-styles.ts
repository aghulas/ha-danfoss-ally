import { css } from "lit";

/**
 * Partagé avec « Équilibrage », « Loi d'eau » et « Journal » : une règle d'ici vaut aussi chez eux.
 * Couleurs des séries : ordre fixe, vérifié pour le daltonisme et pour le contraste sur fond
 * clair et sur fond sombre (deux jeux de teintes, pas une inversion). Les textes gardent les
 * couleurs de texte du thème ; un trait de couleur à côté donne l'identité.
 */
export const roomHistoryStyles = css`
  :host {
    display: block;
    --s0: #257de0;
    --s1: #f47230;
    --s2: #00b894;
    --s3: #f2a600;
    --s4: #ee7fac;
    --s5: #008a17;
    --s6: #6a4ce2;
    --s7: #ec4647;
    --grid: #e7e7e7;
    --axis: #c2c2c2;
    --ink: var(--primary-text-color, #191919);
    --ink2: var(--secondary-text-color, #666);
    --surface: var(--card-background-color, #fff);
  }
  :host([dark]) {
    --s0: #338ced;
    --s1: #e76624;
    --s2: #00a888;
    --s3: #d28e05;
    --s4: #e24d8b;
    --s5: #0aac23;
    --s6: #9887ef;
    --s7: #eb6263;
    --grid: #303030;
    --axis: #474747;
    --ink: var(--primary-text-color, #efefef);
    --ink2: var(--secondary-text-color, #9c9c9c);
    --surface: var(--card-background-color, #191919);
  }
  section {
    background: var(--surface);
    color: var(--ink);
    border-radius: 12px;
    padding: 14px 16px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
  h2 {
    font-size: 1.1rem;
    font-weight: 500;
    margin: 0 0 10px;
  }
  h3 {
    font-size: max(12px, 0.85rem);
    font-weight: 600;
    margin: 18px 0 4px;
    color: var(--ink2);
  }
  .history-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 16px;
  }
  .history-head h2 {
    margin: 0;
  }
  /* La page ne saute pas quand on passe d'une pièce à la suivante. */
  .loading {
    min-height: 260px;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  select,
  button {
    font: inherit;
    font-size: 0.9rem;
    min-height: 36px;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--axis);
    border-radius: 8px;
    padding: 4px 10px;
  }
  select {
    max-width: 100%;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .filters button[aria-pressed="true"] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--surface);
  }
  :focus-visible {
    outline: 2px solid var(--primary-color, #03a9f4);
    outline-offset: 2px;
  }
  .group {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .dates {
    font-size: 0.9rem;
    padding: 0 4px;
  }
  .reading {
    margin: 14px 0 0;
    padding: 10px 12px;
    border-left: 4px solid var(--axis);
    border-radius: 0 8px 8px 0;
    background: var(--secondary-background-color, rgba(127, 127, 127, 0.08));
    font-size: 0.92rem;
    line-height: 1.45;
  }
  .reading b {
    display: block;
    font-weight: 600;
  }
  .reading p {
    margin: 4px 0 0;
  }
  .note,
  .absent {
    margin: 4px 0;
    font-size: max(12px, 0.8rem);
    line-height: 1.4;
    color: var(--ink2);
  }
  .absent {
    font-style: italic;
  }
  .busy {
    opacity: 0.5;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: max(12px, 0.8rem);
    color: var(--ink2);
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
  }
  .key {
    flex: none;
    width: 18px;
    height: 4px;
  }
  .charts {
    position: relative;
  }
  svg {
    display: block;
    width: 100%;
    overflow: visible;
    touch-action: pan-y;
  }
  svg text {
    fill: var(--ink2);
    font-size: 11px;
  }
  .grid {
    stroke: var(--grid);
  }
  .cursor {
    stroke: var(--ink2);
  }
  .line {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .setpoint {
    stroke: var(--ink2);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
    stroke-linecap: butt;
  }
  .sensor {
    stroke: var(--ink);
  }
  .off {
    fill: var(--grid);
  }
  .exercise {
    fill: var(--ink2);
    opacity: 0.55;
  }
  .hatch {
    stroke: var(--axis);
    stroke-width: 1.5;
  }
  .hatch-box {
    stroke: var(--axis);
    stroke-width: 1;
  }
  .swatch {
    flex: none;
    width: 14px;
    height: 10px;
  }
  .tip {
    position: absolute;
    top: 0;
    z-index: 3;
    box-sizing: border-box;
    width: 210px;
    padding: 6px 10px;
    border: 1px solid var(--axis);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
    font-size: max(12px, 0.78rem);
    pointer-events: none;
  }
  .tip.dock {
    position: fixed;
    top: auto;
    right: 8px;
    bottom: calc(8px + var(--safe-area-inset-bottom, 0px));
    left: 8px;
    width: auto;
    columns: 2;
    column-gap: 16px;
  }
  .tip.dock strong {
    display: block;
    column-span: all;
  }
  .tip.dock .note {
    margin: 0;
    break-after: avoid;
  }
  .tip div {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tip b {
    margin-left: auto;
    font-weight: 600;
    white-space: nowrap;
  }
  .tip .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  details {
    margin-top: 16px;
    font-size: max(12px, 0.85rem);
  }
  summary {
    cursor: pointer;
    color: var(--ink2);
  }
  .table {
    overflow-x: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 5px 8px;
    border-bottom: 1px solid var(--grid);
    text-align: right;
    white-space: nowrap;
  }
  th:first-child,
  td:first-child {
    text-align: left;
    white-space: normal;
  }
  thead th {
    color: var(--ink2);
    font-weight: 600;
  }
  tbody th {
    font-weight: 400;
  }
  /* Doigt : 44 px au moins, comme sur les autres pages. */
  @media (max-width: 600px), (pointer: coarse) {
    select,
    button {
      box-sizing: border-box;
      min-width: 44px;
      min-height: 44px;
    }
    summary {
      box-sizing: border-box;
      min-height: 44px;
      padding: 14px 0;
    }
  }
`;
