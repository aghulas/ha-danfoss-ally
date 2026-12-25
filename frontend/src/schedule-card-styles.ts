import { css } from "lit";

export const scheduleCardStyles = css`
  .setpoints {
    margin: 12px 0;
  }
  .embedded-editor {
    margin: 8px 0;
    padding-top: 8px;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .embedded-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .track.editable {
    height: 22px;
    overflow: visible;
  }
  .bar.edit {
    display: flex;
    touch-action: none;
  }
  .grip {
    display: block;
  }
  .grip.body {
    flex: 1 1 auto;
    cursor: grab;
  }
  .grip.start,
  .grip.end {
    flex: 0 0 8px;
    cursor: ew-resize;
    background: rgba(0, 0, 0, 0.25);
  }
  .grip.start {
    border-radius: 3px 0 0 3px;
  }
  .grip.end {
    border-radius: 0 3px 3px 0;
  }
  .eday {
    padding: 6px 0;
    border-bottom: 1px solid var(--divider-color, #eee);
  }
  .eday.invalid {
    background: var(--danfoss-invalid-bg, rgba(198, 40, 40, 0.06));
    border-radius: 6px;
  }
  .eday-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .counter {
    flex: 0 0 auto;
    font-size: max(12px, 0.75rem);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
    min-width: 2.4rem;
    text-align: right;
  }
  .counter.invalid {
    color: color-mix(in srgb, var(--error-color, #db4437) 60%, var(--primary-text-color));
    font-weight: 600;
  }
  .ranges {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .range {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .field {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .field-label {
    font-size: max(12px, 0.7rem);
    color: var(--secondary-text-color);
  }
  input[type="time"] {
    font: inherit;
    font-size: max(12px, 0.85rem);
    padding: 4px 6px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, #ccc);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #000);
    color-scheme: light dark;
  }
  .dash {
    color: var(--secondary-text-color);
  }
  .range-tools {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 2px;
  }
  .errors {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .err {
    font-size: max(12px, 0.75rem);
    color: color-mix(in srgb, var(--error-color, #db4437) 60%, var(--primary-text-color));
  }
  .note {
    font-size: max(12px, 0.72rem);
    color: var(--secondary-text-color);
    margin: 6px 0 0 calc(2.6rem + 8px);
  }
  .copy-panel {
    margin: 8px 0 2px calc(2.6rem + 8px);
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--secondary-background-color, #f3f3f3);
  }
  .copy-head {
    font-size: max(12px, 0.8rem);
    font-weight: 500;
    margin-bottom: 6px;
  }
  .copy-days {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .copy-opt {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: max(12px, 0.8rem);
    color: var(--primary-text-color);
  }
  .copy-opt.all {
    font-weight: 500;
    flex: 0 0 100%;
  }
  .copy-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
  }
  @media (max-width: 480px) {
    .range {
      gap: 6px;
    }
    .ranges,
    .errors,
    .note,
    .copy-panel {
      margin-left: 0;
    }
  }
`;
