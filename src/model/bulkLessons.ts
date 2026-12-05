// 授業をまとめて作る：学年の標準時数をひな形にして、学年の全クラス分の授業を一度に作る。
// ほかのクラスの授業を写す。
import type { ClassGroup, Lesson, LessonPart, SchoolData, Subject, Teacher } from './types';
import { newId } from './defaults';

/** まとめて作るときの1行（教科ごとの週の回数と、クラスごとの担当）。 */
export interface BulkRow {
  key: string;
  subjectId: string;
  perWeek: number;
  part?: LessonPart;
  /** 学年一斉（選んだクラスを1つの授業にまとめ、同じ時間に置く）。道徳・学活・総合など。 */
  together: boolean;
  /** クラスの id → 担当教員の id（'' は未定）。 */
  teachers: Record<string, string>;
  /** 使う特別教室（今ある同じ教科の授業に合わせる）。 */
  roomId?: string;
  /** 2時間続きの回数（今ある同じ教科の授業に合わせる）。 */
  doubles?: number;
}

interface TemplateRow {
  /** 教科を見つける手がかり（id か名前）。 */
  ids: string[];
  names: RegExp;
  perWeek: number;
  part?: LessonPart;
  together?: boolean;
}

const T = (ids: string[], names: RegExp, perWeek: number, extra: Partial<TemplateRow> = {}): TemplateRow => ({ ids, names, perWeek, ...extra });
const JPN = (n: number) => T(['jpn'], /^国語$|^国$/, n);
const SOC = (n: number) => T(['soc'], /社会/, n);
const MATH = (n: number) => T(['math'], /数学/, n);
const SCI = (n: number) => T(['sci'], /理科/, n);
const ENG = (n: number) => T(['eng'], /英語|外国語/, n);
const MUS = (n: number, part?: LessonPart) => T(['mus'], /音楽/, n, { part });
const ART = (n: number, part?: LessonPart) => T(['art'], /美術/, n, { part });
const PE = (n: number) => T(['pe'], /保健体育|体育/, n);
const TECH = (n: number) => T(['tech'], /技術|家庭/, n);
const MORAL = (n: number) => T(['moral'], /道徳/, n, { together: true });
const HR = (n: number) => T(['hr'], /学活|学級活動|特別活動/, n, { together: true });
const SOGO = (n: number) => T(['sogo'], /総合/, n, { together: true });

/**
 * 中学校の標準時数（学習指導要領の年間時数を35週で割った週の回数）。合計は週29コマ。
 * 1年の音楽・美術（年45時間＝週1.3）と総合（年50時間＝週1.4）は、音楽・美術を週1回ずつ＋1コマを隔週で交代、総合を週1回にしている。
 */
export const JUNIOR_STANDARD: Record<number, TemplateRow[]> = {
  1: [JPN(4), SOC(3), MATH(4), SCI(3), ENG(4), MUS(1), MUS(1, 'weekA'), ART(1), ART(1, 'weekB'), PE(3), TECH(2), MORAL(1), HR(1), SOGO(1)],
  2: [JPN(4), SOC(3), MATH(3), SCI(4), ENG(4), MUS(1), ART(1), PE(3), TECH(2), MORAL(1), HR(1), SOGO(2)],
  3: [JPN(3), SOC(4), MATH(4), SCI(4), ENG(4), MUS(1), ART(1), PE(3), TECH(1), MORAL(1), HR(1), SOGO(2)],
};

function findSubject(subjects: Subject[], row: TemplateRow): Subject | undefined {
  return subjects.find((s) => row.ids.includes(s.id)) ?? subjects.find((s) => row.names.test(s.name));
}

/** 学年団の名前に、その学年の数字（半角か全角）があるか。例：「1学年」「１年団」。 */
const inGradeGroup = (t: Teacher, grade: number) => t.group.includes(String(grade)) || t.group.includes(String.fromCharCode(0xff10 + grade));

/** その学年の授業を受け持つ教員の候補（専科が合う先生。その学年の学年団の先生を先に）。 */
export function candidateTeachers(data: SchoolData, subjectId: string, grade: number): Teacher[] {
  const list = data.teachers.filter((t) => t.subjectIds.includes(subjectId));
  return [...list.filter((t) => inGradeGroup(t, grade)), ...list.filter((t) => !inGradeGroup(t, grade))];
}

/**
 * 今ある同じ教科の授業から、特別教室と2時間続きを引き継ぐ（その学年の授業を先に見て、いちばん多いもの）。
 * 音楽室・体育館・技術室などを、まとめて作るたびに選び直さなくてよいようにする。
 */
