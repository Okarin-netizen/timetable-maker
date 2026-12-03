// 入力の案内の各段階（その画面ですること・例・入れ終わったか）。画面は InputGuide.tsx。
import type { SchoolData } from '../model/types';

export type GuideTab = 'settings' | 'teachers' | 'classes' | 'lessons' | 'meetings' | 'conditions' | 'generate';

export interface Step {
  tab: GuideTab;
  no: string;
  label: string;
  /** その画面ですること。 */
  todo: string;
  /** 入れる例。 */
  example: string;
  /** 入れ終わったか。 */
  done: (d: SchoolData) => boolean;
  /** 入れなくても先へ進めるか。 */
  optional?: boolean;
}

export const GUIDE_STEPS: Step[] = [
  {
    tab: 'settings',
    no: '一',
    label: '基本設定',
    todo: '学校名と、曜日ごとの時限数を確かめます。理科室・体育館など、同じ時限に使える数が限られる教室があれば「特別教室」に入れます。',
    example: '月は5時限、火〜金は6時限。体育館は同じ時限に2クラスまで',
    done: (d) => !!d.settings.schoolName.trim(),
  },
  {
    tab: 'teachers',
    no: '二',
    label: '教員',
    todo: '「＋教員を追加」で、先生を1人ずつ入れます。氏名・学年団・専科（教える教科）を選び、出勤しない時間があれば「勤務」で斜線を付けます。名簿が Excel にあれば「Excelから貼り付け」が早いです。',
    example: '岡田（学年団：学年外、専科：技術）。非常勤で水・金だけ来る先生は、月・火・木を勤務時間外に',
    done: (d) => d.teachers.length > 0,
  },
  {
    tab: 'classes',
    no: '三',
    label: 'クラス',
    todo: '「＋1年」などで、学年ごとにクラスを入れます。特別支援学級は「＋特別支援学級」で入れます。',
    example: '1年は 1-1〜1-4、2年は 2-1〜2-4。特別支援学級は「なかよし1組」など',
    done: (d) => d.classes.length > 0,
  },
  {
    tab: 'lessons',
    no: '四',
    label: '授業',
    todo: 'クラスごとに、教科・担当教員・週の回数を入れます。左のクラスを押すと、そのクラスの週のコマが埋まっているか分かります。',
    example: '1-1 国語 担当：山田 週4回。技術・家庭は 1-1 技家 担当：岡田 週2回（2時間続きなら「2時間続き」に1）',
    done: (d) => d.lessons.length > 0,
  },
  {
    tab: 'meetings',
    no: '五',
    label: '会議',
    todo: '運営委員会・生徒指導部会など、時間割の中で行う会議があれば入れます。曜日と時限を決めるか、参加者が全員空いている時間を自動で探させます。なければ飛ばしてかまいません。',
    example: '運営委員会：校長・教頭・各学年主任、火曜6時限に固定',
    done: (d) => d.meetings.length > 0,
    optional: true,
  },
  {
    tab: 'conditions',
    no: '六',
    label: '条件',
    todo: 'できれば守ってほしいことと、その重要度を選びます。はじめは決まっている値のままで作り、できた時間割を見てから変えるのがおすすめです。',
    example: '教員の1日の授業数は5コマまで（重要度：中）。6時限目に保健体育を入れない',
    done: () => true,
    optional: true,
  },
  {
    tab: 'generate',
    no: '七',
    label: '自動作成',
    todo: '「作成する」を押します。下の「作成前の点検」に出たことを先に直すと、重なりのない時間割ができやすくなります。',
    example: '14クラス・教員30名なら数秒〜1分ほどでできます',
    done: (d) => !!d.timetable,
  },
];

