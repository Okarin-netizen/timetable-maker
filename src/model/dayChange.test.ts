import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { proposeDayChanges } from './dayChange';
import type { SlotPos } from './types';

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
