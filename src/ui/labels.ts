import type { ClassGroup, SchoolData } from '../model/types';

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

export const slotLabel = (days: string[], day: number, period: number) => `${days[day] ?? '?'}${period + 1}`;
