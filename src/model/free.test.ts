import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { freeTeachersAt } from './free';
import { describeMoveProblems } from '../ui/describe';
import { targetStates } from './edit';
import { parseSlotKey } from './types';
import type { Timetable } from './types';

function solved() {
  const d = makeSample(SMALL_SAMPLE);
  const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
  const tt: Timetable = { placements: r.placements, createdAt: '', conflicts: r.conflicts };
  return { d, tt };
}

describe('空いている先生', () => {
  it('そのコマに授業・会議のある先生と、勤務時間外の先生は入らない', () => {
    const { d, tt } = solved();
    const pos = { day: 1, period: 2 };
    const { free, off } = freeTeachersAt(d, tt.placements, pos);
    const busy = new Set<string>();
    for (const a of [...d.lessons, ...d.meetings]) {
      if ((tt.placements[a.id] ?? []).some((p) => p.day === pos.day && p.period === pos.period)) a.teacherIds.forEach((t) => busy.add(t));
    }
    for (const f of free) {
      expect(busy.has(f.teacher.id)).toBe(false);
      expect(f.teacher.unavailable.includes('1-2')).toBe(false);
    }
    for (const t of off) expect(t.unavailable.includes('1-2')).toBe(true);
    expect(free.length + off.length + [...busy].filter((id) => d.teachers.some((t) => t.id === id)).length).toBe(d.teachers.length);
    // その日の授業が少ない先生から並ぶ
    for (let i = 1; i < free.length; i++) expect(free[i - 1].dayCount).toBeLessThanOrEqual(free[i].dayCount);
  });
});

describe('置けない理由', () => {
  it('重なりができる先には、重なる相手を書いた理由が出る', () => {
    const { d, tt } = solved();
    const l = d.lessons.find((x) => x.classIds.length === 1 && !x.doubles)!;
    const from = tt.placements[l.id][0];
    const states = targetStates(d, tt, l.id, from);
    const bad = [...states.entries()].find(([, v]) => v === 'bad');
    expect(bad).toBeDefined();
    const why = describeMoveProblems(d, tt, l.id, from, parseSlotKey(bad![0]));
    expect(why.length).toBeGreaterThan(0);
    expect(why.join('')).toMatch(/があります|勤務時間外|もう入っています|空きがありません/);
  });

  it('そのまま動かせる先には理由が出ない', () => {
    const { d, tt } = solved();
    for (const l of d.lessons) {
      const from = tt.placements[l.id]?.[0];
      if (!from) continue;
      const ok = [...targetStates(d, tt, l.id, from).entries()].find(([, v]) => v === 'ok' || v === 'swap');
      if (!ok) continue;
      expect(describeMoveProblems(d, tt, l.id, from, parseSlotKey(ok[0]))).toEqual([]);
      return;
    }
  });
});
