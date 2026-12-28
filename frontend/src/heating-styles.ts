import { css } from "lit";

/**
 * Onglets « Équilibrage » et « Loi d'eau », par-dessus `roomHistoryStyles`. Couleurs d'état
 * toujours doublées d'une forme et d'un mot ; les trois états des vannes sont une seule teinte,
 * du plus fermé au plus ouvert, avec leurs parts écrites à côté.
 */
export const heatingStyles = css`
  :host {
    --net: #dc3c3d;
    --sometimes: #fbb315;
    --ample: #257de0;
    --neutral: #7d7d7d;
    --q1: #b6d5f8;
    --q2: #519ced;
    --q3: #0f4a96;
  }
  :host([dark]) {
    --ample: #338ced;
    --neutral: #8f8f8f;
    --q1: #1757ac;
    --q2: #519ced;
    --q3: #b6d5f8;
  }
  .lead {
    margin: 0 0 12px;
    font-size: 0.9rem;
    line-height: 1.45;
    color: var(--ink2);
  }
  a {
    color: var(--ink);
  }
  .settings {
    margin-top: 10px;
    padding: 0 12px;
    border: 1px solid var(--grid);
    border-radius: 8px;
  }
  .settings summary {
    padding: 10px 0;
    color: var(--ink);
  }
  .settings input[type="time"] {
    min-height: 44px;
    box-sizing: border-box;
    padding: 8px 12px;
    border: 1px solid var(--axis);
    border-radius: 8px;
    background: transparent;
    color: var(--ink);
    font: inherit;
  }
  :host([dark]) .settings input[type="time"] {
    color-scheme: dark;
  }
  .settings[open] {
    padding-bottom: 12px;
  }
  fieldset {
    margin: 0 0 12px;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  legend {
    padding: 0 0 4px;
    font-weight: 600;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 0 12px;
  }
  .choices label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    cursor: pointer;
  }
  .choices .mark {
    color: var(--ink2);
    font-size: max(12px, 0.75rem);
  }
  .hours,
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .primary {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--surface);
  }
  .problem {
    margin: 0 0 8px;
    font-weight: 600;
  }
  .reading.alert {
    border-left-color: var(--sometimes);
  }
  .reading.net {
    border-left-color: var(--net);
  }
  .reading.ample {
    border-left-color: var(--ample);
  }
  .reading ul,
  .why ul {
    margin: 4px 0 0;
    padding-left: 18px;
  }
  .reading .actions {
    margin-top: 8px;
  }
  .reading ol {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .shape {
    flex: none;
    width: 14px;
    height: 14px;
  }
  .mark-net {
    fill: var(--net);
  }
  .mark-sometimes {
    fill: var(--sometimes);
  }
  .mark-late {
    fill: var(--surface);
    stroke: var(--sometimes);
    stroke-width: 2;
  }
  .mark-ample {
    fill: var(--ample);
  }
  .mark-normal {
    fill: var(--neutral);
  }
  .mark-check,
  .mark-off,
  .mark-unknown {
    fill: var(--surface);
    stroke: var(--neutral);
    stroke-width: 2;
  }
  .reading.fine {
    border-left-color: var(--ample);
  }
  .cases {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .cases button {
    text-align: left;
  }
  .cases button[aria-pressed="true"] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--surface);
  }
  .cases .more-cases {
    border-style: dashed;
  }
  .compare {
    margin-top: 12px;
  }
  .compare label {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    max-width: 100%;
  }
  .case {
    margin-top: 14px;
    padding: 0 12px 12px;
    border: 1px solid var(--grid);
    border-radius: 8px;
    font-size: 0.92rem;
    line-height: 1.45;
  }
  .case h3 {
    margin-top: 12px;
    font-size: 1rem;
    color: var(--ink);
  }
  .case ol {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .case .actions {
    margin-top: 10px;
  }
  .rows {
    margin: 4px 0 12px;
    padding: 0;
    list-style: none;
  }
  .rows li {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 4fr) minmax(0, 4fr);
    gap: 4px 12px;
    align-items: center;
    padding: 8px 0;
    border-top: 1px solid var(--grid);
  }
  .bars i {
    display: block;
    height: 8px;
    margin: 2px 0;
    border-radius: 0 3px 3px 0;
  }
  .heads td:first-child,
  .days td:first-child {
    text-align: left;
  }
  .heads .head > * {
    border-bottom: 0;
  }
  .heads .room > th {
    padding-top: 18px;
    border-bottom: 2px solid var(--axis);
    font-size: 1rem;
    font-weight: 600;
  }
  .heads .room .sub {
    font-size: max(12px, 0.875rem);
  }
  .heads .more td {
    padding-top: 0;
    text-align: left;
    white-space: normal;
    line-height: 1.45;
  }
  .heads .what,
  .days th.split {
    text-align: left;
    white-space: normal;
  }
  .table table {
    font-size: 0.875rem;
  }
  .heads td .sub {
    white-space: normal;
  }
  .heads tbody th {
    font-weight: 500;
  }
  .heads .more p {
    margin: 0 0 4px;
  }
  .sub {
    display: block;
    color: var(--ink2);
    font-size: max(12px, 0.75rem);
  }
  .why {
    margin: 0;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 16px;
    min-width: 140px;
  }
  .bar i {
    border-radius: 3px;
  }
  .b1 {
    background: var(--q1);
    fill: var(--q1);
  }
  .b2 {
    background: var(--q2);
    fill: var(--q2);
  }
  .b3 {
    background: var(--q3);
    fill: var(--q3);
  }
  .days tbody th {
    white-space: nowrap;
  }
  .days td.split {
    width: 50%;
    text-align: left;
  }
  .suspect {
    font-weight: 600;
  }
  button.link {
    margin-top: 6px;
    font-size: max(12px, 0.85rem);
  }
  @media (max-width: 640px) {
    .rows li {
      grid-template-columns: minmax(0, 1fr);
    }
    .heads thead,
    .days thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .heads table,
    .heads tbody,
    .days table,
    .days tbody {
      display: block;
    }
    .heads .more,
    .days tr {
      border-bottom: 1px solid var(--grid);
    }
    .heads .more {
      padding-bottom: 8px;
    }
    .days tr {
      padding: 8px 0;
    }
    .heads .head {
      padding-top: 8px;
    }
    .heads .room {
      padding: 14px 0 4px;
      border-bottom: 2px solid var(--axis);
    }
    .heads tr,
    .days tr {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2px 12px;
    }
    .heads tr > *,
    .days tr > * {
      padding: 0;
      border: 0;
      text-align: left;
      white-space: normal;
    }
    .heads tbody th,
    .heads td.what,
    .heads .more td,
    .days tbody th,
    .days td.split {
      grid-column: 1 / -1;
      width: auto;
    }
    .heads td[data-label]::before,
    .days td[data-label]::before {
      content: attr(data-label) " ";
      color: var(--ink2);
    }
    .heads .more {
      margin-top: 4px;
    }
    .heads .room > th {
      padding: 0;
      border: 0;
    }
  }
  /* Doigt : 44 px au moins, comme sur les autres pages (voir aussi roomHistoryStyles). */
  @media (max-width: 600px), (pointer: coarse) {
    .choices label {
      min-height: 44px;
    }
    .settings summary {
      padding: 14px 0;
    }
    .reading a,
    .heads a {
      display: inline-flex;
      align-items: center;
      min-width: 44px;
      min-height: 44px;
    }
  }
`;
