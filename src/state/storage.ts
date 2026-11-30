// データはブラウザの中（localStorage）にだけ保存する。外部へは送らない。
import type { SchoolData } from '../model/types';
import { emptyData } from '../model/defaults';

const KEY = 'timetable-maker:data:v1';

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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
