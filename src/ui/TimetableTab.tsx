import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SchoolData, SlotPos, Timetable } from '../model/types';
import { slotKey } from '../model/types';
import { findConflicts } from '../solver/conflicts';
import { findSoftViolations } from '../solver/soft';
import type { SoftViolation } from '../solver/soft';
import { describeConflict, describeMoveProblems } from './describe';
import { SoftReport } from './SoftReport';
import { activityLabel, slotsLabel } from './labels';
import { downloadTimetableXlsx } from '../export/timetableXlsx';
import type { Update } from './common';
import type { ChainSuggestion, TargetState } from '../model/edit';
import { blockAt, isInputFixed, isLocked, lockedCount, moveBlock, pruneLocks, suggestChains, targetStates, toggleLock } from '../model/edit';
import { currentDraft, nextDraftName, placementDiffCount, saveDraft } from '../model/drafts';
import type { CellEntry } from './cells';
import { buildCellIndex, cellKey, lessonCount, sortClasses, weekSlots } from './cells';
import { CardSheet } from './CardSheet';
import { Cell } from './TimetableCell';
import { FreeTeachers } from './FreeTeachers';
import { SideWeek } from './SideWeek';
import { TeacherStats } from './TeacherStats';
import { useEditHistory } from './editHistory';

/** 教員別で「全員の一覧（先生ごとのようす）」を選んだときの値。 */
const ALL_TEACHERS = '__all';

type View = 'overview' | 'classes' | 'teacher' | 'class' | 'room' | 'cards';
type RowKind = 'teacher' | 'class' | 'room';
/** 選んでいるコマ（授業・会議と、そのコマの位置）。 */
type Sel = { id: string; pos: SlotPos } | null;
/** 動かす先として押したコマ（まだ動かしていない。右の欄で確かめてから動かす）。entry はそのコマにある授業。 */
type Pending = { pos: SlotPos; entry?: CellEntry } | null;

