// 時間割の手直し（コマを動かす・入れ替える・固定する）。画面から使う、副作用のない関数。
import type { SchoolData, SlotPos, Timetable } from './types';
import { parseSlotKey, slotKey } from './types';
import { ALL_PARTS, doublesOf, overloaded, partMask, sameDayAllowedMap, sameDayOkByPart } from './rules';
import { findConflicts } from '../solver/conflicts';

type Placements = Record<string, SlotPos[]>;

const same = (a: SlotPos, b: SlotPos) => a.day === b.day && a.period === b.period;
const has = (list: SlotPos[] | undefined, p: SlotPos) => !!list?.some((q) => same(q, p));
const byTime = (a: SlotPos, b: SlotPos) => a.day - b.day || a.period - b.period;

function doublesOfId(data: SchoolData, id: string): number {
  const l = data.lessons.find((x) => x.id === id);
  return l ? doublesOf(l) : 0;
}

/** その授業・会議の、pos を含むひとかたまり（2時間続きなら続いた2コマ、ほかは1コマ）。 */
export function blockAt(data: SchoolData, placements: Placements, id: string, pos: SlotPos): SlotPos[] {
  const ps = placements[id] ?? [];
  if (!has(ps, pos)) return [];
  if (doublesOfId(data, id) === 0) return [pos];
  // 同じ日の続いたコマを、前から2つずつ組にする
  const day = ps.filter((p) => p.day === pos.day).map((p) => p.period).sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const p of day) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === p - 1 && last.length < 2) last.push(p);
    else runs.push([p]);
  }
  const run = runs.find((r) => r.includes(pos.period))!;
  return run.map((period) => ({ day: pos.day, period }));
}

/** 授業・会議が持つ教員・クラス・特別教室。 */
export function resourcesOf(data: SchoolData, id: string): { teachers: string[]; classes: string[]; room?: string } {
  const l = data.lessons.find((x) => x.id === id);
  if (l) return { teachers: l.teacherIds, classes: l.classIds, room: l.roomId };
  const m = data.meetings.find((x) => x.id === id);
  return { teachers: m?.teacherIds ?? [], classes: [] };
}

/** 入力の画面で固定したコマか（手直しでは動かせない）。 */
export function isInputFixed(data: SchoolData, id: string, pos: SlotPos): boolean {
  const a = data.lessons.find((x) => x.id === id) ?? data.meetings.find((x) => x.id === id);
  return has(a?.fixed, pos);
}

export function isLocked(tt: Timetable | undefined, id: string, pos: SlotPos): boolean {
  return has(tt?.locked?.[id], pos);
}

export interface MoveResult {
  placements: Placements;
  /** 動いた授業・会議の id（入れ替えた相手を含む）。 */
  moved: string[];
  /** 動かしたかたまりの、動かした後の位置。 */
  to: SlotPos[];
  /** 入れ替えた相手。 */
  swapped?: { id: string; from: SlotPos[]; to: SlotPos[] };
  /** 動かせない理由（範囲外、固定など）。あれば placements は元のまま。 */
  error?: string;
  /** 動いたところに関わる重なり（after：動かした後の数、delta：増えた数）。 */
  score?: { after: number; delta: number };
}

/**
 * かたまり（from を含む）を、先頭が to に来るように動かす。
 * 動かした先に同じ教員・クラスを持つ同じ長さのかたまりがあれば、元の場所との入れ替えも試し、重なりが最も少ない方を選ぶ。
 */
