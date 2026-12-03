import { Fragment, useMemo, useState } from 'react';
import type { Meeting } from '../model/types';
import { newId } from '../model/defaults';
import { MultiPick } from './MultiPick';
import { TableScroll } from './TableScroll';
import { FixedEditor } from './FixedEditor';
import type { TabProps } from './common';
import { toCount } from './common';
import { Help } from './Help';
import { slotsLabel } from './labels';

export function MeetingsTab({ data, update }: TabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const teacherItems = useMemo(() => data.teachers.map((t) => ({ id: t.id, label: t.name, group: t.group || '（学年団なし）' })), [data.teachers]);
  const set = (id: string, patch: Partial<Meeting>) => update((d) => ({ ...d, meetings: d.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  const add = () => update((d) => ({ ...d, meetings: [...d.meetings, { id: newId('m'), name: '新しい会議', short: '会議', teacherIds: [], perWeek: 1, fixed: [] }] }));

  return (
    <div className="tab-body">
      <div className="toolbar">
        <p className="hint">
          運営委員会、生徒指導部会、教育相談部会など、教員だけで行うコマです。参加する教員を選び、時間を固定するか、空けておけば全員が空いている時間を自動で探します。会議中の教員には授業が入りません。
        </p>
        <button type="button" className="primary" onClick={add}>
          ＋会議を追加
        </button>
      </div>
      <TableScroll>
      <table className="grid-table">
        <thead>
          <tr>
            <th>会議名</th>
            <th>
              表の表示<Help term="表の表示">全体表のコマに出す短い名前です。例：運営、生指。</Help>
            </th>
            <th>参加する教員</th>
            <th className="num">週</th>
            <th>
              時間<Help term="時間">「自動で探す」にすると、参加する教員が全員空いている時間を探して入れます。「固定する」で曜日と時限を決めることもできます。</Help>
            </th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {data.meetings.map((m) => (
            <Fragment key={m.id}>
              <tr>
                <td>
                  <input className="name" value={m.name} onChange={(e) => set(m.id, { name: e.target.value })} />
                </td>
                <td>
                  <input className="short" value={m.short} onChange={(e) => set(m.id, { short: e.target.value })} />
                </td>
                <td className="wide">
                  <MultiPick items={teacherItems} value={m.teacherIds} onChange={(v) => set(m.id, { teacherIds: v })} placeholder="教員を選ぶ" summary={(ids) => `${ids.length}名：${ids.map((id) => data.teachers.find((t) => t.id === id)?.name).join('・')}`} />
                </td>
                <td className="num">
                  <input type="number" className="tiny" min={0} max={10} value={m.perWeek} onChange={(e) => {
                      const n = toCount(e.target.value, 0);
                      set(m.id, { perWeek: n, fixed: m.fixed.slice(0, n) });
                    }} />
                </td>
                <td>
                  <span className="toggle" role="group" aria-label="時間の決め方">
                    <button
                      type="button"
                      className={m.fixed.length === 0 && openId !== m.id ? 'on' : ''}
                      onClick={() => {
                        set(m.id, { fixed: [] });
                        setOpenId(null);
                      }}
                    >
                      自動で探す
                    </button>
                    <button type="button" className={m.fixed.length > 0 || openId === m.id ? 'on' : ''} onClick={() => setOpenId(openId === m.id ? null : m.id)}>
                      固定する
                    </button>
                  </span>
                  {m.fixed.length > 0 && <span className="fixed-sum">{slotsLabel(data.settings, m.fixed)}</span>}
                </td>
                <td>
                  <button type="button" className="del" onClick={() => update((d) => ({ ...d, meetings: d.meetings.filter((x) => x.id !== m.id) }))} aria-label="削除" title="削除">
                    ×
                  </button>
                </td>
              </tr>
              {openId === m.id && (
                <tr className="detail-row">
                  <td colSpan={6}>
                    <FixedEditor settings={data.settings} fixed={m.fixed} perWeek={m.perWeek} onChange={(f) => set(m.id, { fixed: f })} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      </TableScroll>
      {data.meetings.length === 0 && <p className="empty">会議はまだありません。</p>}
    </div>
  );
}
