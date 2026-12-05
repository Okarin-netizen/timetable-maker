// 日々の授業変更。出張・年休などで先生がいない日に、その日の授業をどうするか（交換・補欠）の候補を出す。
// 時間割そのものは変えない。その日だけの変更として、連絡用の表を作るのに使う。
import type { Lesson, SchoolData, SlotPos } from './types';
import { slotKey } from './types';
import { doublesOf } from './rules';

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
  /** いない先生のほかにも担当がいて、「ほかの担当の先生だけで行う」を選べる。 */
  canRest: boolean;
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
 *       2時間続きの片方だけを動かすと続きが切れるので、2時間続きのコマは交換に使わない。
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
  /** 時限 p の a が、前後の時限と続いた2時間続きの片方か。 */
  const inDouble = (a: Act, p: number) => !!a.lesson && doublesOf(a.lesson) > 0 && [p - 1, p + 1].some((q) => atPeriod[q]?.includes(a));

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
      for (let q = 0; q < periods && !inDouble(a, p); q++) {
        if (q === p) continue;
        for (const b of atPeriod[q]) {
          if (!b.lesson || b.id === a.id || !sameSet(b.classes, a.classes) || inDouble(b, q)) continue;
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
      lessons.push({ lessonId: a.id, period: p, absentTeacherIds: absent, swaps, subs, canRest: a.teachers.length > absent.length });
    }
  }
  return { lessons, meetings };
}

// ---- 選んだ案 ----
// 画面では授業（lessonId|時限）ごとに、選んだ案を文字列で覚えておく（このパソコンに保存する形なので、書き方は変えない）。

/** 授業1コマに選んだ案。 */
export type Choice =
  | { kind: 'swap'; lessonId: string; period: number } // 同じ日のほかの授業と入れ替え
  | { kind: 'sub'; teacherId: string } // 補欠の先生
  | { kind: 'rest' } // ほかの担当の先生だけで行う
  | { kind: 'self' }; // 自習（監督なし）

/** 授業1コマを表すキー（lessonId|時限）。 */
export const rowKey = (a: { lessonId: string; period: number }) => `${a.lessonId}|${a.period}`;

export function encodeChoice(c: Choice): string {
  if (c.kind === 'swap') return `swap:${c.lessonId}:${c.period}`;
  if (c.kind === 'sub') return `sub:${c.teacherId}`;
  return c.kind;
}

export function parseChoice(v: string | undefined): Choice | undefined {
  if (!v) return undefined;
  if (v === 'rest' || v === 'self') return { kind: v };
  if (v.startsWith('sub:')) return { kind: 'sub', teacherId: v.slice(4) };
  if (v.startsWith('swap:')) {
    const i = v.lastIndexOf(':');
    const period = Number(v.slice(i + 1));
    if (i > 5 && Number.isInteger(period)) return { kind: 'swap', lessonId: v.slice(5, i), period };
  }
  return undefined;
}

/** その授業の案の一覧にある選択か（時間割を作り直した後などに残った古い選択は外すため）。 */
function isOffered(a: AffectedLesson, c: Choice): boolean {
  if (c.kind === 'swap') return a.swaps.some((o) => o.lessonId === c.lessonId && o.period === c.period);
  if (c.kind === 'sub') return a.subs.some((o) => o.teacherId === c.teacherId);
  if (c.kind === 'rest') return a.canRest;
  return true;
}

export interface DayPlan {
  /** 行（rowKey）ごとの、使える選択。案の一覧にない選択や、ほかの行とぶつかる選択は入らない。 */
  chosen: Map<string, Choice>;
  /** ほかの行の「交換」の相手になり、その行で一緒に片付いた行 → 交換を選んだ行。 */
  coveredBy: Map<string, string>;
  /** 行 key でこの選択をすると、ほかの行で選んだ内容とぶつかるか。 */
  conflicts: (key: string, c: Choice) => boolean;
}

/**
 * 行ごとの選択を、ほかの行の選択と突き合わせる。
 * 同じ先生が同じ時限に2か所へ入る（補欠を2つの行で選ぶ、交換で入ってくる先生を補欠にも選ぶなど）選択や、
 * すでに選択のある授業を交換の相手にする選択は、ぶつかるとみなす。古い保存などでぶつかったままの選択は、時限の早い行を残す。
 */
export function planDay(data: SchoolData, lessons: AffectedLesson[], saved: Record<string, string>): DayPlan {
  const teachersOf = new Map(data.lessons.map((l) => [l.id, l.teacherIds]));
  const rowOf = new Map(lessons.map((a) => [rowKey(a), a]));
  /** その選択で、どの時限にどの先生が入るか（`時限|教員`）。 */
  const needs = (a: AffectedLesson, c: Choice): string[] => {
    if (c.kind === 'sub') return [`${a.period}|${c.teacherId}`];
    if (c.kind === 'swap') {
      return [...(teachersOf.get(c.lessonId) ?? []).map((t) => `${a.period}|${t}`), ...(teachersOf.get(a.lessonId) ?? []).map((t) => `${c.period}|${t}`)];
    }
    return [];
  };
  const partnerKey = (c: Choice) => (c.kind === 'swap' ? rowKey(c) : undefined);

  const chosen = new Map<string, Choice>();
  const coveredBy = new Map<string, string>();
  const conflicts = (key: string, c: Choice) => {
    const a = rowOf.get(key);
    if (!a) return true;
    const covered = coveredBy.get(key);
    if (covered && covered !== key) return true;
    const mine = new Set(needs(a, c));
    const partner = partnerKey(c);
    for (const [k, other] of chosen) {
      if (k === key) continue;
      if (needs(rowOf.get(k)!, other).some((n) => mine.has(n))) return true;
      if (partner && (k === partner || partnerKey(other) === partner)) return true;
    }
    return false;
  };

  for (const a of lessons) {
    const key = rowKey(a);
    const c = parseChoice(saved[key]);
    if (!c || !isOffered(a, c) || conflicts(key, c)) continue;
    chosen.set(key, c);
    const partner = partnerKey(c);
    // 相手の授業もいない先生の授業なら、その行はこの交換で片付く
    if (partner && rowOf.has(partner)) coveredBy.set(partner, key);
  }
  return { chosen, coveredBy, conflicts };
}
