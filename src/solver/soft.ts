// できれば守る条件の点検。配置（授業・会議ごとのコマの一覧）から違反を数える。
// 自動作成の中では同じ考え方を速い形で数えている（solver.ts）。ここは結果の説明と点検に使う。
import type { SchoolData, SlotPos, SoftRules } from '../model/types';
import { IMPORTANCE_WEIGHT } from '../model/types';

export type SoftKind = 'maxPerDay' | 'maxConsecutive' | 'spread' | 'prefer' | 'teacherOff' | 'avoidPeriod';

export interface SoftViolation {
  kind: SoftKind;
  /** 教員（maxPerDay, maxConsecutive, teacherOff）または授業（spread, prefer, avoidPeriod）の id。 */
  resourceId: string;
  day: number;
  /** 超えた数、続いた曜日の組の数、希望に合わないコマの数。 */
  amount: number;
  /** amount × 重要度の重み。 */
  penalty: number;
}

export interface SoftWeights {
  perDay: number;
  perDayLimit: number;
  consec: number;
  consecLimit: number;
  spread: number;
  prefer: number;
  amPeriods: number;
  teacherOff: number;
  avoidPeriod: number;
}

export function softWeights(soft: SoftRules): SoftWeights {
  return {
    perDay: soft.maxPerDay.on ? IMPORTANCE_WEIGHT[soft.maxPerDay.importance] : 0,
    perDayLimit: soft.maxPerDay.limit,
    consec: soft.maxConsecutive.on ? IMPORTANCE_WEIGHT[soft.maxConsecutive.importance] : 0,
    consecLimit: soft.maxConsecutive.limit,
    spread: soft.spread.on ? IMPORTANCE_WEIGHT[soft.spread.importance] : 0,
    prefer: soft.prefer.on ? IMPORTANCE_WEIGHT[soft.prefer.importance] : 0,
    amPeriods: soft.prefer.amPeriods,
    teacherOff: soft.teacherOff.on ? IMPORTANCE_WEIGHT[soft.teacherOff.importance] : 0,
    avoidPeriod: soft.avoidPeriod.on ? IMPORTANCE_WEIGHT[soft.avoidPeriod.importance] : 0,
  };
}

/** 分散の条件をかける授業か（週の回数が2〜3回の授業）。 */
export const spreadApplies = (perWeek: number) => perWeek >= 2 && perWeek <= 3;

/** 1日の授業の並び（時限ごとの有無）から、1日の上限と連続の上限の違反を数える。 */
export function teacherDayAmounts(busy: ArrayLike<number>, w: SoftWeights): { over: number; consecOver: number } {
  let n = 0;
  let run = 0;
  let consecOver = 0;
  for (let p = 0; p < busy.length; p++) {
    if (busy[p] > 0) {
      n++;
      run++;
    } else {
      if (run > w.consecLimit) consecOver += run - w.consecLimit;
      run = 0;
    }
  }
  if (run > w.consecLimit) consecOver += run - w.consecLimit;
  return { over: Math.max(0, n - w.perDayLimit), consecOver };
}

export function findSoftViolations(data: SchoolData, placements: Record<string, SlotPos[]>): { list: SoftViolation[]; total: number } {
  const w = softWeights(data.soft);
  const list: SoftViolation[] = [];
  const D = data.settings.days.length;
  const ppd = data.settings.periodsPerDay;

  // 教員の1日の並び（授業だけを数える。会議は入れない）
  if (w.perDay || w.consec) {
    const busy = new Map<string, number[][]>();
    for (const l of data.lessons) for (const p of placements[l.id] ?? []) for (const t of l.teacherIds) {
      let b = busy.get(t);
      if (!b) busy.set(t, (b = ppd.map((n) => new Array(n).fill(0))));
      if (b[p.day] && p.period < b[p.day].length) b[p.day][p.period]++;
    }
    for (const [t, days] of busy) days.forEach((row, d) => {
      const { over, consecOver } = teacherDayAmounts(row, w);
      if (w.perDay && over) list.push({ kind: 'maxPerDay', resourceId: t, day: d, amount: over, penalty: over * w.perDay });
      if (w.consec && consecOver) list.push({ kind: 'maxConsecutive', resourceId: t, day: d, amount: consecOver, penalty: consecOver * w.consec });
    });
  }

  const preferOf = new Map(data.subjects.map((s) => [s.id, s.prefer]));
  for (const l of data.lessons) {
    const ps = placements[l.id] ?? [];
    if (w.spread && spreadApplies(l.perWeek)) {
      const has = new Array(D).fill(false);
      for (const p of ps) has[p.day] = true;
      for (let d = 0; d + 1 < D; d++) if (has[d] && has[d + 1]) list.push({ kind: 'spread', resourceId: l.id, day: d, amount: 1, penalty: w.spread });
    }
    const pref = preferOf.get(l.subjectId);
    if (w.prefer && pref) {
      const byDay = new Map<number, number>();
      for (const p of ps) if (pref === 'am' ? p.period >= w.amPeriods : p.period < w.amPeriods) byDay.set(p.day, (byDay.get(p.day) ?? 0) + 1);
      for (const [d, n] of byDay) list.push({ kind: 'prefer', resourceId: l.id, day: d, amount: n, penalty: n * w.prefer });
    }
  }
  // 教員の「できれば空けたいコマ」に入った授業
  if (w.teacherOff) {
    const offOf = new Map(data.teachers.filter((t) => t.preferOff?.length).map((t) => [t.id, new Set(t.preferOff)]));
    const hits = new Map<string, number>();
    if (offOf.size) for (const l of data.lessons) for (const p of placements[l.id] ?? []) for (const t of l.teacherIds) {
      if (offOf.get(t)?.has(`${p.day}-${p.period}`)) hits.set(`${t}|${p.day}`, (hits.get(`${t}|${p.day}`) ?? 0) + 1);
    }
    for (const [k, n] of hits) {
      const [t, d] = k.split('|');
      list.push({ kind: 'teacherOff', resourceId: t, day: Number(d), amount: n, penalty: n * w.teacherOff });
    }
  }
  // 教科の「入れない時限」に入った授業
  if (w.avoidPeriod) {
    const avoidOf = new Map(data.subjects.filter((x) => x.avoidPeriods?.length).map((x) => [x.id, new Set(x.avoidPeriods)]));
    if (avoidOf.size) for (const l of data.lessons) {
      const av = avoidOf.get(l.subjectId);
      if (!av) continue;
      const byDay = new Map<number, number>();
      for (const p of placements[l.id] ?? []) if (av.has(p.period)) byDay.set(p.day, (byDay.get(p.day) ?? 0) + 1);
      for (const [d, n] of byDay) list.push({ kind: 'avoidPeriod', resourceId: l.id, day: d, amount: n, penalty: n * w.avoidPeriod });
    }
  }
  const total = list.reduce((a, v) => a + v.penalty, 0);
  return { list, total };
}
