// データはブラウザの中（localStorage）にだけ保存する。外部へは送らない。
import type { SchoolData } from '../model/types';
import { emptyData } from '../model/defaults';

const KEY = 'timetable-maker:data:v1';
const KEY_FILE_SAVED = 'timetable-maker:fileSavedAt';
const KEY_CHANGED = 'timetable-maker:changedAt';

/** 最後にファイルへ保存（またはファイルから読み込み）した時刻と、最後にデータを変えた時刻。 */
export interface SaveMarks {
  fileSavedAt?: string;
  changedAt?: string;
}

export function loadMarks(): SaveMarks {
  try {
    return { fileSavedAt: localStorage.getItem(KEY_FILE_SAVED) ?? undefined, changedAt: localStorage.getItem(KEY_CHANGED) ?? undefined };
  } catch {
    return {};
  }
}

function setMark(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できなくても動作は続ける
  }
}

export const markChanged = (at = new Date()) => setMark(KEY_CHANGED, at.toISOString());
export const markFileSaved = (at = new Date()) => setMark(KEY_FILE_SAVED, at.toISOString());

/** 最後のファイル保存から何日たったか、その後に変更があるかを、画面に出す文にする。 */
export function describeSaveAge(marks: SaveMarks, hasData: boolean, now = new Date()): { text: string; warn: boolean } {
  if (!hasData) return { text: '', warn: false };
  if (!marks.fileSavedAt) return { text: 'まだファイルに保存していません', warn: true };
  const saved = new Date(marks.fileSavedAt);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(saved)) / 86_400_000);
  const when = days <= 0 ? `今日 ${saved.getHours()}:${String(saved.getMinutes()).padStart(2, '0')}` : days === 1 ? '昨日' : `${saved.getMonth() + 1}/${saved.getDate()}（${days}日前）`;
  const changedAfter = !!marks.changedAt && new Date(marks.changedAt).getTime() > saved.getTime() + 1000;
  if (!changedAfter) return { text: `ファイルへの保存：${when}`, warn: false };
  return { text: `ファイルへの保存：${when}。その後に変更があります`, warn: days >= 3 };
}

export function loadLocal(): SchoolData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    // 読めないときは空のデータから始める
  }
  return emptyData();
}

export function saveLocal(data: SchoolData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** 読み込んだファイルの形を確かめ、足りない項目を補う。 */
export function normalize(raw: unknown): SchoolData {
  const base = emptyData();
  if (!raw || typeof raw !== 'object') throw new Error('時間割のデータではありません。');
  const r = raw as Partial<SchoolData>;
  if (r.version !== 1 || !r.settings) throw new Error('このアプリで保存したファイルではないか、形式が違います。');
  return {
    version: 1,
    settings: { ...base.settings, ...r.settings },
    subjects: r.subjects ?? [],
    classes: r.classes ?? [],
    teachers: (r.teachers ?? []).map((t) => ({ ...t, subjectIds: t.subjectIds ?? [], unavailable: t.unavailable ?? [] })),
    lessons: (r.lessons ?? []).map((l) => ({ ...l, classIds: l.classIds ?? [], teacherIds: l.teacherIds ?? [], fixed: l.fixed ?? [] })),
    meetings: (r.meetings ?? []).map((m) => ({ ...m, teacherIds: m.teacherIds ?? [], fixed: m.fixed ?? [] })),
    rooms: r.rooms ?? [],
    soft: { ...base.soft, ...(r.soft ?? {}) },
    timetable: r.timetable,
    drafts: Array.isArray(r.drafts) ? r.drafts.filter((x) => x && x.timetable) : [],
  };
}

export function downloadJson(data: SchoolData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  a.href = url;
  a.download = `${data.settings.schoolName || '時間割'}_${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  markFileSaved();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
