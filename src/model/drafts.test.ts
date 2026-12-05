import { describe, expect, it } from 'vitest';
import { emptyData } from './defaults';
import type { SchoolData, Timetable } from './types';
import { currentDraft, keepBeforeRegenerate, MAX_DRAFTS, nextDraftName, placementDiffCount, removeDraft, saveDraft, switchToDraft } from './drafts';

const tt = (n: number): Timetable => ({ placements: { a: [{ day: 0, period: n }] }, createdAt: `t${n}`, conflicts: 0 });
const withTt = (n: number): SchoolData => ({ ...emptyData(), timetable: tt(n) });

describe('時間割の案', () => {
  it('残した案に切り替えると、今の時間割も自動で残る', () => {
    let d = saveDraft(withTt(1), '案A');
    expect(currentDraft(d)?.name).toBe('案A');
    d = { ...d, timetable: tt(2) };
    expect(currentDraft(d)).toBeUndefined();
    d = switchToDraft(d, d.drafts![0].id);
    expect(d.timetable?.placements.a[0].period).toBe(1);
    expect(d.drafts!.length).toBe(2);
    expect(d.drafts![1].auto).toBe(true);
    // 同じ時間割は二重に残さない
    d = keepBeforeRegenerate(d);
    expect(d.drafts!.length).toBe(2);
  });

  it('作り直す前の時間割を残し、自動の案は古いものから消える', () => {
    let d = withTt(0);
    for (let i = 1; i <= 8; i++) d = { ...keepBeforeRegenerate(d), timetable: tt(i) };
    expect(d.drafts!.length).toBe(5);
    expect(d.drafts![0].timetable.placements.a[0].period).toBe(3);
  });

  it('自動の案が上限のとき、いちばん古い自動の案に切り替えても、その案は消えない', () => {
    let d = withTt(0);
    for (let i = 1; i <= 5; i++) d = { ...keepBeforeRegenerate(d), timetable: tt(i) };
    expect(d.drafts!.filter((x) => x.auto).length).toBe(5);
    const oldest = d.drafts![0];
    d = switchToDraft(d, oldest.id);
    expect(d.timetable).toBe(oldest.timetable);
    expect(d.drafts!.some((x) => x.id === oldest.id)).toBe(true);
    expect(d.drafts!.filter((x) => x.auto).length).toBe(5);
  });

  it('名前は案A、案B…と進み、上限を超えない', () => {
    let d = withTt(0);
    for (let i = 0; i < MAX_DRAFTS + 3; i++) d = { ...saveDraft(d, nextDraftName(d)), timetable: tt(i + 1) };
    expect(d.drafts!.length).toBe(MAX_DRAFTS);
    expect(nextDraftName(removeDraft(d, d.drafts![0].id))).toMatch(/^案/);
  });
});

describe('案の違い', () => {
  it('動かしたコマの数を数える', () => {
    const a: Timetable = { placements: { x: [{ day: 0, period: 0 }, { day: 1, period: 1 }], y: [{ day: 2, period: 0 }] }, createdAt: '', conflicts: 0 };
    const b: Timetable = { placements: { x: [{ day: 0, period: 0 }, { day: 3, period: 1 }], y: [{ day: 2, period: 0 }] }, createdAt: '', conflicts: 0 };
    expect(placementDiffCount(a, b)).toBe(1);
    expect(placementDiffCount(a, a)).toBe(0);
  });
});
