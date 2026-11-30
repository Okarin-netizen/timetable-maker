import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { importGrid, importPrevious, mergeData } from './importer';
import { emptyData } from './defaults';

describe('分担して入力したファイルを合わせる', () => {
  it('ないものだけを加え、同じものは二重にしない', () => {
    const full = makeSample(SMALL_SAMPLE);
    // 1年の担当と2・3年の担当に分けたつもり
    const g1 = new Set(full.classes.filter((c) => c.grade === 1).map((c) => c.id));
    const a = { ...full, lessons: full.lessons.filter((l) => l.classIds.some((c) => g1.has(c))) };
    const b = { ...full, lessons: full.lessons.filter((l) => !l.classIds.some((c) => g1.has(c))) };
    const { data, summary } = mergeData(a, b);
    expect(data.lessons.length).toBe(full.lessons.length);
    expect(summary.added.lessons).toBe(b.lessons.length);
    expect(summary.skipped.teachers).toBe(full.teachers.length);
    expect(data.teachers.length).toBe(full.teachers.length);
    // もう一度合わせても増えない
    const again = mergeData(data, b);
    expect(again.summary.added.lessons).toBe(0);
    expect(again.data.lessons.length).toBe(full.lessons.length);
  });

  it('相手にしかない教員やクラスは加え、授業のつながりを付け直す', () => {
    const full = makeSample(SMALL_SAMPLE);
    const { data, summary } = mergeData(emptyData(), full);
    expect(summary.added.teachers).toBe(full.teachers.length);
    expect(data.lessons.every((l) => l.classIds.every((c) => data.classes.some((x) => x.id === c)))).toBe(true);
    expect(data.lessons.every((l) => l.teacherIds.every((t) => data.teachers.some((x) => x.id === t)))).toBe(true);
  });
});

describe('前年度の時間割と、Excel の時間割の取り込み', () => {
  const prev = makeSample(SMALL_SAMPLE);
  const r = solve(prev, { timeLimitMs: 20000, softTimeMs: 200, seed: 3 });
  prev.timetable = { placements: r.placements, createdAt: '', conflicts: 0 };

  it('同じ教科・クラスの授業に前の配置を当てはめ、固定する', () => {
    const now = makeSample(SMALL_SAMPLE); // id は作り直されている
    const res = importPrevious(now, prev);
    expect(res.placed).toBe(res.total);
    expect(findConflicts(now, res.timetable.placements).length).toBe(0);
    expect(Object.keys(res.timetable.locked ?? {}).length).toBeGreaterThan(0);
  });

  it('クラス別の表を貼り付けて当てはめる', () => {
    const now = makeSample(SMALL_SAMPLE);
    const slots = now.settings.days.flatMap((_, d) => Array.from({ length: now.settings.periodsPerDay[d] }, (_, p) => `${d}-${p}`));
    const short = new Map(prev.subjects.map((s) => [s.id, s.short]));
    const lines = ['クラス\t' + slots.map((k) => k).join('\t')];
    for (const c of prev.classes) {
      const cells = slots.map((k) => {
        const l = prev.lessons.find((x) => x.classIds.includes(c.id) && (r.placements[x.id] ?? []).some((p) => `${p.day}-${p.period}` === k));
        return l ? `${short.get(l.subjectId)} 先生` : '';
      });
      lines.push([c.name, ...cells].join('\t'));
    }
    lines.push('9-9\t国');
    const res = importGrid(now, lines.join('\n'));
    expect(res.rows.find((x) => x.name === '9-9')?.error).toContain('9-9');
    expect(res.placed).toBe(res.total - now.meetings.reduce((a, m) => a + m.perWeek, 0));
    expect(findConflicts(now, res.timetable.placements).length).toBe(0);
  });
});