export function TimetableTab({ data, update, onGoGenerate }: { data: SchoolData; update: Update; onGoGenerate?: () => void }) {
  const [view, setView] = useState<View>('overview');
  const [dense, setDense] = useState(false);
  const [fitOne, setFitOne] = useState(true);
  const [teacherId, setTeacherId] = useState(data.teachers[0]?.id ?? '');
  const allTeachers = teacherId === ALL_TEACHERS;
  /** 教員別の印刷に、本人の確認欄を付ける。 */
  const [confirmBox, setConfirmBox] = useState(false);
  /** 教員別を、全員分まとめて印刷する（1人1枚）。 */
  const [printAll, setPrintAll] = useState(false);
  const [classId, setClassId] = useState(data.classes[0]?.id ?? '');
  /** 特別教室の表で見る教室。'' は全教室の一覧。 */
  const [roomId, setRoomId] = useState('');
  const roomSingle = view === 'room' && data.rooms.some((r) => r.id === roomId);
  const idx = useMemo(() => buildCellIndex(data), [data]);
  // 案と比べる：選んだ案と中身が違うコマに色を付ける
  const [compareId, setCompareId] = useState('');
  const compareDraft = (data.drafts ?? []).find((d) => d.id === compareId);
  const cmpIdx = useMemo(() => (compareDraft ? buildCellIndex({ ...data, timetable: compareDraft.timetable }) : null), [compareDraft, data]);
  const cmpCount = useMemo(() => (compareDraft && data.timetable ? placementDiffCount(data.timetable, compareDraft.timetable) : 0), [compareDraft, data.timetable]);
  const s = data.settings;
  const conflicts = useMemo(() => (data.timetable ? findConflicts(data, data.timetable.placements) : []), [data]);
  const softAll = useMemo(() => (data.timetable ? findSoftViolations(data, data.timetable.placements) : { list: [], total: 0 }), [data]);
  const softList = softAll.list;

  // ---- 手直し ----
  const [sel, setSel] = useState<Sel>(null);
  const history = useEditHistory(data.timetable);
  const { past, future } = history;
  const [pending, setPending] = useState<Pending>(null);
  /** 「固定をすべて外す」を押した後の確かめ中か。 */
  const [askUnlockAll, setAskUnlockAll] = useState(false);
  /** 直前の操作で動いたコマ（`id|曜-時限`）。表で点線の枠を付ける。 */
  const [moved, setMoved] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  /** 守れなかった条件の一覧から選んだところ（教員のある曜日、または授業のある曜日）。 */
  const [focus, setFocus] = useState<{ teacherId?: string; lessonId?: string; days: number[] } | null>(null);
  const tt = data.timetable;
  useEffect(() => {
    if (!focus) return;
    const id = requestAnimationFrame(() => document.querySelector('.tt-cell.focus')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }));
    return () => cancelAnimationFrame(id);
  }, [focus, view]);
  const pickViolation = (v: SoftViolation) => {
    if (!tt) return;
    const dayName = `${s.days[v.day]}曜`;
    if (v.kind === 'maxPerDay' || v.kind === 'maxConsecutive' || v.kind === 'teacherOff') {
      if (view === 'classes' || view === 'class' || view === 'room') setView('overview');
      if (view === 'teacher') setTeacherId(v.resourceId);
      setSel(null);
      setFocus({ teacherId: v.resourceId, days: [v.day] });
      setNotice({ text: `${data.teachers.find((t) => t.id === v.resourceId)?.name ?? ''}の${dayName}の授業を枠で示しました。動かしたいコマを押してください。` });
      return;
    }
    const days = v.kind === 'spread' ? [v.day, v.day + 1] : [v.day];
    const pos = (tt.placements[v.resourceId] ?? []).find((p) => p.day === v.day);
    const l = data.lessons.find((x) => x.id === v.resourceId);
    if (view === 'teacher' && l?.teacherIds[0]) setTeacherId(l.teacherIds[0]);
    if (view === 'class' && l?.classIds[0]) setClassId(l.classIds[0]);
    setFocus({ lessonId: v.resourceId, days });
    if (pos) setSel({ id: v.resourceId, pos });
    setNotice(null);
  };
  // 選んだかたまりがまだあるか（作り直しなどで消えたら選択を外す）
  const selBlock = useMemo(() => (sel && tt ? blockAt(data, tt.placements, sel.id, sel.pos) : []), [sel, tt, data]);
  const states = useMemo(() => (sel && tt && selBlock.length ? targetStates(data, tt, sel.id, selBlock[0]) : new Map<string, TargetState>()), [sel, tt, data, selBlock]);
  // 空いている先生を探すコマ（時限の番号を押す・コマを選ぶと、そのコマに合わせる）
  const [freePos, setFreePos] = useState<SlotPos>({ day: 0, period: 0 });
  useEffect(() => {
    if (sel) setFreePos(sel.pos);
  }, [sel]);
  // 動かした先のコマにマウスを重ねたとき、重なりができる理由（動かせない理由）を出す
  const [hover, setHover] = useState<SlotPos | null>(null);
  const hoverState = hover ? states.get(slotKey(hover)) : undefined;
  const hoverWhy = useMemo(
    () => (sel && tt && hover && selBlock.length && (hoverState === 'bad' || hoverState === 'none') ? describeMoveProblems(data, tt, sel.id, selBlock[0], hover) : []),
    [sel, tt, hover, hoverState, selBlock, data],
  );
  useEffect(() => {
    setHover(null);
    setPending(null);
  }, [sel]);
  const selRes = useMemo(() => {
    if (!sel) return null;
    const l = data.lessons.find((x) => x.id === sel.id);
    const m = data.meetings.find((x) => x.id === sel.id);
    return { teachers: new Set(l?.teacherIds ?? m?.teacherIds ?? []), classes: new Set(l?.classIds ?? []), room: l?.roomId };
  }, [sel, data]);
  useEffect(() => {
    if (sel && selBlock.length === 0) setSel(null);
  }, [sel, selBlock]);
  // 玉突きの候補（選んだコマごと）
  /** count は、その手順で動かした後の「できれば守る条件で守れなかったところ」の数（一覧の「か所」と同じ数え方）。 */
  const [chains, setChains] = useState<{ key: string; list: (ChainSuggestion & { count: number })[] | null } | null>(null);
  const selKey = sel ? `${sel.id}|${sel.pos.day}-${sel.pos.period}|${tt?.createdAt}` : '';
  useEffect(() => {
    setChains(null);
  }, [selKey, tt]);
  const findChains = () => {
    if (!sel || !tt) return;
    const key = selKey;
    setChains({ key, list: null });
    // 「探しています」を先に出してから計算する
    setTimeout(() => {
      const list = suggestChains(data, tt, sel.id, selBlock[0], { softScore: (p) => findSoftViolations(data, p).total }).map((c) => ({ ...c, count: findSoftViolations(data, c.placements).list.length }));
      setChains({ key, list });
    }, 30);
  };
  const applyChain = (c: ChainSuggestion) => {
    if (!sel || !tt) return;
    // 玉突きで動いたコマはすべて固定する（「残りだけを作り直す」で置き直されないように）
    const locked = { ...(tt.locked ?? {}) };
    for (const st of c.steps) {
      locked[st.id] = [...(locked[st.id] ?? []).filter((p) => !st.from.some((b) => b.day === p.day && b.period === p.period)), ...st.to];
    }
    const mine = c.steps.find((st) => st.id === sel.id);
    const nMoved = c.steps.reduce((a, st) => a + st.to.length, 0);
    const text = `玉突きで${c.steps.length}つ動かし、${activityLabel(data, sel.id)}を${where(mine?.to ?? [c.target])}に置きました（${c.steps.filter((st) => st.id !== sel.id).map((st) => `${activityLabel(data, st.id)}は${where(st.to)}へ`).join('、')}）。動いた${nMoved}コマはすべて固定しました。`;
    commit({ ...tt, placements: c.placements, locked }, text, false, `玉突きで${activityLabel(data, sel.id)}を${where(mine?.to ?? [c.target])}へ`);
    setMoved(new Set(c.steps.flatMap((st) => st.to.map((p) => `${st.id}|${slotKey(p)}`))));
    setSel(null);
  };

  const commit = useCallback(
    /** label は「元に戻す」に出す短い説明。 */
    (next: Timetable, text: string, bad: boolean | undefined, label: string) => {
      if (!tt) return;
      const pruned = pruneLocks(next);
      const conflictsNow = findConflicts(data, pruned.placements).length;
      const final: Timetable = { ...pruned, conflicts: conflictsNow, softPenalty: findSoftViolations(data, pruned.placements).total };
      history.push(tt, label);
      update((d) => ({ ...d, timetable: final }));
      setNotice({ text, bad });
      setMoved(new Set());
      setAskUnlockAll(false);
    },
    [tt, data, update, history],
  );
  const undo = useCallback(() => {
    if (!tt) return;
    const last = history.undo(tt);
    if (!last) return;
    update((d) => ({ ...d, timetable: last.tt }));
    setSel(null);
    setMoved(new Set());
    setNotice({ text: `「${last.label}」を取り消して、その前に戻しました。` });
  }, [tt, history, update]);
  const redo = useCallback(() => {
    if (!tt) return;
    const next = history.redo(tt);
    if (!next) return;
    update((d) => ({ ...d, timetable: next.tt }));
    setSel(null);
    setMoved(new Set());
    setNotice({ text: `「${next.label}」をやり直しました。` });
  }, [tt, history, update]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (e.key === 'Escape') {
        // まず動かす先の確かめをやめ、もう一度で選ぶのをやめる
        if (pending) {
          setPending(null);
          return;
        }
        setSel(null);
        setFocus(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, pending]);

  /** 全体表・クラス一覧を、その曜日の列まで横に動かす。 */
  const jumpToDay = (day: number) => {
    const box = document.querySelector<HTMLElement>('.tt-scroll');
    const head = box?.querySelectorAll<HTMLElement>('th.day-head')[day];
    const sticky = box?.querySelector<HTMLElement>('th.name-col');
    if (!box || !head) return;
    const left = head.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    const stickyRight = sticky ? sticky.getBoundingClientRect().right - box.getBoundingClientRect().left : 0;
    box.scrollTo({ left: Math.max(0, left - stickyRight), behavior: 'smooth' });
  };
  const where = (ps: SlotPos[]) => slotsLabel(s, ps);
  const moveTo = (pos: SlotPos) => {
    if (!sel || !tt) return;
    const from = selBlock[0];
    const r = moveBlock(data, tt, sel.id, from, pos);
    if (r.error) {
      setNotice({ text: r.error, bad: true });
      return;
    }
    if (r.moved.length === 0) {
      setSel(null);
      return;
    }
    const before = findConflicts(data, tt.placements).length;
    const after = findConflicts(data, r.placements).length;
    const why = after > before ? describeMoveProblems(data, tt, sel.id, from, pos) : [];
    // 手で動かしたコマは固定する（部分的に作り直しても残る）
    const locked = { ...(tt.locked ?? {}) };
    locked[sel.id] = [...(locked[sel.id] ?? []).filter((p) => !selBlock.some((b) => b.day === p.day && b.period === p.period)), ...r.to];
    // 入れ替えの相手も固定する（「残りだけを作り直す」で置き直されないように）
    if (r.swapped) {
      const sw = r.swapped;
      locked[sw.id] = [...(locked[sw.id] ?? []).filter((p) => !sw.from.some((b) => b.day === p.day && b.period === p.period)), ...sw.to];
    }
    let text = `${activityLabel(data, sel.id)}を${where(selBlock)}から${where(r.to)}へ動かし、固定しました。`;
    if (r.swapped) text += `入れ替えで、${activityLabel(data, r.swapped.id)}は${where(r.swapped.to)}へ移り、こちらも固定しました。`;
    if (after > before) text += `重なりが${after - before}か所増えました（赤い太枠）。理由：${why.join('。')}。`;
    else if (after < before) text += `重なりが${before - after}か所減りました。`;
    text += '動いたコマは点線の枠で示しています。';
    const label = r.swapped ? `${activityLabel(data, sel.id)}と${activityLabel(data, r.swapped.id)}の入れ替え` : `${activityLabel(data, sel.id)}を${where(r.to)}へ`;
    commit({ ...tt, placements: r.placements, locked }, text, after > before, label);
    const marks = r.to.map((p) => `${sel.id}|${slotKey(p)}`);
    if (r.swapped) marks.push(...r.swapped.to.map((p) => `${r.swapped!.id}|${slotKey(p)}`));
    setMoved(new Set(marks));
    setSel(null);
  };
  /** 動かす先として押したとき。すぐには動かさず、右の欄に動かした後のようすを出す。 */
  const aim = (pos: SlotPos, entry?: CellEntry) => {
    if (!sel || selInputFixed || selLocked) return;
    setPending({ pos, entry: entry && entry.id !== sel.id ? entry : undefined });
    setNotice(null);
  };
  // 動かす前の確かめ（動かしたらどうなるか）
  const preview = useMemo(() => {
    if (!pending || !sel || !tt || selBlock.length === 0) return null;
    const from = selBlock[0];
    const r = moveBlock(data, tt, sel.id, from, pending.pos);
    if (r.error || r.moved.length === 0) return { r, before: 0, after: 0, why: [] as string[], softAfter: 0 };
    const before = conflicts.length;
    const after = findConflicts(data, r.placements).length;
    const why = after > before ? describeMoveProblems(data, tt, sel.id, from, pending.pos) : [];
    return { r, before, after, why, softAfter: findSoftViolations(data, r.placements).list.length };
  }, [pending, sel, tt, selBlock, data, conflicts]);
  const isRelevant = (kind: RowKind, id: string) => !!selRes && (kind === 'teacher' ? selRes.teachers.has(id) : kind === 'class' ? selRes.classes.has(id) : selRes.room === id);
  const pick = (kind: RowKind, rowId: string) => (e: CellEntry | undefined, pos: SlotPos, target?: TargetState, byKey?: boolean) => {
    setFocus(null);
    if (sel && isRelevant(kind, rowId)) {
      if (e && e.id === sel.id && selBlock.some((b) => b.day === pos.day && b.period === pos.period)) {
        setSel(null);
        return;
      }
      if (target && target !== 'none' && !selInputFixed && !selLocked) {
        // 押しただけでは動かさない。キーで同じ先をもう一度選んだときだけ、確かめ済みとして動かす
        if (byKey && pending && pending.pos.day === pos.day && pending.pos.period === pos.period) moveTo(pos);
        else aim(pos, e);
        return;
      }
    }
    if (e) {
      setSel({ id: e.id, pos });
      setNotice(null);
      setMoved(new Set());
    } else setSel(null);
  };
  /** 比べている案と中身が違うコマなら、その案での中身。 */
  const diffAt = (kind: RowKind, rowId: string, pos: SlotPos): { name: string; was: string } | undefined => {
    if (!cmpIdx || !compareDraft) return undefined;
    const cellsOf = (ix: typeof idx) => (kind === 'teacher' ? ix.byTeacher : kind === 'class' ? ix.byClass : ix.byRoom).get(cellKey(rowId, pos)) ?? [];
    const now = cellsOf(idx);
    const was = cellsOf(cmpIdx);
    const ids = (l: CellEntry[]) => l.map((x) => x.id).sort().join(',');
    return ids(now) !== ids(was) ? { name: compareDraft.name, was: was.map((x) => `${x.top} ${x.bottom}`.trim()).join(' / ') } : undefined;
  };
  const cellProps = (kind: RowKind, rowId: string, pos: SlotPos) => {
    const k = slotKey(pos);
    const rel = isRelevant(kind, rowId);
    const selected = rel && !!sel && selBlock.some((b) => b.day === pos.day && b.period === pos.period);
    const isFocus =
      !!focus &&
      focus.days.includes(pos.day) &&
      (focus.teacherId
        ? kind === 'teacher' && rowId === focus.teacherId && !!idx.byTeacher.get(cellKey(rowId, pos))?.some((e) => !e.meeting)
        : !!(kind === 'teacher' ? idx.byTeacher : kind === 'class' ? idx.byClass : idx.byRoom).get(cellKey(rowId, pos))?.some((e) => e.id === focus.lessonId));
    const diff = diffAt(kind, rowId, pos);
    const here = moved.size > 0 ? (kind === 'teacher' ? idx.byTeacher : kind === 'class' ? idx.byClass : idx.byRoom).get(cellKey(rowId, pos)) : undefined;
    return {
      moved: !!here?.some((x) => moved.has(`${x.id}|${k}`)),
      pending: rel && !!pending && pending.pos.day === pos.day && pending.pos.period === pos.period,
      pos,
      selected,
      focus: isFocus,
      diff,
      target: rel && !selected ? states.get(k) : undefined,
      onPick: pick(kind, rowId),
      onDragFrom: (e: CellEntry) => {
        setSel({ id: e.id, pos });
        setNotice(null);
      },
      onDropTo: (to: SlotPos) => {
        if (!rel) return;
        // 緑の枠（そのまま動かせる）へ落としたときだけすぐ動かす。入れ替え・重なりになる先は確かめてから
        const st = states.get(slotKey(to));
        if (st === 'ok') moveTo(to);
        else if (st === 'swap' || st === 'bad') aim(to, (kind === 'teacher' ? idx.byTeacher : kind === 'class' ? idx.byClass : idx.byRoom).get(cellKey(rowId, to))?.[0]);
      },
      onHover: rel ? setHover : undefined,
    };
  };
  const selLocked = !!sel && !!tt && selBlock.length > 0 && selBlock.every((p) => isLocked(tt, sel.id, p));
  const selInputFixed = !!sel && selBlock.some((p) => isInputFixed(data, sel.id, p));
  const nLocked = lockedCount(tt);

  if (!data.timetable)
    return (
      <div className="empty">
        <p>まだ時間割がありません。「七 自動作成」で作ってください。</p>
        {onGoGenerate && (
          <button type="button" className="primary" onClick={onGoGenerate}>
            七 自動作成へ →
          </button>
        )}
      </div>
    );

  // 全体表の学年団ごとの行数（左端の結合セル用）
  const groupSpans = new Map<number, number>();
  data.teachers.forEach((t, i) => {
    if (i === 0 || data.teachers[i - 1].group !== t.group) {
      let n = 1;
      while (i + n < data.teachers.length && data.teachers[i + n].group === t.group) n++;
      groupSpans.set(i, n);
    }
  });
  const slotKeys = weekSlots(data).map((p) => ({ d: p.day, p: p.period, k: slotKey(p) }));
  const offSet = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const created = new Date(data.timetable.createdAt);
  const sortedClasses = sortClasses(data.classes);
  const maxP = Math.max(...s.periodsPerDay);

  return (
    <div className="tab-body tt">
      <div className="toolbar no-print">
        <div className="seg">
          {(
            [
              ['overview', '全体表'],
              ['classes', 'クラス一覧'],
              ['teacher', '教員別'],
              ['class', 'クラス別'],
              ...(data.rooms.length ? [['room', '特別教室']] : []),
              ['cards', '名刺サイズ'],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button type="button" key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        {view === 'teacher' && (
          <select className="teacher-pick" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} aria-label="教員">
            <option value={ALL_TEACHERS}>全員の一覧</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        {view === 'class' && (
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            {sortedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        {view === 'room' && (
          <select value={roomSingle ? roomId : ''} onChange={(e) => setRoomId(e.target.value)} aria-label="特別教室">
            <option value="">すべての特別教室（一覧）</option>
            {data.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        )}
        {(view === 'overview' || view === 'classes') && (
          <span className="day-jump" role="group" aria-label="曜日へ移る">
            <span className="day-jump-label" title="押すと、表をその曜日の列まで送ります">曜日へ</span>
            {s.days.map((d, i) => (
              <button type="button" key={i} onClick={() => jumpToDay(i)} title={`${d}曜の列へ移る`}>
                {d}
              </button>
            ))}
          </span>
        )}
        {view === 'teacher' && !allTeachers && (
          <>
            <label className="inline" title="印刷した時間割の下に、本人の確認の印と、直してほしいところを書く欄を付けます">
              <input type="checkbox" checked={confirmBox} onChange={(e) => setConfirmBox(e.target.checked)} />
              確認欄を付ける
            </label>
            <label className="inline" title="「印刷」で、全員の時間割を1人1枚ずつ印刷します">
              <input type="checkbox" checked={printAll} onChange={(e) => setPrintAll(e.target.checked)} />
              全員分を印刷
            </label>
          </>
        )}
        <span className="spacer" />
        {(view === 'overview' || view === 'classes') && (
          <label className="inline">
            <input type="checkbox" checked={dense} onChange={(e) => setDense(e.target.checked)} />
            行を詰める
          </label>
        )}
        {(view === 'overview' || view === 'classes') && (
          <label className="inline" title="印刷するとき、表をA3横の用紙1枚に収めます。外すと、字を大きくして2枚以上に分けます">
            <input type="checkbox" checked={fitOne} onChange={(e) => setFitOne(e.target.checked)} />
            A3の1枚に印刷
          </label>
        )}
        {/* 書き出しと印刷は離さず、上の並びの右端に置く */}
        <span className="toolbar-end">
          <button type="button" onClick={() => downloadTimetableXlsx(data)} title="全体表・クラス一覧・教員別・クラス別の4枚のシートを書き出します">
            Excelに書き出す
          </button>
          <button type="button" className="primary" onClick={() => window.print()}>
            印刷
          </button>
        </span>
      </div>

      {view === 'cards' && <CardSheet data={data} idx={idx} />}
      {/* 教員別・クラス別は1人・1クラスの表なので、全体表用のA3横ではなくA4横に大きく印刷する */}
      {((view === 'teacher' && !allTeachers) || view === 'class' || roomSingle) && <style>{'@page { size: A4 landscape; margin: 12mm; }'}</style>}
      {view !== 'cards' && (
      <div className={`tt-layout ${(view === 'teacher' && !allTeachers) || view === 'class' || roomSingle ? 'single-view' : ''}`}>
        <div className={`tt-main ${view === 'teacher' && !allTeachers && printAll ? 'print-all' : ''} ${view === 'teacher' && confirmBox ? 'confirm-mode' : ''}`}>
          <div className="doc-head">
            <div className="print-title">
              <strong>{s.schoolName || '時間割'}</strong>
              <span>
                {view === 'overview' && '全体表'}
                {view === 'classes' && 'クラス一覧'}
                {view === 'teacher' && (allTeachers ? '先生ごとのようす' : `${data.teachers.find((t) => t.id === teacherId)?.name ?? ''} 先生`)}
                {view === 'class' && `${data.classes.find((c) => c.id === classId)?.name ?? ''}`}
                {view === 'room' && (roomSingle ? `${data.rooms.find((r) => r.id === roomId)?.name ?? ''} 使用表` : '特別教室の使用表')}
              </span>
              <span className="sub">
                作成 {created.getFullYear()}年{created.getMonth() + 1}月{created.getDate()}日
              </span>
            </div>
          </div>

          {view === 'overview' && (
            <div className={`tt-scroll ${dense ? 'dense' : ''} ${fitOne ? 'fit-one' : ''}`} style={{ '--rows': data.teachers.length } as React.CSSProperties}>
              <table className="tt-table overview">
                <thead>
                  <tr>
                    <th rowSpan={2} className="group-col" aria-label="学年団"></th>
                    <th rowSpan={2} className="name-col">
                      氏名
                    </th>
                    <th rowSpan={2} className="count-col">
                      時数
                    </th>
                    {s.days.map((d, i) => (
                      <th key={i} colSpan={s.periodsPerDay[i]} className="day-head">
                        {d}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {slotKeys.map(({ d, p }) => (
                      <th key={`${d}-${p}`} className={`period-head ${p === 0 ? 'day-start' : ''} ${freePos.day === d && freePos.period === p ? 'free-on' : ''}`}>
                        <button type="button" className="period-btn" onClick={() => setFreePos({ day: d, period: p })} title={`${s.days[d]}${p + 1}に空いている先生を右の欄に出す`}>
                          {p + 1}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.teachers.map((t, i) => {
                    const span = groupSpans.get(i);
                    const count = lessonCount(idx, data, t.id);
                    return (
                      <tr key={t.id} className={span && i > 0 ? 'group-start' : ''}>
                        {span && (
                          <th rowSpan={span} className="group-col" aria-label={t.group}>
                            {/* 縦書き（writing-mode）は字体によって字が重なるので、1字ずつ縦に積む */}
                            {Array.from(t.group ?? '').map((ch, j) => (
                              <span key={j} aria-hidden>
                                {ch}
                              </span>
                            ))}
                          </th>
                        )}
                        <th className="name-col">{t.name}</th>
                        <td className="count-col">{count}</td>
                        {slotKeys.map(({ d, p, k }) => (
                          <Cell key={k} dayStart={p === 0} entries={idx.byTeacher.get(`${t.id}|${k}`)} data={data} off={offSet.get(t.id)?.has(k)} {...cellProps('teacher', t.id, { day: d, period: p })} />
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {view === 'classes' && (
            <div className={`tt-scroll ${dense ? 'dense' : ''} ${fitOne ? 'fit-one' : ''}`} style={{ '--rows': data.classes.length } as React.CSSProperties}>
              <table className="tt-table overview classes">
                <thead>
                  <tr>
                    <th rowSpan={2} className="name-col">
                      クラス
                    </th>
                    {s.days.map((d, i) => (
                      <th key={i} colSpan={s.periodsPerDay[i]} className="day-head">
                        {d}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {slotKeys.map(({ d, p }) => (
                      <th key={`${d}-${p}`} className={`period-head ${p === 0 ? 'day-start' : ''} ${freePos.day === d && freePos.period === p ? 'free-on' : ''}`}>
                        <button type="button" className="period-btn" onClick={() => setFreePos({ day: d, period: p })} title={`${s.days[d]}${p + 1}に空いている先生を右の欄に出す`}>
                          {p + 1}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sortedClasses.map((c, i) => (
                    <tr key={c.id} className={i > 0 && (sortedClasses[i - 1].grade !== c.grade || sortedClasses[i - 1].kind !== c.kind) ? 'group-start' : ''}>
                      <th className="name-col">{c.name}</th>
                      {slotKeys.map(({ d, p, k }) => (
                        <Cell key={k} dayStart={p === 0} entries={idx.byClass.get(`${c.id}|${k}`)} data={data} {...cellProps('class', c.id, { day: d, period: p })} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === 'room' && !roomSingle && (
            <div className={`tt-scroll ${fitOne ? 'fit-one' : ''}`} style={{ '--rows': data.rooms.length } as React.CSSProperties}>
              <table className="tt-table overview classes rooms">
                <thead>
                  <tr>
                    <th rowSpan={2} className="name-col">
                      特別教室
                    </th>
                    <th rowSpan={2} className="count-col" title="同じ時限に使える授業の数">
                      数
                    </th>
                    {s.days.map((d, i) => (
                      <th key={i} colSpan={s.periodsPerDay[i]} className="day-head">
                        {d}
                      </th>
                    ))}
                  </tr>
                  <tr>
                    {slotKeys.map(({ d, p }) => (
                      <th key={`${d}-${p}`} className={`period-head ${p === 0 ? 'day-start' : ''}`}>
                        {p + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rooms.map((r) => (
                    <tr key={r.id}>
                      <th className="name-col">
                        <button type="button" className="period-btn" onClick={() => setRoomId(r.id)} title={`${r.name}の使用表を大きく出す`}>
                          {r.name}
                        </button>
                      </th>
                      <td className="count-col">{r.capacity}</td>
                      {slotKeys.map(({ d, p, k }) => (
                        <Cell key={k} dayStart={p === 0} cap={r.capacity} entries={idx.byRoom.get(`${r.id}|${k}`)} data={data} {...cellProps('room', r.id, { day: d, period: p })} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {view === 'teacher' && allTeachers && <TeacherStats data={data} onOpen={(id) => setTeacherId(id)} />}
          {((view === 'teacher' && !allTeachers) || view === 'class' || roomSingle) && (
            <table className="tt-table single" style={{ '--rows': maxP } as React.CSSProperties}>
              <thead>
                <tr>
                  <th></th>
                  {s.days.map((d, i) => (
                    <th key={i}>{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxP }, (_, p) => (
                  <tr key={p}>
                    <th>{p + 1}</th>
                    {s.days.map((_, d) => {
                      if (p >= s.periodsPerDay[d]) return <td key={d} className="tt-cell none" />;
                      const k = `${d}-${p}`;
                      if (roomSingle) {
                        const cap = data.rooms.find((r) => r.id === roomId)?.capacity ?? 1;
                        return <Cell key={d} cap={cap} entries={idx.byRoom.get(`${roomId}|${k}`)} data={data} {...cellProps('room', roomId, { day: d, period: p })} />;
                      }
                      return view === 'teacher' ? (
                        <Cell key={d} entries={idx.byTeacher.get(`${teacherId}|${k}`)} data={data} off={offSet.get(teacherId)?.has(k)} {...cellProps('teacher', teacherId, { day: d, period: p })} />
                      ) : (
                        <Cell key={d} entries={idx.byClass.get(`${classId}|${k}`)} data={data} {...cellProps('class', classId, { day: d, period: p })} />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {view === 'teacher' && !allTeachers && confirmBox && <ConfirmBox draftName={compareDraft?.name} />}
          {view === 'teacher' && !allTeachers && printAll && (
            <div className="print-sheets" aria-hidden>
              {data.teachers.map((t) => (
                <section key={t.id} className="print-sheet">
                  <div className="doc-head">
                    <div className="print-title">
                      <strong>{s.schoolName || '時間割'}</strong>
                      <span>{t.name} 先生</span>
                      <span className="sub">
                        作成 {created.getFullYear()}年{created.getMonth() + 1}月{created.getDate()}日
                      </span>
                    </div>
                  </div>
                  <table className="tt-table single" style={{ '--rows': maxP } as React.CSSProperties}>
                    <thead>
                      <tr>
                        <th></th>
                        {s.days.map((d, i) => (
                          <th key={i}>{d}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: maxP }, (_, p) => (
                        <tr key={p}>
                          <th>{p + 1}</th>
                          {s.days.map((_, d) => {
                            if (p >= s.periodsPerDay[d]) return <td key={d} className="tt-cell none" />;
                            const k = `${d}-${p}`;
                            const pos = { day: d, period: p };
                            return <Cell key={d} entries={idx.byTeacher.get(`${t.id}|${k}`)} data={data} off={offSet.get(t.id)?.has(k)} pos={pos} diff={diffAt('teacher', t.id, pos)} onPick={() => {}} onDragFrom={() => {}} onDropTo={() => {}} />;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {confirmBox && <ConfirmBox draftName={compareDraft?.name} />}
                </section>
              ))}
            </div>
          )}
          <ul className="tt-legend no-print" aria-label="表の印の見方">
            <li><i className="lg lg-off" />勤務時間外</li>
            <li><i className="lg lg-bad" />重なり（同じ時限に2つ）</li>
            <li><i className="lg lg-lock"><b>国</b></i>固定したコマ（会議は右上に三角）</li>
            <li><i className="lg lg-sel" />選んだコマ</li>
            <li><i className="lg lg-pending" />動かす先</li>
            <li><i className="lg lg-moved" />直前に動いたコマ</li>
            <li><i className="lg lg-focus" />条件の一覧から選んだコマ</li>
          </ul>
        </div>
        <aside className="tt-side no-print" aria-label="手直し">
          {/* 校内文書の決裁欄にならい、この時間割の状態を判子で示す */}
          <div className="kessai no-print" role="group" aria-label="この時間割の状態">
            <div>
              <span className="k">作成</span>
              <span className="v">
                <span className="stamp">
                  {created.getMonth() + 1}/{created.getDate()}
                </span>
              </span>
            </div>
            <div>
              <span className="k">重なり</span>
              <span className="v">
                {conflicts.length > 0 ? (
                  <span className="stamp" title="必ず守る条件（先生やクラスが同じ時限に2つ入らない など）に反しているところの数">
                    {conflicts.length}
                    <br />
                    件
                  </span>
                ) : (
                  <span className="stamp" title="必ず守る条件（先生やクラスが同じ時限に2つ入らない など）はすべて満たしています">
                    なし
                  </span>
                )}
              </span>
            </div>
            <div>
              <span className="k">固定</span>
              <span className="v">
                {nLocked > 0 ? (
                  <span className="stamp navy" title="時間割の画面で固定したコマの数">
                    {nLocked}
                    <br />
                    コマ
                  </span>
                ) : (
                  <span className="stamp blank">なし</span>
                )}
              </span>
            </div>
          </div>
          <div className={`edit-bar no-print ${sel ? 'active' : ''}`} role="status">
            {sel ? (
              <>
                <span className="edit-msg">
                  <strong>{activityLabel(data, sel.id)}</strong>（{where(selBlock)}）を選んでいます。{selInputFixed ? '授業・会議の画面で固定したコマなので、ここでは動かせません。' : selLocked ? '固定しているので、動かすには固定を外してください。' : pending ? '' : '動かしたい先のコマを押してください（緑の枠＝空いている先、青の枠＝入れ替えられる先）。押してもすぐには動かず、ここで確かめてから動かします。'}
                </span>
                {pending && preview && <MovePlan data={data} sel={sel} selBlock={selBlock} pending={pending} preview={preview} conflictsNow={conflicts.length} softNow={softList.length} where={where} onMove={() => moveTo(pending.pos)} onCancel={() => setPending(null)} onPickOther={(e) => setSel({ id: e.id, pos: pending.pos })} />}
                {!pending && hover && hoverWhy.length > 0 && (
                  <div className="move-why" role="note">
                    <strong>{where([hover])}{hoverState === 'none' ? 'へは動かせません' : 'へ動かすと重なりができます'}</strong>
                    <ul>
                      {hoverWhy.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {!pending && !selInputFixed && (
                  <button type="button" onClick={() => tt && commit(toggleLock(data, tt, sel.id, selBlock[0]), selLocked ? `${activityLabel(data, sel.id)}（${where(selBlock)}）の固定を外しました。` : `${activityLabel(data, sel.id)}（${where(selBlock)}）を固定しました。`, false, `${activityLabel(data, sel.id)}の${selLocked ? '固定を外す' : '固定'}`)}>
                    {selLocked ? '固定を外す' : '固定する'}
                  </button>
                )}
                {!pending && !selInputFixed && !selLocked && (
                  <button type="button" onClick={findChains} disabled={chains?.list === null} title="そのままでは重なりができる先へ、ほかのコマを順に動かして置く手順を探します">
                    玉突きの候補を探す
                  </button>
                )}
                {!pending && (
                  <button type="button" onClick={() => setSel(null)}>
                    選ぶのをやめる
                  </button>
                )}
              </>
            ) : (
              <span className={`edit-msg ${notice?.bad ? 'bad' : ''}`}>{notice ? notice.text : 'コマを押すと、動かしたり固定したりできます。手で動かしたコマは固定され、作り直しても残ります。'}</span>
            )}
            <span className="spacer" />
            {nLocked > 0 && !sel && !askUnlockAll && (
              <button type="button" onClick={() => setAskUnlockAll(true)}>
                固定をすべて外す（{nLocked}）
              </button>
            )}
            {nLocked > 0 && !sel && askUnlockAll && (
              <div className="ask-row" role="group" aria-label="固定をすべて外すかの確かめ">
                <span>手で動かしたコマも含め、固定した{nLocked}コマをすべて外します。「残りだけを作り直す」で置き直されるようになります。</span>
                <button type="button" onClick={() => tt && commit({ ...tt, locked: {} }, `固定していた${nLocked}コマをすべて外しました。`, false, `固定${nLocked}コマをすべて外す`)}>
                  すべて外す
                </button>
                <button type="button" onClick={() => setAskUnlockAll(false)}>
                  やめる
                </button>
              </div>
            )}
            {!pending && (
            <div className="history-row">
              <button type="button" onClick={undo} disabled={past.length === 0} title={past.length ? `「${past[past.length - 1].label}」を取り消します（Ctrl+Z）` : '戻せる操作はありません'}>
                元に戻す{past.length > 0 ? `（${past.length}）` : ''}
              </button>
              <button type="button" onClick={redo} disabled={future.length === 0} title={future.length ? `「${future[0].label}」をやり直します（Ctrl+Y）` : 'やり直せる操作はありません'}>
                やり直す
              </button>
            </div>
            )}
            {!pending && (
            <button
              type="button"
              disabled={!!currentDraft(data)}
              title={currentDraft(data) ? `今の時間割は「${currentDraft(data)?.name}」として残っています` : '今の時間割を案として残します。案の一覧は「自動作成」の画面にあります'}
              onClick={() => {
                const name = nextDraftName(data);
                update((d) => saveDraft(d, name));
                setNotice({ text: `今の時間割を「${name}」として残しました。案の一覧は「自動作成」の画面にあります。` });
              }}
            >
              案として残す
            </button>
            )}
            {past.length > 0 && !sel && <span className="history-last">「元に戻す」を押すと：「{past[past.length - 1].label}」を取り消します</span>}
          </div>
          {sel && selBlock.length > 0 && (
            <SideWeek
              data={data}
              idx={idx}
              id={sel.id}
              block={selBlock}
              states={states}
              onMove={selInputFixed || selLocked ? undefined : aim}
              pendingPos={pending?.pos}
              onHover={setHover}
            />
          )}
          {sel && chains && chains.key === selKey && (
            <div className="chains no-print" role="region" aria-label="玉突きの候補">
              {chains.list === null && <p className="hint">探しています…</p>}
              {chains.list?.length === 0 && <p className="hint">重なりを増やさずに動かせる手順は見つかりませんでした。緑・青の枠の場所へ動かすか、固定を外して「残りだけを作り直す」を試してください。</p>}
              {chains.list && chains.list.length > 0 && (
                <>
                  <p className="hint">
                    そのままでは重なりができる先へ、ほかのコマを順に動かして置く手順です。動かした後に、できれば守る条件で守れないところが少ない順（重要度の高い条件を重く見ます）に並べています。今は{softList.length}か所です。
                  </p>
                  <ul>
                    {chains.list.map((c, i) => (
                      <li key={i}>
                        <button type="button" className="primary" onClick={() => applyChain(c)}>
                          {where([c.target])}へ置く
                        </button>
                        <span>
                          {c.steps.map((st) => `${activityLabel(data, st.id)} ${where(st.from)}→${where(st.to)}`).join('、')}
                          <small>（守れないところ {c.count}か所{c.count !== softList.length ? `、今より${c.count < softList.length ? `${softList.length - c.count}か所少ない` : `${c.count - softList.length}か所多い`}` : ''}）</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          {conflicts.length === 0 && (
            <div className="no-print soft-wrap">
              <SoftReport data={data} list={softList} onPick={pickViolation} />
            </div>
          )}
          {conflicts.length > 0 && (
            <details className="issues error no-print">
              <summary>必ず守る条件に反しているところが{conflicts.length}か所あります（赤い太枠のコマ）</summary>
              <ul>
                {conflicts.slice(0, 50).map((c, i) => (
                  <li key={i}>{describeConflict(c, data)}</li>
                ))}
              </ul>
            </details>
          )}
          {(data.drafts ?? []).length > 0 && (
            <section className="compare-panel" aria-label="案と比べる">
              <h3>案と比べる</h3>
              <select value={compareDraft ? compareId : ''} onChange={(e) => setCompareId(e.target.value)} aria-label="比べる案">
                <option value="">比べない</option>
                {(data.drafts ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {compareDraft && (
                <p className="hint">
                  {cmpCount === 0 ? `「${compareDraft.name}」と今の時間割は同じです。` : `「${compareDraft.name}」と比べて、置き場所が違うコマが${cmpCount}コマあります。黄色の印のコマが違うところです（コマに重ねると、その案での中身が出ます）。`}
                </p>
              )}
            </section>
          )}
          <FreeTeachers data={data} pos={freePos} onChange={setFreePos} />
        </aside>
      </div>
      )}
    </div>
  );
}


/** 教員別の印刷に付ける、本人の確認欄。 */
function ConfirmBox({ draftName }: { draftName?: string }) {
  return (
    <div className="confirm-box">
      <p>
        この時間割で困ることがあれば、下の欄に書いて時間割係へ戻してください。
        {draftName ? `「変」の印のコマは、「${draftName}」から変わったところです。` : ''}
      </p>
      <div className="confirm-row">
        <div className="confirm-free">
          <span>直してほしいところ</span>
          <div className="rule" />
          <div className="rule" />
        </div>
        <div className="confirm-stamp">
          <span>確認しました</span>
          <span className="stamp-box">印</span>
        </div>
      </div>
    </div>
  );
}

type Preview = { r: ReturnType<typeof moveBlock>; before: number; after: number; why: string[]; softAfter: number };

/** 動かす先を押した後、動かす前に「どうなるか」を出して確かめる欄。 */
function MovePlan({
  data,
  sel,
  selBlock,
  pending,
  preview,
  conflictsNow,
  softNow,
  where,
  onMove,
  onCancel,
  onPickOther,
}: {
  data: SchoolData;
  sel: { id: string; pos: SlotPos };
  selBlock: SlotPos[];
  pending: { pos: SlotPos; entry?: CellEntry };
  preview: Preview;
  conflictsNow: number;
  softNow: number;
  where: (ps: SlotPos[]) => string;
  onMove: () => void;
  onCancel: () => void;
  onPickOther: (e: CellEntry) => void;
}) {
  const { r, before, after, why, softAfter } = preview;
  const name = activityLabel(data, sel.id);
  const other = pending.entry;
  const otherBtn = other && (
    <button type="button" onClick={() => onPickOther(other)} title="動かすのではなく、押したコマの授業を選び直します">
      代わりに「{activityLabel(data, other.id)}」を選ぶ
    </button>
  );
  if (r.error || r.moved.length === 0) {
    return (
      <div className="move-plan" role="group" aria-label="動かす前の確かめ">
        <p className="bad">{r.error ?? `${where([pending.pos])}へは動かせません。`}</p>
        <div className="move-plan-btns">
          {otherBtn}
          <button type="button" onClick={onCancel}>
            この移動をやめる
          </button>
        </div>
      </div>
    );
  }
  const worse = after > before;
  return (
    <div className={`move-plan ${worse ? 'worse' : ''}`} role="group" aria-label="動かす前の確かめ">
      <p className="move-plan-head">
        <strong>{r.swapped ? '入れ替えます' : '動かします'}</strong>（まだ動かしていません）
      </p>
      <ul>
        <li>
          {name}：{where(selBlock)} → <strong>{where(r.to)}</strong>
        </li>
        {r.swapped && (
          <li>
            {activityLabel(data, r.swapped.id)}：{where(r.swapped.from)} → <strong>{where(r.swapped.to)}</strong>
          </li>
        )}
        {worse ? (
          <li className="bad">
            重なりが{after - before}か所できます。{why.join('。')}
          </li>
        ) : after < before ? (
          <li>重なりが{before - after}か所減ります（今{conflictsNow}か所）。</li>
        ) : null}
        <li>
          できれば守る条件で守れないところ：今{softNow}か所 → {softAfter}か所
        </li>
        <li className="note">{r.swapped ? '動いた2つのコマは' : '動かしたコマは'}固定されます。あとから「元に戻す」で戻せます。</li>
      </ul>
      <div className="move-plan-btns">
        <button type="button" className={worse ? 'danger' : 'primary'} onClick={onMove}>
          {worse ? '重なりができても動かす' : r.swapped ? '入れ替える' : '動かす'}
        </button>
        <button type="button" onClick={onCancel}>
          {r.swapped ? 'この入れ替えをやめる' : 'この移動をやめる'}
        </button>
        {otherBtn}
      </div>
    </div>
  );
}
