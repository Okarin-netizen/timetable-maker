// 時間割アプリのデータの形。
// 校種によらず使えるよう、曜日・時限・教科・クラス名はすべて設定値として持つ。

export type SchoolType = 'elementary' | 'junior' | 'high';

/** 曜日と時限で表すコマの位置。曜日・時限とも0始まり。 */
export interface SlotPos {
  day: number;
  period: number;
}

export interface Settings {
  schoolName: string;
  schoolType: SchoolType;
  /** 曜日の表示名（例: 月, 火, …）。並び順がそのまま列の順になる。 */
  days: string[];
  /** 曜日ごとの時限数。days と同じ長さ。 */
  periodsPerDay: number[];
  /**
   * 昼休みの前の時限の数（例：4 なら4限と5限の間が昼休み）。
   * 入っていれば、2時間続きを昼休みをまたいで置かない。なければ、どの時限の間でも続けてよい。
   */
  lunchAfter?: number;
}

export interface Subject {
  id: string;
  name: string;
  /** 表に出す短い名前（例: 国, 技家）。 */
  short: string;
  /** 午前・午後のどちらに寄せたいか（できれば守る条件）。 */
  prefer?: 'am' | 'pm';
  /** できれば入れない時限（0始まり。例：6限に体育を入れない）。 */
  avoidPeriods?: number[];
  /** できれば入れない曜日（0始まり。例：祝日で減る月曜に週1の教科を入れない）。 */
  avoidDays?: number[];
}

/** 特別教室（理科室、音楽室、体育館など）。同じ時限に使える授業の数に上限がある。 */
export interface Room {
  id: string;
  name: string;
  /** 同じ時限に使える授業の数。 */
  capacity: number;
}

export type Importance = 'low' | 'mid' | 'high';
export const IMPORTANCE_WEIGHT: Record<Importance, number> = { low: 1, mid: 4, high: 16 };

/** できれば守る条件。重要度に応じて、違反ができるだけ少なくなるように配置する。 */
export interface SoftRules {
  /** 教員の1日の授業数の上限。 */
  maxPerDay: { on: boolean; limit: number; importance: Importance };
  /** 教員の連続授業数の上限。 */
  maxConsecutive: { on: boolean; limit: number; importance: Importance };
  /** 週の回数が少ない授業を、続く日に入れない（週の中で分散する）。 */
  spread: { on: boolean; importance: Importance };
  /** 教科ごとの午前・午後の希望を守る。午前は amPeriods 時限目まで。 */
  prefer: { on: boolean; amPeriods: number; importance: Importance };
  /** 教員ごとの「できれば授業を入れたくないコマ」を空ける。 */
  teacherOff: { on: boolean; importance: Importance };
  /** 教科ごとの「入れない時限」を守る。 */
  avoidPeriod: { on: boolean; importance: Importance };
  /** 教科ごとの「入れない曜日」を守る。 */
  avoidDay: { on: boolean; importance: Importance };
  /** 「授業を詰める」にした教員（非常勤など）の、授業の間の空きコマと、授業が1コマだけの日を減らす。 */
  pack: { on: boolean; importance: Importance };
}

export const DEFAULT_SOFT: SoftRules = {
  maxPerDay: { on: true, limit: 5, importance: 'mid' },
  maxConsecutive: { on: true, limit: 4, importance: 'mid' },
  spread: { on: true, importance: 'low' },
  prefer: { on: true, amPeriods: 4, importance: 'mid' },
  teacherOff: { on: true, importance: 'mid' },
  avoidPeriod: { on: true, importance: 'high' },
  avoidDay: { on: true, importance: 'mid' },
  pack: { on: true, importance: 'mid' },
};

export type ClassKind = 'regular' | 'special';

export interface ClassGroup {
  id: string;
  /** 学年（1始まり）。特別支援学級も便宜上どこかの学年に属させる。 */
  grade: number;
  /** 表示名（例: 1-1, なかよし1）。 */
  name: string;
  kind: ClassKind;
  homeroomTeacherId?: string;
}

