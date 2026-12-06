// 自動作成の前に入力を点検し、組めない原因になりそうな矛盾を先に知らせる。
import type { SchoolData } from './types';
import { parseSlotKey, slotKey } from './types';
import { canJoin, doublesOf, overloaded, partMask, rotationOf, slotLoad } from './rules';

export interface Issue {
  level: 'error' | 'warning';
  message: string;
}

export function validate(data: SchoolData): Issue[] {
  const issues: Issue[] = [];
  const { settings } = data;
  const totalSlots = settings.periodsPerDay.reduce((a, b) => a + b, 0);
  const teacherName = new Map(data.teachers.map((t) => [t.id, t.name]));
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const subjectName = new Map(data.subjects.map((s) => [s.id, s.name]));
  const roomById = new Map(data.rooms.map((r) => [r.id, r]));
  const err = (message: string) => issues.push({ level: 'error', message });
  const warn = (message: string) => issues.push({ level: 'warning', message });

  if (totalSlots === 0) err('基本設定で、曜日ごとの時限数を入れてください。');

  // クラスの週時数
  // 隔週・前期後期の授業は、A週とB週（前期と後期）を同じコマに組み合わせたときのコマ数で数える
  const classItems = new Map<string, typeof data.lessons>();
  for (const l of data.lessons) for (const c of l.classIds) classItems.set(c, [...(classItems.get(c) ?? []), l]);
  for (const c of data.classes) {
    const h = slotLoad(classItems.get(c.id) ?? []);
    if (h > totalSlots) err(`${c.name}：授業が週${h}コマあり、週の${totalSlots}コマを超えています。`);
    else if (h < totalSlots) warn(`${c.name}：授業が週${h}コマで、週の${totalSlots}コマより${totalSlots - h}コマ少なく、空きができます。`);
  }

  // 教員の担当コマ数と勤務時間
  const loadItems = new Map<string, { perWeek: number; part?: (typeof data.lessons)[number]['part'] }[]>();
  for (const l of data.lessons) for (const t of l.teacherIds) loadItems.set(t, [...(loadItems.get(t) ?? []), l]);
  for (const m of data.meetings) for (const t of m.teacherIds) loadItems.set(t, [...(loadItems.get(t) ?? []), m]);
  const inWeek = (k: string) => {
    const p = parseSlotKey(k);
    return p.day >= 0 && p.day < settings.days.length && p.period >= 0 && p.period < (settings.periodsPerDay[p.day] ?? 0);
  };
  for (const t of data.teachers) {
    // 時限を減らした後などに残っている、週の外の勤務時間外は数えない
    const avail = totalSlots - new Set(t.unavailable.filter(inWeek)).size;
    const n = slotLoad(loadItems.get(t.id) ?? []);
    if (n > avail) err(`${t.name}：担当が週${n}コマあり、勤務できる${avail}コマを超えています。`);
  }

  // 授業ごとの点検
  const unavailable = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const describe = (subjectId: string, classIds: string[]) => `${subjectName.get(subjectId) ?? '（教科なし）'}（${classIds.map((c) => className.get(c) ?? '?').join('・') || 'クラスなし'}）`;
  for (const l of data.lessons) {
    const label = describe(l.subjectId, l.classIds);
    if (!subjectName.has(l.subjectId)) err(`${label}：教科が選ばれていません。`);
    if (l.classIds.length === 0) err(`${label}：クラスが選ばれていません。`);
    if (l.teacherIds.length === 0) warn(`${label}：担当教員がいません。`);
    if (l.perWeek <= 0) warn(`${label}：週の回数が0です。`);
    if (l.fixed.length > l.perWeek) err(`${label}：固定したコマ（${l.fixed.length}）が週の回数（${l.perWeek}）より多くなっています。`);
    checkCommonTime(label, l.teacherIds, l.perWeek, l.fixed);
    const dbl = l.doubles ?? 0;
    if (dbl * 2 > l.perWeek) err(`${label}：2時間続きが${dbl}回（${dbl * 2}コマ）あり、週の回数（${l.perWeek}）を超えています。`);
    else if (dbl > 0) {
      let pairs = 0;
      settings.periodsPerDay.forEach((n, d) => {
        for (let p = 0; p + 1 < n; p++) if (canJoin(settings, p) && l.teacherIds.every((t) => !unavailable.get(t)?.has(`${d}-${p}`) && !unavailable.get(t)?.has(`${d}-${p + 1}`))) pairs++;
      });
      if (pairs === 0) err(`${label}：担当教員が全員勤務している続いた2コマ（昼休みをまたがないもの）がないので、2時間続きを置けません。`);
    }
    if (l.rotate) {
      if (!rotationOf(l)) warn(`${label}：「入れ違い」は、クラス2つ・先生2人で2時間続きがあり、1時間目に2人が別のクラスを受け持つときだけ使えます。今はふつうの合同の授業として置きます。`);
      else if (doublesOf(l) * 2 < l.perWeek) warn(`${label}：「入れ違い」は2時間続きの回だけです。1時間だけの回は、2人の先生が2クラスを合同で受け持つ形で置きます。`);
    }
    if (l.roomId && !roomById.has(l.roomId)) warn(`${label}：特別教室が見つかりません。授業の画面で選び直してください。`);
  }

  // 特別教室の使用数
  for (const r of data.rooms) {
    const used = slotLoad(data.lessons.filter((l) => l.roomId === r.id));
    if (r.capacity <= 0 && used > 0) err(`${r.name}：同じ時限に使える数が0なので、この教室を使う授業を置けません。`);
    else if (used > r.capacity * totalSlots) err(`${r.name}：使う授業が週${used}コマあり、${r.capacity}つずつでは週${r.capacity * totalSlots}コマまでしか入りません。`);
  }
  for (const m of data.meetings) {
    const label = `会議「${m.name}」`;
    if (m.teacherIds.length === 0) warn(`${label}：参加する教員がいません。`);
    if (m.fixed.length > m.perWeek) err(`${label}：固定したコマが週の回数より多くなっています。`);
    checkCommonTime(label, m.teacherIds, m.perWeek, m.fixed);
  }

  function checkCommonTime(label: string, teacherIds: string[], perWeek: number, fixed: { day: number; period: number }[]) {
    let common = 0;
    settings.periodsPerDay.forEach((n, d) => {
      for (let p = 0; p < n; p++) if (teacherIds.every((t) => !unavailable.get(t)?.has(`${d}-${p}`))) common++;
    });
    if (common < perWeek) {
      err(`${label}：${teacherIds.map((t) => teacherName.get(t)).join('・')}が全員勤務しているコマが${common}しかなく、週${perWeek}回を置けません。`);
    }
    for (const f of fixed) {
      if (f.day >= settings.days.length || f.period >= (settings.periodsPerDay[f.day] ?? 0)) {
        err(`${label}：固定したコマ（${settings.days[f.day] ?? '?'}${f.period + 1}）が時間割の範囲外です。`);
        continue;
      }
      const off = teacherIds.filter((t) => unavailable.get(t)?.has(slotKey(f)));
      if (off.length) err(`${label}：固定した${settings.days[f.day]}${f.period + 1}は、${off.map((t) => teacherName.get(t)).join('・')}の勤務時間外です。`);
    }
  }

  // 固定コマ同士の重なり（同じ名前の教員やクラスがいても取り違えないよう、id で数える）
  const fixedAt = new Map<string, { who: string; when: string; labels: string[]; masks: number[] }>();
  const addFixed = (id: string, who: string, f: { day: number; period: number }, label: string, mask: number) => {
    const key = `${id}|${slotKey(f)}`;
    let v = fixedAt.get(key);
    if (!v) fixedAt.set(key, (v = { who, when: `${settings.days[f.day]}${f.period + 1}`, labels: [], masks: [] }));
    v.labels.push(label);
    v.masks.push(mask);
  };
  for (const l of data.lessons) {
    const label = describe(l.subjectId, l.classIds);
    const mask = partMask(l.part);
    for (const f of l.fixed) {
      l.teacherIds.forEach((t) => addFixed(t, teacherName.get(t) ?? '?', f, label, mask));
      l.classIds.forEach((c) => addFixed(c, className.get(c) ?? '?', f, label, mask));
    }
  }
  for (const m of data.meetings) for (const f of m.fixed) m.teacherIds.forEach((t) => addFixed(t, teacherName.get(t) ?? '?', f, `会議「${m.name}」`, partMask()));
  // A週とB週（前期と後期）の授業は、同じコマに固定しても重ならない
  for (const { who, when, labels, masks } of fixedAt.values()) if (overloaded(masks)) err(`${who}の${when}に、固定したコマが重なっています（${labels.join('、')}）。`);

  return issues;
}
