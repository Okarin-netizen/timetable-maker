// 時間割の画面の右の欄に出す、選んだコマのクラス（会議なら先生）の1週間。
// 全体表は横に長く、15インチの画面では月・火しか見えないので、動かす先をここで選べるようにする。
import { useEffect, useState } from 'react';
import type { SchoolData, SlotPos } from '../model/types';
import { slotKey } from '../model/types';
import type { TargetState } from '../model/edit';
import type { CellEntry, CellIndex } from './cells';
import { cellKey } from './cells';
import { overloaded } from '../model/rules';

const STATE_TEXT: Record<TargetState, string> = {
  ok: '空いているので動かせます',
  swap: '入れ替えになります',
  bad: '重なりができます',
  none: '動かせません',
};

interface Props {
  data: SchoolData;
  idx: CellIndex;
  /** 選んでいる授業・会議の id。 */
  id: string;
  /** 選んでいるかたまり（2時間続きなら2コマ）。 */
  block: SlotPos[];
  states: Map<string, TargetState>;
  /** 動かせるときだけ渡す（固定しているときは見るだけ）。 */
  onMove?: (pos: SlotPos, entry?: CellEntry) => void;
  /** 動かす先として押し、確かめているコマ。 */
  pendingPos?: SlotPos;
  onHover: (pos: SlotPos | null) => void;
}

export function SideWeek({ data, idx, id, block, states, onMove, onHover, pendingPos }: Props) {
  const lesson = data.lessons.find((l) => l.id === id);
  const meeting = data.meetings.find((m) => m.id === id);
  // 授業ならクラス、クラスのない授業や会議なら先生の1週間を出す
  const owners = lesson?.classIds.length
    ? lesson.classIds.map((c) => ({ kind: 'class' as const, id: c, name: data.classes.find((x) => x.id === c)?.name ?? '?' }))
    : (lesson?.teacherIds ?? meeting?.teacherIds ?? []).map((t) => ({ kind: 'teacher' as const, id: t, name: data.teachers.find((x) => x.id === t)?.name ?? '?' }));
  const [ownerId, setOwnerId] = useState(owners[0]?.id ?? '');
  useEffect(() => setOwnerId(owners[0]?.id ?? ''), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const owner = owners.find((o) => o.id === ownerId) ?? owners[0];
  if (!owner) return null;
  const s = data.settings;
  const maxP = Math.max(...s.periodsPerDay);
  const map = owner.kind === 'class' ? idx.byClass : idx.byTeacher;
  const off = owner.kind === 'teacher' ? new Set(data.teachers.find((t) => t.id === owner.id)?.unavailable ?? []) : new Set<string>();
  const inBlock = (p: SlotPos) => block.some((b) => b.day === p.day && b.period === p.period);

  return (
    <section className="side-week" aria-label={`${owner.name}の1週間`}>
      <div className="side-week-head">
        <h3>{owner.name}の1週間</h3>
        {owners.length > 1 && (
          <select value={owner.id} onChange={(e) => setOwnerId(e.target.value)} aria-label="どのクラスの1週間を出すか">
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <table className="side-week-table">
        <thead>
          <tr>
            <th aria-label="時限"></th>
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
                if (p >= s.periodsPerDay[d]) return <td key={d} className="none" />;
                const pos = { day: d, period: p };
                const entries = map.get(cellKey(owner.id, pos)) ?? [];
                const mine = inBlock(pos) && entries.some((e) => e.id === id);
                const st = mine ? undefined : states.get(slotKey(pos));
                const can = !!onMove && !!st && st !== 'none';
                const text = entries.map((e) => (owner.kind === 'class' ? e.top : e.bottom)).join('/');
                const cls = [mine ? 'mine' : '', st ? `st-${st}` : '', off.has(slotKey(pos)) ? 'off' : '', pendingPos && pendingPos.day === d && pendingPos.period === p ? 'pending' : '', overloaded(entries.map((e) => e.mask)) ? 'clash' : ''].filter(Boolean).join(' ');
                return (
                  <td key={d} className={cls || undefined}>
                    {can ? (
                      <button
                        type="button"
                        onClick={() => onMove!(pos, entries[0])}
                        onMouseEnter={() => onHover(pos)}
                        onMouseLeave={() => onHover(null)}
                        onFocus={() => onHover(pos)}
                        onBlur={() => onHover(null)}
                        title={`${s.days[d]}${p + 1}：${text || '空き'}。${STATE_TEXT[st!]}`}
                      >
                        {text || '　'}
                      </button>
                    ) : (
                      <span title={mine ? '選んでいるコマ' : st ? `${s.days[d]}${p + 1}：${STATE_TEXT[st]}` : undefined}>{text || '　'}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {onMove && (
        <p className="side-week-legend">
          <span className="lg st-ok" />
          空いている <span className="lg st-swap" />
          入れ替え <span className="lg st-bad" />
          重なりができる。押すと、動かす前に上で確かめられます。
        </p>
      )}
    </section>
  );
}
