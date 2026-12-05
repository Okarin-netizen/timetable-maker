// 時間割の案。作った時間割を残しておき、あとで比べたり戻したりする。
import type { Draft, SchoolData, Timetable } from './types';
import { newId } from './defaults';
import { shortDateTime } from './dates';

/** 残せる案の数。自動で残した案から古い順に消す。 */
export const MAX_DRAFTS = 12;
const MAX_AUTO = 5;

/** 時間割の中身を比べるための文字列（作った日時や固定は比べない）。 */
const key = (tt: Timetable) => JSON.stringify(Object.keys(tt.placements).sort().map((k) => [k, tt.placements[k]]));

export function sameTimetable(a: Timetable | undefined, b: Timetable | undefined): boolean {
  if (!a || !b) return a === b;
  return key(a) === key(b);
}

/** 今の時間割と同じ案（なければ undefined）。 */
export function currentDraft(data: SchoolData): Draft | undefined {
  return data.timetable ? (data.drafts ?? []).find((d) => sameTimetable(d.timetable, data.timetable)) : undefined;
}

/** 案の数を上限に収める。自動で残した案から古い順に消す。keepId の案（切り替え先など）は消さない。 */
function trim(drafts: Draft[], keepId?: string): Draft[] {
  let out = drafts;
  const removable = (d: Draft) => d.id !== keepId;
  const removeAt = (i: number) => (out = out.filter((_, j) => j !== i));
  while (out.filter((d) => d.auto).length > MAX_AUTO && out.some((d) => d.auto && removable(d))) removeAt(out.findIndex((d) => d.auto && removable(d)));
  while (out.length > MAX_DRAFTS) {
    const i = out.findIndex((d) => d.auto && removable(d));
    removeAt(i >= 0 ? i : out.findIndex(removable));
  }
  return out;
}

/** 次の案の名前（案A、案B…）。 */
export function nextDraftName(data: SchoolData): string {
  const used = new Set((data.drafts ?? []).map((d) => d.name));
  for (let i = 0; i < 26; i++) {
    const n = `案${String.fromCharCode(65 + i)}`;
    if (!used.has(n)) return n;
  }
  return `案${(data.drafts ?? []).length + 1}`;
}

/** 今の時間割を案として残す。同じ時間割の案があれば名前だけ変える。 */
export function saveDraft(data: SchoolData, name: string, auto = false, keepId?: string): SchoolData {
  const tt = data.timetable;
  if (!tt) return data;
  const drafts = data.drafts ?? [];
  const same = drafts.find((d) => sameTimetable(d.timetable, tt));
  if (same) {
    if (auto) return data;
    return { ...data, drafts: drafts.map((d) => (d === same ? { ...d, name, auto: false, timetable: tt } : d)) };
  }
  const draft: Draft = { id: newId('draft'), name, savedAt: new Date().toISOString(), auto: auto || undefined, timetable: tt };
  return { ...data, drafts: trim([...drafts, draft], keepId) };
}

/** 作り直す前の時間割を自動で残す（すでに同じ案があれば何もしない）。 */
export function keepBeforeRegenerate(data: SchoolData): SchoolData {
  return saveDraft(data, `作り直す前（${shortDateTime()}）`, true);
}

/** 案に切り替える。今の時間割がどの案にもなければ、先に自動で残す（そのとき切り替え先の案は消さない）。 */
export function switchToDraft(data: SchoolData, id: string): SchoolData {
  const target = (data.drafts ?? []).find((d) => d.id === id);
  if (!target) return data;
  const kept = saveDraft(data, `切り替える前（${shortDateTime()}）`, true, id);
  return { ...kept, timetable: target.timetable };
}

export function removeDraft(data: SchoolData, id: string): SchoolData {
  return { ...data, drafts: (data.drafts ?? []).filter((d) => d.id !== id) };
}

export function renameDraft(data: SchoolData, id: string, name: string): SchoolData {
  return { ...data, drafts: (data.drafts ?? []).map((d) => (d.id === id ? { ...d, name, auto: false } : d)) };
}

/**
 * 2つの時間割で、置き場所が違うコマの数（授業・会議ごとに、a にあって b にないコマを数える）。
 * 1つの授業を月1から火2へ動かしただけなら1。
 */
export function placementDiffCount(a: Timetable, b: Timetable): number {
  let n = 0;
  for (const [id, ps] of Object.entries(a.placements)) {
    const other = new Set((b.placements[id] ?? []).map((p) => `${p.day}-${p.period}`));
    for (const p of ps) if (!other.has(`${p.day}-${p.period}`)) n++;
  }
  return n;
}
