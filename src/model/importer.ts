// ほかのデータの取り込み：分担して入力したファイルを合わせる、前年度の時間割を下敷きにする、Excel の時間割を貼り付ける。
import type { ClassGroup, Lesson, Meeting, Room, SchoolData, SlotPos, Subject, Teacher, Timetable } from './types';
import { parseSlotKey, slotKey } from './types';
import { newId } from './defaults';
import { findSubject, norm, parseTsv } from './paste';
import { findConflicts } from '../solver/conflicts';
import { findSoftViolations } from '../solver/soft';

export interface MergeSummary {
  added: { subjects: number; rooms: number; teachers: number; classes: number; lessons: number; meetings: number };
  /** すでにあったので加えなかった数。 */
  skipped: { teachers: number; classes: number; lessons: number; meetings: number };
  notes: string[];
}

const sortKey = (ids: string[]) => [...ids].sort().join(',');

/**
 * 分担して入力したデータ（other）を、今のデータ（base）に合わせる。
 * 教科・特別教室・教員・クラス・会議は名前で、授業は「教科・クラス・教員」がすべて同じものを同じとみなし、ないものだけを加える。
 * 基本設定・条件・時間割は今のデータのまま。
 */
export function mergeData(base: SchoolData, other: SchoolData): { data: SchoolData; summary: MergeSummary } {
  const summary: MergeSummary = {
    added: { subjects: 0, rooms: 0, teachers: 0, classes: 0, lessons: 0, meetings: 0 },
    skipped: { teachers: 0, classes: 0, lessons: 0, meetings: 0 },
    notes: [],
  };
  if (base.settings.days.join() !== other.settings.days.join() || base.settings.periodsPerDay.join() !== other.settings.periodsPerDay.join()) {
    summary.notes.push('曜日や時限の数が違うファイルです。今のデータの基本設定に合わせ、範囲の外になる勤務時間外や固定コマは外します。');
  }
  const inRange = (k: string) => {
    const { day, period } = parseSlotKey(k);
    return day < base.settings.days.length && period < base.settings.periodsPerDay[day];
  };

  const subjects: Subject[] = [...base.subjects];
  const subMap = new Map<string, string>();
  for (const s of other.subjects) {
    const hit = findSubject(subjects, s.name);
    if (hit) subMap.set(s.id, hit.id);
    else {
      const n = { ...s, id: newId('sub') };
      subjects.push(n);
      subMap.set(s.id, n.id);
      summary.added.subjects++;
    }
  }
  const rooms: Room[] = [...base.rooms];
  const roomMap = new Map<string, string>();
  for (const r of other.rooms) {
    const hit = rooms.find((x) => norm(x.name) === norm(r.name));
    if (hit) roomMap.set(r.id, hit.id);
    else {
      const n = { ...r, id: newId('room') };
      rooms.push(n);
      roomMap.set(r.id, n.id);
      summary.added.rooms++;
    }
  }
  const teachers: Teacher[] = [...base.teachers];
  const tMap = new Map<string, string>();
  for (const t of other.teachers) {
    const hit = teachers.find((x) => norm(x.name) === norm(t.name));
    if (hit) {
      tMap.set(t.id, hit.id);
      summary.skipped.teachers++;
    } else {
      const n: Teacher = {
        ...t,
        id: newId('t'),
        subjectIds: t.subjectIds.map((x) => subMap.get(x)).filter((x): x is string => !!x),
        unavailable: t.unavailable.filter(inRange),
        preferOff: t.preferOff?.filter(inRange),
      };
      teachers.push(n);
      tMap.set(t.id, n.id);
      summary.added.teachers++;
    }
  }
  const classes: ClassGroup[] = [...base.classes];
  const cMap = new Map<string, string>();
  for (const c of other.classes) {
    const hit = classes.find((x) => norm(x.name) === norm(c.name));
    if (hit) {
      cMap.set(c.id, hit.id);
      summary.skipped.classes++;
    } else {
      const n: ClassGroup = { ...c, id: newId('c'), homeroomTeacherId: c.homeroomTeacherId ? tMap.get(c.homeroomTeacherId) : undefined };
      classes.push(n);
      cMap.set(c.id, n.id);
      summary.added.classes++;
    }
  }
  const inRangePos = (p: SlotPos) => inRange(slotKey(p));
  const lessons: Lesson[] = [...base.lessons];
  const lessonKey = (l: Lesson) => `${l.subjectId}|${sortKey(l.classIds)}|${sortKey(l.teacherIds)}`;
  const have = new Set(lessons.map(lessonKey));
  for (const l of other.lessons) {
    const subjectId = subMap.get(l.subjectId);
    if (!subjectId) continue;
    const n: Lesson = {
      ...l,
      id: newId('l'),
      subjectId,
      classIds: l.classIds.map((x) => cMap.get(x)).filter((x): x is string => !!x),
      teacherIds: l.teacherIds.map((x) => tMap.get(x)).filter((x): x is string => !!x),
      roomId: l.roomId ? roomMap.get(l.roomId) : undefined,
      fixed: l.fixed.filter(inRangePos),
    };
    if (have.has(lessonKey(n))) {
      summary.skipped.lessons++;
      continue;
    }
    have.add(lessonKey(n));
    lessons.push(n);
    summary.added.lessons++;
  }
  const meetings: Meeting[] = [...base.meetings];
  for (const m of other.meetings) {
    if (meetings.some((x) => norm(x.name) === norm(m.name))) {
      summary.skipped.meetings++;
      continue;
    }
    meetings.push({ ...m, id: newId('m'), teacherIds: m.teacherIds.map((x) => tMap.get(x)).filter((x): x is string => !!x), fixed: m.fixed.filter(inRangePos) });
    summary.added.meetings++;
  }
  return { data: { ...base, subjects, rooms, teachers, classes, lessons, meetings }, summary };
}

