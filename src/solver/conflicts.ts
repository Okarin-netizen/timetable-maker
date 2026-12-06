// 配置を点検し、「必ず守る条件」の違反を一覧にする。
// 自動作成の結果の確認、手直しの後の点検、取り込んだ時間割の点検に使う。
// 自動作成（solver.ts）の中では、同じ条件を速い形で数えている。判断の分かれやすいところは model/rules.ts にまとめている。
import type { SchoolData, SlotPos } from '../model/types';
import { parseSlotKey, slotKey } from '../model/types';
import { ALL_PARTS, canJoin, doublesOf, pairRuns, overloaded, partMask, sameDayAllowedMap, sameDayOkByPart } from '../model/rules';

/** lunch：2時間続きが昼休みをまたいでいる（resourceId は授業の id）。 */
export type ConflictKind = 'teacher' | 'class' | 'sameDay' | 'room' | 'lunch';

export interface ConflictInfo {
  kind: ConflictKind;
  /** 重なったコマ。sameDay のときは period が -1（その曜日全体）。 */
  slot: SlotPos;
  /** 重なった教員・クラス・特別教室の id。sameDay のときはクラスの id（会議ならその会議の id）。 */
  resourceId: string;
  activityIds: string[];
}

/** 授業と会議を、点検に必要な形にそろえたもの。 */
interface Item {
  id: string;
  teachers: string[];
  classes: string[];
  room?: string;
  /** 同じ日に2回を「クラス×教科」で数えるときの教科。会議やクラスのない授業は null（それ自身で数える）。 */
  subject: string | null;
  /** 隔週・前期後期の区分（rules.ts の partMask）。 */
  mask: number;
}

function itemsOf(data: SchoolData): Item[] {
  const subjects = new Set(data.subjects.map((s) => s.id));
  return [
    ...data.lessons.map((l) => ({
      id: l.id,
      teachers: l.teacherIds,
      classes: l.classIds,
      room: l.roomId,
      subject: subjects.has(l.subjectId) && l.classIds.length > 0 ? l.subjectId : null,
      mask: partMask(l.part),
    })),
    ...data.meetings.map((m) => ({ id: m.id, teachers: m.teacherIds, classes: [], room: undefined, subject: null, mask: ALL_PARTS })),
  ];
}

/** 配置を点検し、必ず守る条件の違反を一覧にする（手直し後の点検にも使う）。 */
export function findConflicts(data: SchoolData, placements: Record<string, SlotPos[]>): ConflictInfo[] {
  const byTeacher = new Map<string, string[]>(); // "教員|曜日-時限" → 授業・会議
  const byClass = new Map<string, string[]>();
  const byRoom = new Map<string, string[]>();
  const byDay = new Map<string, { resourceId: string; day: number; entries: { id: string; period: number; mask: number }[] }>();
  const push = <V,>(m: Map<string, V[]>, k: string, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  const allowed = sameDayAllowedMap(data);
  const items = itemsOf(data);

  for (const it of items) {
    for (const p of placements[it.id] ?? []) {
      const k = slotKey(p);
      for (const t of it.teachers) push(byTeacher, `${t}|${k}`, it.id);
      for (const c of it.classes) push(byClass, `${c}|${k}`, it.id);
      if (it.room) push(byRoom, `${it.room}|${k}`, it.id);
      if (allowed.get(it.id)) continue;
      // 同じ日に2回：授業はクラス×教科ごと、会議とクラスのない授業はそれ自身ごとに数える
      const groups = it.subject ? it.classes.map((c) => [c, `${c}|${it.subject}`]) : [[it.id, it.id]];
      for (const [resourceId, g] of groups) {
        const key = `${g}|${p.day}`;
        let v = byDay.get(key);
        if (!v) byDay.set(key, (v = { resourceId, day: p.day, entries: [] }));
        v.entries.push({ id: it.id, period: p.period, mask: it.mask });
      }
    }
  }

  const out: ConflictInfo[] = [];
  const split = (k: string) => {
    const i = k.lastIndexOf('|');
    return { id: k.slice(0, i), slot: parseSlotKey(k.slice(i + 1)) };
  };
  // A週とB週（前期と後期）の授業は同じコマに入っても重ならないので、区分ごとに数える
  const maskOf = new Map(items.map((it) => [it.id, it.mask]));
  const over = (ids: string[], cap = 1) => overloaded(ids.map((x) => maskOf.get(x) ?? ALL_PARTS), cap);
  for (const [k, ids] of byTeacher) if (over(ids)) out.push({ kind: 'teacher', resourceId: split(k).id, slot: split(k).slot, activityIds: ids });
  for (const [k, ids] of byClass) if (over(ids)) out.push({ kind: 'class', resourceId: split(k).id, slot: split(k).slot, activityIds: ids });
  const capOf = new Map(data.rooms.map((r) => [r.id, r.capacity]));
  for (const [k, ids] of byRoom) {
    const { id, slot } = split(k);
    const cap = capOf.get(id);
    if (cap !== undefined && over(ids, cap)) out.push({ kind: 'room', resourceId: id, slot, activityIds: ids });
  }
  const hasDoubles = new Map(data.lessons.map((l) => [l.id, doublesOf(l) > 0]));
  for (const v of byDay.values()) {
    if (sameDayOkByPart(v.entries, (id) => !!hasDoubles.get(id))) continue;
    out.push({ kind: 'sameDay', resourceId: v.resourceId, slot: { day: v.day, period: -1 }, activityIds: [...new Set(v.entries.map((e) => e.id))] });
  }
  // 昼休みをまたいだ2時間続き
  if (data.settings.lunchAfter) {
    for (const l of data.lessons) {
      if (!hasDoubles.get(l.id)) continue;
      const ps = placements[l.id] ?? [];
      for (const day of new Set(ps.map((p) => p.day))) {
        for (const run of pairRuns(ps.filter((p) => p.day === day).map((p) => p.period))) {
          if (run.length === 2 && !canJoin(data.settings, run[0])) out.push({ kind: 'lunch', resourceId: l.id, slot: { day, period: run[0] }, activityIds: [l.id] });
        }
      }
    }
  }
  // 勤務時間外
  const unavailable = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  for (const it of items) {
    for (const p of placements[it.id] ?? []) {
      for (const t of it.teachers) if (unavailable.get(t)?.has(slotKey(p))) out.push({ kind: 'teacher', resourceId: t, slot: p, activityIds: [it.id] });
    }
  }
  return out;
}
