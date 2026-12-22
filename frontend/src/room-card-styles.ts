import { css } from "lit";

export const roomCardStyles = css`
  .climate {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 12px 0 4px;
  }
  .metric {
    display: flex;
    flex-direction: column;
  }
  .big {
    font-size: 2rem;
    font-weight: 300;
    line-height: 1.1;
    color: var(--primary-text-color);
  }
  .big.heating {
    color: var(--danfoss-comfort-color, var(--primary-color, #ff8a33));
  }
  .metric-label {
    font-size: 0.85rem;
    color: var(--secondary-text-color);
  }
  .setpoint {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .target {
    font-size: 1.4rem;
    font-variant-numeric: tabular-nums;
    min-width: 3.5rem;
    text-align: center;
    color: var(--primary-text-color);
  }
  .step {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 1px solid var(--divider-color, #e0e0e0);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .step svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }
  .step:hover:not(:disabled) {
    background: var(--secondary-background-color, #f0f0f0);
  }
  .step:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .step.small {
    width: 28px;
    height: 28px;
  }
  .step.small svg {
    width: 16px;
    height: 16px;
  }
  .climate-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 0;
    border-top: 1px solid var(--divider-color, #eee);
  }
  .climate-row:first-child {
    border-top: none;
  }
  .row-top,
  .row-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .row-now {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }
  .row-temp {
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }
  .row-temp.heating {
    color: var(--danfoss-comfort-color, var(--primary-color, #ff8a33));
  }
  .row-action {
    font-size: 0.8rem;
    color: var(--secondary-text-color);
  }
  .row-note {
    font-size: 0.8rem;
    color: var(--secondary-text-color);
  }
  .room-sensor {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
    color: var(--primary-text-color);
  }
  .room-sensor svg {
    width: 18px;
    height: 18px;
    fill: var(--secondary-text-color);
    align-self: center;
  }
  .room-sensor-value {
    font-size: 1.4rem;
    font-weight: 300;
    font-variant-numeric: tabular-nums;
  }
  .room-sensor-label {
    font-size: 0.85rem;
    color: var(--secondary-text-color);
  }
  .row-target {
    font-variant-numeric: tabular-nums;
    min-width: 3rem;
    text-align: center;
    color: var(--primary-text-color);
  }
`;