export interface ImportResult {
  /** 取り込んだ配置で作った時間割（置いたコマはすべて固定）。 */
  timetable: Timetable;
  /** 置けたコマの数と、置くはずのコマの数。 */
  placed: number;
  total: number;
  notes: string[];
}

/** 取り込んだ配置を時間割にまとめる。置いたコマはすべて固定し、重なりを点検する。 */
function finish(data: SchoolData, placements: Record<string, SlotPos[]>, notes: string[]): ImportResult {
  // 自動作成や手直しと同じく、コマを曜日・時限の順にそろえる（案の比べ合わせが並び順に左右されないように）
  for (const ps of Object.values(placements)) ps.sort((a, b) => a.day - b.day || a.period - b.period);
  const locked: Record<string, SlotPos[]> = {};
  for (const [id, ps] of Object.entries(placements)) if (ps.length) locked[id] = ps;
  const placed = Object.values(placements).reduce((a, ps) => a + ps.length, 0);
  const total = data.lessons.reduce((a, l) => a + l.perWeek, 0) + data.meetings.reduce((a, m) => a + m.perWeek, 0);
  const conflicts = findConflicts(data, placements).length;
  if (conflicts) notes.push(`取り込んだ時間割には、今の入力と合わない重なりが${conflicts}か所あります（赤い太枠）。`);
  return {
    timetable: { placements, locked, createdAt: new Date().toISOString(), conflicts, softPenalty: findSoftViolations(data, placements).total },
    placed,
    total,
    notes,
  };
}

const classNamesKey = (d: SchoolData, ids: string[]) =>
  ids
    .map((id) => norm(d.classes.find((c) => c.id === id)?.name ?? ''))
    .sort()
    .join(',');

/**
 * 前年度などの保存ファイルの時間割を、今のデータの授業に当てはめる。
 * 授業は「教科名とクラス名の組」が同じものを同じとみなす（担当教員は変わってよい）。会議は名前で合わせる。
 */
