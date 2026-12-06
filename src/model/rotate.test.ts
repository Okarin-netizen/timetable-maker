import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { rotationOf, rotationStep } from './rules';
import { buildCellIndex, cellKey } from '../ui/cells';
import { validate } from './validate';
import { normalize } from '../state/normalize';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import type { Lesson, SchoolData } from './types';

/** 1-1 と 2-1 の技家を、技術（T）と家庭（K）の先生で入れ違いにする。 */
function setup(extra: Partial<Lesson> = {}) {
  const d = makeSample(SMALL_SAMPLE);
  const [a, b] = [d.classes.find((c) => c.grade === 1)!, d.classes.find((c) => c.grade === 2)!];
  const [T, K] = d.teachers;
  const lesson: Lesson = { id: 'rot', subjectId: d.subjects[0].id, classIds: [a.id, b.id], teacherIds: [T.id, K.id], perWeek: 2, doubles: 1, fixed: [], rotate: { [T.id]: a.id, [K.id]: b.id }, ...extra };
  const data: SchoolData = { ...d, lessons: [lesson], meetings: [], timetable: { placements: { rot: [{ day: 1, period: 2 }, { day: 1, period: 3 }] }, createdAt: '', conflicts: 0 } };
  return { data, a, b, T, K, lesson };
}

describe('入れ違いの授業', () => {
  it('rotationOf：形が合うときだけ先生ごとの受け持ちを返す', () => {
    const { lesson, a, b, T, K } = setup();
    expect(rotationOf(lesson)).toEqual([
      { teacher: T.id, first: a.id, second: b.id },
      { teacher: K.id, first: b.id, second: a.id },
    ]);
    expect(rotationOf({ ...lesson, doubles: 0 })).toBeNull();
    expect(rotationOf({ ...lesson, rotate: { [T.id]: a.id, [K.id]: a.id } })).toBeNull();
  });

  it('rotationStep：2時間続きの何時間目か', () => {
    expect(rotationStep([2, 3], 2)).toBe(1);
    expect(rotationStep([2, 3], 3)).toBe(2);
    expect(rotationStep([0, 2, 3], 0)).toBe(0);
  });

  it('表：技術は 1-1→2-1、家庭は 2-1→1-1 と出る', () => {
    const { data, a, b, T, K } = setup();
    const idx = buildCellIndex(data);
    const p1 = { day: 1, period: 2 };
    const p2 = { day: 1, period: 3 };
    expect(idx.byTeacher.get(cellKey(T.id, p1))![0].top).toBe(a.name);
    expect(idx.byTeacher.get(cellKey(T.id, p2))![0].top).toBe(b.name);
    expect(idx.byTeacher.get(cellKey(K.id, p1))![0].top).toBe(b.name);
    expect(idx.byTeacher.get(cellKey(K.id, p2))![0].top).toBe(a.name);
    expect(idx.byClass.get(cellKey(a.id, p1))![0].bottom).toBe(T.name);
    expect(idx.byClass.get(cellKey(a.id, p2))![0].bottom).toBe(K.name);
    expect(idx.byClass.get(cellKey(b.id, p1))).toHaveLength(1);
  });

  it('自動作成：2クラス・2人がそろって同じ日の続いた2コマに入り、重なりがない', () => {
    const { data } = setup();
    const r = solve({ ...data, timetable: undefined }, { timeLimitMs: 3000, softTimeMs: 100 });
    const ps = r.placements.rot;
    expect(ps).toHaveLength(2);
    expect(ps[0].day).toBe(ps[1].day);
    expect(ps[1].period - ps[0].period).toBe(1);
    expect(findConflicts(data, r.placements)).toEqual([]);
  });

  it('点検：形が合わないと知らせる', () => {
    const { data } = setup({ doubles: 0 });
    expect(validate(data).some((m) => m.message.includes('入れ違い'))).toBe(true);
  });

  it('保存したファイルから読み込める', () => {
    const { data, T, a } = setup();
    expect(normalize(JSON.parse(JSON.stringify(data))).lessons[0].rotate?.[T.id]).toBe(a.id);
  });
});
