// データはブラウザの中（localStorage）にだけ保存する。外部へは送らない。
import type { SchoolData } from '../model/types';
import { emptyData } from '../model/defaults';
import { clockTime, dateStamp } from '../model/dates';
import { downloadBlob } from './download';
import { normalize } from './normalize';

export { normalize };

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
  const when = days <= 0 ? `今日 ${clockTime(saved)}` : days === 1 ? '昨日' : `${saved.getMonth() + 1}/${saved.getDate()}（${days}日前）`;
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

/** ブラウザ内に保存してあるデータを、読み込まずにそのままファイルへ書き出す（画面が動かなくなったときの退避用）。 */
export function downloadRawLocal(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    downloadBlob(new Blob([raw], { type: 'application/json' }), `時間割_退避_${dateStamp()}.json`);
    return true;
  } catch {
    return false;
  }
}

/** ブラウザ内に保存してあるデータを消す（次に開いたときは空から始まる）。 */
export function clearLocal() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 消せなくても続ける
  }
}

export function saveLocal(data: SchoolData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function downloadJson(data: SchoolData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${data.settings.schoolName || '時間割'}_${dateStamp()}.json`);
  markFileSaved();
}
