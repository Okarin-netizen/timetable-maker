// 画面どうしで共有する型と、小さな計算。
import type { SchoolData } from '../model/types';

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

/** 教員ごとの担当コマ数（授業と会議の週の回数の合計）。 */
export function teacherLoads(d: SchoolData) {
  const m = new Map<string, number>();
  for (const l of d.lessons) for (const t of l.teacherIds) m.set(t, (m.get(t) ?? 0) + l.perWeek);
  for (const x of d.meetings) for (const t of x.teacherIds) m.set(t, (m.get(t) ?? 0) + x.perWeek);
  return m;
}
/** クラスごとの授業の週の回数の合計。 */
export function classHours(d: SchoolData) {
  const m = new Map<string, number>();
  for (const l of d.lessons) for (const c of l.classIds) m.set(c, (m.get(c) ?? 0) + l.perWeek);
  return m;
}
