import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { moveBlock } from './edit';
import { canJoin, pairRuns } from './rules';
import { validate } from './validate';
import { normalize } from '../state/normalize';
import type { SchoolData } from './types';

const withLunch = (): SchoolData => {
  const d = makeSample(SMALL_SAMPLE);
  return { ...d, settings: { ...d.settings, lunchAfter: 4 } };
};

describe('2時間続きと昼休み', () => {
  it('canJoin：昼休みの前後だけ続けられない', () => {
    expect(canJoin({ lunchAfter: 4 }, 2)).toBe(true);
    expect(canJoin({ lunchAfter: 4 }, 3)).toBe(false);
    expect(canJoin({ lunchAfter: 4 }, 4)).toBe(true);
    expect(canJoin({}, 3)).toBe(true);
  });

  it('pairRuns：続いたものを前から2つずつ組にする', () => {
    expect(pairRuns([4, 2, 3])).toEqual([[2, 3], [4]]);
    expect(pairRuns([0, 2])).toEqual([[0], [2]]);
  });

  it('自動作成は、昼休みをまたぐ2時間続きを作らない', () => {
    const d = withLunch();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
    expect(findConflicts(d, r.placements)).toEqual([]);
    for (const l of d.lessons.filter((x) => x.doubles)) {
      const ps = r.placements[l.id];
      for (const p of ps) if (p.period === 3) expect(ps.some((q) => q.day === p.day && q.period === 4), `${l.id} ${p.day}`).toBe(false);
    }
  });

  it('点検：昼休みをまたいだ2時間続きを違反として出す', () => {
    const d = withLunch();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
    const l = d.lessons.find((x) => x.doubles)!;
    // 2時間続きを、どこかの日の4・5時限目に移す（ほかの重なりは問わない）
    const ps = r.placements[l.id];
    const day = ps.find((p) => ps.some((q) => q.day === p.day && q.period === p.period + 1))!.day;
    const moved = { ...r.placements, [l.id]: [...ps.filter((p) => p.day !== day), { day, period: 3 }, { day, period: 4 }] };
    const lunch = findConflicts(d, moved).filter((c) => c.kind === 'lunch');
    expect(lunch.map((c) => c.resourceId)).toEqual([l.id]);
    // 設定を外せば違反ではない
    const off = { ...d, settings: { ...d.settings, lunchAfter: undefined } };
    expect(findConflicts(off, moved).some((c) => c.kind === 'lunch')).toBe(false);
  });

  it('手直し：昼休みをまたぐ位置へは動かせない', () => {
    const d = withLunch();
    const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
    const l = d.lessons.find((x) => x.doubles)!;
    const from = r.placements[l.id].find((p) => r.placements[l.id].some((q) => q.day === p.day && q.period === p.period + 1))!;
    const tt = { placements: r.placements, createdAt: '', conflicts: 0 };
    expect(moveBlock(d, tt, l.id, from, { day: from.day, period: 3 }).error).toMatch('昼休み');
  });

  it('点検の入力チェック：昼休みで2コマ続きがとれないと知らせる', () => {
    const d = withLunch();
    const settings = { ...d.settings, days: ['月'], periodsPerDay: [5], lunchAfter: 1 };
    // 1時限目の後が昼休みなので、続けられるのは2-3・3-4・4-5時限目。先生が3・4時限目に勤務外なら置けない
    const t = d.teachers[0];
    const data: SchoolData = {
      ...d,
      settings,
      teachers: [{ ...t, unavailable: ['0-2', '0-3'] }],
      lessons: [{ id: 'x', subjectId: d.subjects[0].id, classIds: [d.classes[0].id], teacherIds: [t.id], perWeek: 2, fixed: [], doubles: 1 }],
      meetings: [],
      timetable: undefined,
    };
    expect(validate(data).some((m) => m.message.includes('昼休み'))).toBe(true);
  });

  it('保存したファイルの昼休みの設定を読み込める', () => {
    const d = withLunch();
    expect(normalize(JSON.parse(JSON.stringify(d))).settings.lunchAfter).toBe(4);
    expect(normalize(JSON.parse(JSON.stringify({ ...d, settings: { ...d.settings, lunchAfter: 'x' } }))).settings.lunchAfter).toBeUndefined();
  });
});
