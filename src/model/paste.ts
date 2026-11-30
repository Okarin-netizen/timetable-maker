// Excel などからコピーした表（タブ区切り）を読み、教員・クラス・授業として取り込む。
import type { ClassGroup, Lesson, SchoolData, Subject, Teacher } from './types';
import { newId } from './defaults';

export type PasteKind = 'teachers' | 'classes' | 'lessons';

export interface PasteRow {
  cells: string[];
  /** 取り込めない理由。なければ取り込む。 */
  error?: string;
  /** 取り込むが、気をつけてほしいこと。 */
  note?: string;
}

export interface PasteResult {
  rows: PasteRow[];
  /** 取り込める行の数。 */
  count: number;
  apply: (d: SchoolData) => SchoolData;
}

/** 列の並び（貼り付ける表の見出し）。 */
export const PASTE_COLUMNS: Record<PasteKind, string[]> = {
  teachers: ['氏名', '学年団', '担当教科', 'メモ'],
  classes: ['学年', 'クラス名', '種別（通常／特支）', '担任'],
  lessons: ['教科', 'クラス', '担当教員', '週の回数', '2時間続き', '特別教室', '記号'],
};

/** タブ区切りの文字列を表にする。Excel が付ける「"」の囲み（セル内の改行など）にも対応する。 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const t = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

/** 「・」などで区切る。氏名の中の空白は区切りにしない（spaces が true のときだけ空白でも区切る）。 */
const split = (s: string, spaces = false) =>
  s
    .split(spaces ? /[・、,，/／\s]+/ : /[・、,，/／]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const toNum = (s: string) => Number(s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^\d.]/g, ''));
const norm = (s: string) => s.replace(/\s+/g, '').replace(/[－−ー―]/g, '-').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/** 先頭の行が見出しなら飛ばす。 */
function dropHeader(rows: string[][], kind: PasteKind): string[][] {
  if (rows.length === 0) return rows;
  const head = rows[0].join(' ');
  const words = { teachers: ['氏名', '名前'], classes: ['クラス', '学年'], lessons: ['教科', '週'] }[kind];
  return words.some((w) => head.includes(w)) && !/\d/.test(rows[0][kind === 'classes' ? 0 : 3] ?? '') ? rows.slice(1) : rows;
}

function findSubject(subjects: Subject[], s: string) {
  const n = norm(s);
  return subjects.find((x) => norm(x.name) === n) ?? subjects.find((x) => norm(x.short) === n);
}

export function parsePaste(kind: PasteKind, text: string, data: SchoolData): PasteResult {
  const rows = dropHeader(parseTsv(text), kind);
  if (kind === 'teachers') return pasteTeachers(rows, data);
  if (kind === 'classes') return pasteClasses(rows, data);
  return pasteLessons(rows, data);
}

function pasteTeachers(rows: string[][], data: SchoolData): PasteResult {
  const names = new Set(data.teachers.map((t) => norm(t.name)));
  const newSubjects: Subject[] = [];
  const add: Teacher[] = [];
  const out: PasteRow[] = rows.map((cells) => {
    const [name = '', group = '', subs = '', note = ''] = cells;
    if (!name) return { cells, error: '氏名がありません。' };
    if (names.has(norm(name))) return { cells, error: 'すでに登録されている教員です。' };
    names.add(norm(name));
    const ids: string[] = [];
    const created: string[] = [];
    for (const s of split(subs, true)) {
      let sub = findSubject([...data.subjects, ...newSubjects], s);
      if (!sub) {
        sub = { id: newId('sub'), name: s, short: s.slice(0, 2) };
        newSubjects.push(sub);
        created.push(s);
      }
      ids.push(sub.id);
    }
    add.push({ id: newId('t'), name, group, subjectIds: ids, unavailable: [], note: note || undefined });
    return { cells, note: created.length ? `教科「${created.join('・')}」を新しく加えます。` : undefined };
  });
  return {
    rows: out,
    count: add.length,
    apply: (d) => ({ ...d, subjects: [...d.subjects, ...newSubjects], teachers: [...d.teachers, ...add] }),
  };
}

function pasteClasses(rows: string[][], data: SchoolData): PasteResult {
  const names = new Set(data.classes.map((c) => norm(c.name)));
  const add: ClassGroup[] = [];
  const out: PasteRow[] = rows.map((cells) => {
    const [g = '', name = '', kind = '', hr = ''] = cells;
    const grade = toNum(g);
    if (!name) return { cells, error: 'クラス名がありません。' };
    if (!grade || grade < 1) return { cells, error: '学年が数字になっていません。' };
    if (names.has(norm(name))) return { cells, error: 'すでに登録されているクラスです。' };
    names.add(norm(name));
    const special = /特|支援|なかよし|ひまわり|あおぞら/.test(kind);
    const t = hr ? data.teachers.find((x) => norm(x.name) === norm(hr)) : undefined;
    add.push({ id: newId('c'), grade, name, kind: special ? 'special' : 'regular', homeroomTeacherId: t?.id });
    return { cells, note: hr && !t ? `担任「${hr}」が教員にいないため、担任なしで加えます。` : undefined };
  });
  return { rows: out, count: add.length, apply: (d) => ({ ...d, classes: [...d.classes, ...add] }) };
}

function pasteLessons(rows: string[][], data: SchoolData): PasteResult {
  const add: Lesson[] = [];
  const out: PasteRow[] = rows.map((cells) => {
    const [subj = '', cls = '', tea = '', per = '', dbl = '', room = '', code = ''] = cells;
    const sub = findSubject(data.subjects, subj);
    if (!sub) return { cells, error: `教科「${subj}」が基本設定にありません。` };
    const classIds: string[] = [];
    for (const c of split(cls, true)) {
      // 「1年」は学年の通常学級すべて
      const whole = norm(c).match(/^(\d+)年$/);
      if (whole) {
        const gs = data.classes.filter((x) => x.grade === Number(whole[1]) && x.kind === 'regular');
        if (gs.length === 0) return { cells, error: `${c}のクラスがありません。` };
        classIds.push(...gs.map((x) => x.id));
        continue;
      }
      const found = data.classes.find((x) => norm(x.name) === norm(c));
      if (!found) return { cells, error: `クラス「${c}」がありません。` };
      classIds.push(found.id);
    }
    if (classIds.length === 0) return { cells, error: 'クラスがありません。' };
    const teacherIds: string[] = [];
    for (const t of split(tea)) {
      const found = data.teachers.find((x) => norm(x.name) === norm(t));
      if (!found) return { cells, error: `教員「${t}」がいません。` };
      teacherIds.push(found.id);
    }
    const perWeek = toNum(per);
    if (!perWeek) return { cells, error: '週の回数が数字になっていません。' };
    const doubles = Math.min(toNum(dbl) || 0, Math.floor(perWeek / 2));
    let roomId: string | undefined;
    if (room) {
      const r = data.rooms.find((x) => norm(x.name) === norm(room));
      if (!r) return { cells, error: `特別教室「${room}」が基本設定にありません。` };
      roomId = r.id;
    }
    add.push({ id: newId('l'), subjectId: sub.id, classIds: [...new Set(classIds)], teacherIds, perWeek, fixed: [], doubles: doubles || undefined, roomId, code: code || undefined });
    return { cells, note: teacherIds.length === 0 ? '担当教員がいない授業として加えます。' : undefined };
  });
  return { rows: out, count: add.length, apply: (d) => ({ ...d, lessons: [...d.lessons, ...add] }) };
}
