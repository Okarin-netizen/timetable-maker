import type { SchoolData } from '../model/types';
export type Update = (fn: (d: SchoolData) => SchoolData) => void;
export interface TabProps {
  data: SchoolData;
  update: Update;
}
export const totalSlots = (d: SchoolData) => d.settings.periodsPerDay.reduce((a, b) => a + b, 0);

export function teacherLoads(d: SchoolData) {
  const m = new Map<string, number>();
  for (const l of d.lessons) for (const t of l.teacherIds) m.set(t, (m.get(t) ?? 0) + l.perWeek);
  for (const x of d.meetings) for (const t of x.teacherIds) m.set(t, (m.get(t) ?? 0) + x.perWeek);
  return m;
}
export function classHours(d: SchoolData) {
  const m = new Map<string, number>();
  for (const l of d.lessons) for (const c of l.classIds) m.set(c, (m.get(c) ?? 0) + l.perWeek);
  return m;
}
