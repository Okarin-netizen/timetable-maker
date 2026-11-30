import { describe, expect, it } from 'vitest';
import { emptyData } from './defaults';
import type { SchoolData } from './types';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { moveBlock } from './edit';
import { commonWorkDays, sameDayAllowed } from './rules';

/** 1人の教員・1クラス・1つの授業だけのデータ。 */
function tiny(perWeek: number, unavailableDays: number[] = []): SchoolData {
  const d = emptyData();
  const sub = d.subjects[0].id;
  const unavailable = unavailableDays.flatMap((day) => Array.from({ length: d.settings.periodsPerDay[day] }, (_, p) => `${day}-${p}`));
  d.teachers = [{ id: 't1', name: 'A', group: '', subjectIds: [sub], unavailable }];
  d.classes = [{ id: 'c1', grade: 1, name: '1-1', kind: 'regular' }];
  d.lessons = [{ id: 'l1', subjectId: sub, classIds: ['c1'], teacherIds: ['t1'], perWeek, fixed: [] }];
  return d;
}

describe('同じ日に2回の判断を、自動作成・点検・手直しでそろえる', () => {
  it('勤務する曜日が少ない教員の授業は、曜日の数を超えた分だけ同じ日に入ってよい', () => {
    const d = tiny(4, [3, 4]); // 月〜水だけ勤務で週4回
    expect(commonWorkDays(d, ['t1'])).toBe(3);
    expect(sameDayAllowed(d, d.lessons[0])).toBe(true);
    const r = solve(d, { timeLimitMs: 2000 });
    expect(r.conflicts).toBe(0);
    expect(findConflicts(d, r.placements)).toEqual([]);
  });

  it('会議が同じ日に2回あると、点検でも違反として出る（自動作成の数と一覧の数が一致する）', () => {
    const d = emptyData();
    d.teachers = [{ id: 't1', name: 'A', group: '', subjectIds: [], unavailable: [] }];
    d.meetings = [{ id: 'm1', name: '会議', short: '会', teacherIds: ['t1'], perWeek: 2, fixed: [{ day: 0, period: 0 }, { day: 0, period: 1 }] }];
    const r = solve(d, { timeLimitMs: 300 });
    expect(r.details.map((c) => c.kind)).toEqual(['sameDay']);
    expect(r.conflicts).toBe(r.details.length);
  });

  it('週の回数が曜日の数より多い授業は、手直しで動かしても重なりとして数えない', () => {
    const d = tiny(6);
    const r = solve(d, { timeLimitMs: 500 });
    expect(r.conflicts).toBe(0);
    const tt = { placements: r.placements, createdAt: '', conflicts: 0 };
    const from = r.placements.l1[0];
    const free = d.settings.periodsPerDay.flatMap((n, day) => Array.from({ length: n }, (_, period) => ({ day, period }))).find((p) => !r.placements.l1.some((q) => q.day === p.day && q.period === p.period))!;
    const mv = moveBlock(d, tt, 'l1', from, free);
    expect(mv.error).toBeUndefined();
    expect(mv.score?.after).toBe(0);
  });

  it('勤務時間外にしか置けない授業が残ったときは、「できました」にしない', () => {
    const d = tiny(1, [0, 1, 2, 3, 4]);
    const r = solve(d, { timeLimitMs: 300 });
    expect(r.impossible).toEqual(['l1']);
    expect(r.conflicts).toBeGreaterThan(0);
  });
});
