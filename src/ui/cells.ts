// 時間割の表の1コマに出す中身。画面の表と Excel の書き出しで同じものを使う。
import type { SchoolData, SlotPos } from '../model/types';
import { slotKey } from '../model/types';
import { classesLabel } from './labels';
import { ALL_PARTS, PART_LABEL, partMask, rotationOf, rotationStep } from '../model/rules';

/** 表の1コマに入る授業・会議。上段と下段の2段で表示する。 */
export interface CellEntry {
  /** 授業・会議の id。 */
  id: string;
  pos: SlotPos;
  top: string;
  bottom: string;
  /** 授業の教科（色分けに使う）。会議にはない。 */
  subjectId?: string;
  /** 教科の略称が上段・下段のどちらにあるか（教科の札として囲んで表示する）。 */
  subjectAt?: 'top' | 'bottom';
  meeting?: boolean;
  /** 動かせないコマ（授業・会議の画面で固定したか、時間割の画面で固定した）。 */
  locked?: boolean;
  /** 隔週・前期後期の区分（rules.ts の partMask）。毎週なら ALL_PARTS。 */
  mask: number;
}

export interface CellIndex {
  /** キーは cellKey(教員の id, コマ)。全体表と教員別の表で使う。 */
  byTeacher: Map<string, CellEntry[]>;
  /** キーは cellKey(クラスの id, コマ)。クラス一覧とクラス別の表で使う。 */
  byClass: Map<string, CellEntry[]>;
  /** キーは cellKey(特別教室の id, コマ)。特別教室の表で使う。上段にクラス、下段に教科。 */
  byRoom: Map<string, CellEntry[]>;
}

/** 教員またはクラスと、コマの組を表すキー。 */
export const cellKey = (ownerId: string, p: SlotPos) => `${ownerId}|${slotKey(p)}`;

/** 授業がクラスの表に出すときの担当者（4名以上は人数だけ）。 */
const teachersText = (data: SchoolData, teacherIds: string[]) =>
  teacherIds.length > 3 ? `教員${teacherIds.length}名` : teacherIds.map((t) => data.teachers.find((x) => x.id === t)?.name ?? '').join('・');

/**
 * 今の時間割から、教員ごと・クラスごとのコマの中身を作る。
 * 教員の表では上段にクラス（記号があれば記号）、下段に教科。クラスの表では上段に教科、下段に担当者。
 */
export function buildCellIndex(data: SchoolData): CellIndex {
  const byTeacher = new Map<string, CellEntry[]>();
  const byClass = new Map<string, CellEntry[]>();
  const byRoom = new Map<string, CellEntry[]>();
  const push = (m: Map<string, CellEntry[]>, k: string, e: CellEntry) => {
    const v = m.get(k);
    if (v) v.push(e);
    else m.set(k, [e]);
  };
  const tt = data.timetable;
  const placements = tt?.placements ?? {};
  const same = (a: SlotPos, b: SlotPos) => a.day === b.day && a.period === b.period;
  const isLocked = (id: string, fixed: SlotPos[], p: SlotPos) => fixed.some((q) => same(q, p)) || !!tt?.locked?.[id]?.some((q) => same(q, p));
  const subjects = new Map(data.subjects.map((s) => [s.id, s]));

  for (const l of data.lessons) {
    // 隔週・前期後期の授業は、教科の略称の後ろに区分を付ける（例：音A、技前）
    const short = (subjects.get(l.subjectId)?.short ?? '?') + (l.part ? PART_LABEL[l.part].short : '');
    const mask = partMask(l.part);
    const cls = l.code || classesLabel(l.classIds, data);
    const who = teachersText(data, l.teacherIds);
    // 入れ違いの授業は、2時間続きの1時間目と2時間目で、先生ごとに受け持つクラスが入れ替わる
    const rot = rotationOf(l);
    const ps = placements[l.id] ?? [];
    for (const p of ps) {
      const locked = isLocked(l.id, l.fixed, p);
      const step = rot ? rotationStep(ps.filter((q) => q.day === p.day).map((q) => q.period), p.period) : 0;
      if (rot && step) {
        for (const r of rot) {
          const c = step === 1 ? r.first : r.second;
          push(byTeacher, cellKey(r.teacher, p), { id: l.id, pos: p, locked, mask, top: classesLabel([c], data), bottom: short, subjectId: l.subjectId, subjectAt: 'bottom' });
          push(byClass, cellKey(c, p), { id: l.id, pos: p, locked, mask, top: short, bottom: teachersText(data, [r.teacher]), subjectId: l.subjectId, subjectAt: 'top' });
        }
        if (l.roomId) push(byRoom, cellKey(l.roomId, p), { id: l.id, pos: p, locked, mask, top: cls, bottom: short, subjectId: l.subjectId, subjectAt: 'bottom' });
        continue;
      }
      for (const t of l.teacherIds) push(byTeacher, cellKey(t, p), { id: l.id, pos: p, locked, mask, top: cls, bottom: short, subjectId: l.subjectId, subjectAt: 'bottom' });
      for (const c of l.classIds) push(byClass, cellKey(c, p), { id: l.id, pos: p, locked, mask, top: short, bottom: who, subjectId: l.subjectId, subjectAt: 'top' });
      if (l.roomId) push(byRoom, cellKey(l.roomId, p), { id: l.id, pos: p, locked, mask, top: cls, bottom: short, subjectId: l.subjectId, subjectAt: 'bottom' });
    }
  }
  for (const m of data.meetings) {
    for (const p of placements[m.id] ?? []) {
      const locked = isLocked(m.id, m.fixed, p);
      for (const t of m.teacherIds) push(byTeacher, cellKey(t, p), { id: m.id, pos: p, locked, mask: ALL_PARTS, top: '', bottom: m.short || m.name, meeting: true });
    }
  }
  return { byTeacher, byClass, byRoom };
}

/** 教員の授業の時数（会議を除いて、授業が入っているコマの数）。 */
export function lessonCount(index: CellIndex, data: SchoolData, teacherId: string): number {
  let n = 0;
  data.settings.periodsPerDay.forEach((periods, day) => {
    for (let period = 0; period < periods; period++) if (index.byTeacher.get(cellKey(teacherId, { day, period }))?.some((e) => !e.meeting)) n++;
  });
  return n;
}

/** 曜日×時限の並び（表の列の順）。 */
export function weekSlots(data: SchoolData): SlotPos[] {
  return data.settings.days.flatMap((_, day) => Array.from({ length: data.settings.periodsPerDay[day] }, (_, period) => ({ day, period })));
}

/** クラスを、学年順、同じ学年では通常学級を先にして並べる。 */
export const sortClasses = <T extends { grade: number; kind: string }>(classes: T[]) =>
  [...classes].sort((a, b) => a.grade - b.grade || (a.kind === b.kind ? 0 : a.kind === 'regular' ? -1 : 1));
