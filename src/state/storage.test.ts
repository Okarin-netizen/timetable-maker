import { describe, expect, it } from 'vitest';
import { describeSaveAge } from './storage';

describe('最後にファイルへ保存した日時の表示', () => {
  const now = new Date(2026, 10, 30, 15, 0);
  it('まだ保存していなければ保存をすすめる', () => {
    expect(describeSaveAge({}, true, now)).toEqual({ text: 'まだファイルに保存していません', warn: true });
  });
  it('データがなければ何も出さない', () => {
    expect(describeSaveAge({}, false, now).text).toBe('');
  });
  it('保存後に変更がなければ、日付だけを出す', () => {
    const r = describeSaveAge({ fileSavedAt: new Date(2026, 10, 27, 10).toISOString(), changedAt: new Date(2026, 10, 27, 9).toISOString() }, true, now);
    expect(r).toEqual({ text: 'ファイルへの保存：11/27（3日前）', warn: false });
  });
  it('保存から3日以上たって変更があれば、保存をすすめる', () => {
    const r = describeSaveAge({ fileSavedAt: new Date(2026, 10, 27, 10).toISOString(), changedAt: new Date(2026, 10, 29, 9).toISOString() }, true, now);
    expect(r.warn).toBe(true);
    expect(r.text).toContain('その後に変更があります');
  });
  it('今日保存して変更があっても、まだすすめない', () => {
    const r = describeSaveAge({ fileSavedAt: new Date(2026, 10, 30, 9, 5).toISOString(), changedAt: new Date(2026, 10, 30, 14).toISOString() }, true, now);
    expect(r).toEqual({ text: 'ファイルへの保存：今日 9:05。その後に変更があります', warn: false });
  });
});
