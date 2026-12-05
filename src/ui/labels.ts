import type { ClassGroup, SchoolData, Settings, SlotPos } from '../model/types';
import { PART_LABEL } from '../model/rules';

/** 複数クラスを短く書く（例: 1-1・2、1年）。 */
export function classesLabel(classIds: string[], data: SchoolData): string {
  const cs = classIds.map((id) => data.classes.find((c) => c.id === id)).filter((c): c is ClassGroup => !!c);
  if (cs.length === 0) return '';
  if (cs.length === 1) return cs[0].name;
  const grade = cs[0].grade;
  const sameGrade = cs.every((c) => c.grade === grade);
  if (sameGrade) {
    const all = data.classes.filter((c) => c.grade === grade && c.kind === 'regular');
    if (cs.length === all.length && all.every((c) => classIds.includes(c.id))) return `${grade}年`;
    const nums = cs.map((c) => c.name.match(/^(\d+)-(\d+)$/));
    if (nums.every((m) => m && Number(m[1]) === grade)) return `${grade}-${nums.map((m) => m![2]).join('・')}`;
  }
  return cs.map((c) => c.name).join('・');
}

/** コマの名前（例: 月1）。 */
export const slotLabel = (days: string[], day: number, period: number) => `${days[day] ?? '?'}${period + 1}`;

/** いくつかのコマを並べた名前（例: 月1・火3）。 */
export const slotsLabel = (settings: Settings, ps: SlotPos[]) => ps.map((p) => slotLabel(settings.days, p.day, p.period)).join('・');

/** 授業・会議の名前（例：国語（1-1）、会議「運営委員会」）。 */
export function activityLabel(data: SchoolData, id: string): string {
  const l = data.lessons.find((x) => x.id === id);
  if (l) return `${data.subjects.find((s) => s.id === l.subjectId)?.name ?? '?'}（${classesLabel(l.classIds, data)}${l.part ? `・${PART_LABEL[l.part].long}` : ''}）`;
  const m = data.meetings.find((x) => x.id === id);
  return m ? `会議「${m.name}」` : '?';
}
