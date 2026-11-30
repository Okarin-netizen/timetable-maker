// 「必ず守る条件」のうち、自動作成・点検・手直しの3か所で同じ判断をそろえる必要があるもの。
// ここを1か所にまとめておくことで、自動作成では守れたのに点検では違反になる、といった食い違いを防ぐ。
import type { Lesson, Meeting, SchoolData } from './types';

/** 2時間続きの回数を、週の回数に収まる範囲にそろえる。 */
export const doublesOf = (a: { perWeek: number; doubles?: number }) => Math.max(0, Math.min(a.doubles ?? 0, Math.floor(a.perWeek / 2)));

/**
 * 担当する教員が全員そろって勤務できるコマが1つでもある曜日の数。
 * 教員がいなければ、すべての曜日を数える。
 */
export function commonWorkDays(data: SchoolData, teacherIds: string[]): number {
  const off = teacherIds.map((id) => new Set(data.teachers.find((t) => t.id === id)?.unavailable ?? []));
  let n = 0;
  data.settings.periodsPerDay.forEach((periods, day) => {
    for (let p = 0; p < periods; p++) {
      if (off.every((set) => !set.has(`${day}-${p}`))) {
        n++;
        return;
      }
    }
  });
  return n;
}

/**
 * 同じ日に2回以上入れてよいか。
 * 授業で「同じ日に2回以上入れてよい」にしたもののほか、回数（2時間続きは1回と数える）が
 * 勤務できる曜日の数より多いときは、どうしても同じ日に入るので認める。
 */
export function sameDayAllowed(data: SchoolData, a: Lesson | Meeting): boolean {
  if ('allowSameDay' in a && a.allowSameDay) return true;
  const times = a.perWeek - ('subjectId' in a ? doublesOf(a) : 0);
  return times > commonWorkDays(data, a.teacherIds);
}

/**
 * ある日の、同じクラス・同じ教科（会議ならその会議）のコマの並びが、「同じ日に2回入れない」を守っているか。
 * 1コマだけか、2時間続きを持つ同じ授業の続いた2コマだけなら守っている。
 */
export function sameDayOk(entries: { id: string; period: number }[], hasDoubles: (id: string) => boolean): boolean {
  if (entries.length <= 1) return true;
  const [a, b] = entries;
  return entries.length === 2 && a.id === b.id && hasDoubles(a.id) && Math.abs(a.period - b.period) === 1;
}

const allowedCache = new WeakMap<SchoolData, Map<string, boolean>>();

/**
 * 授業・会議ごとの sameDayAllowed の表。点検は手直しのたびに何度も呼ばれるので、同じデータについては作り直さない。
 * （データは変えるたびに新しいものに置き換わるので、データごとに覚えておけば古い答えは使われない。）
 */
export function sameDayAllowedMap(data: SchoolData): Map<string, boolean> {
  let m = allowedCache.get(data);
  if (!m) {
    m = new Map();
    for (const a of [...data.lessons, ...data.meetings]) m.set(a.id, sameDayAllowed(data, a));
    allowedCache.set(data, m);
  }
  return m;
}