export function moveBlock(data: SchoolData, tt: Timetable, id: string, from: SlotPos, to: SlotPos, opts?: { index?: OccIndex }): MoveResult {
  const placements = tt.placements;
  const block = blockAt(data, placements, id, from);
  const ppd = data.settings.periodsPerDay;
  const fail = (error: string): MoveResult => ({ placements, moved: [], to: [], error });
  if (block.length === 0) return fail('動かすコマが見つかりません。');
  if (block.some((p) => isInputFixed(data, id, p))) return fail('授業・会議の画面で固定したコマです。動かすには、そちらの固定を外してください。');
  if (block.some((p) => isLocked(tt, id, p))) return fail('固定したコマです。先に固定を外してください。');
  const start = block[0];
  const target = block.map((p) => ({ day: to.day, period: to.period + (p.period - start.period) }));
  if (target.some((p) => p.day >= ppd.length || p.period >= ppd[p.day] || p.period < 0)) return fail('2時間続きが、その日の時限の中に収まりません。');
  if (target.every((p, i) => same(p, block[i]))) return { placements, moved: [], to: block };
  const others = (placements[id] ?? []).filter((p) => !block.some((b) => same(b, p)));
  if (target.some((t) => others.some((p) => same(p, t)))) return fail('同じ授業が、すでにそのコマに入っています。');

  // 入れ替えの相手の候補：動かした先にいる、同じ教員・クラスを持つ同じ長さのかたまり
  const mine = resourcesOf(data, id);
  const occupants = new Set<string>();
  for (const [oid, ps] of Object.entries(placements)) {
    if (oid === id) continue;
    if (!ps.some((p) => target.some((t) => same(p, t)))) continue;
    const r = resourcesOf(data, oid);
    if (r.teachers.some((t) => mine.teachers.includes(t)) || r.classes.some((c) => mine.classes.includes(c))) occupants.add(oid);
  }
  const build = (swapId?: string) => {
    const next: Placements = { ...placements };
    const replace = (aid: string, olds: SlotPos[], news: SlotPos[]) => {
      const rest = (next[aid] ?? []).filter((p) => !olds.some((o) => same(o, p)));
      next[aid] = [...rest, ...news].sort(byTime);
    };
    replace(id, block, target);
    let swapped: MoveResult['swapped'];
    if (swapId) {
      const oBlock = blockAt(data, placements, swapId, target[0]);
      replace(swapId, oBlock, block);
      swapped = { id: swapId, from: oBlock, to: block };
    }
    return { placements: next, moved: swapped ? [id, swapped.id] : [id], to: target, swapped } as MoveResult;
  };
  // 入れ替えない場合と、入れ替えられる相手それぞれを比べ、重なりが最も少ないものを選ぶ
  const index = opts?.index ?? buildIndex(data, placements);
  let best = build();
  let bestScore = conflictDelta(data, index, placements, best.placements, best.moved);
  for (const oid of occupants) {
    const oBlock = blockAt(data, placements, oid, target[0]);
    const overlapsSelf = oBlock.some((p) => block.some((b) => same(b, p)));
    const fixed = oBlock.some((p) => isInputFixed(data, oid, p) || isLocked(tt, oid, p));
    if (oBlock.length !== block.length || !oBlock.every((p, i) => same(p, target[i])) || overlapsSelf || fixed) continue;
    const cand = build(oid);
    const sc = conflictDelta(data, index, placements, cand.placements, cand.moved);
    if (sc.after < bestScore.after || (sc.after === bestScore.after && sc.delta < bestScore.delta)) {
      best = cand;
      bestScore = sc;
    }
  }
  best.score = bestScore;
  return best;
}

/** 教員・クラス・特別教室ごとに、各コマに入っている授業・会議の一覧。 */
export type OccIndex = Map<string, string[]>;

export function buildIndex(data: SchoolData, placements: Placements): OccIndex {
  const idx: OccIndex = new Map();
  const add = (k: string, id: string) => {
    const v = idx.get(k);
    if (v) v.push(id);
    else idx.set(k, [id]);
  };
  for (const [id, ps] of Object.entries(placements)) {
    const r = resourcesOf(data, id);
    for (const p of ps) {
      const k = slotKey(p);
      r.teachers.forEach((t) => add(`t|${t}|${k}`, id));
      r.classes.forEach((c) => add(`c|${c}|${k}`, id));
      if (r.room) add(`r|${r.room}|${k}`, id);
    }
  }
  return idx;
}

/**
 * 動いた授業・会議に関わるところだけで、重なりの数を前後で比べる。
 * after は動かした後に、関わるところに残る重なりの数。
 */