export function lessonDefaults(data: SchoolData, subjectId: string, grade: number): { roomId?: string; doubles?: number } {
  const gradeOf = new Map(data.classes.map((c) => [c.id, c.grade]));
  const same = data.lessons.filter((l) => l.subjectId === subjectId);
  const inGrade = same.filter((l) => l.classIds.some((c) => gradeOf.get(c) === grade));
  const pool = inGrade.length ? inGrade : same;
  const most = <V,>(vals: V[]): V | undefined => {
    const n = new Map<V, number>();
    for (const v of vals) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const roomId = most(pool.map((l) => l.roomId ?? ''));
  const doubles = most(pool.map((l) => l.doubles ?? 0));
  return { ...(roomId && data.rooms.some((r) => r.id === roomId) ? { roomId } : {}), ...(doubles ? { doubles } : {}) };
}

/** 学年の通常学級（まとめて作る対象の初めの選び方）。 */
export const regularClassesOf = (data: SchoolData, grade: number) => data.classes.filter((c) => c.grade === grade && c.kind === 'regular');

/** ひな形から行を作る。担当は、学年一斉なら担任、ほかは専科の合う先生を順に当てる。 */
export function templateRows(data: SchoolData, grade: number, classes: ClassGroup[]): BulkRow[] {
  const tpl = JUNIOR_STANDARD[grade] ?? JUNIOR_STANDARD[1];
  const rows: BulkRow[] = [];
  tpl.forEach((r, i) => {
    const sub = findSubject(data.subjects, r);
    if (!sub) return;
    const row: BulkRow = { key: `r${i}`, subjectId: sub.id, perWeek: r.perWeek, part: r.part, together: !!r.together, teachers: {}, ...lessonDefaults(data, sub.id, grade) };
    if ((row.doubles ?? 0) * 2 > row.perWeek) row.doubles = Math.floor(row.perWeek / 2) || undefined;
    guessTeachers(data, grade, classes, row);
    rows.push(row);
  });
  return rows;
}

/** 行の担当を推し量って埋める（すでに選んであるクラスはそのまま）。 */
export function guessTeachers(data: SchoolData, grade: number, classes: ClassGroup[], row: BulkRow): BulkRow {
  const cands = candidateTeachers(data, row.subjectId, grade);
  // 同じ学年団の候補だけで回す（いなければ全体の候補）
  const near = cands.filter((t) => inGradeGroup(t, grade));
  const pool = near.length ? near : cands;
  classes.forEach((c, i) => {
    if (row.teachers[c.id]) return;
    if (row.together && c.homeroomTeacherId) row.teachers[c.id] = c.homeroomTeacherId;
    else row.teachers[c.id] = pool.length ? pool[i % pool.length].id : '';
  });
  return row;
}

/** 行から授業を作る。学年一斉の行は1つの授業に、ほかはクラスごとに1つずつ。週0回の行は作らない。 */
export function buildLessons(rows: BulkRow[], classes: ClassGroup[]): Lesson[] {
  const out: Lesson[] = [];
  for (const r of rows) {
    if (r.perWeek <= 0 || !r.subjectId) continue;
    const doubles = Math.min(r.doubles ?? 0, Math.floor(r.perWeek / 2));
    const base = { subjectId: r.subjectId, perWeek: r.perWeek, fixed: [], ...(r.part ? { part: r.part } : {}), ...(r.roomId ? { roomId: r.roomId } : {}), ...(doubles ? { doubles } : {}) };
    if (r.together) {
      const teacherIds = [...new Set(classes.map((c) => r.teachers[c.id]).filter(Boolean))];
      out.push({ id: newId('l'), ...base, classIds: classes.map((c) => c.id), teacherIds });
    } else {
      for (const c of classes) out.push({ id: newId('l'), ...base, classIds: [c.id], teacherIds: r.teachers[c.id] ? [r.teachers[c.id]] : [] });
    }
  }
  return out;
}

/** 選んだクラスだけで行う授業（ほかのクラスと合同でないもの）。まとめて作り直すときに消す対象。 */
export const lessonsOnlyIn = (data: SchoolData, classIds: string[]) => data.lessons.filter((l) => l.classIds.length > 0 && l.classIds.every((c) => classIds.includes(c)));

/**
 * ほかのクラスの授業を写す。写す元のクラスだけで行う授業を、クラスを入れ替えて作る。
 * 担当・回数・2時間続き・特別教室・隔週などはそのまま。固定と記号は写さない。合同の授業は写さない（skipped に数える）。
 */
export function copyLessonsFromClass(data: SchoolData, fromId: string, toId: string): { lessons: Lesson[]; skipped: number } {
  const src = data.lessons.filter((l) => l.classIds.includes(fromId));
  const single = src.filter((l) => l.classIds.length === 1);
  const lessons = single.map((l) => {
    const copy: Lesson = { ...l, id: newId('l'), classIds: [toId], fixed: [] };
    delete copy.code;
    return copy;
  });
  return { lessons, skipped: src.length - single.length };
}
