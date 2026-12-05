import { describe, expect, it } from 'vitest';
import { normalize } from './normalize';
import { makeSample, SMALL_SAMPLE } from '../model/sample';
import { saveDraft } from '../model/drafts';

const roundTrip = (x: unknown) => JSON.parse(JSON.stringify(x));

describe('読み込んだデータの確かめ', () => {
  it('このアプリで保存したデータは、そのまま通る', () => {
    const d = saveDraft({ ...makeSample(SMALL_SAMPLE), timetable: { placements: { a: [{ day: 0, period: 1 }] }, createdAt: 'x', conflicts: 0, locked: { a: [{ day: 0, period: 1 }] } } }, '案A');
    expect(roundTrip(normalize(roundTrip(d)))).toEqual(roundTrip(d));
  });

  it('時間割のデータでなければ断る', () => {
    expect(() => normalize(null)).toThrow();
    expect(() => normalize([])).toThrow();
    expect(() => normalize({ version: 2, settings: {} })).toThrow();
  });

  it('形の合わない項目は外すか既定の値にし、画面が動かなくならないようにする', () => {
    const d = normalize({
      version: 1,
      settings: { days: ['月', '火', 3], periodsPerDay: [6, 'x', 999] },
      teachers: [null, 'a', { id: 't1', name: 5, subjectIds: 'x', unavailable: ['0-1', 2] }],
      lessons: [{ id: 'l1', classIds: [1, 'c1'], perWeek: -3, fixed: [{ day: 0, period: 0 }, { day: 'x' }, null] }],
      meetings: { id: 'm' },
      timetable: { placements: { l1: [{ day: 0, period: 0 }, 'bad'] } },
      soft: { maxPerDay: null, spread: { on: false } },
      drafts: [{ id: 'd1' }, { id: 'd2', timetable: { placements: {} } }],
    });
    expect(d.settings.days).toEqual(['月', '火']);
    expect(d.settings.periodsPerDay).toEqual([6, 6]);
    expect(d.teachers).toEqual([expect.objectContaining({ id: 't1', name: '', subjectIds: [], unavailable: ['0-1'] })]);
    expect(d.lessons[0]).toEqual(expect.objectContaining({ classIds: ['c1'], teacherIds: [], perWeek: 0, fixed: [{ day: 0, period: 0 }] }));
    expect(d.meetings).toEqual([]);
    expect(d.timetable?.placements.l1).toEqual([{ day: 0, period: 0 }]);
    expect(d.soft.maxPerDay.limit).toBe(5);
    expect(d.soft.spread).toEqual({ on: false, importance: 'low' });
    expect(d.drafts!.map((x) => x.id)).toEqual(['d2']);
  });
});
