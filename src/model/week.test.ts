import { describe, expect, it } from 'vitest';
import { emptyData } from './defaults';
import { removeDay } from './week';
import { validate } from './validate';
import { parsePaste } from './paste';
import { toCount } from '../ui/common';

describe('曜日を消す', () => {
  it('勤務時間外・固定コマ・時間割の配置を、消した曜日の分だけ前へずらす', () => {
    const d = emptyData();
    d.teachers = [{ id: 't1', name: 'A', group: '', subjectIds: [], unavailable: ['0-0', '1-2', '3-5'], preferOff: ['2-1'] }];
    d.classes = [{ id: 'c1', grade: 1, name: '1-1', kind: 'regular' }];
    d.lessons = [{ id: 'l1', subjectId: d.subjects[0].id, classIds: ['c1'], teacherIds: ['t1'], perWeek: 2, fixed: [{ day: 0, period: 1 }, { day: 2, period: 3 }] }];
    d.timetable = { placements: { l1: [{ day: 0, period: 1 }, { day: 2, period: 3 }] }, locked: { l1: [{ day: 2, period: 3 }] }, createdAt: '', conflicts: 0 };
    const r = removeDay(d, 0); // 月曜を消す
    expect(r.settings.days).toEqual(['火', '水', '木', '金']);
    expect(r.settings.periodsPerDay).toEqual([6, 6, 6, 6]);
    expect(r.teachers[0].unavailable).toEqual(['0-2', '2-5']);
    expect(r.teachers[0].preferOff).toEqual(['1-1']);
    expect(r.lessons[0].fixed).toEqual([{ day: 1, period: 3 }]);
    expect(r.timetable?.placements.l1).toEqual([{ day: 1, period: 3 }]);
    expect(r.timetable?.locked?.l1).toEqual([{ day: 1, period: 3 }]);
  });
});

describe('数の入力', () => {
  it('小数や空の値を、範囲の中の整数にする', () => {
    expect(toCount('2.7', 0)).toBe(2);
    expect(toCount('', 1)).toBe(1);
    expect(toCount('-3', 0)).toBe(0);
    expect(toCount('15', 0, 12)).toBe(12);
  });
  it('Excel からの貼り付けで、週の回数が小数の行は取り込まない', () => {
    const d = emptyData();
    d.classes = [{ id: 'c1', grade: 1, name: '1-1', kind: 'regular' }];
    const r = parsePaste('lessons', '国語\t1-1\t\t2.5', d);
    expect(r.count).toBe(0);
    expect(r.rows[0].error).toContain('整数');
  });
});

describe('作成前の点検', () => {
  it('同じ名前の教員がいても、別の人の固定コマを重なりとして出さない', () => {
    const d = emptyData();
    const sub = d.subjects[0].id;
    d.teachers = [
      { id: 't1', name: '佐藤', group: '', subjectIds: [], unavailable: [] },
      { id: 't2', name: '佐藤', group: '', subjectIds: [], unavailable: [] },
    ];
    d.classes = [
      { id: 'c1', grade: 1, name: '1-1', kind: 'regular' },
      { id: 'c2', grade: 1, name: '1-2', kind: 'regular' },
    ];
    d.lessons = [
      { id: 'l1', subjectId: sub, classIds: ['c1'], teacherIds: ['t1'], perWeek: 1, fixed: [{ day: 0, period: 0 }] },
      { id: 'l2', subjectId: sub, classIds: ['c2'], teacherIds: ['t2'], perWeek: 1, fixed: [{ day: 0, period: 0 }] },
    ];
    expect(validate(d).filter((i) => i.message.includes('重なって'))).toEqual([]);
  });
  it('週の外に残った勤務時間外は、勤務できるコマの計算に入れない', () => {
    const d = emptyData();
    d.teachers = [{ id: 't1', name: 'A', group: '', subjectIds: [], unavailable: ['0-9', '7-0'] }];
    d.meetings = [{ id: 'm1', name: '会議', short: '会', teacherIds: ['t1'], perWeek: 29, fixed: [] }];
    expect(validate(d).filter((i) => i.level === 'error')).toEqual([]);
  });
});
