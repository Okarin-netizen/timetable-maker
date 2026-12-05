// ver0.11.0 で足した機能（隔週・前期後期、曜日の条件、授業を詰める先生、まとめて作る、先生ごとのようす）のテスト。
import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import type { Lesson, SchoolData } from './types';
import { overloaded, partMask, sameDayOkByPart, slotLoad } from './rules';
import { findConflicts } from '../solver/conflicts';
import { findSoftViolations, packAmount } from '../solver/soft';
import { solve } from '../solver/solver';
import { buildLessons, copyLessonsFromClass, regularClassesOf, templateRows } from './bulkLessons';
import { teacherStats } from './teacherStats';
import { validate } from './validate';
import { classHours } from '../ui/common';

describe('隔週・前期後期の区分', () => {
  it('A週とB週、前期と後期は重ならず、毎週の授業とは重なる', () => {
    expect(overloaded([partMask('weekA'), partMask('weekB')])).toBe(false);
    expect(overloaded([partMask('term1'), partMask('term2')])).toBe(false);
    expect(overloaded([partMask(), partMask('weekA')])).toBe(true);
    expect(overloaded([partMask('weekA'), partMask('weekA')])).toBe(true);
    // A週と前期は「A週の前期」で重なる
    expect(overloaded([partMask('weekA'), partMask('term1')])).toBe(true);
    // 特別教室の使える数が2なら、毎週2つまで
    expect(overloaded([partMask(), partMask()], 2)).toBe(false);
    expect(overloaded([partMask(), partMask(), partMask('weekB')], 2)).toBe(true);
  });
  it('コマ数は、A週とB週を組み合わせた数で数える', () => {
    expect(slotLoad([{ perWeek: 3 }, { perWeek: 1, part: 'weekA' }, { perWeek: 1, part: 'weekB' }])).toBe(4);
    expect(slotLoad([{ perWeek: 1, part: 'weekA' }, { perWeek: 2, part: 'weekB' }])).toBe(2);
    expect(slotLoad([{ perWeek: 1, part: 'term1' }, { perWeek: 1, part: 'weekA' }])).toBe(2);
  });
  it('同じ日に2回は、区分ごとに確かめる', () => {
    const no = () => false;
    expect(sameDayOkByPart([{ id: 'a', period: 0, mask: partMask('weekA') }, { id: 'b', period: 3, mask: partMask('weekB') }], no)).toBe(true);
    expect(sameDayOkByPart([{ id: 'a', period: 0, mask: partMask() }, { id: 'b', period: 3, mask: partMask('weekB') }], no)).toBe(false);
  });
});

/** サンプルの 1-1 の国語を1回減らし、音楽A週・美術B週を1回ずつ足す（週29コマのまま）。 */
function withAlternating(): { d: SchoolData; a: Lesson; b: Lesson } {
  const d = makeSample(SMALL_SAMPLE);
  const c11 = d.classes.find((c) => c.name === '1-1')!;
  const only = (l: Lesson) => l.classIds.length === 1 && l.classIds[0] === c11.id;
  const jpn = d.lessons.find((l) => only(l) && l.subjectId === 'jpn')!;
  const mus = d.lessons.find((l) => l.subjectId === 'mus' && l.classIds.includes(c11.id))!;
  const art = d.lessons.find((l) => l.subjectId === 'art' && l.classIds.includes(c11.id))!;
  const a: Lesson = { id: 'altA', subjectId: 'mus', classIds: [c11.id], teacherIds: mus.teacherIds, perWeek: 1, fixed: [], roomId: mus.roomId, part: 'weekA' };
  const b: Lesson = { id: 'altB', subjectId: 'art', classIds: [c11.id], teacherIds: art.teacherIds, perWeek: 1, fixed: [], roomId: art.roomId, part: 'weekB' };
  d.lessons = d.lessons.map((l) => (l.id === jpn.id ? { ...l, perWeek: l.perWeek - 1 } : l));
  d.lessons.push(a, b);
  return { d, a, b };
}

