import type { Settings, SlotPos } from '../model/types';

/** 曜日×時限を通し番号に直すための表。 */
export interface SlotGrid {
  count: number;
  pos: SlotPos[];
  dayOf: number[];
  index: (p: SlotPos) => number; // 範囲外なら -1
  days: number;
}

export function buildSlotGrid(settings: Settings): SlotGrid {
  const pos: SlotPos[] = [];
  const dayOf: number[] = [];
  const start: number[] = [];
  settings.periodsPerDay.forEach((n, d) => {
    start.push(pos.length);
    for (let p = 0; p < n; p++) {
      pos.push({ day: d, period: p });
      dayOf.push(d);
    }
  });
  return {
    count: pos.length,
    pos,
    dayOf,
    days: settings.days.length,
    index: (p) => (p.day >= 0 && p.day < settings.days.length && p.period >= 0 && p.period < settings.periodsPerDay[p.day] ? start[p.day] + p.period : -1),
  };
}
