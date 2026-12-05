// 先生ごとの時間割のようす（1日の最大、連続、空きコマ、最後の時限の回数など）。
// 配る前に、先生の間で偏りがないかを1枚の表で確かめるために使う。
import type { SchoolData, SlotPos, Teacher } from './types';

export interface TeacherStat {
  teacher: Teacher;
  /** 授業のコマ数（A週とB週が同じコマなら1と数える）。 */
  lessons: number;
  /** 会議のコマ数。 */
  meetings: number;
  /** 曜日ごとの授業のコマ数。 */
  perDay: number[];
  /** 1日の授業の最大。 */
  maxDay: number;
  /** 続けて授業をするコマ数の最大。 */
  maxRun: number;
  /** 空きコマ：その日の最初の授業・会議から最後の授業・会議までの間で、何も入っていないコマの数（週の合計）。 */
  gaps: number;
  /** その日の最後の時限（月曜なら5時限目など）に入っている授業の数。 */
  lastPeriod: number;
  /** 授業が1コマだけの日の数。 */
  singleDays: number;
}

export function teacherStats(data: SchoolData, placements: Record<string, SlotPos[]>): TeacherStat[] {
  const ppd = data.settings.periodsPerDay;
  const lesson = new Map<string, number[][]>();
  const meeting = new Map<string, number[][]>();
  const grid = (m: Map<string, number[][]>, t: string) => {
    let g = m.get(t);
    if (!g) m.set(t, (g = ppd.map((n) => new Array(n).fill(0))));
    return g;
  };
  for (const l of data.lessons) for (const p of placements[l.id] ?? []) for (const t of l.teacherIds) if (p.period < (ppd[p.day] ?? 0)) grid(lesson, t)[p.day][p.period]++;
  for (const m of data.meetings) for (const p of placements[m.id] ?? []) for (const t of m.teacherIds) if (p.period < (ppd[p.day] ?? 0)) grid(meeting, t)[p.day][p.period]++;

  return data.teachers.map((teacher) => {
    const L = grid(lesson, teacher.id);
    const M = grid(meeting, teacher.id);
    const st: TeacherStat = { teacher, lessons: 0, meetings: 0, perDay: [], maxDay: 0, maxRun: 0, gaps: 0, lastPeriod: 0, singleDays: 0 };
    L.forEach((row, d) => {
      let n = 0;
      let run = 0;
      let first = -1;
      let last = -1;
      row.forEach((v, p) => {
        const busy = v > 0 || M[d][p] > 0;
        if (v > 0) {
          n++;
          run++;
          st.maxRun = Math.max(st.maxRun, run);
        } else run = 0;
        if (M[d][p] > 0) st.meetings++;
        if (busy) {
          if (first < 0) first = p;
          last = p;
        }
      });
      if (first >= 0) for (let p = first; p <= last; p++) if (row[p] === 0 && M[d][p] === 0) st.gaps++;
      if (row.length && row[row.length - 1] > 0) st.lastPeriod++;
      if (n === 1) st.singleDays++;
      st.perDay.push(n);
      st.lessons += n;
      st.maxDay = Math.max(st.maxDay, n);
    });
    return st;
  });
}
