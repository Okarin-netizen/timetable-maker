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
}

export interface Subject {
  id: string;
  name: string;
  /** 表に出す短い名前（例: 国, 技家）。 */
  short: string;
}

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
  /** 非常勤などのメモ。 */
  note?: string;
}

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
}

export interface SchoolData {
  version: 1;
  settings: Settings;
  subjects: Subject[];
  classes: ClassGroup[];
  teachers: Teacher[];
  lessons: Lesson[];
  meetings: Meeting[];
  timetable?: Timetable;
}

export const slotKey = (p: SlotPos) => `${p.day}-${p.period}`;
export const parseSlotKey = (k: string): SlotPos => {
  const [d, p] = k.split('-').map(Number);
  return { day: d, period: p };
};
