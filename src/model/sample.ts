// サンプルデータ。中学校の典型的な形を、規模を変えて作る。
// 実在の学校・人物とは関係ない。氏名は「教員01」のような仮の名前にする。
import type { ClassGroup, Lesson, Meeting, Room, SchoolData, Subject, Teacher } from './types';
import { DEFAULT_SOFT } from './types';

export const JUNIOR_SUBJECTS: Subject[] = [
  { id: 'jpn', name: '国語', short: '国' },
  { id: 'soc', name: '社会', short: '社' },
  { id: 'math', name: '数学', short: '数', prefer: 'am' },
  { id: 'sci', name: '理科', short: '理' },
  { id: 'eng', name: '英語', short: '英' },
  { id: 'mus', name: '音楽', short: '音' },
  { id: 'art', name: '美術', short: '美' },
  { id: 'pe', name: '保健体育', short: '体' },
  { id: 'tech', name: '技術・家庭', short: '技家' },
  { id: 'moral', name: '道徳', short: '道' },
  { id: 'hr', name: '学活', short: '学活' },
  { id: 'sogo', name: '総合', short: '総合' },
  { id: 'jiritsu', name: '自立活動', short: '自立' },
  { id: 'sagyo', name: '作業学習', short: '作業' },
  { id: 'seitan', name: '生活単元学習', short: '生単' },
];

/** 学年ごとの通常学級の週時数（合計29）。 */
const REGULAR_HOURS: Record<number, Record<string, number>> = {
  1: { jpn: 4, soc: 3, math: 4, sci: 3, eng: 4, mus: 1, art: 1, pe: 3, tech: 2, moral: 1, hr: 1, sogo: 2 },
  2: { jpn: 4, soc: 3, math: 3, sci: 4, eng: 4, mus: 1, art: 1, pe: 3, tech: 2, moral: 1, hr: 1, sogo: 2 },
  3: { jpn: 3, soc: 4, math: 4, sci: 4, eng: 4, mus: 1, art: 1, pe: 3, tech: 1, moral: 1, hr: 1, sogo: 2 },
};

/** 特別支援学級の週時数（合計29）。 */
const SPECIAL_HOURS: Record<string, number> = {
  jpn: 3, math: 3, seitan: 4, sagyo: 4, jiritsu: 3, mus: 2, art: 2, pe: 3, eng: 2, moral: 1, hr: 1, sogo: 1,
};

/** 担任が受け持つ特別支援学級の教科。 */
const SPECIAL_HOMEROOM_SUBJECTS = ['jpn', 'math', 'seitan', 'jiritsu'];

export interface SampleOptions {
  classesPerGrade: number;
  specialClasses: number;
  /** 総教員数の目安。教科の必要数を満たしたうえで、残りを非常勤などで埋める。 */
  teacherTarget: number;
}

export const SMALL_SAMPLE: SampleOptions = { classesPerGrade: 4, specialClasses: 2, teacherTarget: 30 };
export const LARGE_SAMPLE: SampleOptions = { classesPerGrade: 12, specialClasses: 4, teacherTarget: 80 };

const pad = (n: number) => String(n).padStart(2, '0');