export function conflictDelta(data: SchoolData, index: OccIndex, before: Placements, after: Placements, moved: string[]): { after: number; delta: number } {
  const keys = new Set<string>();
  const dayKeys = new Set<string>();
  for (const id of moved) {
    const r = resourcesOf(data, id);
    for (const p of [...(before[id] ?? []), ...(after[id] ?? [])]) {
      const k = slotKey(p);
      r.teachers.forEach((t) => keys.add(`t|${t}|${k}`));
      r.classes.forEach((c) => keys.add(`c|${c}|${k}`));
      if (r.room) keys.add(`r|${r.room}|${k}`);
      dayKeys.add(`${id}|${p.day}`);
    }
  }
  const capOf = new Map(data.rooms.map((r) => [r.id, r.capacity]));
  const off = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const allowed = sameDayAllowedMap(data);
  // 隔週・前期後期の区分（A週とB週は同じコマに入っても重ならない）
  const maskOf = (id: string) => {
    const l = data.lessons.find((x) => x.id === id);
    return l ? partMask(l.part) : ALL_PARTS;
  };
  const subjects = new Set(data.subjects.map((x) => x.id));
  const hasDoubles = (id: string) => doublesOfId(data, id) > 0;
  /** 授業・会議 id が、索引のキー（種類 t/c/r と id）の教員・クラス・特別教室を使うか。 */
  const uses = (id: string, kind: string, rid: string) => {
    const r = resourcesOf(data, id);
    return kind === 't' ? r.teachers.includes(rid) : kind === 'c' ? r.classes.includes(rid) : r.room === rid;
  };
  const count = (pl: Placements) => {
    let n = 0;
    for (const key of keys) {
      const [kind, rid, slot] = key.split('|');
      const pos = parseSlotKey(slot);
      // そのコマにいる授業・会議：動いていないものは索引から、動いたものは pl から
      const here = (index.get(key) ?? []).filter((x) => !moved.includes(x));
      for (const id of moved) if (has(pl[id], pos) && uses(id, kind, rid)) here.push(id);
      if (kind === 'r') {
        if (overloaded(here.map(maskOf), capOf.get(rid) ?? Infinity)) n++;
        continue;
      }
      if (overloaded(here.map(maskOf))) n++;
      if (kind === 't' && off.get(rid)?.has(slot)) n += here.filter((x) => moved.includes(x)).length;
    }
    // 同じ日に2回（findConflicts と同じく、授業はクラス×教科ごと、会議はそれ自身ごとに数える）
    for (const dk of dayKeys) {
      const [id, dayStr] = dk.split('|');
      const day = Number(dayStr);
      if (allowed.get(id)) continue;
      const entriesOf = (ids: string[]) => ids.flatMap((x) => (pl[x] ?? []).filter((p) => p.day === day).map((p) => ({ id: x, period: p.period, mask: maskOf(x) })));
      const l = data.lessons.find((x) => x.id === id);
      if (l && subjects.has(l.subjectId) && l.classIds.length > 0) {
        for (const c of l.classIds) {
          const group = data.lessons.filter((o) => o.subjectId === l.subjectId && o.classIds.includes(c) && !allowed.get(o.id)).map((o) => o.id);
          if (!sameDayOkByPart(entriesOf(group), hasDoubles)) n++;
        }
      } else if (!sameDayOkByPart(entriesOf([id]), hasDoubles)) n++;
    }
    return n;
  };
  const b = count(before);
  const a = count(after);
  return { after: a, delta: a - b };
}

export type TargetState = 'ok' | 'swap' | 'bad' | 'none';

/** かたまりを各コマへ動かしたときの見込み（重なりが増えないか、入れ替えになるか）。 */
export function targetStates(data: SchoolData, tt: Timetable, id: string, from: SlotPos): Map<string, TargetState> {
  const out = new Map<string, TargetState>();
  const index = buildIndex(data, tt.placements);
  data.settings.periodsPerDay.forEach((n, d) => {
    for (let p = 0; p < n; p++) {
      const to = { day: d, period: p };
      const r = moveBlock(data, tt, id, from, to, { index });
      if (r.error) {
        out.set(slotKey(to), 'none');
        continue;
      }
      if (r.moved.length === 0 || !r.score) continue;
      out.set(slotKey(to), r.score.after > 0 && r.score.delta >= 0 ? 'bad' : r.swapped ? 'swap' : 'ok');
    }
  });
  return out;
}

