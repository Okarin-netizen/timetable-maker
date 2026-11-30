import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SchoolData, SlotPos, Timetable } from '../model/types';
import { findConflicts } from '../solver/solver';
import { SoftReport, describeConflict } from './GenerateTab';
import { findSoftViolations } from '../solver/soft';
import type { SoftViolation } from '../solver/soft';
import { classesLabel, slotLabel } from './labels';
import { downloadTimetableXlsx } from '../export/timetableXlsx';
import { chipStyle, subjectHue } from './colors';
import type { Update } from './common';
import type { TargetState } from '../model/edit';
import { blockAt, isInputFixed, isLocked, lockedCount, moveBlock, pruneLocks, suggestChains, targetStates, toggleLock } from '../model/edit';
import type { ChainSuggestion } from '../model/edit';
import { currentDraft, nextDraftName, saveDraft } from '../model/drafts';

interface Entry {
  id: string;
  pos: SlotPos;
  top: string;
  bottom: string;
  subjectId?: string;
  meeting?: boolean;
  locked?: boolean;
}

type View = 'overview' | 'classes' | 'teacher' | 'class';
type Sel = { id: string; pos: SlotPos } | null;

/** 授業・会議の配置から、教員別とクラス別のコマの中身を作る。 */
function useIndex(data: SchoolData) {
  return useMemo(() => {
    const byTeacher = new Map<string, Entry[]>();
    const byClass = new Map<string, Entry[]>();
    const push = (m: Map<string, Entry[]>, k: string, e: Entry) => {
      const v = m.get(k);
      if (v) v.push(e);
      else m.set(k, [e]);
    };
    const tt = data.timetable;
    const placements = tt?.placements ?? {};
    const sub = new Map(data.subjects.map((s) => [s.id, s]));
    const tName = new Map(data.teachers.map((t) => [t.id, t.name]));
    for (const l of data.lessons) {
      const short = sub.get(l.subjectId)?.short ?? '?';
      const cls = l.code || classesLabel(l.classIds, data);
      for (const p of placements[l.id] ?? []) {
        const k = `${p.day}-${p.period}`;
        const locked = isLocked(tt, l.id, p) || isInputFixed(data, l.id, p);
        for (const t of l.teacherIds) push(byTeacher, `${t}|${k}`, { id: l.id, pos: p, locked, top: cls, bottom: short, subjectId: l.subjectId });
        for (const c of l.classIds) push(byClass, `${c}|${k}`, { id: l.id, pos: p, locked, top: short, bottom: l.teacherIds.length > 3 ? `教員${l.teacherIds.length}名` : l.teacherIds.map((t) => tName.get(t) ?? '').join('・'), subjectId: l.subjectId });
      }
    }
    for (const m of data.meetings) {
      for (const p of placements[m.id] ?? []) {
        const locked = isLocked(tt, m.id, p) || isInputFixed(data, m.id, p);
        for (const t of m.teacherIds) push(byTeacher, `${t}|${p.day}-${p.period}`, { id: m.id, pos: p, locked, top: '', bottom: m.short || m.name, meeting: true });
      }
    }
    return { byTeacher, byClass };
  }, [data]);
}

const TARGET_TITLE: Record<TargetState, string> = {
  ok: 'ここへ動かせます',
  swap: 'ここのコマと入れ替えます',
  bad: 'ここへ動かすと重なりができます',
  none: 'ここへは動かせません',
};

interface CellProps {
  entries?: Entry[];
  data: SchoolData;
  off?: boolean;
  dayStart?: boolean;
  pos: SlotPos;
  /** この行が選んだ授業に関わるとき、動かした先の見込み。 */
  target?: TargetState;
  selected?: boolean;
  /** 守れなかった条件の一覧から選んだコマ。 */
  focus?: boolean;
  onPick: (e: Entry | undefined, pos: SlotPos, target?: TargetState) => void;
  onDragFrom: (e: Entry) => void;
  onDropTo: (pos: SlotPos) => void;
}

