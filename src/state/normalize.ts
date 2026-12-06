// 読み込んだデータ（ファイル・ブラウザ内の保存）の形を確かめ、足りない項目を補う。
// 手で書き換えたファイルや壊れたファイルを開いても、画面が動かなくならないよう、
// 形の合わない項目は外すか既定の値に置き換える（正しく保存したデータは、そのまま通る）。
import type { ClassGroup, Draft, Lesson, LessonPart, Meeting, Room, SchoolData, SlotPos, SoftRules, Subject, Teacher, Timetable } from '../model/types';
import { emptyData } from '../model/defaults';

/** 隔週・前期後期の区分として使える値。 */
const PARTS: LessonPart[] = ['weekA', 'weekB', 'term1', 'term2'];

/** 1日の時限数の上限（基本設定の画面と同じ）。 */
const MAX_PERIODS = 12;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
/** id（文字列）を持つものだけを残す。 */
const withId = (x: unknown): Obj[] => list(x).filter((o): o is Obj => isObj(o) && typeof o.id === 'string');
const strs = (x: unknown): string[] => list(x).filter((s): s is string => typeof s === 'string');
const str = (x: unknown, def = ''): string => (typeof x === 'string' ? x : def);
/** 0 以上の整数（max 以下）。数でなければ def。 */
const count = (x: unknown, def: number, max = Infinity): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.floor(x))) : def);
const isSlot = (p: unknown): p is SlotPos => isObj(p) && Number.isInteger(p.day) && Number.isInteger(p.period) && (p.day as number) >= 0 && (p.period as number) >= 0;
const slots = (x: unknown): SlotPos[] => list(x).filter(isSlot);
/** 入れ違いの受け持ち（先生の id → クラスの id）。文字列どうしの組だけ残す。 */
const rotateMap = (x: unknown): Record<string, string> | undefined => {
  if (!isObj(x)) return undefined;
  const out = Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  return Object.keys(out).length ? out : undefined;
};
const optionalStrs = (x: unknown) => (x === undefined ? undefined : strs(x));

function slotMap(x: unknown): Record<string, SlotPos[]> {
  const out: Record<string, SlotPos[]> = {};
  if (isObj(x)) for (const [k, v] of Object.entries(x)) out[k] = slots(v);
  return out;
}

function timetable(x: unknown): Timetable | undefined {
  if (!isObj(x) || !isObj(x.placements)) return undefined;
  return {
    ...(x as unknown as Timetable),
    placements: slotMap(x.placements),
    locked: x.locked === undefined ? undefined : slotMap(x.locked),
    createdAt: str(x.createdAt),
    conflicts: count(x.conflicts, 0),
  };
}

/** できれば守る条件。条件ごとに既定の値へ重ねる（新しく増えた条件は既定の値になる）。 */
function softRules(x: unknown, base: SoftRules): SoftRules {
  const out = { ...base } as Record<string, unknown>;
  if (isObj(x)) for (const [k, v] of Object.entries(x)) out[k] = isObj(v) && isObj(out[k]) ? { ...(out[k] as Obj), ...v } : isObj(out[k]) ? out[k] : v;
  return out as unknown as SoftRules;
}

export function normalize(raw: unknown): SchoolData {
  const base = emptyData();
  if (!isObj(raw)) throw new Error('時間割のデータではありません。');
  if (raw.version !== 1 || !isObj(raw.settings)) throw new Error('このアプリで保存したファイルではないか、形式が違います。');
  const rs = raw.settings;
  const days = strs(rs.days).length ? strs(rs.days) : base.settings.days;
  const periods = list(rs.periodsPerDay);

  return {
    version: 1,
    settings: {
      ...base.settings,
      ...rs,
      schoolName: str(rs.schoolName),
      days,
      // 曜日と同じ数だけそろえる
      periodsPerDay: days.map((_, i) => count(periods[i], base.settings.periodsPerDay[i] ?? 6, MAX_PERIODS)),
      lunchAfter: rs.lunchAfter === undefined ? undefined : count(rs.lunchAfter, 0, MAX_PERIODS) || undefined,
    },
    subjects: withId(raw.subjects).map((s) => ({ ...s, name: str(s.name), short: str(s.short), avoidPeriods: s.avoidPeriods === undefined ? undefined : list(s.avoidPeriods).filter(Number.isInteger), avoidDays: s.avoidDays === undefined ? undefined : list(s.avoidDays).filter(Number.isInteger) }) as Subject),
    classes: withId(raw.classes).map((c) => ({ ...c, name: str(c.name), grade: count(c.grade, 1), kind: c.kind === 'special' ? 'special' : 'regular' }) as ClassGroup),
    teachers: withId(raw.teachers).map((t) => ({ ...t, name: str(t.name), group: str(t.group), subjectIds: strs(t.subjectIds), unavailable: strs(t.unavailable), preferOff: optionalStrs(t.preferOff), pack: t.pack === true || undefined }) as Teacher),
    lessons: withId(raw.lessons).map(
      (l) => ({ ...l, subjectId: str(l.subjectId), classIds: strs(l.classIds), teacherIds: strs(l.teacherIds), perWeek: count(l.perWeek, 0), fixed: slots(l.fixed), doubles: l.doubles === undefined ? undefined : count(l.doubles, 0), part: PARTS.includes(l.part as LessonPart) ? (l.part as LessonPart) : undefined, rotate: rotateMap(l.rotate) }) as Lesson,
    ),
    meetings: withId(raw.meetings).map((m) => ({ ...m, name: str(m.name), short: str(m.short), teacherIds: strs(m.teacherIds), perWeek: count(m.perWeek, 0), fixed: slots(m.fixed) }) as Meeting),
    rooms: withId(raw.rooms).map((r) => ({ ...r, name: str(r.name), capacity: count(r.capacity, 1) }) as Room),
    soft: softRules(raw.soft, base.soft),
    timetable: timetable(raw.timetable),
    drafts: withId(raw.drafts).flatMap((d) => {
      const tt = timetable(d.timetable);
      return tt ? [{ ...d, name: str(d.name), savedAt: str(d.savedAt), timetable: tt } as Draft] : [];
    }),
  };
}
