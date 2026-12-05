import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from '../model/sample';
import { solve } from '../solver/solver';
import { timetableSheets, timetableXlsx, hueFill } from './timetableXlsx';
import { buildXlsx } from './xlsx';

/** 無圧縮 zip の中身を取り出す（テスト用）。 */
function unzip(b: Uint8Array): Map<string, string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = new Map<string, string>();
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const size = v.getUint32(p + 18, true);
    const nlen = v.getUint16(p + 26, true);
    const name = new TextDecoder().decode(b.subarray(p + 30, p + 30 + nlen));
    out.set(name, new TextDecoder().decode(b.subarray(p + 30 + nlen, p + 30 + nlen + size)));
    p += 30 + nlen + size;
  }
  return out;
}

describe('Excel 書き出し', () => {
  const d = makeSample(SMALL_SAMPLE);
  const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
  d.timetable = { placements: r.placements, createdAt: '', conflicts: 0 };

  it('4枚のシートを持つ xlsx になる', () => {
    const files = unzip(timetableXlsx(d));
    expect([...files.keys()]).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet4.xml']));
    const wb = files.get('xl/workbook.xml')!;
    for (const n of ['全体表', 'クラス一覧', '教員別', 'クラス別']) expect(wb).toContain(`name="${n}"`);
    expect(files.get('xl/worksheets/sheet1.xml')).toContain('paperSize="8"');
  });

  it('全体表は教員ごとに2段で、置いた授業がすべて入る', () => {
    const [overview] = timetableSheets(d);
    expect(overview.rows.length).toBe(3 + d.teachers.length * 2);
    const cells = overview.rows.slice(3).flat().filter((c) => typeof c.v === 'string' && c.v !== '').length;
    expect(cells).toBeGreaterThan(d.teachers.length);
  });

  it('XML に書けない制御文字は外し、記号はエスケープする', () => {
    const files = unzip(buildXlsx([{ name: 'A&B', rows: [[{ v: '国\u0001語<1>\t"x"' }]] }]));
    const sheet = files.get('xl/worksheets/sheet1.xml')!;
    expect(sheet).toContain('国語&lt;1&gt;\t&quot;x&quot;');
    expect(sheet).not.toContain('\u0001');
    expect(files.get('xl/workbook.xml')).toContain('name="A&amp;B"');
  });

  it('色相から薄い色を作る', () => {
    expect(hueFill(0)).toMatch(/^F[0-9A-F]{5}$/);
    expect(hueFill(undefined)).toBeUndefined();
  });
});