function Cell({ entries, data, off, dayStart, pos, target, selected, focus, onPick, onDragFrom, onDropTo }: CellProps) {
  const filled = !!entries && entries.length > 0;
  const clash = filled && entries.length > 1;
  const e = filled ? entries[0] : undefined;
  const cls = ['tt-cell', off ? 'off' : '', dayStart ? 'day-start' : '', filled ? 'filled' : '', clash ? 'clash' : '', e?.meeting ? 'meeting' : '', e?.subjectId && !clash ? 'chipcell' : '', e?.locked ? 'locked' : '', selected ? 'selected' : '', focus ? 'focus' : '', target ? `target-${target}` : '']
    .filter(Boolean)
    .join(' ');
  const interactive = filled || (target && target !== 'none');
  const title = [filled ? entries.map((x) => `${x.top} ${x.bottom}`).join(' / ') : '', e?.locked ? '（固定）' : '', target ? TARGET_TITLE[target] : ''].filter(Boolean).join(' ');
  return (
    <td
      className={cls}
      style={!filled || clash || e?.meeting ? undefined : chipStyle(subjectHue(data, e?.subjectId))}
      title={title || undefined}
      tabIndex={interactive ? 0 : undefined}
      draggable={filled && !e?.locked}
      onClick={() => onPick(e, pos, target)}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          onPick(e, pos, target);
        }
      }}
      onDragStart={(ev) => {
        if (!e) return;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', e.id);
        onDragFrom(e);
      }}
      onDragOver={(ev) => {
        if (target && target !== 'none') ev.preventDefault();
      }}
      onDrop={(ev) => {
        ev.preventDefault();
        onDropTo(pos);
      }}
    >
      {filled && (
        <>
          <div className="tt-top">{clash ? entries.map((x) => x.top).join('/') : e!.top}</div>
          <div className="tt-bottom">{clash ? entries.map((x) => x.bottom).join('/') : e!.bottom}</div>
        </>
      )}
    </td>
  );
}

/** 授業・会議の名前（例：国語（1-1）、会議「運営委員会」）。 */
function activityName(data: SchoolData, id: string): string {
  const l = data.lessons.find((x) => x.id === id);
  if (l) return `${data.subjects.find((s) => s.id === l.subjectId)?.name ?? '?'}（${classesLabel(l.classIds, data)}）`;
  const m = data.meetings.find((x) => x.id === id);
  return m ? `会議「${m.name}」` : '?';
}

