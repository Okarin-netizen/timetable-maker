// 点検の結果（必ず守る条件の違反、できれば守る条件の違反）を、画面に出す文にする。
// 「自動作成」と「時間割」の両方の画面で使う。
import type { SchoolData } from '../model/types';
import type { ConflictInfo } from '../solver/conflicts';
import type { SoftKind, SoftViolation } from '../solver/soft';
import { activityLabel } from './labels';

/** 必ず守る条件の違反を、1行の文にする。 */
export function describeConflict(c: ConflictInfo, data: SchoolData): string {
  const what = (id: string) => activityLabel(data, id);
  const when = c.slot.period >= 0 ? `${data.settings.days[c.slot.day]}${c.slot.period + 1}` : `${data.settings.days[c.slot.day]}曜`;
  const teacher = data.teachers.find((x) => x.id === c.resourceId);
  const cls = data.classes.find((x) => x.id === c.resourceId);
  switch (c.kind) {
    case 'room': {
      const r = data.rooms.find((x) => x.id === c.resourceId);
      return `${r?.name ?? '特別教室'}：${when}に${c.activityIds.length}つの授業が入り、使える数（${r?.capacity ?? '?'}）を超えています（${c.activityIds.map(what).join('、')}）。`;
    }
    case 'sameDay':
      // クラスのない会議などは、その会議自身が同じ日に2回入っている
      if (!cls) return `${what(c.resourceId)}：${when}に2回入っています。`;
      return `${cls.name}：${when}に同じ教科が2回入っています（${c.activityIds.map(what).join('、')}）。`;
    case 'teacher':
      if (c.activityIds.length === 1) return `${teacher?.name}：${when}は勤務時間外ですが、${what(c.activityIds[0])}が入っています。`;
      return `${teacher?.name}：${when}に${c.activityIds.map(what).join('と')}が重なっています。`;
    case 'class':
      return `${cls?.name}：${when}に${c.activityIds.map(what).join('と')}が重なっています。`;
  }
}

/** できれば守る条件の違反を、1行の文にする。 */
export function describeSoft(v: SoftViolation, data: SchoolData): string {
  const day = `${data.settings.days[v.day]}曜`;
  const teacher = data.teachers.find((x) => x.id === v.resourceId);
  const lesson = data.lessons.find((x) => x.id === v.resourceId);
  const lessonName = lesson ? activityLabel(data, lesson.id) : '';
  switch (v.kind) {
    case 'maxPerDay':
      return `${teacher?.name}：${day}の授業が上限（${data.soft.maxPerDay.limit}コマ）より${v.amount}コマ多い`;
    case 'maxConsecutive':
      return `${teacher?.name}：${day}に、上限（${data.soft.maxConsecutive.limit}コマ）を${v.amount}コマ超えて続けて授業`;
    case 'spread':
      return `${lessonName}：${day}と${data.settings.days[v.day + 1]}曜の続いた日に入っている`;
    case 'prefer': {
      const pref = data.subjects.find((s) => s.id === lesson?.subjectId)?.prefer;
      return `${lessonName}：${day}に${pref === 'am' ? '午後' : '午前'}の授業が${v.amount}コマ（希望は${pref === 'am' ? '午前' : '午後'}）`;
    }
    case 'teacherOff':
      return `${teacher?.name}：${day}の「できれば空けたいコマ」に授業が${v.amount}コマ`;
    case 'avoidPeriod':
      return `${lessonName}：${day}に「入れない時限」の授業が${v.amount}コマ`;
  }
}

/** できれば守る条件の名前。並びは条件の画面と同じ。 */
export const SOFT_LABEL: Record<SoftKind, string> = {
  maxPerDay: '教員の1日の授業数',
  maxConsecutive: '教員の連続授業',
  spread: '週の中で散らす',
  prefer: '教科の午前・午後',
  teacherOff: '教員のできれば空けたいコマ',
  avoidPeriod: '教科を入れない時限',
};

export const SOFT_KINDS = Object.keys(SOFT_LABEL) as SoftKind[];
