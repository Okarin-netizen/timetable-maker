// 時間割の自動作成。サーバーは使わず、ブラウザ内で動く。
// 第1段階：「必ず守る」条件（教員・クラスの重なりなし、勤務時間外に入れない、固定コマ、
//   同じ教科を1日2回入れない、特別教室の定員）の違反数を、局所探索（タブー探索＋交換）で0まで減らす。
// 第2段階：必ず守る条件を保ったまま、「できれば守る」条件の違反（重要度で重み付け）を減らす。
import type { SchoolData, SlotPos } from '../model/types';
import { slotKey } from '../model/types';
import { buildSlotGrid } from './slots';
import { findSoftViolations, softWeights, spreadApplies } from './soft';

export interface SolveOptions {
  timeLimitMs?: number;
  /** できれば守る条件を減らす段階に使う時間の上限。 */
  softTimeMs?: number;
  seed?: number;
  onProgress?: (p: SolveProgress) => void;
  /** true を返すと探索を止める。 */
  shouldStop?: () => boolean;
}

export interface SolveProgress {
  phase: 'hard' | 'soft';
  iterations: number;
  conflicts: number;
  bestConflicts: number;
  softPenalty: number;
  elapsedMs: number;
}

export type ConflictKind = 'teacher' | 'class' | 'sameDay' | 'room';

export interface ConflictInfo {
  kind: ConflictKind;
  slot: SlotPos;
  /** 重なった教員・クラス・特別教室の id。sameDay のときはクラスの id。 */
  resourceId: string;
  activityIds: string[];
}

export interface SolveResult {
  placements: Record<string, SlotPos[]>;
  conflicts: number;
  details: ConflictInfo[];
  softPenalty: number;
  iterations: number;
  elapsedMs: number;
  /** 置ける場所が1つもなかった授業・会議（勤務時間が合わないなど）。 */
  impossible: string[];
}

