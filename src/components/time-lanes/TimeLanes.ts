import { TimeLanes } from './TimeLanes.component.js';

TimeLanes.define('d-time-lanes');

declare global {
  interface HTMLElementTagNameMap {
    'd-time-lanes': TimeLanes;
  }
}

export { TimeLanes };
export type { LaneBandChangeDetail, LaneItemFocusDetail, TimeLanesEventMap } from './TimeLanes.component.js';
