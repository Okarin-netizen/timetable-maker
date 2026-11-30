// 時間割の自動作成。
// 「必ず守る」条件（教員・クラスの重なりなし、勤務時間外に入れない、固定コマ、同じ教科を1日2回入れない）
// の違反数を、局所探索（タブー探索＋交換）で0まで減らす。サーバーは使わず、ブラウザ内で動く。
import type { SchoolData, SlotPos } from '../model/types';
import { slotKey } from '../model/types';
import { buildSlotGrid } from './slots';

export interface SolveOptions {
  timeLimitMs?: number;
  seed?: number;
  onProgress?: (p: SolveProgress) => void;
  /** true を返すと探索を止める。 */
  shouldStop?: () => boolean;
}

export interface SolveProgress {
  iterations: number;
  conflicts: number;
  bestConflicts: number;
  elapsedMs: number;
}

export type ConflictKind = 'teacher' | 'class' | 'sameDay';

export interface ConflictInfo {
  kind: ConflictKind;
  slot: SlotPos;
  /** 重なった教員またはクラスの id。sameDay のときはクラスの id。 */
  resourceId: string;
  activityIds: string[];
}

export interface SolveResult {
  placements: Record<string, SlotPos[]>;
  conflicts: number;
  details: ConflictInfo[];
  iterations: number;
  elapsedMs: number;
  /** 置ける場所が1つもなかった授業・会議（勤務時間が合わないなど）。 */
  impossible: string[];
}

interface Activity {
  id: string;
  teachers: number[];
  classes: number[];
  subject: number; // -1 は会議
  allowSameDay: boolean;
}

