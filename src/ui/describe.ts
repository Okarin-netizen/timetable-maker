// 点検の結果（必ず守る条件の違反、できれば守る条件の違反）を、画面に出す文にする。
// 「自動作成」と「時間割」の両方の画面で使う。
import type { SchoolData, SlotPos, Timetable } from '../model/types';
import type { ConflictInfo } from '../solver/conflicts';
import { findConflicts } from '../solver/conflicts';
import { moveBlock } from '../model/edit';
import type { SoftKind, SoftViolation } from '../solver/soft';
import { activityLabel, slotLabel } from './labels';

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
    case 'lunch':
      return `${what(c.resourceId)}：${when}からの2時間続きが、昼休みをまたいでいます。`;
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
      return `${teacher?.name}：${day}に続けて行う授業が、上限（${data.soft.maxConsecutive.limit}コマ）より${v.amount}コマ多い`;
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
    case 'avoidDay':
      return `${lessonName}：「入れない曜日」の${day}に授業が${v.amount}コマ`;
    case 'pack':
      if (v.single) return `${teacher?.name}：${day}は授業が1コマだけ`;
      return `${teacher?.name}：${day}は授業の間に空きコマが${v.amount}つ`;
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
  avoidDay: '教科を入れない曜日',
  pack: '授業を詰める先生',
};

export const SOFT_KINDS = Object.keys(SOFT_LABEL) as SoftKind[];

/**
 * 選んだ授業・会議を to へ動かすと、なぜ重なりができるのか（または動かせないのか）を、短い文の一覧にする。
 * 「2-1 は 月3 に 数学（2-1）があります」「田中 先生は 月3 が勤務時間外です」のように、動かした後に新しく生じる重なりを1つずつ書く。
 * 重なりが増えない（そのまま動かせる・入れ替えになる）ときは空の一覧を返す。
 */
export function describeMoveProblems(data: SchoolData, tt: Timetable, id: string, from: SlotPos, to: SlotPos): string[] {
  const r = moveBlock(data, tt, id, from, to);
  if (r.error) return [r.error];
  if (r.moved.length === 0) return [];
  const keyOf = (c: ConflictInfo) => `${c.kind}|${c.resourceId}|${c.slot.day}-${c.slot.period}|${c.activityIds.length === 1 ? c.activityIds[0] : ''}`;
  const before = new Set(findConflicts(data, tt.placements).map(keyOf));
  const fresh = findConflicts(data, r.placements).filter((c) => !before.has(keyOf(c)) && c.activityIds.some((a) => r.moved.includes(a)));
  const days = data.settings.days;
  const out: string[] = [];
  for (const c of fresh) {
    const when = c.slot.period >= 0 ? slotLabel(days, c.slot.day, c.slot.period) : `${days[c.slot.day]}曜`;
    const others = c.activityIds.filter((a) => !r.moved.includes(a));
    const otherText = (others.length ? others : c.activityIds).map((a) => activityLabel(data, a)).join('と');
    switch (c.kind) {
      case 'teacher': {
        const name = data.teachers.find((t) => t.id === c.resourceId)?.name ?? '?';
        out.push(c.activityIds.length === 1 ? `${name} 先生は ${when} が勤務時間外です` : `${name} 先生は ${when} に ${otherText} があります`);
        break;
      }
      case 'class':
        out.push(`${data.classes.find((x) => x.id === c.resourceId)?.name ?? '?'} は ${when} に ${otherText} があります`);
        break;
      case 'room': {
        const room = data.rooms.find((x) => x.id === c.resourceId);
        out.push(`${room?.name ?? '特別教室'}は ${when} に ${otherText} が使っていて、空きがありません（使える数 ${room?.capacity ?? '?'}）`);
        break;
      }
      case 'lunch':
        out.push(`2時間続きが ${when} から昼休みをまたぎます`);
        break;
      case 'sameDay': {
        const cls = data.classes.find((x) => x.id === c.resourceId);
        out.push(cls ? `${cls.name} は ${when} に同じ教科（${otherText}）がもう入っています` : `${activityLabel(data, id)} が ${when} に2回になります`);
        break;
      }
    }
  }
  return [...new Set(out)];
}