/** かたまりの固定を切り替える。 */
export function toggleLock(data: SchoolData, tt: Timetable, id: string, pos: SlotPos): Timetable {
  const block = blockAt(data, tt.placements, id, pos);
  const locked = { ...(tt.locked ?? {}) };
  const cur = locked[id] ?? [];
  const on = block.every((p) => has(cur, p));
  const nextList = on ? cur.filter((p) => !has(block, p)) : [...cur, ...block.filter((p) => !has(cur, p))];
  if (nextList.length) locked[id] = nextList;
  else delete locked[id];
  return { ...tt, locked };
}

/** 置き場所が変わって外れた固定を取り除く。 */
export function pruneLocks(tt: Timetable): Timetable {
  if (!tt.locked) return tt;
  const locked: Record<string, SlotPos[]> = {};
  for (const [id, ps] of Object.entries(tt.locked)) {
    const keep = ps.filter((p) => has(tt.placements[id], p));
    if (keep.length) locked[id] = keep;
  }
  return { ...tt, locked };
}

export function lockedCount(tt: Timetable | undefined): number {
  return Object.values(tt?.locked ?? {}).reduce((a, ps) => a + ps.length, 0);
}

/** 固定したコマを、授業・会議の固定コマに加えたデータを作る（部分的な作り直し用）。 */
export function withLocksAsFixed(data: SchoolData, tt: Timetable | undefined): SchoolData {
  const locked = tt?.locked;
  if (!locked || Object.keys(locked).length === 0) return data;
  const merge = <T extends { id: string; fixed: SlotPos[]; perWeek: number }>(a: T): T => {
    const add = (locked[a.id] ?? []).filter((p) => !has(a.fixed, p));
    return add.length ? { ...a, fixed: [...a.fixed, ...add].slice(0, a.perWeek) } : a;
  };
  return { ...data, lessons: data.lessons.map(merge), meetings: data.meetings.map(merge) };
}

/** 玉突きの手順の1つ（ある授業・会議のかたまりを、from から to へ）。 */
export interface ChainStep {
  id: string;
  from: SlotPos[];
  to: SlotPos[];
}

/** 玉突きの候補。選んだかたまりを target へ動かし、ぶつかる相手を別の場所へ動かして重なりをなくす。 */
export interface ChainSuggestion {
  target: SlotPos;
  steps: ChainStep[];
  placements: Placements;
  /** 動かした後の、できれば守る条件の違反の点数（少ないほどよい）。 */
  softPenalty: number;
}

function stepsOf(before: Placements, after: Placements, ids: string[]): ChainStep[] {
  const out: ChainStep[] = [];
  for (const id of new Set(ids)) {
    const b = before[id] ?? [];
    const a = after[id] ?? [];
    const from = b.filter((p) => !has(a, p));
    const to = a.filter((p) => !has(b, p));
    if (from.length || to.length) out.push({ id, from, to });
  }
  return out;
}

/**
 * 選んだかたまりを、そのままでは重なりができる先へ動かすための「玉突き」の候補を探す。
 * 1手目で選んだかたまりを動かし（入れ替えを含む）、そのあと、ぶつかった相手を1つずつ別の場所へ動かす（入れ替えを含む、全部で3手まで）。
 * 重なりが増えない手順だけを、できれば守る条件の違反が少ない順に返す。
 */
