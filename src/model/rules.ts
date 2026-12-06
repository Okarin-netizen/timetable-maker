// 「必ず守る条件」のうち、自動作成・点検・手直しの3か所で同じ判断をそろえる必要があるもの。
// ここを1か所にまとめておくことで、自動作成では守れたのに点検では違反になる、といった食い違いを防ぐ。
import type { Lesson, LessonPart, Meeting, SchoolData, Settings } from './types';

/** 2時間続きの回数を、週の回数に収まる範囲にそろえる。 */
export const doublesOf = (a: { perWeek: number; doubles?: number }) => Math.max(0, Math.min(a.doubles ?? 0, Math.floor(a.perWeek / 2)));

/**
 * 時限 period と period+1 を、2時間続きの1つのかたまりにできるか。
 * 「昼休みをまたがない」にしているとき、昼休みの前後の時限は続けられない。
 */
export const canJoin = (settings: Pick<Settings, 'lunchAfter'>, period: number) => !(settings.lunchAfter && period + 1 === settings.lunchAfter);

/**
 * 同じ日の時限の並びを、続いたものを前から2つずつ組にしたかたまりに分ける（2時間続きの見分け方）。
 * 手直しで動かすかたまりと、昼休みをまたいだ2時間続きの点検とで、同じ分け方を使う。
 */
export function pairRuns(periods: number[]): number[][] {
  const runs: number[][] = [];
  for (const p of [...periods].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === p - 1 && last.length < 2) last.push(p);
    else runs.push([p]);
  }
  return runs;
}

/**
 * 担当する教員が全員そろって勤務できるコマが1つでもある曜日の数。
 * 教員がいなければ、すべての曜日を数える。
 */
export function commonWorkDays(data: SchoolData, teacherIds: string[]): number {
  const off = teacherIds.map((id) => new Set(data.teachers.find((t) => t.id === id)?.unavailable ?? []));
  let n = 0;
  data.settings.periodsPerDay.forEach((periods, day) => {
    for (let p = 0; p < periods; p++) {
      if (off.every((set) => !set.has(`${day}-${p}`))) {
        n++;
        return;
      }
    }
  });
  return n;
}

/**
 * 同じ日に2回以上入れてよいか。
 * 授業で「同じ日に2回以上入れてよい」にしたもののほか、回数（2時間続きは1回と数える）が
 * 勤務できる曜日の数より多いときは、どうしても同じ日に入るので認める。
 */
export function sameDayAllowed(data: SchoolData, a: Lesson | Meeting): boolean {
  if ('allowSameDay' in a && a.allowSameDay) return true;
  const times = a.perWeek - ('subjectId' in a ? doublesOf(a) : 0);
  return times > commonWorkDays(data, a.teacherIds);
}

/**
 * ある日の、同じクラス・同じ教科（会議ならその会議）のコマの並びが、「同じ日に2回入れない」を守っているか。
 * 1コマだけか、2時間続きを持つ同じ授業の続いた2コマだけなら守っている。
 */
export function sameDayOk(entries: { id: string; period: number }[], hasDoubles: (id: string) => boolean): boolean {
  if (entries.length <= 1) return true;
  const [a, b] = entries;
  return entries.length === 2 && a.id === b.id && hasDoubles(a.id) && Math.abs(a.period - b.period) === 1;
}

const allowedCache = new WeakMap<SchoolData, Map<string, boolean>>();

/**
 * 授業・会議ごとの sameDayAllowed の表。点検は手直しのたびに何度も呼ばれるので、同じデータについては作り直さない。
 * （データは変えるたびに新しいものに置き換わるので、データごとに覚えておけば古い答えは使われない。）
 */
export function sameDayAllowedMap(data: SchoolData): Map<string, boolean> {
  let m = allowedCache.get(data);
  if (!m) {
    m = new Map();
    for (const a of [...data.lessons, ...data.meetings]) m.set(a.id, sameDayAllowed(data, a));
    allowedCache.set(data, m);
  }
  return m;
}