/** 再現できる乱数（mulberry32）。 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function solve(data: SchoolData, opts: SolveOptions = {}): SolveResult {
  const t0 = Date.now();
  const timeLimit = opts.timeLimitMs ?? 120_000;
  const rand = rng(opts.seed ?? 12345);
  const grid = buildSlotGrid(data.settings);
  const S = grid.count;
  const D = grid.days;

  const tIdx = new Map(data.teachers.map((t, i) => [t.id, i]));
  const cIdx = new Map(data.classes.map((c, i) => [c.id, i]));
  const sIdx = new Map(data.subjects.map((s, i) => [s.id, i]));
  const T = data.teachers.length;
  const C = data.classes.length;
  const SUB = Math.max(1, data.subjects.length);

  // 教員ごとの勤務可能なコマ
  const teacherOk: Uint8Array[] = data.teachers.map((t) => {
    const ok = new Uint8Array(S).fill(1);
    for (const k of t.unavailable) {
      const [d, p] = k.split('-').map(Number);
      const i = grid.index({ day: d, period: p });
      if (i >= 0) ok[i] = 0;
    }
    return ok;
  });

  // 授業と会議を同じ「活動」として扱う。
  const acts: Activity[] = [];
  const counts: number[] = [];
  const fixedOf: number[][] = [];
  for (const l of data.lessons) {
    acts.push({
      id: l.id,
      teachers: l.teacherIds.map((id) => tIdx.get(id)).filter((x): x is number => x !== undefined),
      classes: l.classIds.map((id) => cIdx.get(id)).filter((x): x is number => x !== undefined),
      subject: sIdx.get(l.subjectId) ?? -1,
      allowSameDay: !!l.allowSameDay || l.perWeek > D,
    });
    counts.push(l.perWeek);
    fixedOf.push(l.fixed.map((p) => grid.index(p)).filter((i) => i >= 0));
  }
  for (const m of data.meetings) {
    acts.push({
      id: m.id,
      teachers: m.teacherIds.map((id) => tIdx.get(id)).filter((x): x is number => x !== undefined),
      classes: [],
      subject: -1,
      allowSameDay: m.perWeek > D,
    });
    counts.push(m.perWeek);
    fixedOf.push(m.fixed.map((p) => grid.index(p)).filter((i) => i >= 0));
  }

  // 1コマずつの「駒」
  const instAct: number[] = [];
  const instPinned: boolean[] = [];
  const instDomain: number[][] = [];
  const impossible: string[] = [];
  acts.forEach((a, ai) => {
    const domain: number[] = [];
    for (let s = 0; s < S; s++) if (a.teachers.every((t) => teacherOk[t][s])) domain.push(s);
    if (domain.length === 0) impossible.push(a.id);
    // 勤務できる曜日の数より回数が多いときは、同じ日に2回入るのを認める
    const dayCount = new Set(domain.map((s) => grid.dayOf[s])).size;
    if (counts[ai] > dayCount) a.allowSameDay = true;
    for (let k = 0; k < counts[ai]; k++) {
      instAct.push(ai);
      const f = fixedOf[ai][k];
      if (f !== undefined) {
        instPinned.push(true);
        instDomain.push([f]);
      } else {
        instPinned.push(false);
        // 置ける場所がなければ、仕方なく全コマを候補にする（違反として残る）
        instDomain.push(domain.length ? domain : Array.from({ length: S }, (_, i) => i));
      }
    }
  });
  const N = instAct.length;

  // 占有の数え上げ
  const tOcc = new Int16Array(T * S);
  const cOcc = new Int16Array(C * S);
  const csd = new Int16Array(C * SUB * D); // クラス×教科×曜日
  const aDay = new Int16Array(acts.length * D); // 会議の同日回数
  const slotOf = new Int32Array(N).fill(-1);
  let cost = 0;

  const remove = (i: number) => {
    const s = slotOf[i];
    if (s < 0) return;
    const a = acts[instAct[i]];
    for (const t of a.teachers) if (--tOcc[t * S + s] >= 1) cost--;
    for (const c of a.classes) if (--cOcc[c * S + s] >= 1) cost--;
    if (!a.allowSameDay) {
      const d = grid.dayOf[s];
      if (a.subject >= 0 && a.classes.length) {
        for (const c of a.classes) if (--csd[(c * SUB + a.subject) * D + d] >= 1) cost--;
      } else if (--aDay[instAct[i] * D + d] >= 1) cost--;
    }
    slotOf[i] = -1;
  };
  const place = (i: number, s: number) => {
    const a = acts[instAct[i]];
    for (const t of a.teachers) if (tOcc[t * S + s]++ >= 1) cost++;
    for (const c of a.classes) if (cOcc[c * S + s]++ >= 1) cost++;
    if (!a.allowSameDay) {
      const d = grid.dayOf[s];
      if (a.subject >= 0 && a.classes.length) {
        for (const c of a.classes) if (csd[(c * SUB + a.subject) * D + d]++ >= 1) cost++;
      } else if (aDay[instAct[i] * D + d]++ >= 1) cost++;
    }
    slotOf[i] = s;
  };
  const moveCost = (i: number, s: number) => {
    const old = slotOf[i];
    const before = cost;
    remove(i);
    place(i, s);
    const after = cost;
    remove(i);
    place(i, old);
    return after - before;
  };
  const isConflicted = (i: number) => {
    const s = slotOf[i];
    const a = acts[instAct[i]];
    for (const t of a.teachers) if (tOcc[t * S + s] > 1) return true;
    for (const c of a.classes) if (cOcc[c * S + s] > 1) return true;
    if (!a.allowSameDay) {
      const d = grid.dayOf[s];
      if (a.subject >= 0 && a.classes.length) {
        for (const c of a.classes) if (csd[(c * SUB + a.subject) * D + d] > 1) return true;
      } else if (aDay[instAct[i] * D + d] > 1) return true;
    }
    return false;
  };

  // コマごとの駒の一覧（交換相手を探すため）
  const atSlot: Set<number>[] = Array.from({ length: S }, () => new Set());
  const doMove = (i: number, s: number) => {
    if (slotOf[i] >= 0) atSlot[slotOf[i]].delete(i);
    remove(i);
    place(i, s);
    atSlot[s].add(i);
  };

  // 初期配置：置き場所の少ない駒・大きい授業から、増える違反が最も少ないコマへ置く。
  const order = Array.from({ length: N }, (_, i) => i);
  const weight = (i: number) => {
    const a = acts[instAct[i]];
    return (instPinned[i] ? -1e6 : 0) + instDomain[i].length * 10 - (a.teachers.length + a.classes.length);
  };
  order.sort((x, y) => weight(x) - weight(y) || rand() - 0.5);
  for (const i of order) {
    let best = Infinity;
    let cands: number[] = [];
    for (const s of instDomain[i]) {
      const before = cost;
      place(i, s);
      const delta = cost - before;
      remove(i);
      if (delta < best) {
        best = delta;
        cands = [s];
      } else if (delta === best) cands.push(s);
    }
    doMove(i, cands[Math.floor(rand() * cands.length)]);
  }

  // 局所探索
  const movable = order.filter((i) => !instPinned[i] && instDomain[i].length > 1);
  const tabu = new Int32Array(N * S); // 駒iをコマsに戻すのを禁止する期限
  let iter = 0;
  let best = cost;
  let bestSlots = Int32Array.from(slotOf);
  let lastImprove = 0;
  let lastReport = 0;
  const report = () => opts.onProgress?.({ iterations: iter, conflicts: cost, bestConflicts: best, elapsedMs: Date.now() - t0 });

  const pickConflicted = (): number => {
    for (let k = 0; k < 60; k++) {
      const i = movable[Math.floor(rand() * movable.length)];
      if (isConflicted(i)) return i;
    }
    const list = movable.filter(isConflicted);
    return list.length ? list[Math.floor(rand() * list.length)] : -1;
  };

  while (cost > 0 && movable.length > 0) {
    iter++;
    if ((iter & 255) === 0) {
      const now = Date.now();
      if (now - t0 > timeLimit || opts.shouldStop?.()) break;
      if (now - lastReport > 200) {
        lastReport = now;
        report();
      }
    }
    const i = pickConflicted();
    if (i < 0) break; // 動かせる駒に違反がない（固定コマ同士の衝突など）
    const s0 = slotOf[i];

    // 候補：単純な移動と、移動先の駒との入れ替え
    let bestDelta = Infinity;
    let bestMove: [number, number, number] | null = null; // [s, j, s0] j=-1 なら単純移動
    let ties = 0;
    const consider = (delta: number, s: number, j: number, aspiring: boolean) => {
      const isTabu = tabu[i * S + s] > iter && !aspiring;
      if (isTabu) return;
      if (delta < bestDelta) {
        bestDelta = delta;
        bestMove = [s, j, s0];
        ties = 1;
      } else if (delta === bestDelta && rand() < 1 / ++ties) {
        bestMove = [s, j, s0];
      }
    };
    const a = acts[instAct[i]];
    for (const s of instDomain[i]) {
      if (s === s0) continue;
      const d = moveCost(i, s);
      consider(d, s, -1, cost + d < best);
      // 入れ替え：s にいる、同じ教員かクラスを持つ駒 j を s0 へ
      for (const j of atSlot[s]) {
        if (instPinned[j]) continue;
        const b = acts[instAct[j]];
        const shares = b.teachers.some((t) => a.teachers.includes(t)) || b.classes.some((c) => a.classes.includes(c));
        if (!shares) continue;
        if (!instDomain[j].includes(s0)) continue;
        const before = cost;
        remove(i);
        remove(j);
        place(i, s);
        place(j, s0);
        const delta = cost - before;
        remove(i);
        remove(j);
        place(i, s0);
        place(j, s);
        consider(delta, s, j, cost + delta < best);
      }
    }
    if (rand() < 0.01 || !bestMove) {
      // ときどき無作為に動かして行き詰まりを抜ける
      const s = instDomain[i][Math.floor(rand() * instDomain[i].length)];
      bestMove = [s, -1, s0];
    }
    const [s, j] = bestMove as [number, number, number];
    doMove(i, s);
    tabu[i * S + s0] = iter + 10 + Math.floor(rand() * 10);
    if (j >= 0) {
      doMove(j, s0);
      tabu[j * S + s] = iter + 10 + Math.floor(rand() * 10);
    }

    if (cost < best) {
      best = cost;
      bestSlots = Int32Array.from(slotOf);
      lastImprove = iter;
    } else if (iter - lastImprove > 20000) {
      // 長く改善しないときは最良解から揺さぶって再開
      for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);
      for (let k = 0; k < 15; k++) {
        const m = movable[Math.floor(rand() * movable.length)];
        doMove(m, instDomain[m][Math.floor(rand() * instDomain[m].length)]);
      }
      lastImprove = iter;
    }
  }

  // 最良解に戻す
  if (cost > best) for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);
  report();

  const placements: Record<string, SlotPos[]> = {};
  for (let i = 0; i < N; i++) (placements[acts[instAct[i]].id] ??= []).push(grid.pos[slotOf[i]]);

  return {
    placements,
    conflicts: cost,
    details: findConflicts(data, placements),
    iterations: iter,
    elapsedMs: Date.now() - t0,
    impossible,
  };
}

/** 配置を点検し、必ず守る条件の違反を一覧にする（手直し後の点検にも使う）。 */
export function findConflicts(data: SchoolData, placements: Record<string, SlotPos[]>): ConflictInfo[] {
  const out: ConflictInfo[] = [];
  const tMap = new Map<string, string[]>();
  const cMap = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, id: string) => {
    const v = m.get(k);
    if (v) v.push(id);
    else m.set(k, [id]);
  };
  const D = data.settings.days.length;
  const items = [
    ...data.lessons.map((l) => ({ id: l.id, teachers: l.teacherIds, classes: l.classIds, subject: l.subjectId as string | null, allowSameDay: !!l.allowSameDay || l.perWeek > D })),
    ...data.meetings.map((m) => ({ id: m.id, teachers: m.teacherIds, classes: [] as string[], subject: null, allowSameDay: m.perWeek > D })),
  ];
  const sameDay = new Map<string, string[]>();
  for (const it of items) {
    for (const p of placements[it.id] ?? []) {
      const k = slotKey(p);
      it.teachers.forEach((t) => add(tMap, `${t}|${k}`, it.id));
      it.classes.forEach((c) => add(cMap, `${c}|${k}`, it.id));
      if (!it.allowSameDay && it.subject) it.classes.forEach((c) => add(sameDay, `${c}|${it.subject}|${p.day}`, it.id));
    }
  }
  const parse = (k: string) => {
    const [d, p] = k.split('-').map(Number);
    return { day: d, period: p };
  };
  for (const [k, ids] of tMap) if (ids.length > 1) {
    const [t, s] = k.split('|');
    out.push({ kind: 'teacher', resourceId: t, slot: parse(s), activityIds: ids });
  }
  for (const [k, ids] of cMap) if (ids.length > 1) {
    const [c, s] = k.split('|');
    out.push({ kind: 'class', resourceId: c, slot: parse(s), activityIds: ids });
  }
  for (const [k, ids] of sameDay) if (ids.length > 1) {
    const [c, , d] = k.split('|');
    out.push({ kind: 'sameDay', resourceId: c, slot: { day: Number(d), period: -1 }, activityIds: ids });
  }
  // 勤務時間外
  const unavailable = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  for (const it of items) for (const p of placements[it.id] ?? []) for (const t of it.teachers) {
    if (unavailable.get(t)?.has(slotKey(p))) out.push({ kind: 'teacher', resourceId: t, slot: p, activityIds: [it.id] });
  }
  return out;
}
