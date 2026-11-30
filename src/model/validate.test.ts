import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { validate } from './validate';

describe('作成前の点検', () => {
  it('サンプルには矛盾がない', () => {
    expect(validate(makeSample(SMALL_SAMPLE)).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('勤務時間外に固定したコマと、勤務できるコマを超える担当を知らせる', () => {
    const d = makeSample(SMALL_SAMPLE);
    const l = d.lessons.find((x) => x.teacherIds.length === 1)!;
    const t = d.teachers.find((x) => x.id === l.teacherIds[0])!;
    t.unavailable = ['0-0'];
    l.fixed = [{ day: 0, period: 0 }];
    const msgs = validate(d).map((i) => i.message).join('\n');
    expect(msgs).toContain('勤務時間外');
    t.unavailable = Array.from({ length: 25 }, (_, i) => `${1 + Math.floor(i / 6)}-${i % 6}`);
    expect(validate(d).some((i) => i.level === 'error' && i.message.includes('超えています'))).toBe(true);
  });
});