describe('隔週の授業の自動作成と点検', () => {
  it('クラスの週のコマ数は29のまま、点検にも矛盾が出ない', () => {
    const { d } = withAlternating();
    const c11 = d.classes.find((c) => c.name === '1-1')!;
    expect(classHours(d).get(c11.id)).toBe(29);
    expect(validate(d).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('A週とB週の授業は同じコマに組み合わさり、重なりなしで作れる', () => {
    const { d, a, b } = withAlternating();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
    expect(r.conflicts).toBe(0);
    expect(findConflicts(d, r.placements)).toEqual([]);
    // 1-1 は週29コマちょうどなので、A週とB週は同じコマに入るしかない
    expect(r.placements[a.id]).toEqual(r.placements[b.id]);
  });
  it('毎週の授業と同じコマにあれば重なりになる', () => {
    const { d, a } = withAlternating();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
    const c11 = d.classes.find((c) => c.name === '1-1')!;
    const other = d.lessons.find((l) => !l.part && l.classIds.length === 1 && l.classIds[0] === c11.id)!;
    const placements = { ...r.placements, [a.id]: [r.placements[other.id][0]] };
    expect(findConflicts(d, placements).some((c) => c.kind === 'class' && c.resourceId === c11.id)).toBe(true);
  });
});

describe('教科を入れない曜日', () => {
  it('点検で数え、重要度「高」なら自動作成でほとんど入らない', () => {
    const d = makeSample(SMALL_SAMPLE);
    d.subjects = d.subjects.map((s) => (s.id === 'mus' || s.id === 'art' ? { ...s, avoidDays: [0] } : s));
    d.soft = { ...d.soft, avoidDay: { on: true, importance: 'high' } };
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 3000 });
    expect(r.conflicts).toBe(0);
    const v = findSoftViolations(d, r.placements);
    expect(v.total).toBe(r.softPenalty);
    const onMonday = d.lessons.filter((l) => l.subjectId === 'mus' || l.subjectId === 'art').flatMap((l) => r.placements[l.id]).filter((p) => p.day === 0).length;
    expect(onMonday).toBeLessThanOrEqual(2);
  });
});

describe('授業を詰める先生', () => {
  it('空きコマと1コマだけの日を数える', () => {
    expect(packAmount([1, 0, 1, 1, 0, 0])).toEqual({ gaps: 1, single: false });
    expect(packAmount([0, 0, 1, 0, 0, 0])).toEqual({ gaps: 0, single: true });
    expect(packAmount([0, 0, 0, 0, 0, 0])).toEqual({ gaps: 0, single: false });
  });
  it('自動作成の点数と点検の数え方が一致し、詰める前より減る', () => {
    const base = makeSample(SMALL_SAMPLE);
    const part = base.teachers.find((t) => t.unavailable.length > 0)!;
    const d: SchoolData = { ...base, teachers: base.teachers.map((t) => (t.id === part.id ? { ...t, pack: true } : t)), soft: { ...base.soft, pack: { on: true, importance: 'high' } } };
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 3000 });
    expect(r.conflicts).toBe(0);
    const v = findSoftViolations(d, r.placements);
    expect(v.total).toBe(r.softPenalty);
    const packed = v.list.filter((x) => x.kind === 'pack').reduce((a, x) => a + x.amount, 0);
    // 詰めない条件で作ったときの、同じ先生の空きコマなど
    const r0 = solve({ ...d, soft: { ...d.soft, pack: { on: false, importance: 'high' } } }, { timeLimitMs: 20000, softTimeMs: 3000 });
    const loose = findSoftViolations(d, r0.placements).list.filter((x) => x.kind === 'pack').reduce((a, x) => a + x.amount, 0);
    expect(packed).toBeLessThanOrEqual(loose);
  });
});

describe('学年でまとめて作る', () => {
  it('中学校の標準時数のひな形は、どの学年も週29コマ', () => {
    const d = makeSample(SMALL_SAMPLE);
    for (const g of [1, 2, 3]) {
      const rows = templateRows(d, g, regularClassesOf(d, g));
      expect(slotLoad(rows), `${g}年`).toBe(29);
    }
  });
  it('学年一斉の行は1つの授業、ほかはクラスごとに作り、担当は専科の合う先生から入る', () => {
    const d = makeSample(SMALL_SAMPLE);
    const cs = regularClassesOf(d, 2);
    const rows = templateRows(d, 2, cs);
    const made = buildLessons(rows, cs);
    const together = rows.filter((r) => r.together).length;
    expect(made.length).toBe(together + (rows.length - together) * cs.length);
    const math = made.filter((l) => l.subjectId === 'math');
    expect(math.length).toBe(cs.length);
    for (const l of math) expect(d.teachers.find((t) => t.id === l.teacherIds[0])?.subjectIds).toContain('math');
    const moral = made.find((l) => l.subjectId === 'moral')!;
    expect(moral.classIds.length).toBe(cs.length);
  });
  it('ほかのクラスから写すと、そのクラスだけの授業がクラスを入れ替えて増える', () => {
    const d = makeSample(SMALL_SAMPLE);
    const [from, to] = regularClassesOf(d, 1);
    const r = copyLessonsFromClass(d, from.id, to.id);
    const single = d.lessons.filter((l) => l.classIds.length === 1 && l.classIds[0] === from.id);
    expect(r.lessons.length).toBe(single.length);
    expect(r.lessons.every((l) => l.classIds.length === 1 && l.classIds[0] === to.id && l.fixed.length === 0)).toBe(true);
    expect(r.skipped).toBe(d.lessons.filter((l) => l.classIds.includes(from.id)).length - single.length);
  });
});

describe('先生ごとのようす', () => {
  it('時数・1日の最大・空きコマを数える', () => {
    const d = makeSample(SMALL_SAMPLE);
    const t = d.teachers[0];
    const l1: Lesson = { id: 'x1', subjectId: 'jpn', classIds: [d.classes[0].id], teacherIds: [t.id], perWeek: 3, fixed: [] };
    const data: SchoolData = { ...d, lessons: [l1], meetings: [] };
    const st = teacherStats(data, { x1: [{ day: 1, period: 0 }, { day: 1, period: 3 }, { day: 2, period: 5 }] }).find((x) => x.teacher.id === t.id)!;
    expect(st.lessons).toBe(3);
    expect(st.maxDay).toBe(2);
    expect(st.gaps).toBe(2);
    expect(st.lastPeriod).toBe(1);
    expect(st.singleDays).toBe(1);
    expect(st.perDay).toEqual([0, 2, 1, 0, 0]);
  });
});