export function TimetableTab({ data, update }: { data: SchoolData; update: Update }) {
  const [view, setView] = useState<View>('overview');
  const [dense, setDense] = useState(false);
  const [fitOne, setFitOne] = useState(true);
  const [teacherId, setTeacherId] = useState(data.teachers[0]?.id ?? '');
  const [classId, setClassId] = useState(data.classes[0]?.id ?? '');
  const idx = useIndex(data);
  const s = data.settings;
  const conflicts = useMemo(() => (data.timetable ? findConflicts(data, data.timetable.placements) : []), [data]);
  const softAll = useMemo(() => (data.timetable ? findSoftViolations(data, data.timetable.placements) : { list: [], total: 0 }), [data]);
  const softList = softAll.list;
  const softTotal = softAll.total;

  // ---- 手直し ----
  const [sel, setSel] = useState<Sel>(null);
  const [past, setPast] = useState<Timetable[]>([]);
  const [future, setFuture] = useState<Timetable[]>([]);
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
      if (view === 'classes' || view === 'class') setView('overview');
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
  const selRes = useMemo(() => {
    if (!sel) return null;
    const l = data.lessons.find((x) => x.id === sel.id);
    const m = data.meetings.find((x) => x.id === sel.id);
    return { teachers: new Set(l?.teacherIds ?? m?.teacherIds ?? []), classes: new Set(l?.classIds ?? []) };
  }, [sel, data]);
  useEffect(() => {
    if (sel && selBlock.length === 0) setSel(null);
  }, [sel, selBlock]);
  // 玉突きの候補（選んだコマごと）
  const [chains, setChains] = useState<{ key: string; list: ChainSuggestion[] | null } | null>(null);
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
      const list = suggestChains(data, tt, sel.id, selBlock[0], { softScore: (p) => findSoftViolations(data, p).total });
      setChains({ key, list });
    }, 30);
  };
  const applyChain = (c: ChainSuggestion) => {
    if (!sel || !tt) return;
    const locked = { ...(tt.locked ?? {}) };
    const mine = c.steps.find((st) => st.id === sel.id);
    if (mine) locked[sel.id] = [...(locked[sel.id] ?? []).filter((p) => !mine.from.some((b) => b.day === p.day && b.period === p.period)), ...mine.to];
    const text = `玉突きで${c.steps.length}つ動かし、${activityName(data, sel.id)}を${where(mine?.to ?? [c.target])}に置いて固定しました（${c.steps.filter((st) => st.id !== sel.id).map((st) => `${activityName(data, st.id)}は${where(st.to)}へ`).join('、')}）。`;
    commit({ ...tt, placements: c.placements, locked }, text);
    setSel(null);
  };

  const commit = useCallback(
    (next: Timetable, text: string, bad?: boolean) => {
      if (!tt) return;
      const pruned = pruneLocks(next);
      const conflictsNow = findConflicts(data, pruned.placements).length;
      const final: Timetable = { ...pruned, conflicts: conflictsNow, softPenalty: findSoftViolations(data, pruned.placements).total };
      setPast((h) => [...h.slice(-49), tt]);
      setFuture([]);
      update((d) => ({ ...d, timetable: final }));
      setNotice({ text, bad });
    },
    [tt, data, update],
  );
  const undo = useCallback(() => {
    if (!tt || past.length === 0) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((f) => [tt, ...f]);
    update((d) => ({ ...d, timetable: prev }));
    setSel(null);
    setNotice({ text: '1つ前に戻しました。' });
  }, [tt, past, update]);
  const redo = useCallback(() => {
    if (!tt || future.length === 0) return;
    const nxt = future[0];
    setFuture(future.slice(1));
    setPast((h) => [...h, tt]);
    update((d) => ({ ...d, timetable: nxt }));
    setSel(null);
    setNotice({ text: 'やり直しました。' });
  }, [tt, future, update]);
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
        setSel(null);
        setFocus(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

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
  const where = (ps: SlotPos[]) => ps.map((p) => slotLabel(s.days, p.day, p.period)).join('・');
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
    // 手で動かしたコマは固定する（部分的に作り直しても残る）
    const locked = { ...(tt.locked ?? {}) };
    locked[sel.id] = [...(locked[sel.id] ?? []).filter((p) => !selBlock.some((b) => b.day === p.day && b.period === p.period)), ...r.to];
    let text = `${activityName(data, sel.id)}を${where(selBlock)}から${where(r.to)}へ動かし、固定しました。`;
    if (r.swapped) text += `${activityName(data, r.swapped.id)}は${where(r.swapped.to)}へ移りました。`;
    if (after > before) text += `重なりが${after - before}か所増えました（赤い太枠）。`;
    else if (after < before) text += `重なりが${before - after}か所減りました。`;
    commit({ ...tt, placements: r.placements, locked }, text, after > before);
    setSel(null);
  };
  const isRelevant = (kind: 'teacher' | 'class', id: string) => !!selRes && (kind === 'teacher' ? selRes.teachers.has(id) : selRes.classes.has(id));
  const pick = (kind: 'teacher' | 'class', rowId: string) => (e: Entry | undefined, pos: SlotPos, target?: TargetState) => {
    setFocus(null);
    if (sel && isRelevant(kind, rowId)) {
      if (e && e.id === sel.id && selBlock.some((b) => b.day === pos.day && b.period === pos.period)) {
        setSel(null);
        return;
      }
      if (target && target !== 'none') {
        moveTo(pos);
        return;
      }
    }
    if (e) {
      setSel({ id: e.id, pos });
      setNotice(null);
    } else setSel(null);
  };
  const cellProps = (kind: 'teacher' | 'class', rowId: string, pos: SlotPos) => {
    const k = `${pos.day}-${pos.period}`;
    const rel = isRelevant(kind, rowId);
    const selected = rel && !!sel && selBlock.some((b) => b.day === pos.day && b.period === pos.period);
    const isFocus =
      !!focus &&
      focus.days.includes(pos.day) &&
      (focus.teacherId
        ? kind === 'teacher' && rowId === focus.teacherId && !!idx.byTeacher.get(`${rowId}|${k}`)?.some((e) => !e.meeting)
        : !!(kind === 'teacher' ? idx.byTeacher : idx.byClass).get(`${rowId}|${k}`)?.some((e) => e.id === focus.lessonId));
    return {
      pos,
      selected,
      focus: isFocus,
      target: rel && !selected ? states.get(k) : undefined,
      onPick: pick(kind, rowId),
      onDragFrom: (e: Entry) => {
        setSel({ id: e.id, pos });
        setNotice(null);
      },
      onDropTo: (to: SlotPos) => {
        if (rel) moveTo(to);
      },
    };
  };
  const selLocked = !!sel && !!tt && selBlock.length > 0 && selBlock.every((p) => isLocked(tt, sel.id, p));
  const selInputFixed = !!sel && selBlock.some((p) => isInputFixed(data, sel.id, p));
  const nLocked = lockedCount(tt);

  if (!data.timetable) return <p className="empty">まだ時間割がありません。「自動作成」タブで作ってください。</p>;

  // 全体表の学年団ごとの行数（左端の結合セル用）
  const groupSpans = new Map<number, number>();
  data.teachers.forEach((t, i) => {
    if (i === 0 || data.teachers[i - 1].group !== t.group) {
      let n = 1;
      while (i + n < data.teachers.length && data.teachers[i + n].group === t.group) n++;
      groupSpans.set(i, n);
    }
  });
  const slotKeys = s.days.flatMap((_, d) => Array.from({ length: s.periodsPerDay[d] }, (_, p) => ({ d, p, k: `${d}-${p}` })));
  const offSet = new Map(data.teachers.map((t) => [t.id, new Set(t.unavailable)]));
  const created = new Date(data.timetable.createdAt);
  const sortedClasses = [...data.classes].sort((a, b) => a.grade - b.grade || (a.kind === b.kind ? 0 : a.kind === 'regular' ? -1 : 1));
  const maxP = Math.max(...s.periodsPerDay);

  return (
    <div className="tab-body tt">
      <div className="toolbar no-print">
        <div className="seg">
          {(
            [
              ['overview', '全体表（教員）'],
              ['classes', 'クラス一覧'],
              ['teacher', '教員別'],
              ['class', 'クラス別'],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button type="button" key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {label}
            </button>
          ))}
        </div>
        {view === 'teacher' && (
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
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
        {(view === 'overview' || view === 'classes') && (
          <span className="day-jump" role="group" aria-label="曜日へ移る">
            {s.days.map((d, i) => (
              <button type="button" key={i} onClick={() => jumpToDay(i)} title={`${d}曜の列へ移る`}>
                {d}
              </button>
            ))}
          </span>
        )}
        <span className="spacer" />
        {(view === 'overview' || view === 'classes') && (
          <label className="inline">
            <input type="checkbox" checked={dense} onChange={(e) => setDense(e.target.checked)} />
            行を詰めて表示
          </label>
        )}
        {(view === 'overview' || view === 'classes') && (
          <label className="inline" title="印刷するとき、表をA3横の用紙1枚に収めます。外すと、字を大きくして2枚以上に分けます">
            <input type="checkbox" checked={fitOne} onChange={(e) => setFitOne(e.target.checked)} />
            印刷をA3の1枚に収める
          </label>
        )}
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
        <button type="button" onClick={() => downloadTimetableXlsx(data)} title="全体表・クラス一覧・教員別・クラス別の4枚のシートを書き出します">
          Excelに書き出す
        </button>
        <button type="button" onClick={() => window.print()}>
          印刷
        </button>
      </div>

      <div className={`edit-bar no-print ${sel ? 'active' : ''}`} role="status">
        {sel ? (
          <>
            <span className="edit-msg">
              <strong>{activityName(data, sel.id)}</strong>（{where(selBlock)}）を選んでいます。{selInputFixed ? '授業・会議の画面で固定したコマなので、ここでは動かせません。' : selLocked ? '固定しているので、動かすには固定を外してください。' : '動かしたい先のコマをクリックするか、ドラッグしてください。緑の枠はそのまま動かせる場所、青の枠は入れ替えになる場所です。薄いコマへ動かすと重なりができます。'}
            </span>
            {!selInputFixed && (
              <button type="button" onClick={() => tt && commit(toggleLock(data, tt, sel.id, selBlock[0]), selLocked ? `${activityName(data, sel.id)}（${where(selBlock)}）の固定を外しました。` : `${activityName(data, sel.id)}（${where(selBlock)}）を固定しました。`)}>
                {selLocked ? '固定を外す' : '固定する'}
              </button>
            )}
            {!selInputFixed && !selLocked && (
              <button type="button" onClick={findChains} disabled={chains?.list === null} title="そのままでは重なりができる先へ、ほかのコマを順に動かして置く手順を探します">
                玉突きの候補を探す
              </button>
            )}
            <button type="button" onClick={() => setSel(null)}>
              選ぶのをやめる
            </button>
          </>
        ) : (
          <span className={`edit-msg ${notice?.bad ? 'bad' : ''}`}>{notice ? notice.text : 'コマをクリックすると、動かしたり固定したりできます。手で動かしたコマは自動で固定され、作り直しても残せます。'}</span>
        )}
        <span className="spacer" />
        {nLocked > 0 && !sel && (
          <button type="button" onClick={() => tt && commit({ ...tt, locked: {} }, `固定していた${nLocked}コマをすべて外しました。`)}>
            固定をすべて外す（{nLocked}）
          </button>
        )}
        <button type="button" onClick={undo} disabled={past.length === 0} title="元に戻す（Ctrl+Z）">
          元に戻す
        </button>
        <button type="button" onClick={redo} disabled={future.length === 0} title="やり直す（Ctrl+Y）">
          やり直す
        </button>
      </div>

      {sel && chains && chains.key === selKey && (
        <div className="chains no-print" role="region" aria-label="玉突きの候補">
          {chains.list === null && <p className="hint">探しています…</p>}
          {chains.list?.length === 0 && <p className="hint">重なりを増やさずに動かせる手順は見つかりませんでした。緑・青の枠の場所へ動かすか、固定を外して「残りだけを作り直す」を試してください。</p>}
          {chains.list && chains.list.length > 0 && (
            <>
              <p className="hint">
                そのままでは重なりができる先へ、ほかのコマを順に動かして置く手順です。できれば守る条件の点数が少ない順に並べています（今の点数 {softTotal}）。
              </p>
              <ul>
                {chains.list.map((c, i) => (
                  <li key={i}>
                    <button type="button" className="primary" onClick={() => applyChain(c)}>
                      {where([c.target])}へ置く
                    </button>
                    <span>
                      {c.steps.map((st) => `${activityName(data, st.id)} ${where(st.from)}→${where(st.to)}`).join('、')}
                      <small>（点数 {c.softPenalty}）</small>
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

      <div className="print-title">
        <strong>{s.schoolName || '時間割'}</strong>
        <span>
          {view === 'overview' && '全体表'}
          {view === 'classes' && 'クラス一覧'}
          {view === 'teacher' && `${data.teachers.find((t) => t.id === teacherId)?.name ?? ''} 先生`}
          {view === 'class' && `${data.classes.find((c) => c.id === classId)?.name ?? ''}`}
        </span>
        <span className="sub">
          作成 {created.getFullYear()}年{created.getMonth() + 1}月{created.getDate()}日
        </span>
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
                  <th key={`${d}-${p}`} className={`period-head ${p === 0 ? 'day-start' : ''}`}>
                    {p + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.teachers.map((t, i) => {
                const span = groupSpans.get(i);
                const count = slotKeys.filter(({ k }) => idx.byTeacher.get(`${t.id}|${k}`)?.some((e) => !e.meeting)).length;
                return (
                  <tr key={t.id} className={span && i > 0 ? 'group-start' : ''}>
                    {span && (
                      <th rowSpan={span} className="group-col">
                        {t.group}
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
                  <th key={`${d}-${p}`} className={`period-head ${p === 0 ? 'day-start' : ''}`}>
                    {p + 1}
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

      {(view === 'teacher' || view === 'class') && (
        <table className="tt-table single">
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
      <p className="hint no-print">斜線のコマは勤務時間外です。赤い太枠のコマは、同じ時限に2つ以上入っているところです。右上に三角の印があるコマは固定しています。</p>
    </div>
  );
}