export interface Teacher {
  id: string;
  name: string;
  /** 全体表の行の並びとまとまり（学年団など）。同じ group の教員がまとまり、間に太線が入る。 */
  group: string;
  /** 専科（担当教科）。 */
  subjectIds: string[];
  /** 勤務時間外のコマ（"曜日-時限" の文字列）。ここには授業も会議も入らない。 */
  unavailable: string[];
  /** できれば授業を入れたくないコマ（"曜日-時限"）。研修日の午後など。会議は入れてよい。 */
  preferOff?: string[];
  /** 非常勤などのメモ。 */
  note?: string;
  /** 授業を詰める（来る日の空きコマと、授業が1コマだけの日を減らす。非常勤の先生など）。 */
  pack?: boolean;
}

/**
 * 隔週・前期後期の授業。毎週行う授業は持たない。
 * weekA / weekB：隔週（A週・B週）。term1 / term2：前期だけ・後期だけ。
 * A週の授業とB週の授業（前期と後期）は、同じクラス・同じ教員でも同じコマに入れられる。
 */
export type LessonPart = 'weekA' | 'weekB' | 'term1' | 'term2';

/**
 * 授業。1つの授業に複数のクラスと複数の教員を持たせられる
 * （合同体育、技術・家庭、TT、学年一斉の総合や学活など）。
 */
export interface Lesson {
  id: string;
  subjectId: string;
  classIds: string[];
  teacherIds: string[];
  /** 週の回数。 */
  perWeek: number;
  /** 曜日と時限を固定したコマ。perWeek 以下の数だけ持てる。 */
  fixed: SlotPos[];
  /** 全体表に出す記号（例: C001）。空ならクラス名を出す。 */
  code?: string;
  /** 同じ日に2回以上入れてよい。 */
  allowSameDay?: boolean;
  /** 使う特別教室。 */
  roomId?: string;
  /** 2時間続きにする回数。週の回数のうち、この数×2コマが2時間続きになる。 */
  doubles?: number;
  /** 隔週・前期後期。なければ毎週。 */
  part?: LessonPart;
  /**
   * 入れ違い（クラス2つ・先生2人の2時間続き）。先生の id → 2時間続きの1時間目に受け持つクラスの id。
   * 2時間目は、先生どうしでクラスを入れ替える（例：技術 1-1→2-1、家庭 2-1→1-1）。
   */
  rotate?: Record<string, string>;
}

/** 会議など、クラスのない教員だけのコマ（運営、生指、教相など）。 */
export interface Meeting {
  id: string;
  name: string;
  /** 表に出す短い名前。 */
  short: string;
  teacherIds: string[];
  perWeek: number;
  /** 空なら、参加教員が全員空いている時間を自動で探す。 */
  fixed: SlotPos[];
}

/** 自動作成や手直しで決まった配置。授業・会議の id ごとに置いたコマの位置。 */
export interface Timetable {
  placements: Record<string, SlotPos[]>;
  createdAt: string;
  /** 解消できなかった重なりの数（0なら必ず守る条件をすべて満たしている）。 */
  conflicts: number;
  /** できれば守る条件の違反の重み付き合計。 */
  softPenalty?: number;
  /** 手直しで固定したコマ。部分的に作り直すとき、ここは動かさない。 */
  locked?: Record<string, SlotPos[]>;
}

/** 残しておいた時間割（案）。作り直す前の時間割も自動でここに残る。 */
export interface Draft {
  id: string;
  name: string;
  savedAt: string;
  /** 作り直す前・切り替える前に自動で残したもの。 */
  auto?: boolean;
  timetable: Timetable;
}

export interface SchoolData {
  version: 1;
  settings: Settings;
  subjects: Subject[];
  classes: ClassGroup[];
  teachers: Teacher[];
  lessons: Lesson[];
  meetings: Meeting[];
  rooms: Room[];
  soft: SoftRules;
  timetable?: Timetable;
  /** 残しておいた時間割の案。 */
  drafts?: Draft[];
}

export const slotKey = (p: SlotPos) => `${p.day}-${p.period}`;
export const parseSlotKey = (k: string): SlotPos => {
  const [d, p] = k.split('-').map(Number);
  return { day: d, period: p };
};
