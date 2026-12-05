import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { encodeChoice, parseChoice, planDay, proposeDayChanges } from './dayChange';
import type { Lesson, SlotPos } from './types';
import { emptyData } from './defaults';

describe('日々の授業変更', () => {
  const d = makeSample(SMALL_SAMPLE);
  const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
  const pl = r.placements;
  const day = 1;
  // 授業の多い先生を、午前（1〜3時限）だけいないことにする
  const t = d.teachers.find((x) => d.lessons.filter((l) => l.teacherIds.includes(x.id) && (pl[l.id] ?? []).some((p) => p.day === day && p.period < 3)).length >= 2)!;
  const absent = [0, 1, 2];
  const res = proposeDayChanges(d, pl, day, [{ teacherId: t.id, periods: absent }]);

  it('いない時限のその先生の授業がすべて挙がる', () => {
    const expected = d.lessons.flatMap((l) => (l.teacherIds.includes(t.id) ? (pl[l.id] ?? []).filter((p) => p.day === day && absent.includes(p.period)).map((p) => `${l.id}|${p.period}`) : []));
    expect(res.lessons.map((a) => `${a.lessonId}|${a.period}`).sort()).toEqual(expected.sort());
  });

  it('交換の案は、入れ替えても重なりができず、いない先生は戻っている時限に移る', () => {
    const base = findConflicts(d, pl).length;
    for (const a of res.lessons) {
      for (const o of a.swaps) {
        expect(absent.includes(o.period)).toBe(false);
        const next: Record<string, SlotPos[]> = { ...pl };
        next[a.lessonId] = pl[a.lessonId].map((p) => (p.day === day && p.period === a.period ? { day, period: o.period } : p));
        next[o.lessonId] = pl[o.lessonId].map((p) => (p.day === day && p.period === o.period ? { day, period: a.period } : p));
        expect(findConflicts(d, next).filter((c) => c.kind !== 'sameDay').length).toBeLessThanOrEqual(base);
      }
    }
  });

  it('補欠の案は、その時限に空いている先生だけ', () => {
    for (const a of res.lessons) {
      for (const s of a.subs) {
        expect(s.teacherId).not.toBe(t.id);
        const busy = [...d.lessons, ...d.meetings].some((x) => x.teacherIds.includes(s.teacherId) && (pl[x.id] ?? []).some((p) => p.day === day && p.period === a.period));
        expect(busy).toBe(false);
      }
    }
  });
});

