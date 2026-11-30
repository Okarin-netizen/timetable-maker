import { describe, expect, it } from 'vitest';
import { LARGE_SAMPLE, SMALL_SAMPLE, makeSample } from '../model/sample';
import { solve, findConflicts } from './solver';

function summary(opts: typeof SMALL_SAMPLE) {
  const d = makeSample(opts);
  const slots = d.settings.periodsPerDay.reduce((a, b) => a + b, 0);
  const load: Record<string, number> = {};
  for (const l of d.lessons) for (const t of l.teacherIds) load[t] = (load[t] ?? 0) + l.perWeek;
  for (const m of d.meetings) for (const t of m.teacherIds) load[t] = (load[t] ?? 0) + m.perWeek;
  const classHours: Record<string, number> = {};
  for (const l of d.lessons) for (const c of l.classIds) classHours[c] = (classHours[c] ?? 0) + l.perWeek;
  return { d, slots, load, classHours };
}

describe('サンプルデータ', () => {
  for (const [name, o] of [['小', SMALL_SAMPLE], ['大', LARGE_SAMPLE]] as const) {
    it(`${name}規模：クラスの週時数がコマ数と一致し、教員の負担が勤務可能コマ以内`, () => {
      const { d, slots, load, classHours } = summary(o);
      for (const c of d.classes) expect(classHours[c.id], c.name).toBe(slots);
      for (const t of d.teachers) expect(load[t.id] ?? 0, t.name).toBeLessThanOrEqual(slots - t.unavailable.length);
    });
  }
  it('大規模は40クラス・教員80名', () => {
    const d = makeSample(LARGE_SAMPLE);
    expect(d.classes.length).toBe(40);
    expect(d.teachers.length).toBe(80);
  });
});

describe('自動作成', () => {
  it('小規模で重なりのない時間割ができる', () => {
    const d = makeSample(SMALL_SAMPLE);
    const r = solve(d, { timeLimitMs: 20000 });
    expect(r.conflicts).toBe(0);
    expect(findConflicts(d, r.placements)).toEqual([]);
  });
  it('大規模（40クラス・教員80名）で3分以内に重なりのない時間割ができる', () => {
    const d = makeSample(LARGE_SAMPLE);
    const r = solve(d, { timeLimitMs: 170000 });
    console.log(`大規模: ${r.elapsedMs}ms, ${r.iterations}回, 違反${r.conflicts}`);
    expect(r.conflicts).toBe(0);
    expect(findConflicts(d, r.placements)).toEqual([]);
  }, 180000);
});

describe('会議と固定コマ', () => {
  it('固定した会議と授業は指定どおりに置かれ、会議の参加者に授業が重ならない', () => {
    const d = makeSample(SMALL_SAMPLE);
    d.meetings[0].fixed = [{ day: 1, period: 5 }];
    d.lessons[0].fixed = [{ day: 0, period: 0 }];
    const r = solve(d, { timeLimitMs: 20000 });
    expect(r.conflicts).toBe(0);
    expect(r.placements[d.meetings[0].id]).toEqual([{ day: 1, period: 5 }]);
    expect(r.placements[d.lessons[0].id]).toContainEqual({ day: 0, period: 0 });
  });
});
