// 時間割の手直しの「元に戻す」「やり直す」の記録。
// 時間割の画面を離れても消えないように、画面の外（このファイル）に持つ。ページを読み直すと消える。
// 自動作成などで時間割そのものが作り直されたら（createdAt が変わったら）、前の記録は使わない。
import { useCallback, useSyncExternalStore } from 'react';
import type { Timetable } from '../model/types';

export interface HistoryEntry {
  /** その操作をする前の時間割。 */
  tt: Timetable;
  /** その操作の説明（「国語 1年1組を月2から火3へ動かした」など）。 */
  label: string;
}

interface Store {
  createdAt: string;
  past: HistoryEntry[];
  future: HistoryEntry[];
}

const LIMIT = 50;
let store: Store = { createdAt: '', past: [], future: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const snapshot = () => store;

/** 今の時間割に合う記録だけを返す（作り直された後なら空）。 */
function forTimetable(createdAt: string | undefined): Store {
  return store.createdAt === createdAt ? store : { createdAt: createdAt ?? '', past: [], future: [] };
}

export function useEditHistory(tt: Timetable | undefined) {
  const s = useSyncExternalStore(subscribe, snapshot);
  const cur = s.createdAt === tt?.createdAt ? s : { createdAt: tt?.createdAt ?? '', past: [], future: [] };
  /** 操作の前に呼ぶ。before はその操作をする前の時間割。 */
  const push = useCallback((before: Timetable, label: string) => {
    const base = forTimetable(before.createdAt);
    store = { createdAt: before.createdAt, past: [...base.past.slice(-(LIMIT - 1)), { tt: before, label }], future: [] };
    emit();
  }, []);
  /** 1つ戻す。戻した先の時間割と、取り消した操作の説明を返す。 */
  const undo = useCallback((now: Timetable): HistoryEntry | null => {
    const base = forTimetable(now.createdAt);
    const last = base.past[base.past.length - 1];
    if (!last) return null;
    store = { createdAt: now.createdAt, past: base.past.slice(0, -1), future: [{ tt: now, label: last.label }, ...base.future] };
    emit();
    return last;
  }, []);
  /** 1つやり直す。やり直した後の時間割と、その操作の説明を返す。 */
  const redo = useCallback((now: Timetable): HistoryEntry | null => {
    const base = forTimetable(now.createdAt);
    const next = base.future[0];
    if (!next) return null;
    store = { createdAt: now.createdAt, past: [...base.past, { tt: now, label: next.label }], future: base.future.slice(1) };
    emit();
    return next;
  }, []);
  return { past: cur.past, future: cur.future, push, undo, redo };
}