interface Activity {
  id: string;
  isLesson: boolean;
  teachers: number[];
  classes: number[];
  room: number; // -1 は特別教室なし
  subject: number; // -1 は会議
  allowSameDay: boolean;
  spread: boolean;
  prefer: 0 | 1 | 2; // 0 なし、1 午前、2 午後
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

/** 2時間続きの回数を、週の回数に収まる範囲にそろえる。 */
export const doublesOf = (l: { perWeek: number; doubles?: number }) => Math.max(0, Math.min(l.doubles ?? 0, Math.floor(l.perWeek / 2)));

export function solve(data: SchoolData, opts: SolveOptions = {}): SolveResult {
  const t0 = Date.now();
  const timeLimit = opts.timeLimitMs ?? 120_000;
  const rand = rng(opts.seed ?? 12345);
  const grid = buildSlotGrid(data.settings);
  const S = grid.count;
  const D = grid.days;
  const W = softWeights(data.soft);
  const softEnabled = W.perDay + W.consec + W.spread + W.prefer + W.teacherOff + W.avoidPeriod > 0;

  const tIdx = new Map(data.teachers.map((t, i) => [t.id, i]));
  const cIdx = new Map(data.classes.map((c, i) => [c.id, i]));
  const sIdx = new Map(data.subjects.map((s, i) => [s.id, i]));
  const rIdx = new Map(data.rooms.map((r, i) => [r.id, i]));
  const T = data.teachers.length;
  const C = data.classes.length;
  const R = data.rooms.length;
  const SUB = Math.max(1, data.subjects.length);
  const roomCap = data.rooms.map((r) => Math.max(0, r.capacity));
  const dayStart: number[] = [];
  const dayLen: number[] = [];
  for (let s = 0; s < S; s++) {
    const d = grid.dayOf[s];
    if (dayStart[d] === undefined) dayStart[d] = s;
    dayLen[d] = (dayLen[d] ?? 0) + 1;
  }
  for (let d = 0; d < D; d++) {
    dayStart[d] ??= 0;
    dayLen[d] ??= 0;
  }
  const periodOf = grid.pos.map((p) => p.period);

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
  // 教員の「できれば空けたいコマ」と、教科の「入れない時限」
  const teacherPrefOff: (Uint8Array | null)[] = data.teachers.map((t) => {
    if (!t.preferOff?.length) return null;
    const off = new Uint8Array(S);
    for (const k of t.preferOff) {
      const [d, p] = k.split('-').map(Number);
      const i = grid.index({ day: d, period: p });
      if (i >= 0) off[i] = 1;
    }
    return off;
  });
  const subjectAvoid: (Set<number> | null)[] = data.subjects.map((x) => (x.avoidPeriods?.length ? new Set(x.avoidPeriods) : null));
  const sameDayNext = (s: number) => s + 1 < S && grid.dayOf[s + 1] === grid.dayOf[s];

  // 授業と会議を同じ「活動」として扱う。
  const preferOf = new Map(data.subjects.map((s) => [s.id, s.prefer]));
  const acts: Activity[] = [];
  const shapes: { singles: number; doubles: number; fixed: number[] }[] = [];
  for (const l of data.lessons) {
    const pref = preferOf.get(l.subjectId);
    acts.push({
      id: l.id,
      isLesson: true,
      teachers: l.teacherIds.map((id) => tIdx.get(id)).filter((x): x is number => x !== undefined),
      classes: l.classIds.map((id) => cIdx.get(id)).filter((x): x is number => x !== undefined),
      room: l.roomId ? rIdx.get(l.roomId) ?? -1 : -1,
      subject: sIdx.get(l.subjectId) ?? -1,
      allowSameDay: !!l.allowSameDay,
      spread: spreadApplies(l.perWeek),
      prefer: pref === 'am' ? 1 : pref === 'pm' ? 2 : 0,
    });
    const dbl = doublesOf(l);
    shapes.push({ singles: l.perWeek - dbl * 2, doubles: dbl, fixed: l.fixed.map((p) => grid.index(p)).filter((i) => i >= 0) });
  }
  for (const m of data.meetings) {
    acts.push({
      id: m.id,
      isLesson: false,
      teachers: m.teacherIds.map((id) => tIdx.get(id)).filter((x): x is number => x !== undefined),
      classes: [],
      room: -1,
      subject: -1,
      allowSameDay: false,
      spread: false,
      prefer: 0,
    });
    shapes.push({ singles: m.perWeek, doubles: 0, fixed: m.fixed.map((p) => grid.index(p)).filter((i) => i >= 0) });
  }
  const A = acts.length;

  // 駒（1コマまたは2時間続き）。固定コマは、続いた2コマを2時間続きに当て、残りを1コマに当てる。
  const instAct: number[] = [];
  const instLen: number[] = [];
  const instPinned: boolean[] = [];
  const instDomain: number[][] = [];
  const impossible: string[] = [];
  acts.forEach((a, ai) => {
    const sh = shapes[ai];
    const okAt = (s: number, len: number) => {
      if (len === 2 && !sameDayNext(s)) return false;
      for (let k = 0; k < len; k++) if (!a.teachers.every((t) => teacherOk[t][s + k])) return false;
      return true;
    };
    const domain1: number[] = [];
    const domain2: number[] = [];
    for (let s = 0; s < S; s++) {
      if (okAt(s, 1)) domain1.push(s);
      if (sh.doubles && okAt(s, 2)) domain2.push(s);
    }
    if ((sh.singles && !domain1.length) || (sh.doubles && !domain2.length)) impossible.push(a.id);
    // 勤務できる曜日の数より回数が多いときは、同じ日に2回入るのを認める
    const dayCount = new Set(domain1.map((s) => grid.dayOf[s])).size;
    if (sh.singles + sh.doubles > dayCount) a.allowSameDay = true;

    const fixed = [...new Set(sh.fixed)].sort((x, y) => x - y);
    let singles = sh.singles;
    let doubles = sh.doubles;
    const add = (len: number, pin: number) => {
      instAct.push(ai);
      instLen.push(len);
      if (pin >= 0) {
        instPinned.push(true);
        instDomain.push([pin]);
      } else {
        instPinned.push(false);
        const dom = len === 2 ? domain2 : domain1;
        // 置ける場所がなければ、仕方なく全コマを候補にする（違反として残る）
        instDomain.push(dom.length ? dom : Array.from({ length: S }, (_, i) => i).filter((s) => len === 1 || sameDayNext(s)));
      }
    };
    for (let k = 0; k < fixed.length; k++) {
      const s = fixed[k];
      if (doubles && fixed[k + 1] === s + 1 && sameDayNext(s)) {
        add(2, s);
        doubles--;
        k++;
      } else if (singles) {
        add(1, s);
        singles--;
      } else if (doubles) {
        add(2, sameDayNext(s) ? s : Math.max(0, s - 1));
        doubles--;
      }
    }
    for (let k = 0; k < doubles; k++) add(2, -1);
    for (let k = 0; k < singles; k++) add(1, -1);
  });
  const N = instAct.length;
  const domOk = new Uint8Array(N * S);
  instDomain.forEach((dom, i) => dom.forEach((s) => (domOk[i * S + s] = 1)));

  // 占有の数え上げ
  const tOcc = new Int16Array(T * S);
  const tLes = new Int16Array(T * S); // 授業だけ（できれば守る条件用）
  const cOcc = new Int16Array(C * S);
  const rOcc = new Int16Array(R * S);
  const csd = new Int16Array(C * SUB * D); // クラス×教科×曜日
  const aDay = new Int16Array(A * D); // 活動×曜日の回数
  const slotOf = new Int32Array(N).fill(-1);
  let cost = 0;

  // できれば守る条件。trackSoft のときだけ差分で数える。
  let trackSoft = false;
  let soft = 0;
  const tdPen = new Int32Array(T * D);
  const spreadPen = new Int32Array(A);
  // soft.ts の teacherDayAmounts と同じ数え方を、配列を作らずに行う。
  const tdCalc = (t: number, d: number) => {
    const from = t * S + dayStart[d];
    const to = from + dayLen[d];
    let n = 0;
    let run = 0;
    let consecOver = 0;
    for (let x = from; x < to; x++) {
      if (tLes[x] > 0) {
        n++;
        run++;
      } else {
        if (run > W.consecLimit) consecOver += run - W.consecLimit;
        run = 0;
      }
    }
    if (run > W.consecLimit) consecOver += run - W.consecLimit;
    return Math.max(0, n - W.perDayLimit) * W.perDay + consecOver * W.consec;
  };
  const spreadCalc = (ai: number) => {
    let n = 0;
    for (let d = 0; d + 1 < D; d++) if (aDay[ai * D + d] > 0 && aDay[ai * D + d + 1] > 0) n++;
    return n * W.spread;
  };
  const preferCalc = (i: number, s: number) => {
    const a = acts[instAct[i]];
    if (!a.isLesson) return 0;
    let total = 0;
    if (a.prefer && W.prefer) {
      let n = 0;
      for (let k = 0; k < instLen[i]; k++) {
        const am = periodOf[s + k] < W.amPeriods;
        if ((a.prefer === 1) !== am) n++;
      }
      total += n * W.prefer;
    }
    if (W.teacherOff) {
      for (const t of a.teachers) {
        const off = teacherPrefOff[t];
        if (off) for (let k = 0; k < instLen[i]; k++) if (off[s + k]) total += W.teacherOff;
      }
    }
    if (W.avoidPeriod && a.subject >= 0) {
      const av = subjectAvoid[a.subject];
      if (av) for (let k = 0; k < instLen[i]; k++) if (av.has(periodOf[s + k])) total += W.avoidPeriod;
    }
    return total;
  };
  const softAll = () => {
    let total = 0;
    for (let t = 0; t < T; t++) for (let d = 0; d < D; d++) total += tdPen[t * D + d] = tdCalc(t, d);
    for (let ai = 0; ai < A; ai++) total += spreadPen[ai] = acts[ai].isLesson && acts[ai].spread ? spreadCalc(ai) : 0;
    for (let i = 0; i < N; i++) if (slotOf[i] >= 0) total += preferCalc(i, slotOf[i]);
    return total;
  };

  const touch = (i: number, s: number, dir: 1 | -1) => {
    const ai = instAct[i];
    const a = acts[ai];
    const len = instLen[i];
    const d = grid.dayOf[s];
    const tdOld = trackSoft && a.isLesson ? a.teachers.map((t) => tdPen[t * D + d]) : null;
    for (let k = 0; k < len; k++) {
      const x = s + k;
      if (dir > 0) {
        for (const t of a.teachers) {
          if (tOcc[t * S + x]++ >= 1) cost++;
          if (a.isLesson) tLes[t * S + x]++;
        }
        for (const c of a.classes) if (cOcc[c * S + x]++ >= 1) cost++;
        if (a.room >= 0 && rOcc[a.room * S + x]++ >= roomCap[a.room]) cost++;
      } else {
        for (const t of a.teachers) {
          if (--tOcc[t * S + x] >= 1) cost--;
          if (a.isLesson) tLes[t * S + x]--;
        }
        for (const c of a.classes) if (--cOcc[c * S + x] >= 1) cost--;
        if (a.room >= 0 && --rOcc[a.room * S + x] >= roomCap[a.room]) cost--;
      }
    }
    // 同じ日に2回（2時間続きは1回と数える）
    if (dir > 0) {
      if (!a.allowSameDay) {
        if (a.subject >= 0 && a.classes.length) {
          for (const c of a.classes) if (csd[(c * SUB + a.subject) * D + d]++ >= 1) cost++;
        } else if (aDay[ai * D + d] >= 1) cost++;
      }
      aDay[ai * D + d]++;
    } else {
      aDay[ai * D + d]--;
      if (!a.allowSameDay) {
        if (a.subject >= 0 && a.classes.length) {
          for (const c of a.classes) if (--csd[(c * SUB + a.subject) * D + d] >= 1) cost--;
        } else if (aDay[ai * D + d] >= 1) cost--;
      }
    }
    if (trackSoft) {
      if (tdOld) {
        a.teachers.forEach((t, k) => {
          const v = tdCalc(t, d);
          soft += v - tdOld[k];
          tdPen[t * D + d] = v;
        });
      }
      if (a.isLesson && a.spread && W.spread) {
        const v = spreadCalc(ai);
        soft += v - spreadPen[ai];
        spreadPen[ai] = v;
      }
      soft += dir * preferCalc(i, s);
    }
  };
  const remove = (i: number) => {
    const s = slotOf[i];
    if (s < 0) return;
    touch(i, s, -1);
    slotOf[i] = -1;
  };
  const place = (i: number, s: number) => {
    touch(i, s, 1);
    slotOf[i] = s;
  };
  const isConflicted = (i: number) => {
    const s = slotOf[i];
    const ai = instAct[i];
    const a = acts[ai];
    for (let k = 0; k < instLen[i]; k++) {
      const x = s + k;
      for (const t of a.teachers) if (tOcc[t * S + x] > 1) return true;
      for (const c of a.classes) if (cOcc[c * S + x] > 1) return true;
      if (a.room >= 0 && rOcc[a.room * S + x] > roomCap[a.room]) return true;
    }
    if (!a.allowSameDay) {
      const d = grid.dayOf[s];
      if (a.subject >= 0 && a.classes.length) {
        for (const c of a.classes) if (csd[(c * SUB + a.subject) * D + d] > 1) return true;
      } else if (aDay[ai * D + d] > 1) return true;
    }
    return false;
  };
  const isSoftBad = (i: number) => {
    const s = slotOf[i];
    const ai = instAct[i];
    const a = acts[ai];
    if (!a.isLesson) return false;
    if (preferCalc(i, s) > 0 || spreadPen[ai] > 0) return true;
    const d = grid.dayOf[s];
    for (const t of a.teachers) if (tdPen[t * D + d] > 0) return true;
    return false;
  };

  // 始まりのコマごとの駒の一覧（交換相手を探すため）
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
    return (instPinned[i] ? -1e6 : 0) + instDomain[i].length * 10 - (a.teachers.length + a.classes.length) * instLen[i];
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

  const movable = order.filter((i) => !instPinned[i] && instDomain[i].length > 1);
  const tabu = new Int32Array(N * S); // 駒iをコマsに戻すのを禁止する期限
  let iter = 0;
  let phase: 'hard' | 'soft' = 'hard';
  let bestHard = cost;
  let bestSoft = Infinity;
  let lastReport = 0;
  const report = () =>
    opts.onProgress?.({ phase, iterations: iter, conflicts: cost, bestConflicts: bestHard, softPenalty: trackSoft ? Math.min(bestSoft, soft) : 0, elapsedMs: Date.now() - t0 });

  const pickFrom = (bad: (i: number) => boolean): number => {
    for (let k = 0; k < 60; k++) {
      const i = movable[Math.floor(rand() * movable.length)];
      if (bad(i)) return i;
    }
    const list = movable.filter(bad);
    return list.length ? list[Math.floor(rand() * list.length)] : -1;
  };

  /**
   * 駒 i の動かし方（単純な移動と、移動先の駒との入れ替え）を調べ、いちばんよいものを返す。
   * score は差分から点数を出す関数。null を返す動きは候補にしない。
   */
  type Move = { s: number; j: number; score: number };
  const bestMoveFor = (i: number, score: (dHard: number, dSoft: number) => number | null, aspire: (dHard: number, dSoft: number) => boolean): Move | null => {
    const s0 = slotOf[i];
    const a = acts[instAct[i]];
    let best: Move | null = null;
    let ties = 0;
    const consider = (dh: number, ds: number, s: number, j: number) => {
      const sc = score(dh, ds);
      if (sc === null) return;
      if (tabu[i * S + s] > iter && !aspire(dh, ds)) return;
      if (!best || sc < best.score) {
        best = { s, j, score: sc };
        ties = 1;
      } else if (sc === best.score && rand() < 1 / ++ties) best = { s, j, score: sc };
    };
    for (const s of instDomain[i]) {
      if (s === s0) continue;
      const h0 = cost;
      const f0 = soft;
      remove(i);
      place(i, s);
      const dh = cost - h0;
      const ds = soft - f0;
      remove(i);
      place(i, s0);
      consider(dh, ds, s, -1);
      // 入れ替え：s にいる、同じ教員・クラス・教室を持つ同じ長さの駒 j を s0 へ
      for (const j of atSlot[s]) {
        if (instPinned[j] || instLen[j] !== instLen[i] || !domOk[j * S + s0]) continue;
        const b = acts[instAct[j]];
        const shares = b.teachers.some((t) => a.teachers.includes(t)) || b.classes.some((c) => a.classes.includes(c)) || (b.room >= 0 && b.room === a.room);
        if (!shares) continue;
        const h1 = cost;
        const f1 = soft;
        remove(i);
        remove(j);
        place(i, s);
        place(j, s0);
        const dh2 = cost - h1;
        const ds2 = soft - f1;
        remove(i);
        remove(j);
        place(i, s0);
        place(j, s);
        consider(dh2, ds2, s, j);
      }
    }
    return best;
  };
  const apply = (i: number, m: { s: number; j: number }) => {
    const s0 = slotOf[i];
    doMove(i, m.s);
    tabu[i * S + s0] = iter + 10 + Math.floor(rand() * 10);
    if (m.j >= 0) {
      doMove(m.j, s0);
      tabu[m.j * S + m.s] = iter + 10 + Math.floor(rand() * 10);
    }
  };
  const tick = (limitAt: number) => {
    if ((iter & 255) === 0) {
      const now = Date.now();
      if (now > limitAt || opts.shouldStop?.()) return false;
      if (now - lastReport > 200) {
        lastReport = now;
        report();
      }
    }
    return true;
  };

  // 第1段階：必ず守る条件の違反を0にする
  let bestSlots = Int32Array.from(slotOf);
  let lastImprove = 0;
  const hardLimitAt = t0 + timeLimit;
  while (cost > 0 && movable.length > 0) {
    iter++;
    if (!tick(hardLimitAt)) break;
    const i = pickFrom(isConflicted);
    if (i < 0) break; // 動かせる駒に違反がない（固定コマ同士の衝突など）
    let m = bestMoveFor(
      i,
      (dh) => dh,
      (dh) => cost + dh < bestHard,
    );
    if (rand() < 0.01 || !m) {
      // ときどき無作為に動かして行き詰まりを抜ける
      m = { s: instDomain[i][Math.floor(rand() * instDomain[i].length)], j: -1, score: 0 };
    }
    apply(i, m);
    if (cost < bestHard) {
      bestHard = cost;
      bestSlots = Int32Array.from(slotOf);
      lastImprove = iter;
    } else if (iter - lastImprove > 20000) {
      // 長く改善しないときは最良解から揺さぶって再開
      for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);
      for (let k = 0; k < 15; k++) {
        const x = movable[Math.floor(rand() * movable.length)];
        doMove(x, instDomain[x][Math.floor(rand() * instDomain[x].length)]);
      }
      lastImprove = iter;
    }
  }
  if (cost > bestHard) for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);

  // 第2段階：必ず守る条件を崩さずに、できれば守る条件の違反を減らす
  if (cost === 0 && softEnabled && movable.length > 0) {
    phase = 'soft';
    trackSoft = true;
    soft = softAll();
    bestSoft = soft;
    bestSlots = Int32Array.from(slotOf);
    tabu.fill(0);
    const softLimitAt = Math.min(hardLimitAt, Date.now() + (opts.softTimeMs ?? 10_000));
    lastImprove = iter;
    let restarts = 0;
    while (soft > 0) {
      iter++;
      if (!tick(softLimitAt)) break;
      const i = pickFrom(isSoftBad);
      if (i < 0) break;
      const m = bestMoveFor(
        i,
        (dh, ds) => (dh > 0 ? null : ds),
        (_dh, ds) => soft + ds < bestSoft,
      );
      if (m) apply(i, m);
      if (cost === 0 && soft < bestSoft) {
        bestSoft = soft;
        bestSlots = Int32Array.from(slotOf);
        lastImprove = iter;
      } else if (iter - lastImprove > 8000) {
        if (++restarts > 6) break;
        for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);
        // 必ず守る条件を崩さない範囲で、無作為に少し動かす
        for (let k = 0; k < 30; k++) {
          const x = movable[Math.floor(rand() * movable.length)];
          const s = instDomain[x][Math.floor(rand() * instDomain[x].length)];
          const s0 = slotOf[x];
          doMove(x, s);
          if (cost > 0) doMove(x, s0);
        }
        tabu.fill(0);
        lastImprove = iter;
      }
    }
    for (let k = 0; k < N; k++) if (slotOf[k] !== bestSlots[k]) doMove(k, bestSlots[k]);
  }
  report();

  const placements: Record<string, SlotPos[]> = {};
  for (let i = 0; i < N; i++) {
    const list = (placements[acts[instAct[i]].id] ??= []);
    for (let k = 0; k < instLen[i]; k++) list.push(grid.pos[slotOf[i] + k]);
  }
  for (const list of Object.values(placements)) list.sort((x, y) => x.day - y.day || x.period - y.period);

  return {
    placements,
    conflicts: cost,
    details: findConflicts(data, placements),
    softPenalty: findSoftViolations(data, placements).total,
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
  const rMap = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, id: string) => {
    const v = m.get(k);
    if (v) v.push(id);
    else m.set(k, [id]);
  };
  const D = data.settings.days.length;
  const items = [
    ...data.lessons.map((l) => ({ id: l.id, teachers: l.teacherIds, classes: l.classIds, room: l.roomId, subject: l.subjectId as string | null, allowSameDay: !!l.allowSameDay || l.perWeek - doublesOf(l) > D, doubles: doublesOf(l) })),
    ...data.meetings.map((m) => ({ id: m.id, teachers: m.teacherIds, classes: [] as string[], room: undefined, subject: null, allowSameDay: m.perWeek > D, doubles: 0 })),
  ];
  // 同じ日に2回：その日の授業が、続いた1かたまり（2時間続きなら2コマまで）に収まっていなければ違反
  const sameDay = new Map<string, { ids: string[]; periods: number[] }>();
  for (const it of items) {
    for (const p of placements[it.id] ?? []) {
      const k = slotKey(p);
      it.teachers.forEach((t) => add(tMap, `${t}|${k}`, it.id));
      it.classes.forEach((c) => add(cMap, `${c}|${k}`, it.id));
      if (it.room) add(rMap, `${it.room}|${k}`, it.id);
      if (!it.allowSameDay && it.subject) {
        for (const c of it.classes) {
          const key = `${c}|${it.subject}|${p.day}`;
          let v = sameDay.get(key);
          if (!v) sameDay.set(key, (v = { ids: [], periods: [] }));
          v.ids.push(it.id);
          v.periods.push(p.period);
        }
      }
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
  const capOf = new Map(data.rooms.map((r) => [r.id, r.capacity]));
  for (const [k, ids] of rMap) {
    const [r, s] = k.split('|');
    const cap = capOf.get(r);
    if (cap !== undefined && ids.length > cap) out.push({ kind: 'room', resourceId: r, slot: parse(s), activityIds: ids });
  }
  const doublesById = new Map(items.map((it) => [it.id, it.doubles]));
  for (const [k, v] of sameDay) {
    if (v.ids.length <= 1) continue;
    const okPair = v.ids.length === 2 && v.ids[0] === v.ids[1] && (doublesById.get(v.ids[0]) ?? 0) > 0 && Math.abs(v.periods[0] - v.periods[1]) === 1;
    if (okPair) continue;
    const [c, , d] = k.split('|');
    out.push({ kind: 'sameDay', resourceId: c, slot: { day: Number(d), period: -1 }, activityIds: [...new Set(v.ids)] });
  }
  // 勤務時間外
  const unavailable = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  for (const it of items) for (const p of placements[it.id] ?? []) for (const t of it.teachers) {
    if (unavailable.get(t)?.has(slotKey(p))) out.push({ kind: 'teacher', resourceId: t, slot: p, activityIds: [it.id] });
  }
  return out;
}
