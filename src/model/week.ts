// 週の形（曜日と時限）を変えたときに、曜日を番号で持っているデータをそろえる。
import type { SchoolData, SlotPos, Timetable } from './types';
import { parseSlotKey, slotKey } from './types';

/**
 * 曜日を1つ消す。
 * 勤務時間外・できれば空けたいコマ・固定コマ・時間割の配置は曜日を番号で持っているので、
 * 消した曜日のものは外し、後ろの曜日のものは1つ前へずらす（そうしないと、火曜の勤務時間外が水曜に移るなど、ずれてしまう）。
 */
export function removeDay(data: SchoolData, day: number): SchoolData {
  const shiftPos = (ps: SlotPos[]) => ps.filter((p) => p.day !== day).map((p) => (p.day > day ? { ...p, day: p.day - 1 } : p));
  const shiftKeys = (keys: string[]) => shiftPos(keys.map(parseSlotKey)).map(slotKey);
  const shiftMap = (m: Record<string, SlotPos[]>) => Object.fromEntries(Object.entries(m).map(([id, ps]) => [id, shiftPos(ps)]));
  const shiftTimetable = (tt: Timetable): Timetable => ({ ...tt, placements: shiftMap(tt.placements), locked: tt.locked && shiftMap(tt.locked) });
  return {
    ...data,
    settings: { ...data.settings, days: data.settings.days.filter((_, i) => i !== day), periodsPerDay: data.settings.periodsPerDay.filter((_, i) => i !== day) },
    teachers: data.teachers.map((t) => ({ ...t, unavailable: shiftKeys(t.unavailable), preferOff: t.preferOff && shiftKeys(t.preferOff) })),
    lessons: data.lessons.map((l) => ({ ...l, fixed: shiftPos(l.fixed) })),
    meetings: data.meetings.map((m) => ({ ...m, fixed: shiftPos(m.fixed) })),
    timetable: data.timetable && shiftTimetable(data.timetable),
    drafts: data.drafts?.map((d) => ({ ...d, timetable: shiftTimetable(d.timetable) })),
  };
}
