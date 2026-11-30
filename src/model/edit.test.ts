import { describe, expect, it } from 'vitest';
import { SMALL_SAMPLE, makeSample } from './sample';
import { solve } from '../solver/solver';
import { findConflicts } from '../solver/conflicts';
import { blockAt, lockedCount, moveBlock, pruneLocks, targetStates, toggleLock, withLocksAsFixed } from './edit';
import type { SchoolData, Timetable } from './types';

function solved(): { d: SchoolData; tt: Timetable } {
  const d = makeSample(SMALL_SAMPLE);
  const r = solve(d, { timeLimitMs: 20000, softTimeMs: 300 });
  return { d, tt: { placements: r.placements, createdAt: '', conflicts: r.conflicts } };
}

describe('手直し', () => {
  it('2時間続きは2コマまとめて動く', () => {
    const { d, tt } = solved();
    const l = d.lessons.find((x) => x.doubles)!;
    const ps = tt.placements[l.id];
    const block = blockAt(d, tt.placements, l.id, ps[1]);
    expect(block.length).toBe(2);
    expect(block[1].period - block[0].period).toBe(1);
  });

  it('同じ教員の授業と入れ替えると、重なりは増えない', () => {
    const { d, tt } = solved();
    const l = d.lessons.find((x) => x.subjectId === 'jpn' && x.classIds.length === 1)!;
    const from = tt.placements[l.id][0];
    const states = targetStates(d, tt, l.id, from);
    const swapKey = [...states.entries()].find(([, v]) => v === 'swap' || v === 'ok')?.[0];
    expect(swapKey).toBeDefined();
    const [day, period] = swapKey!.split('-').map(Number);
    const r = moveBlock(d, tt, l.id, from, { day, period });
    expect(r.error).toBeUndefined();
    expect(r.placements[l.id]).toContainEqual({ day, period });
    expect(r.placements[l.id].length).toBe(l.perWeek);
    expect(findConflicts(d, r.placements).length).toBe(0);
  });

  it('固定したコマは動かせず、入れ替えの相手にもならない', () => {
    const { d, tt } = solved();
    const l = d.lessons.find((x) => x.subjectId === 'math' && x.classIds.length === 1)!;
    const from = tt.placements[l.id][0];
    const locked = toggleLock(d, tt, l.id, from);
    expect(lockedCount(locked)).toBe(1);
    expect(moveBlock(d, locked, l.id, from, { day: 0, period: 0 }).error).toBeTruthy();
    expect(lockedCount(toggleLock(d, locked, l.id, from))).toBe(0);
  });

  it('固定したコマを残して作り直すと、そのコマはそのまま', () => {
    const { d, tt } = solved();
    let t = tt;
    const picks = d.lessons.slice(10, 16).map((l) => ({ id: l.id, pos: tt.placements[l.id][0] }));
    for (const p of picks) t = toggleLock(d, t, p.id, p.pos);
    const r = solve(withLocksAsFixed(d, t), { timeLimitMs: 20000, softTimeMs: 300, seed: 99 });
    expect(r.conflicts).toBe(0);
    for (const p of picks) expect(r.placements[p.id]).toContainEqual(p.pos);
    // 元のデータの固定コマは変わらない
    expect(d.lessons.slice(10, 16).every((l) => l.fixed.length === 0)).toBe(true);
    expect(lockedCount(pruneLocks({ ...t, placements: r.placements }))).toBe(picks.length);
  });
});

describe('重なりの見込み', () => {
  it('動かした後の重なりの数が、全体の点検結果と一致する', () => {
    const { d, tt } = solved();
    let checked = 0;
    for (const l of d.lessons.slice(0, 60)) {
      const from = tt.placements[l.id][0];
      for (const to of [{ day: 1, period: 2 }, { day: 3, period: 5 }, { day: 0, period: 0 }]) {
        const r = moveBlock(d, tt, l.id, from, to);
        if (r.error || !r.score) continue;
        expect(r.score.after, `${l.id}`).toBe(findConflicts(d, r.placements).length);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('玉突きの候補', () => {
  it('重なりを増やさずに、そのままでは置けない先へ動かす手順を示す', async () => {
    const { suggestChains, targetStates: ts } = await import('./edit');
    const { d, tt } = solved();
    const base = findConflicts(d, tt.placements).length;
    let found = 0;
    for (const l of d.lessons.filter((x) => x.classIds.length === 1 && !x.doubles).slice(0, 6)) {
      const from = tt.placements[l.id][0];
      const list = suggestChains(d, tt, l.id, from, { limit: 3 });
      const states = ts(d, tt, l.id, from);
      for (const c of list) {
        found++;
        // 候補の先は、そのままでは重なりができる先
        expect(states.get(`${c.target.day}-${c.target.period}`)).toBe('bad');
        expect(c.placements[l.id]).toContainEqual(c.target);
        expect(c.placements[l.id].length).toBe(l.perWeek);
        expect(findConflicts(d, c.placements).length).toBeLessThanOrEqual(base);
        expect(c.steps.length).toBeGreaterThanOrEqual(2);
      }
    }
    expect(found).toBeGreaterThan(0);
  });
});