// ---- 隔週・前期後期 ----
// 1年を「A週の前期・B週の前期・A週の後期・B週の後期」の4つに分け、授業がどれに入るかを4ビットで表す。
// 毎週の授業は4つすべて、A週の授業は2つ（A週の前期と後期）、前期の授業は2つ（A週とB週の前期）。
// 2つの授業が同じコマで重なるのは、ビットが1つでも重なるとき。

/** 4つの区分すべて（毎週の授業）。 */
export const ALL_PARTS = 0b1111;

export function partMask(part?: LessonPart): number {
  switch (part) {
    case 'weekA':
      return 0b0101;
    case 'weekB':
      return 0b1010;
    case 'term1':
      return 0b0011;
    case 'term2':
      return 0b1100;
    default:
      return ALL_PARTS;
  }
}

export const PART_LABEL: Record<LessonPart, { short: string; long: string }> = {
  weekA: { short: 'A', long: 'A週' },
  weekB: { short: 'B', long: 'B週' },
  term1: { short: '前', long: '前期' },
  term2: { short: '後', long: '後期' },
};

/** 同じコマに入るものの区分（partMask）を並べたとき、どれかの区分で cap を超えるか。 */
export function overloaded(masks: number[], cap = 1): boolean {
  if (masks.length <= cap) return false;
  for (let q = 0; q < 4; q++) {
    let n = 0;
    for (const m of masks) if (m & (1 << q)) n++;
    if (n > cap) return true;
  }
  return false;
}

/**
 * 授業の回数を、コマの数に直した合計。隔週・前期後期の授業は、組み合わせて同じコマに入れたときの数
 * （区分ごとの合計のうち最も多いもの）。毎週の授業だけなら、週の回数の合計と同じ。
 */
export function slotLoad(items: { perWeek: number; part?: LessonPart }[]): number {
  let best = 0;
  for (let q = 0; q < 4; q++) {
    let n = 0;
    for (const it of items) if (partMask(it.part) & (1 << q)) n += it.perWeek;
    best = Math.max(best, n);
  }
  return best;
}

/** sameDayOk を区分ごとに確かめる（A週の授業とB週の授業は、同じ日にあっても2回とは数えない）。 */
export function sameDayOkByPart(entries: { id: string; period: number; mask: number }[], hasDoubles: (id: string) => boolean): boolean {
  if (entries.length <= 1) return true;
  for (let q = 0; q < 4; q++) {
    const sub = entries.filter((e) => e.mask & (1 << q));
    if (!sameDayOk(sub, hasDoubles)) return false;
  }
  return true;
}

// ---- 入れ違い ----

/** 入れ違いの授業で、先生ごとの1時間目と2時間目のクラス。 */
export interface RotationPair {
  teacher: string;
  first: string;
  second: string;
}

/**
 * 入れ違いの授業の、先生ごとの受け持ち。クラス2つ・先生2人・2時間続きがあり、
 * 1時間目のクラスが2人で違うときだけ返す（形が合わなければ null で、ふつうの合同授業として扱う）。
 */
export function rotationOf(l: Pick<Lesson, 'rotate' | 'classIds' | 'teacherIds' | 'perWeek' | 'doubles'>): RotationPair[] | null {
  const r = l.rotate;
  if (!r || l.classIds.length !== 2 || l.teacherIds.length !== 2 || doublesOf(l) === 0) return null;
  const firsts = l.teacherIds.map((t) => r[t]);
  if (firsts.some((c) => !l.classIds.includes(c)) || firsts[0] === firsts[1]) return null;
  return l.teacherIds.map((t, i) => ({ teacher: t, first: firsts[i], second: firsts[1 - i] }));
}

/**
 * 入れ違いの授業の、ある日のコマが2時間続きの何時間目か（1 か 2。2時間続きでないコマは 0）。
 * 2時間続きの見分け方は pairRuns と同じ。
 */
export function rotationStep(periodsOfDay: number[], period: number): 0 | 1 | 2 {
  const run = pairRuns(periodsOfDay).find((r) => r.includes(period));
  if (!run || run.length !== 2) return 0;
  return run[0] === period ? 1 : 2;
}
