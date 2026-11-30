import { describe, expect, it } from 'vitest';
import { emptyData } from './defaults';
import { parsePaste, parseTsv } from './paste';

describe('Excel からの貼り付け', () => {
  it('タブ区切りと、" で囲んだセル内の改行を読む', () => {
    expect(parseTsv('a\tb\n"c\nd"\te\r\n')).toEqual([
      ['a', 'b'],
      ['c\nd', 'e'],
    ]);
  });

  it('教員・クラス・授業を順に取り込める', () => {
    let d = emptyData();
    const t = parsePaste('teachers', '氏名\t学年団\t担当教科\tメモ\n山田 花子\t1学年\t国語\t\n佐藤 一郎\t1学年\t保健体育・家庭\t非常勤', d);
    expect(t.count).toBe(2);
    expect(t.rows[1].note).toContain('家庭');
    d = t.apply(d);
    expect(d.teachers.map((x) => x.name)).toEqual(['山田 花子', '佐藤 一郎']);

    const c = parsePaste('classes', '1\t1-1\t通常\t山田 花子\n1\t１－２\t\t\n1\tなかよし\t特支\t田中', d);
    expect(c.count).toBe(3);
    expect(c.rows[2].note).toContain('担任');
    d = c.apply(d);
    expect(d.classes.find((x) => x.name === 'なかよし')?.kind).toBe('special');
    expect(d.classes[0].homeroomTeacherId).toBe(d.teachers[0].id);

    d = { ...d, rooms: [{ id: 'gym', name: '体育館', capacity: 2 }] };
    const l = parsePaste('lessons', '国\t1-1\t山田 花子\t4\n保健体育\t1-1・1-2\t佐藤 一郎\t3\t0\t体育館\n総合\t1年\t\t２\t\t\tC001\n理科\t1-9\t山田 花子\t3', d);
    expect(l.count).toBe(3);
    expect(l.rows[3].error).toContain('1-9');
    d = l.apply(d);
    expect(d.lessons[1].roomId).toBe('gym');
    expect(d.lessons[2].classIds.length).toBe(2); // 1年の通常学級（1-1、１－２）
    expect(d.lessons[2].perWeek).toBe(2);
    expect(d.lessons[2].code).toBe('C001');
  });

  it('すでにいる教員は加えない', () => {
    const d = parsePaste('teachers', '山田\t\t\t', emptyData()).apply(emptyData());
    expect(parsePaste('teachers', '山田\t\t\t', d).rows[0].error).toBeTruthy();
  });
});