export function importPrevious(data: SchoolData, prev: SchoolData): ImportResult {
  const notes: string[] = [];
  if (!prev.timetable) throw new Error('このファイルには時間割がありません。');
  const placements: Record<string, SlotPos[]> = {};
  const used = new Set<string>();
  const inRange = (p: SlotPos) => p.day < data.settings.days.length && p.period < data.settings.periodsPerDay[p.day];
  let unmatched = 0;
  for (const l of data.lessons) {
    const sub = data.subjects.find((s) => s.id === l.subjectId);
    const key = classNamesKey(data, l.classIds);
    const cand = prev.lessons.find((p) => !used.has(p.id) && classNamesKey(prev, p.classIds) === key && !!sub && findSubject([sub], prev.subjects.find((s) => s.id === p.subjectId)?.name ?? '') === sub);
    if (!cand) {
      unmatched++;
      placements[l.id] = [];
      continue;
    }
    used.add(cand.id);
    placements[l.id] = (prev.timetable.placements[cand.id] ?? []).filter(inRange).slice(0, l.perWeek);
  }
  for (const m of data.meetings) {
    const cand = prev.meetings.find((p) => norm(p.name) === norm(m.name));
    placements[m.id] = cand ? (prev.timetable.placements[cand.id] ?? []).filter(inRange).slice(0, m.perWeek) : [];
  }
  if (unmatched) notes.push(`前の時間割に同じ教科・クラスの組がない授業が${unmatched}件あり、置いていません。`);
  return finish(data, placements, notes);
}

/** 貼り付けの行（クラス名と、曜日・時限の順のセル）を読んだ結果。 */
export interface GridPasteResult extends ImportResult {
  rows: { name: string; error?: string; missed: string[] }[];
}

/**
 * Excel などの時間割（クラスを行、月1・月2…の順に教科を並べた表）を貼り付けて、今の授業に当てはめる。
 * セルは教科名か略称（「国」「国語」）。後ろに空白で教員名などが続いてもよい。空のセルは飛ばす。
 */
export function importGrid(data: SchoolData, text: string): GridPasteResult {
  const slots = data.settings.days.flatMap((_, d) => Array.from({ length: data.settings.periodsPerDay[d] }, (_, p) => ({ day: d, period: p })));
  const rows = parseTsv(text);
  const placements: Record<string, SlotPos[]> = {};
  for (const l of data.lessons) placements[l.id] = [];
  for (const m of data.meetings) placements[m.id] = [];
  const out: GridPasteResult['rows'] = [];
  for (const cells of rows) {
    const [name = '', ...rest] = cells;
    const cls = data.classes.find((c) => norm(c.name) === norm(name));
    if (!cls) {
      // 見出しの行（「クラス」、月・火…、1・2…）は黙って飛ばす
      const isHeader = !name || /クラス|学級/.test(name) || rest.every((c) => !c || /^[\d０-９]+$/.test(c) || /^[日月火水木金土]/.test(c));
      if (!isHeader) out.push({ name, error: `クラス「${name}」がありません。`, missed: [] });
      continue;
    }
    if (rest.length > slots.length) {
      out.push({ name, error: `セルが${rest.length}個あり、週のコマ数（${slots.length}）より多いです。`, missed: [] });
      continue;
    }
    const missed: string[] = [];
    rest.forEach((cell, i) => {
      const word = cell.split(/\s+/)[0]; // \s は全角の空白も含む
      if (!word) return;
      const sub = findSubject(data.subjects, word);
      const pos = slots[i];
      const ls = sub ? data.lessons.filter((l) => l.subjectId === sub.id && l.classIds.includes(cls.id)) : [];
      const l = ls.find((x) => placements[x.id].some((p) => p.day === pos.day && p.period === pos.period)) ?? ls.find((x) => placements[x.id].length < x.perWeek);
      if (!l) {
        missed.push(`${data.settings.days[pos.day]}${pos.period + 1}「${word}」`);
        return;
      }
      if (!placements[l.id].some((p) => p.day === pos.day && p.period === pos.period)) placements[l.id].push(pos);
    });
    out.push({ name, missed });
  }
  const notes: string[] = [];
  const missedCount = out.reduce((a, r) => a + r.missed.length, 0);
  if (missedCount) notes.push(`授業に当てはまらなかったセルが${missedCount}個あります（教科がない、またはそのクラスの授業の週の回数を超えた）。`);
  return { ...finish(data, placements, notes), rows: out };
}
