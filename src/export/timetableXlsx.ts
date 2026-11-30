// 時間割を Excel の表にする。全体表（教員）、クラス一覧、教員別、クラス別の4枚。
import type { SchoolData } from '../model/types';
import { subjectHue } from '../ui/colors';
import type { CellEntry } from '../ui/cells';
import { buildCellIndex, lessonCount, sortClasses, weekSlots } from '../ui/cells';
import { dateStamp } from '../model/dates';
import { downloadBlob } from '../state/download';
import type { BorderWeight, Cell, CellStyle, Sheet } from './xlsx';
import { buildXlsx } from './xlsx';

/** 色相から、薄い塗りの色（RRGGBB）を作る。画面の駒と同じ考え方。 */
export function hueFill(h: number | undefined): string | undefined {
  if (h === undefined) return undefined;
  const s = 0.75;
  const l = 0.93;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

interface Item {
  top: string;
  bottom: string;
  fill?: string;
}

/** 会議のコマの塗り。 */
const MEETING_FILL = 'E4E8E6';
/** 時限のないコマ（その曜日の時限数より後）の塗り。 */
const NO_PERIOD_FILL = 'E4E8E6';
/** 重なったコマの塗り。 */
const CLASH_FILL = 'FDE7E4';
/** 勤務時間外のコマの塗り。 */
const OFF_FILL = 'D9D9D9';

/** 画面の表と同じ中身に、教科の色の塗りを付ける。 */
function indexOf(data: SchoolData) {
  const index = buildCellIndex(data);
  const toItems = (m: Map<string, CellEntry[]>) =>
    new Map([...m].map(([k, entries]) => [k, entries.map((e): Item => ({ top: e.top, bottom: e.bottom, fill: e.meeting ? MEETING_FILL : hueFill(subjectHue(data, e.subjectId)) }))]));
  return { index, byTeacher: toItems(index.byTeacher), byClass: toItems(index.byClass) };
}

const join = (items: Item[] | undefined, key: 'top' | 'bottom') => (items ?? []).map((i) => i[key]).filter(Boolean).join('/');

/** コマの塗り：重なりは赤、そうでなければ教科の色、空きで勤務時間外なら灰色。 */
const fillOf = (items: Item[] | undefined, off: boolean) => ((items?.length ?? 0) > 1 ? CLASH_FILL : items?.[0]?.fill ?? (off ? OFF_FILL : undefined));

/**
 * 行が「名前」で、列が曜日×時限の大きな表（全体表・クラス一覧）。
 * 1つの行を上下2段にする（全体表は上がクラス、下が教科）。
 */
function bigSheet(
  data: SchoolData,
  name: string,
  title: string,
  rows: { label: string; group?: string; count?: number; items: (k: string) => Item[] | undefined; off?: (k: string) => boolean }[],
  withGroup: boolean,
  withCount: boolean,
): Sheet {
  const S = weekSlots(data);
  const lead = (withGroup ? 1 : 0) + 1 + (withCount ? 1 : 0);
  const out: Cell[][] = [];
  const merges: Sheet['merges'] = [];
  const heights: (number | undefined)[] = [];
  const dayStart = (i: number) => S[i].period === 0;
  const head = (v: string | number | null, extra: CellStyle = {}): Cell => ({ v, s: { bold: true, align: 'center', fill: '22423A', color: 'FFFFFF', border: { top: 'thin', bottom: 'thin', left: 'thin', right: 'thin' }, ...extra } });

  out.push([{ v: title, s: { bold: true, size: 14 } }]);
  heights.push(22);
  // 見出し1行目：曜日
  const h1: Cell[] = [];
  const h2: Cell[] = [];
  if (withGroup) {
    h1.push(head('学年団', { vertical: false }));
    h2.push(head(null));
  }
  h1.push(head(withGroup ? '氏名' : 'クラス'));
  h2.push(head(null));
  if (withCount) {
    h1.push(head('時数'));
    h2.push(head(null));
  }
  for (let c = 0; c < lead; c++) merges.push({ r1: 1, c1: c, r2: 2, c2: c });
  let col = lead;
  data.settings.days.forEach((d, di) => {
    const n = data.settings.periodsPerDay[di];
    for (let p = 0; p < n; p++) {
      h1.push(head(p === 0 ? d : null, { border: { top: 'thin', bottom: 'thin', left: p === 0 ? 'thick' : 'thin', right: 'thin' } }));
      h2.push(head(p + 1, { border: { top: 'thin', bottom: 'medium', left: p === 0 ? 'thick' : 'thin', right: 'thin' } }));
    }
    if (n > 1) merges.push({ r1: 1, c1: col, r2: 1, c2: col + n - 1 });
    col += n;
  });
  out.push(h1, h2);
  heights.push(18, 16);

  rows.forEach((row, i) => {
    const groupStart = i === 0 || (withGroup && rows[i - 1].group !== row.group);
    const topW: BorderWeight = groupStart && i > 0 ? 'thick' : 'thin';
    const r1: Cell[] = [];
    const r2: Cell[] = [];
    const rr = out.length;
    if (withGroup) {
      if (groupStart) {
        let n = 1;
        while (i + n < rows.length && rows[i + n].group === row.group) n++;
        r1.push({ v: row.group ?? '', s: { bold: true, align: 'center', valign: 'center', wrap: true, vertical: true, border: { top: topW, bottom: 'thick', left: 'thin', right: 'thin' } } });
        if (n * 2 - 1 > 0) merges.push({ r1: rr, c1: 0, r2: rr + n * 2 - 1, c2: 0 });
      } else r1.push({ v: null, s: { border: { left: 'thin', right: 'thin', bottom: 'thick' } } });
      r2.push({ v: null, s: { border: { left: 'thin', right: 'thin', bottom: 'thick' } } });
    }
    const nameCol = withGroup ? 1 : 0;
    r1.push({ v: row.label, s: { bold: true, align: 'left', border: { top: topW, bottom: 'thin', left: 'thin', right: 'thin' } } });
    r2.push({ v: null, s: { border: { bottom: 'thin', left: 'thin', right: 'thin' } } });
    merges.push({ r1: rr, c1: nameCol, r2: rr + 1, c2: nameCol });
    if (withCount) {
      r1.push({ v: row.count ?? 0, s: { align: 'center', border: { top: topW, bottom: 'thin', left: 'thin', right: 'thin' } } });
      r2.push({ v: null, s: { border: { bottom: 'thin', left: 'thin', right: 'thin' } } });
      merges.push({ r1: rr, c1: nameCol + 1, r2: rr + 1, c2: nameCol + 1 });
    }
    S.forEach((p, si) => {
      const k = `${p.day}-${p.period}`;
      const items = row.items(k);
      const fill = fillOf(items, !!row.off?.(k));
      const left: BorderWeight = dayStart(si) ? 'thick' : 'thin';
      r1.push({ v: join(items, 'top') || null, s: { align: 'center', size: 9, fill, border: { top: topW, left, right: 'thin' } } });
      r2.push({ v: join(items, 'bottom') || null, s: { align: 'center', size: 9, bold: true, fill, border: { bottom: 'thin', left, right: 'thin' } } });
    });
    out.push(r1, r2);
    heights.push(13, 13);
  });

  // A3横1枚に収めると縦で縮尺が決まるので、横もそれに合うだけ列を広げて、用紙を広く使う
  const leadW = (withGroup ? 4 : 0) + (withGroup ? 10 : 8) + (withCount ? 4 : 0);
  const totalH = heights.reduce<number>((a, h) => a + (h ?? 15), 0);
  const slotW = Math.max(5.2, Math.min(14, ((totalH * 1.36) / 5.4 - leadW) / S.length));
  const colWidths = [...(withGroup ? [4] : []), withGroup ? 10 : 8, ...(withCount ? [4] : []), ...S.map(() => Math.round(slotW * 10) / 10)];
  return { name, rows: out, merges, colWidths, rowHeights: heights, freeze: { rows: 3, cols: lead }, page: { paper: 'A3', landscape: true, fitOnePage: true, title } };
}

/** 1人・1クラスずつの小さな表を縦に並べ、それぞれ1ページに印刷する。 */
function smallSheets(data: SchoolData, name: string, entries: { title: string; items: (k: string) => Item[] | undefined; off?: (k: string) => boolean }[]): Sheet {
  const s = data.settings;
  const maxP = Math.max(0, ...s.periodsPerDay);
  const out: Cell[][] = [];
  const merges: Sheet['merges'] = [];
  const heights: (number | undefined)[] = [];
  const breaks: number[] = [];
  const box = { top: 'thin', bottom: 'thin', left: 'thin', right: 'thin' } as const;
  entries.forEach((e, i) => {
    if (i > 0) breaks.push(out.length);
    out.push([{ v: e.title, s: { bold: true, size: 14 } }]);
    heights.push(26);
    out.push([{ v: null, s: { fill: '22423A', border: box } }, ...s.days.map((d) => ({ v: d, s: { bold: true, align: 'center' as const, fill: '22423A', color: 'FFFFFF', border: box } }))]);
    heights.push(20);
    for (let p = 0; p < maxP; p++) {
      const r1: Cell[] = [{ v: p + 1, s: { bold: true, align: 'center', border: { top: 'thin', left: 'thin', right: 'thin' } } }];
      const r2: Cell[] = [{ v: null, s: { border: { bottom: 'thin', left: 'thin', right: 'thin' } } }];
      merges.push({ r1: out.length, c1: 0, r2: out.length + 1, c2: 0 });
      s.days.forEach((_, d) => {
        if (p >= s.periodsPerDay[d]) {
          r1.push({ v: null, s: { fill: NO_PERIOD_FILL, border: { top: 'thin', left: 'thin', right: 'thin' } } });
          r2.push({ v: null, s: { fill: NO_PERIOD_FILL, border: { bottom: 'thin', left: 'thin', right: 'thin' } } });
          return;
        }
        const k = `${d}-${p}`;
        const items = e.items(k);
        const fill = fillOf(items, !!e.off?.(k));
        r1.push({ v: join(items, 'top') || null, s: { align: 'center', bold: true, size: 14, fill, border: { top: 'thin', left: 'thin', right: 'thin' } } });
        r2.push({ v: join(items, 'bottom') || null, s: { align: 'center', size: 10, fill, wrap: true, border: { bottom: 'thin', left: 'thin', right: 'thin' } } });
      });
      out.push(r1, r2);
      heights.push(30, 24);
    }
    out.push([]);
    heights.push(undefined);
  });
  return { name, rows: out, merges, colWidths: [6, ...s.days.map(() => 18)], rowHeights: heights, rowBreaks: breaks, page: { paper: 'A4', landscape: true, fitWidth: true } };
}

export function timetableSheets(data: SchoolData): Sheet[] {
  const { index, byTeacher, byClass } = indexOf(data);
  const school = data.settings.schoolName || '時間割';
  const off = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const sortedClasses = sortClasses(data.classes);
  const teacherRows = data.teachers.map((t) => ({
    label: t.name,
    group: t.group,
    count: lessonCount(index, data, t.id),
    items: (k: string) => byTeacher.get(`${t.id}|${k}`),
    off: (k: string) => !!off.get(t.id)?.has(k),
  }));
  const classRows = sortedClasses.map((c) => ({ label: c.name, items: (k: string) => byClass.get(`${c.id}|${k}`) }));
  return [
    bigSheet(data, '全体表', `${school}\u3000全体表`, teacherRows, true, true),
    bigSheet(data, 'クラス一覧', `${school}\u3000クラス一覧`, classRows, false, false),
    smallSheets(
      data,
      '教員別',
      data.teachers.map((t) => ({ title: `${t.name} 先生\u3000${school}`, items: (k) => byTeacher.get(`${t.id}|${k}`), off: (k) => !!off.get(t.id)?.has(k) })),
    ),
    smallSheets(
      data,
      'クラス別',
      sortedClasses.map((c) => ({ title: `${c.name}\u3000${school}`, items: (k) => byClass.get(`${c.id}|${k}`) })),
    ),
  ];
}

export function timetableXlsx(data: SchoolData): Uint8Array {
  return buildXlsx(timetableSheets(data));
}

export function downloadTimetableXlsx(data: SchoolData) {
  const blob = new Blob([timetableXlsx(data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `${data.settings.schoolName || '時間割'}_時間割_${dateStamp()}.xlsx`);
}
