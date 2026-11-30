import { describe, expect, it } from 'vitest';
import { LARGE_SAMPLE, SMALL_SAMPLE, makeSample } from '../model/sample';
import { solve } from './solver';
import { findConflicts } from './conflicts';
import { findSoftViolations } from './soft';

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
    const r = solve(d, { timeLimitMs: 170000, softTimeMs: 2000 });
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

/** 探索の途中の確かめ（256回に1度）を n 回したら止める。時間に左右されずに同じ結果になる。 */
const stopAfterChecks = (n: number) => {
  let checks = 0;
  return () => ++checks > n;
};

describe('第2段階の条件', () => {
  const small = () => makeSample(SMALL_SAMPLE);
  it('特別教室の定員を超えない', () => {
    const d = small();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 500 });
    expect(r.conflicts).toBe(0);
    for (const room of d.rooms) {
      const at = new Map<string, number>();
      for (const l of d.lessons.filter((x) => x.roomId === room.id)) for (const p of r.placements[l.id]) at.set(`${p.day}-${p.period}`, (at.get(`${p.day}-${p.period}`) ?? 0) + 1);
      for (const n of at.values()) expect(n).toBeLessThanOrEqual(room.capacity);
    }
  });
  it('2時間続きは同じ日の続いた2コマに入る', () => {
    const d = small();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 500 });
    const tech = d.lessons.filter((l) => (l.doubles ?? 0) > 0);
    expect(tech.length).toBeGreaterThan(0);
    for (const l of tech) {
      const ps = r.placements[l.id];
      expect(ps.length).toBe(l.perWeek);
      const pairs = ps.filter((p) => ps.some((q) => q.day === p.day && q.period === p.period + 1)).length;
      expect(pairs).toBeGreaterThanOrEqual(l.doubles!);
    }
  });
  it('固定した2コマは2時間続きとしてそのまま置かれる', () => {
    const d = small();
    const l = d.lessons.find((x) => x.doubles)!;
    l.fixed = [{ day: 2, period: 4 }, { day: 2, period: 5 }];
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 500 });
    expect(r.conflicts).toBe(0);
    expect(r.placements[l.id]).toEqual(expect.arrayContaining(l.fixed));
  });
  it('できれば守る条件の違反を減らし、点数は点検結果と一致する', () => {
    const d = small();
    const off = structuredClone(d);
    for (const k of ['maxPerDay', 'maxConsecutive', 'spread', 'prefer'] as const) off.soft[k].on = false;
    const before = findSoftViolations(d, solve(off, { timeLimitMs: 20000 }).placements).total;
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 3000 });
    expect(r.conflicts).toBe(0);
    expect(r.softPenalty).toBe(findSoftViolations(d, r.placements).total);
    expect(r.softPenalty).toBeLessThan(before / 2);
  });
  it('教科の午前希望（重要度 高）はほぼ守られる', () => {
    const d = small();
    d.soft.prefer.importance = 'high';
    // 時間ではなく探索の回数で打ち切り、ほかのテストと同時に動いて遅くなっても結果が変わらないようにする
    const r = solve(d, { timeLimitMs: 120000, softTimeMs: 120000, shouldStop: stopAfterChecks(100) });
    const prefer = findSoftViolations(d, r.placements).list.filter((v) => v.kind === 'prefer');
    expect(prefer.length).toBeLessThanOrEqual(1);
  });
  it('交流授業：特別支援学級が通常学級の体育に同じ時間で入る', () => {
    const d = small();
    const pe = d.lessons.find((l) => l.subjectId === 'pe' && l.classIds.some((c) => c.startsWith('s')))!;
    expect(pe.classIds.length).toBe(3);
  });
});

describe('教員のできれば空けたいコマと、教科を入れない時限', () => {
  it('重要度「高」なら守られる方へ寄り、点検の数え方と一致する', () => {
    const d = makeSample(SMALL_SAMPLE);
    // 最初の教員の水曜午後を空けたい。英語は6時限目に入れない
    const t0 = d.teachers.find((t) => t.unavailable.length === 0)!;
    t0.preferOff = ['2-4', '2-5'];
    const pe = d.subjects.find((x) => x.name === '英語')!;
    pe.avoidPeriods = [5];
    d.soft = { ...d.soft, teacherOff: { on: true, importance: 'high' }, avoidPeriod: { on: true, importance: 'high' } };
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 3000, seed: 7 });
    expect(r.conflicts).toBe(0);
    const v = findSoftViolations(d, r.placements);
    expect(v.total).toBe(r.softPenalty);
    const off = v.list.filter((x) => x.kind === 'teacherOff').reduce((a, x) => a + x.amount, 0);
    const avoid = v.list.filter((x) => x.kind === 'avoidPeriod').reduce((a, x) => a + x.amount, 0);
    expect(off).toBe(0);
    // 条件を切ったときより、6時限目の英語が少ない
    const r0 = solve({ ...d, soft: { ...d.soft, avoidPeriod: { on: false, importance: 'high' } } }, { timeLimitMs: 20000, softTimeMs: 3000, seed: 7 });
    const avoid0 = r0.placements && d.lessons.filter((l) => l.subjectId === pe.id).reduce((a, l) => a + (r0.placements[l.id] ?? []).filter((p) => p.period === 5).length, 0);
        expect(avoid0).toBeGreaterThan(0);
    expect(avoid).toBeLessThan(avoid0);
  });
});
