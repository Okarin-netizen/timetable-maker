// 日々の授業変更。出張・年休などで先生がいない日に、その日の授業をどうするか（交換・補欠）の候補を出す。
// 時間割そのものは変えない。その日だけの変更として、連絡用の表を作るのに使う。
import type { Lesson, SchoolData, SlotPos } from './types';
import { slotKey } from './types';

/** いない先生と、いない時限（0 始まり）。 */
export interface Absence {
  teacherId: string;
  periods: number[];
}

/** 同じ日のほかの授業と時限を入れ替える案。 */
export interface SwapOption {
  lessonId: string;
  period: number;
}

/** 補欠に入れる先生の案。 */
export interface SubOption {
  teacherId: string;
  /** その教科を専科に持っている。 */
  sameSubject: boolean;
  /** その日に入っている授業・会議の数（補欠を入れる前）。 */
  dayCount: number;
}

/** いない先生の授業1コマと、その代わりの案。 */
export interface AffectedLesson {
  lessonId: string;
  period: number;
  /** その授業の担当のうち、いない先生。 */
  absentTeacherIds: string[];
  swaps: SwapOption[];
  subs: SubOption[];
}

export interface AffectedMeeting {
  meetingId: string;
  period: number;
  absentTeacherIds: string[];
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

/**
 * その曜日に、いない先生の授業を一覧にし、それぞれの代わりの案を出す。
 * 交換：同じクラスの、同じ日のほかの授業と時限を入れ替える。いない先生がいる時限へ移り、相手の先生は空いた時限に入れる場合だけ。
 * 補欠：その時限に授業も会議もなく、勤務時間内でいる先生。専科が同じ先生、その日の授業が少ない先生から並べる。
 */
export function proposeDayChanges(data: SchoolData, placements: Record<string, SlotPos[]>, day: number, absences: Absence[]): { lessons: AffectedLesson[]; meetings: AffectedMeeting[] } {
  const absentAt = new Map<string, Set<number>>();
  for (const a of absences) {
    const set = absentAt.get(a.teacherId) ?? new Set<number>();
    a.periods.forEach((p) => set.add(p));
    absentAt.set(a.teacherId, set);
  }
  const isAbsent = (t: string, p: number) => !!absentAt.get(t)?.has(p);
  const periods = data.settings.periodsPerDay[day] ?? 0;
  const unavailable = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const offAt = (t: string, p: number) => !!unavailable.get(t)?.has(slotKey({ day, period: p }));

  // その日の時限ごとに入っている授業・会議
  type Act = { id: string; teachers: string[]; classes: string[]; room?: string; lesson?: Lesson };
  const acts: Act[] = [
    ...data.lessons.map((l) => ({ id: l.id, teachers: l.teacherIds, classes: l.classIds, room: l.roomId, lesson: l })),
    ...data.meetings.map((m) => ({ id: m.id, teachers: m.teacherIds, classes: [] as string[] })),
  ];
  const atPeriod: Act[][] = Array.from({ length: periods }, () => []);
  for (const a of acts) for (const p of placements[a.id] ?? []) if (p.day === day && p.period < periods) atPeriod[p.period].push(a);
  const dayCount = new Map<string, number>();
  for (const list of atPeriod) for (const a of list) for (const t of a.teachers) dayCount.set(t, (dayCount.get(t) ?? 0) + 1);
  const capOf = new Map(data.rooms.map((r) => [r.id, r.capacity]));

  /** a を時限 p へ置けるか（others は p にいるもののうち、入れ替えで出ていくもの以外）。 */
  const fits = (a: Act, p: number, leaving: string) => {
    const others = atPeriod[p].filter((x) => x.id !== leaving);
    for (const t of a.teachers) if (isAbsent(t, p) || offAt(t, p) || others.some((x) => x.teachers.includes(t))) return false;
    for (const c of a.classes) if (others.some((x) => x.classes.includes(c))) return false;
    if (a.room && capOf.has(a.room) && others.filter((x) => x.room === a.room).length >= capOf.get(a.room)!) return false;
    return true;
  };

  const lessons: AffectedLesson[] = [];
  const meetings: AffectedMeeting[] = [];
  for (let p = 0; p < periods; p++) {
    for (const a of atPeriod[p]) {
      const absent = a.teachers.filter((t) => isAbsent(t, p));
      if (absent.length === 0) continue;
      if (!a.lesson) {
        meetings.push({ meetingId: a.id, period: p, absentTeacherIds: absent });
        continue;
      }
      const swaps: SwapOption[] = [];
      for (let q = 0; q < periods; q++) {
        if (q === p) continue;
        for (const b of atPeriod[q]) {
          if (!b.lesson || b.id === a.id || !sameSet(b.classes, a.classes)) continue;
          if (fits(a, q, b.id) && fits(b, p, a.id)) swaps.push({ lessonId: b.id, period: q });
        }
      }
      const subjectId = a.lesson.subjectId;
      const busy = new Set(atPeriod[p].flatMap((x) => x.teachers));
      const subs: SubOption[] = data.teachers
        .filter((t) => !busy.has(t.id) && !isAbsent(t.id, p) && !offAt(t.id, p))
        .map((t) => ({ teacherId: t.id, sameSubject: t.subjectIds.includes(subjectId), dayCount: dayCount.get(t.id) ?? 0 }));
      const order = new Map(data.teachers.map((t, i) => [t.id, i]));
      subs.sort((x, y) => Number(y.sameSubject) - Number(x.sameSubject) || x.dayCount - y.dayCount || order.get(x.teacherId)! - order.get(y.teacherId)!);
      lessons.push({ lessonId: a.id, period: p, absentTeacherIds: absent, swaps, subs });
    }
  }
  return { lessons, meetings };
}