export function suggestChains(
  data: SchoolData,
  tt: Timetable,
  id: string,
  from: SlotPos,
  opts: { limit?: number; maxSteps?: number; softScore?: (p: Placements) => number } = {},
): ChainSuggestion[] {
  const limit = opts.limit ?? 5;
  const block = blockAt(data, tt.placements, id, from);
  if (block.length === 0 || block.some((p) => isInputFixed(data, id, p) || isLocked(tt, id, p))) return [];
  const base = tt.placements;
  const baseConflicts = findConflicts(data, base).length;
  const baseIndex = buildIndex(data, base);
  const ppd = data.settings.periodsPerDay;
  const bestByTarget = new Map<string, { delta: number; placements: Placements; moved: string[] }>();
  const maxSteps = opts.maxSteps ?? 3;
  type State = { placements: Placements; locked: Record<string, SlotPos[]>; delta: number; moved: string[] };
  const record = (key: string, st: State) => {
    const cur = bestByTarget.get(key);
    if (!cur || st.delta < cur.delta || (st.delta === cur.delta && st.moved.length < cur.moved.length)) bestByTarget.set(key, { delta: st.delta, placements: st.placements, moved: st.moved });
  };
  // ぶつかった相手を1つずつ動かしていく。重なりを増やさない動かし方を、よいものから少し試す。
  const extend = (st: State, key: string, steps: number) => {
    if (st.delta <= 0) {
      record(key, st);
      return;
    }
    if (steps >= maxSteps) return;
    const conf = findConflicts(data, st.placements).filter((c) => c.activityIds.some((a) => st.moved.includes(a)));
    const rivals = new Map<string, SlotPos>();
    for (const c of conf) {
      for (const a of c.activityIds) {
        if (st.moved.includes(a) || rivals.has(a)) continue;
        const pos = c.slot.period >= 0 ? c.slot : (st.placements[a] ?? []).find((q) => q.day === c.slot.day);
        if (pos && has(st.placements[a], pos)) rivals.set(a, pos);
      }
    }
    if (rivals.size === 0 || rivals.size > 4) return;
    const ttS: Timetable = { ...tt, placements: st.placements, locked: st.locked };
    const index = buildIndex(data, st.placements);
    const cands: { r: MoveResult; delta: number; after: number }[] = [];
    for (const [rid, rpos] of rivals) {
      const rBlock = blockAt(data, st.placements, rid, rpos);
      if (rBlock.length === 0 || rBlock.some((q) => isInputFixed(data, rid, q) || isLocked(ttS, rid, q))) continue;
      for (let d2 = 0; d2 < ppd.length; d2++) {
        for (let p2 = 0; p2 < ppd[d2]; p2++) {
          const r = moveBlock(data, ttS, rid, rpos, { day: d2, period: p2 }, { index });
          if (r.error || r.moved.length === 0 || !r.score || r.score.delta > 0) continue;
          cands.push({ r, delta: r.score.delta, after: r.score.after });
        }
      }
    }
    cands.sort((x, y) => x.delta - y.delta || x.after - y.after);
    const beam = steps === 1 ? 3 : 2;
    for (const c of cands.slice(0, beam)) {
      extend({ placements: c.r.placements, locked: lockAll(st.locked, c.r.placements, c.r.moved), delta: st.delta + c.delta, moved: [...st.moved, ...c.r.moved] }, key, steps + 1);
    }
  };

  for (let d = 0; d < ppd.length; d++) {
    for (let p = 0; p < ppd[d]; p++) {
      const to = { day: d, period: p };
      const r1 = moveBlock(data, tt, id, from, to, { index: baseIndex });
      if (r1.error || r1.moved.length === 0 || !r1.score) continue;
      // そのまま置けるところは、緑・青の枠で示しているので候補にしない
      if (!(r1.score.after > 0 && r1.score.delta >= 0)) continue;
      extend({ placements: r1.placements, locked: lockAll(tt.locked, r1.placements, r1.moved), delta: r1.score.delta, moved: r1.moved }, slotKey(to), 1);
    }
  }

  const out: ChainSuggestion[] = [];
  for (const [key, c] of bestByTarget) {
    // 差分での見積もりを、全体の点検で確かめる
    if (findConflicts(data, c.placements).length > baseConflicts) continue;
    out.push({ target: parseSlotKey(key), steps: stepsOf(base, c.placements, c.moved), placements: c.placements, softPenalty: opts.softScore ? opts.softScore(c.placements) : 0 });
  }
  out.sort((a, b) => a.softPenalty - b.softPenalty || a.steps.length - b.steps.length || a.target.day - b.target.day || a.target.period - b.target.period);
  return out.slice(0, limit);
}

/** 動いたものを、次の手で動かさないように固定扱いにする。 */
function lockAll(locked: Record<string, SlotPos[]> | undefined, placements: Placements, ids: string[]): Record<string, SlotPos[]> {
  const out = { ...(locked ?? {}) };
  for (const id of ids) out[id] = [...(out[id] ?? []), ...(placements[id] ?? [])];
  return out;
}