describe('授業変更の選択を、ほかの行と突き合わせる', () => {
  // 1組だけの小さな学校。月曜（day 0）の1〜5時限
  const d = emptyData();
  const sub = d.subjects[0].id;
  d.classes = [{ id: 'c1', grade: 1, name: '1-1', kind: 'regular' }];
  const teacher = (id: string) => ({ id, name: id, group: '', subjectIds: [sub], unavailable: [] });
  d.teachers = ['X', 'Y', 'S', 'T', 'U'].map(teacher);
  const lesson = (id: string, t: string, extra: Partial<Lesson> = {}): Lesson => ({ id, subjectId: sub, classIds: ['c1'], teacherIds: [t], perWeek: 2, fixed: [], ...extra });
  d.lessons = [lesson('A', 'X'), lesson('B', 'Y'), lesson('C', 'T'), lesson('D', 'U', { doubles: 1 })];
  const pl: Record<string, SlotPos[]> = {
    A: [{ day: 0, period: 0 }],
    C: [{ day: 0, period: 1 }],
    D: [{ day: 0, period: 2 }, { day: 0, period: 3 }],
    B: [{ day: 0, period: 4 }],
  };

  it('2時間続きのコマは交換に使わない', () => {
    const res = proposeDayChanges(d, pl, 0, [{ teacherId: 'X', periods: [0] }, { teacherId: 'U', periods: [2] }]);
    const a = res.lessons.find((x) => x.lessonId === 'A')!;
    expect(a.swaps.map((o) => o.lessonId).sort()).toEqual(['B', 'C']);
    expect(res.lessons.find((x) => x.lessonId === 'D')!.swaps).toEqual([]);
  });

  it('同じ先生を同じ時限の2つの行で選べない（補欠どうし、交換で入ってくる先生と補欠）', () => {
    // 2組の E（Y 先生）も1時限。X と Y が1時限にいない
    const d2 = { ...d, classes: [...d.classes, { id: 'c2', grade: 1, name: '1-2', kind: 'regular' as const }], lessons: [...d.lessons, { ...lesson('E', 'Y'), classIds: ['c2'] }] };
    const pl2 = { ...pl, E: [{ day: 0, period: 0 }] };
    const res = proposeDayChanges(d2, pl2, 0, [{ teacherId: 'X', periods: [0] }, { teacherId: 'Y', periods: [0] }]);
    expect(res.lessons.find((x) => x.lessonId === 'E')!.subs.some((o) => o.teacherId === 'S')).toBe(true);
    const plan = planDay(d2, res.lessons, { 'A|0': 'sub:S' });
    expect(plan.conflicts('E|0', { kind: 'sub', teacherId: 'S' })).toBe(true);
    expect(plan.conflicts('E|0', { kind: 'sub', teacherId: 'T' })).toBe(false);
    // A を2時限の C（T 先生）と入れ替えると、T 先生は1時限に入るので E の補欠に選べない
    const plan2 = planDay(d2, res.lessons, { 'A|0': 'swap:C:1' });
    expect(plan2.chosen.get('A|0')).toEqual({ kind: 'swap', lessonId: 'C', period: 1 });
    expect(plan2.conflicts('E|0', { kind: 'sub', teacherId: 'T' })).toBe(true);
    // 保存してあった選択どうしがぶつかっていれば、早い行を残す
    const plan3 = planDay(d2, res.lessons, { 'A|0': 'sub:S', 'E|0': 'sub:S' });
    expect([...plan3.chosen.keys()]).toEqual(['A|0']);
  });

  it('いない先生どうしの授業を交換すると、相手の行も片付き、相手の行で別の選択はできない', () => {
    const res = proposeDayChanges(d, pl, 0, [{ teacherId: 'X', periods: [0] }, { teacherId: 'Y', periods: [4] }]);
    const plan = planDay(d, res.lessons, { 'A|0': 'swap:B:4', 'B|4': 'self' });
    expect(plan.chosen.get('A|0')?.kind).toBe('swap');
    expect(plan.coveredBy.get('B|4')).toBe('A|0');
    expect(plan.chosen.has('B|4')).toBe(false);
    // 先に相手の行で選んでいれば、その授業との交換は選べない
    const plan2 = planDay(d, res.lessons, { 'B|4': 'self' });
    expect(plan2.conflicts('A|0', { kind: 'swap', lessonId: 'B', period: 4 })).toBe(true);
  });

  it('時間割を作り直した後などの、案の一覧にない古い選択は使わない', () => {
    const res = proposeDayChanges(d, pl, 0, [{ teacherId: 'X', periods: [0] }]);
    const plan = planDay(d, res.lessons, { 'A|0': 'swap:Z:3', 'Q|1': 'self' });
    expect(plan.chosen.size).toBe(0);
    expect(planDay(d, res.lessons, { 'A|0': 'rest' }).chosen.size).toBe(0); // 担当が1人なので「ほかの担当だけで」は選べない
  });

  it('選択の文字列を読み書きできる（id に「:」があっても）', () => {
    for (const c of [{ kind: 'swap', lessonId: 'les:1', period: 3 }, { kind: 'sub', teacherId: 't1' }, { kind: 'rest' }, { kind: 'self' }] as const) {
      expect(parseChoice(encodeChoice(c))).toEqual(c);
    }
    expect(parseChoice('swap:x')).toBeUndefined();
    expect(parseChoice('')).toBeUndefined();
  });
});
