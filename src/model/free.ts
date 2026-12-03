// あるコマに授業・会議がない先生（出張の補欠や、授業の交換を頼む先生を探すときに使う）。
import type { SchoolData, SlotPos, Teacher } from './types';
import { slotKey } from './types';

export interface FreeTeacher {
  teacher: Teacher;
  /** その日に入っている授業・会議の数（少ない先生から並べる）。 */
  dayCount: number;
}

/** そのコマに授業・会議がなく、勤務時間内の先生と、勤務時間外の先生。 */
export function freeTeachersAt(data: SchoolData, placements: Record<string, SlotPos[]>, pos: SlotPos): { free: FreeTeacher[]; off: Teacher[] } {
  const busy = new Set<string>();
  const dayCount = new Map<string, number>();
  const add = (ids: string[], ps: SlotPos[] | undefined) => {
    for (const p of ps ?? []) {
      if (p.day !== pos.day) continue;
      for (const t of ids) {
        dayCount.set(t, (dayCount.get(t) ?? 0) + 1);
        if (p.period === pos.period) busy.add(t);
      }
    }
  };
  for (const l of data.lessons) add(l.teacherIds, placements[l.id]);
  for (const m of data.meetings) add(m.teacherIds, placements[m.id]);
  const k = slotKey(pos);
  const free: FreeTeacher[] = [];
  const off: Teacher[] = [];
  data.teachers.forEach((t) => {
    if (busy.has(t.id)) return;
    if (t.unavailable.includes(k)) off.push(t);
    else free.push({ teacher: t, dayCount: dayCount.get(t.id) ?? 0 });
  });
  // 並びは、その日の授業が少ない先生から。同じ数なら全体表の並び（学年団の順）
  const order = new Map(data.teachers.map((t, i) => [t.id, i]));
  free.sort((a, b) => a.dayCount - b.dayCount || order.get(a.teacher.id)! - order.get(b.teacher.id)!);
  return { free, off };
}
