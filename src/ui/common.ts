// 画面どうしで共有する型と、小さな計算。
import type { LessonPart, SchoolData } from '../model/types';
import { slotLoad } from '../model/rules';

/** データを変える関数。今のデータを受け取り、変えた後のデータを返す関数を渡す。 */
export type Update = (fn: (d: SchoolData) => SchoolData) => void;

/** 入力の画面（タブ）が受け取るもの。 */
export interface TabProps {
  data: SchoolData;
  update: Update;
}

/** 週のコマ数の合計。 */
export const totalSlots = (d: SchoolData) => d.settings.periodsPerDay.reduce((a, b) => a + b, 0);

/**
 * 数の入力欄の値を、回数や時限数として使える整数にする。
 * 小数は切り捨て、空や読めない値は min にし、min〜max の範囲に収める。
 */
export function toCount(value: string, min: number, max = Infinity): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/**
 * 教員ごとの担当コマ数（授業と会議の週の回数の合計）。
 * 隔週・前期後期の授業は、A週とB週（前期と後期）を同じコマに組み合わせたときのコマ数で数える。
 */
export function teacherLoads(d: SchoolData) {
  const items = new Map<string, { perWeek: number; part?: LessonPart }[]>();
  const add = (t: string, it: { perWeek: number; part?: LessonPart }) => {
    const v = items.get(t);
    if (v) v.push(it);
    else items.set(t, [it]);
  };
  for (const l of d.lessons) for (const t of l.teacherIds) add(t, l);
  for (const x of d.meetings) for (const t of x.teacherIds) add(t, x);
  return new Map([...items].map(([t, list]) => [t, slotLoad(list)]));
}
/** クラスごとの授業のコマ数の合計（隔週・前期後期は組み合わせたときのコマ数）。 */
export function classHours(d: SchoolData) {
  const items = new Map<string, typeof d.lessons>();
  for (const l of d.lessons)
    for (const c of l.classIds) {
      const v = items.get(c);
      if (v) v.push(l);
      else items.set(c, [l]);
    }
  return new Map([...items].map(([c, list]) => [c, slotLoad(list)]));
}