export function makeSample(opts: SampleOptions): SchoolData {
  const settings = {
    schoolName: 'サンプル中学校',
    schoolType: 'junior' as const,
    days: ['月', '火', '水', '木', '金'],
    periodsPerDay: [5, 6, 6, 6, 6],
  };
  const grades = [1, 2, 3];

  // クラス
  const classes: ClassGroup[] = [];
  for (const g of grades) {
    for (let k = 1; k <= opts.classesPerGrade; k++) {
      classes.push({ id: `c${g}-${k}`, grade: g, name: `${g}-${k}`, kind: 'regular' });
    }
  }
  for (let k = 1; k <= opts.specialClasses; k++) {
    // 出力例にならい、1年の続き番号で特別支援学級を置く。
    const no = opts.classesPerGrade + k;
    classes.push({ id: `s${k}`, grade: 1, name: `1-${no}`, kind: 'special' });
  }
  const regular = classes.filter((c) => c.kind === 'regular');
  const special = classes.filter((c) => c.kind === 'special');

  // 授業の「枠」を先に作り、あとで教員を割り当てる。
  type Draft = { subjectId: string; classIds: string[]; perWeek: number; slots: number; grade: number; code?: string; teacherCount: number; homeroom?: boolean; splitSubjects?: string[] };
  const drafts: Draft[] = [];
  let codeNo = 1;
  for (const g of grades) {
    const gc = regular.filter((c) => c.grade === g);
    const h = REGULAR_HOURS[g];
    for (const sub of ['jpn', 'soc', 'math', 'sci', 'eng', 'mus', 'art']) {
      for (const c of gc) drafts.push({ subjectId: sub, classIds: [c.id], perWeek: h[sub], slots: h[sub], grade: g, teacherCount: 1 });
    }
    // 体育と技術・家庭は2クラス合同、教員2人。
    for (let i = 0; i < gc.length; i += 2) {
      const pair = gc.slice(i, i + 2).map((c) => c.id);
      drafts.push({ subjectId: 'pe', classIds: pair, perWeek: h.pe, slots: h.pe, grade: g, teacherCount: 2 });
      drafts.push({ subjectId: 'tech', classIds: pair, perWeek: h.tech, slots: h.tech, grade: g, teacherCount: 2, splitSubjects: ['tech-t', 'tech-h'] });
    }
    // 道徳・学活・総合は学年一斉。担任全員が入る。
    for (const sub of ['moral', 'hr', 'sogo']) {
      drafts.push({ subjectId: sub, classIds: gc.map((c) => c.id), perWeek: h[sub], slots: h[sub], grade: g, teacherCount: 0, homeroom: true, code: `C${String(codeNo++).padStart(3, '0')}` });
    }
  }
  for (const c of special) {
    for (const [sub, n] of Object.entries(SPECIAL_HOURS)) {
      if (sub === 'sagyo') continue;
      const hr = SPECIAL_HOMEROOM_SUBJECTS.includes(sub) || ['moral', 'hr', 'sogo'].includes(sub);
      drafts.push({ subjectId: sub, classIds: [c.id], perWeek: n, slots: n, grade: 0, teacherCount: hr ? 0 : 1, homeroom: hr });
    }
  }
  // 作業学習は特別支援学級2学級合同、担任2人。
  for (let i = 0; i < special.length; i += 2) {
    const pair = special.slice(i, i + 2).map((c) => c.id);
    drafts.push({ subjectId: 'sagyo', classIds: pair, perWeek: SPECIAL_HOURS.sagyo, slots: SPECIAL_HOURS.sagyo, grade: 0, teacherCount: 0, homeroom: true });
  }

  // 教科ごとの必要コマ数から教員数を決める（1人あたり16コマ程度）。
  const load: Record<string, number> = {};
  const addLoad = (k: string, n: number) => (load[k] = (load[k] ?? 0) + n);
  for (const d of drafts) {
    if (d.homeroom) continue;
    if (d.splitSubjects) d.splitSubjects.forEach((s) => addLoad(s, d.perWeek));
    else addLoad(d.subjectId, d.perWeek * d.teacherCount);
  }
  const PER_TEACHER = 16;
  const subjectOrder = ['jpn', 'soc', 'math', 'sci', 'eng', 'mus', 'art', 'pe', 'tech-t', 'tech-h'];
  const teacherCounts: Record<string, number> = {};
  for (const s of subjectOrder) teacherCounts[s] = Math.max(1, Math.ceil((load[s] ?? 0) / PER_TEACHER));

  const teachers: Teacher[] = [];
  let tNo = 1;
  const newTeacher = (subjectIds: string[], note?: string): Teacher => {
    const t: Teacher = { id: `t${pad(tNo)}`, name: `教員${pad(tNo)}`, group: '', subjectIds, unavailable: [], note };
    tNo++;
    teachers.push(t);
    return t;
  };
  const bySubject: Record<string, Teacher[]> = {};
  for (const s of subjectOrder) {
    const real = s.startsWith('tech') ? 'tech' : s;
    bySubject[s] = [];
    for (let i = 0; i < teacherCounts[s]; i++) bySubject[s].push(newTeacher([real]));
  }
  const specialTeachers = special.map(() => newTeacher(['jiritsu', 'sagyo', 'seitan', 'jpn', 'math'], '特別支援学級担任'));

  // 担任を主要5教科の教員から順に割り当てる。
  const homeroomPool = ['jpn', 'soc', 'math', 'sci', 'eng'].flatMap((s) => bySubject[s]).concat(bySubject.pe, bySubject.mus, bySubject.art);
  const homeroomOf: Record<string, Teacher> = {};
  regular.forEach((c, i) => {
    const t = homeroomPool[i % homeroomPool.length];
    if (Object.values(homeroomOf).includes(t)) return; // 足りなければ担任なし（残りは後で補う）
    homeroomOf[c.id] = t;
    c.homeroomTeacherId = t.id;
  });
  // 担任が足りないクラスには、新しく教員を加える（国語の教員として）。
  for (const c of regular) {
    if (!homeroomOf[c.id]) {
      const t = newTeacher(['jpn']);
      bySubject.jpn.push(t);
      homeroomOf[c.id] = t;
      c.homeroomTeacherId = t.id;
    }
  }
  special.forEach((c, i) => {
    homeroomOf[c.id] = specialTeachers[i];
    c.homeroomTeacherId = specialTeachers[i].id;
  });

  // 非常勤：英語と数学に、週3日勤務の教員を加えて目標人数に近づける。
  const partTimeSubjects = ['eng', 'math', 'jpn', 'sci', 'soc'];
  let pt = 0;
  while (teachers.length < opts.teacherTarget - 3) {
    const s = partTimeSubjects[pt % partTimeSubjects.length];
    const t = newTeacher([s], '非常勤（月〜木）');
    // 金曜は勤務なし
    for (const d of [4]) for (let p = 0; p < settings.periodsPerDay[d]; p++) t.unavailable.push(`${d}-${p}`);
    bySubject[s].push(t);
    pt++;
  }
  // 管理職・主任など授業の少ない教員
  const kyomu = newTeacher(['math'], '教務主任');
  const seishi = newTeacher(['pe'], '生徒指導主事');
  const tokushi = newTeacher(['jiritsu'], '特別支援コーディネーター');

  // 教員の担当コマ数（割り当て中の累計）
  const assigned: Record<string, number> = {};
  const cap = (t: Teacher) => {
    const avail = settings.periodsPerDay.reduce((a, b) => a + b, 0) - t.unavailable.length;
    if (t === kyomu || t === seishi || t === tokushi) return 6;
    return Math.min(avail - 6, t.note?.startsWith('非常勤') ? 12 : 20);
  };
  const pick = (pool: Teacher[], need: number, grade: number, exclude: Teacher[] = []) => {
    // 同じ学年を多く持つ教員を優先し、負担の少ない順に選ぶ。
    const gradeCount = (t: Teacher) => lessonsOf[t.id]?.filter((g) => g === grade).length ?? 0;
    const cands = pool.filter((t) => !exclude.includes(t) && (assigned[t.id] ?? 0) + need <= cap(t));
    if (cands.length === 0) {
      return [...pool].filter((t) => !exclude.includes(t)).sort((a, b) => (assigned[a.id] ?? 0) - (assigned[b.id] ?? 0))[0];
    }
    cands.sort((a, b) => gradeCount(b) - gradeCount(a) || (assigned[a.id] ?? 0) - (assigned[b.id] ?? 0));
    return cands[0];
  };
  const lessonsOf: Record<string, number[]> = {};
  const give = (t: Teacher, n: number, grade: number) => {
    assigned[t.id] = (assigned[t.id] ?? 0) + n;
    (lessonsOf[t.id] ??= []).push(grade);
  };

  const lessons: Lesson[] = [];
  let lNo = 1;
  // 担任の授業を先に確保する（学年一斉・特別支援学級）。
  for (const d of drafts.filter((x) => x.homeroom)) {
    const ts = d.classIds.map((cid) => homeroomOf[cid]).filter(Boolean);
    ts.forEach((t) => give(t, d.perWeek, d.grade));
    lessons.push({ id: `l${lNo++}`, subjectId: d.subjectId, classIds: d.classIds, teacherIds: ts.map((t) => t.id), perWeek: d.perWeek, fixed: [], code: d.code, allowSameDay: d.perWeek > settings.days.length });
  }
  // 自分のクラスの教科は担任が教える。
  const teaches = (t: Teacher, sub: string) => t.subjectIds.includes(sub);
  for (const d of drafts.filter((x) => !x.homeroom)) {
    let ts: Teacher[] = [];
    if (d.splitSubjects) {
      ts = d.splitSubjects.map((s) => pick(bySubject[s], d.perWeek, d.grade));
    } else if (d.subjectId === 'pe' && d.teacherCount === 2) {
      const a = pick(bySubject.pe.concat(seishi), d.perWeek, d.grade);
      give(a, d.perWeek, d.grade);
      const b = pick(bySubject.pe, d.perWeek, d.grade, [a]);
      assigned[a.id] -= d.perWeek; // 下でまとめて加算するので戻す
      lessonsOf[a.id].pop();
      ts = [a, b];
    } else {
      const hr = homeroomOf[d.classIds[0]];
      if (d.classIds.length === 1 && hr && teaches(hr, d.subjectId) && (assigned[hr.id] ?? 0) + d.perWeek <= cap(hr)) ts = [hr];
      else {
        const pool = d.grade === 0 ? (bySubject[d.subjectId] ?? []).filter((t) => !t.note?.startsWith('非常勤')) : bySubject[d.subjectId];
        ts = [pick(pool.length ? pool : (bySubject[d.subjectId] ?? specialTeachers), d.perWeek, d.grade)];
      }
    }
    ts.forEach((t) => give(t, d.perWeek, d.grade));
    lessons.push({ id: `l${lNo++}`, subjectId: d.subjectId, classIds: d.classIds, teacherIds: ts.map((t) => t.id), perWeek: d.perWeek, fixed: [], allowSameDay: d.perWeek > settings.days.length });
  }

  // 学年団：担任はそのクラスの学年、それ以外は最も多く教える学年。特別支援学級担任は「特支」。
  const homeroomGrade: Record<string, string> = {};
  for (const c of classes) if (c.homeroomTeacherId) homeroomGrade[c.homeroomTeacherId] = c.kind === 'special' ? '特支' : `${c.grade}学年`;
  for (const t of teachers) {
    if (homeroomGrade[t.id]) t.group = homeroomGrade[t.id];
    else {
      const gs = (lessonsOf[t.id] ?? []).filter((g) => g > 0);
      const counts = [1, 2, 3].map((g) => gs.filter((x) => x === g).length);
      const best = counts.indexOf(Math.max(...counts));
      t.group = gs.length ? `${best + 1}学年` : '特支';
    }
  }
  for (const t of [kyomu, seishi, tokushi]) t.group = '学年外';

  // 会議：運営、生指、教相
  const groupHead = (g: string) => teachers.find((t) => t.group === g && !homeroomGrade[t.id]) ?? teachers.find((t) => t.group === g)!;
  const meetings: Meeting[] = [
    { id: 'm1', name: '運営委員会', short: '運営', teacherIds: [kyomu.id, seishi.id, tokushi.id, groupHead('1学年').id, groupHead('2学年').id, groupHead('3学年').id], perWeek: 1, fixed: [] },
    { id: 'm2', name: '生徒指導部会', short: '生指', teacherIds: [seishi.id, ...[1, 2, 3].map((g) => teachers.filter((t) => t.group === `${g}学年`)[1].id)], perWeek: 1, fixed: [] },
    { id: 'm3', name: '教育相談部会', short: '教相', teacherIds: [tokushi.id, ...[1, 2, 3].map((g) => teachers.filter((t) => t.group === `${g}学年`)[2].id)], perWeek: 1, fixed: [] },
  ];

  // 並び：学年団ごと、教科順
  const groupOrder = ['1学年', '2学年', '3学年', '特支', '学年外'];
  const subOrder = JUNIOR_SUBJECTS.map((s) => s.id);
  teachers.sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || subOrder.indexOf(a.subjectIds[0]) - subOrder.indexOf(b.subjectIds[0]) || a.id.localeCompare(b.id));

  // 特別教室：使う授業の数から、同じ時限に使える数を決める（週のコマ数の6割程度で回るように）。
  const slotsPerWeek = settings.periodsPerDay.reduce((a, b) => a + b, 0);
  const roomDefs: [string, string, string[]][] = [
    ['r-mus', '音楽室', ['mus']],
    ['r-art', '美術室', ['art']],
    ['r-gym', '体育館', ['pe']],
    ['r-tech', '技術室・家庭科室', ['tech']],
  ];
  const rooms: Room[] = roomDefs.map(([id, name, subs]) => {
    const used = lessons.filter((l) => subs.includes(l.subjectId)).reduce((a, l) => a + l.perWeek, 0);
    return { id, name, capacity: Math.max(1, Math.ceil(used / (slotsPerWeek * 0.6))) };
  });
  for (const l of lessons) {
    const r = roomDefs.find(([, , subs]) => subs.includes(l.subjectId));
    if (r) l.roomId = r[0];
    // 技術・家庭と作業学習は2時間続きにする。
    if (l.subjectId === 'tech' && l.perWeek >= 2) l.doubles = 1;
    if (l.subjectId === 'sagyo') l.doubles = Math.floor(l.perWeek / 2);
  }

  // 交流授業の例：最初の特別支援学級は、1年の最初の合同体育に入る（同じ時間に一緒に受ける）。
  const s1 = special[0];
  const pe1 = lessons.find((l) => l.subjectId === 'pe' && l.classIds.every((c) => c.startsWith('c1-')));
  const ownPe = lessons.find((l) => l.subjectId === 'pe' && l.classIds.length === 1 && l.classIds[0] === s1?.id);
  if (s1 && pe1 && ownPe && ownPe.perWeek === pe1.perWeek) {
    pe1.classIds = [...pe1.classIds, s1.id];
    lessons.splice(lessons.indexOf(ownPe), 1);
  }

  return { version: 1, settings, subjects: JUNIOR_SUBJECTS.map((s) => ({ ...s })), classes, teachers, lessons, meetings, rooms, soft: structuredClone(DEFAULT_SOFT) };
}
