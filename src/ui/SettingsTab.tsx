import type { SchoolType } from '../model/types';
import { SCHOOL_TYPE_LABEL, newId } from '../model/defaults';
import { removeDay } from '../model/week';
import type { TabProps } from './common';
import { toCount, totalSlots } from './common';
import { chipStyle, subjectHue } from './colors';
import { ImportPanel } from './ImportPanel';
import { TableScroll } from './TableScroll';

export function SettingsTab({ data, update }: TabProps) {
  const s = data.settings;
  const setS = (patch: Partial<typeof s>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const usedSubjects = new Set(data.lessons.map((l) => l.subjectId));

  /** 曜日を消す前に、消えるもの（時間割のコマ・固定・勤務の印）を数えて確かめる。押し間違いで1日分の時間割が消えないようにする。 */
  const confirmRemoveDay = (i: number) => {
    const name = s.days[i];
    const tt = data.timetable;
    const placed = tt ? Object.values(tt.placements).reduce((a, ps) => a + ps.filter((p) => p.day === i).length, 0) : 0;
    const fixed = data.lessons.reduce((a, l) => a + l.fixed.filter((p) => p.day === i).length, 0) + data.meetings.reduce((a, m) => a + m.fixed.filter((p) => p.day === i).length, 0);
    const lines = [`${name}曜を消します。`];
    if (placed) lines.push(`時間割の${name}曜のコマ（${placed}コマ分）も消え、元に戻せません。`);
    if (fixed) lines.push(`${name}曜に固定した授業・会議（${fixed}か所）の固定も外れます。`);
    if (placed || fixed) lines.push('必要なら先に「ファイルに保存」してください。');
    lines.push('消してよいですか。');
    if (!confirm(lines.join('\n'))) return;
    update((d) => removeDay(d, i));
  };

  return (
    <div className="tab-body two-col">
      <section className="card">
        <h2>学校と週の形</h2>
        <label className="field">
          <span>学校名</span>
          <input value={s.schoolName} onChange={(e) => setS({ schoolName: e.target.value })} placeholder="例：〇〇市立〇〇中学校" />
        </label>
        <label className="field">
          <span>校種</span>
          <select value={s.schoolType} onChange={(e) => setS({ schoolType: e.target.value as SchoolType })}>
            {Object.entries(SCHOOL_TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>曜日ごとの時限数</span>
          <div className="days-editor">
            {s.days.map((d, i) => (
              <div key={i} className="day-col">
                <input className="day-name" title="曜日の名前（書き換えられます）" value={d} onChange={(e) => setS({ days: s.days.map((x, j) => (j === i ? e.target.value : x)) })} aria-label="曜日名" />
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={s.periodsPerDay[i]}
                  onChange={(e) => setS({ periodsPerDay: s.periodsPerDay.map((x, j) => (j === i ? toCount(e.target.value, 0, 12) : x)) })}
                  aria-label={`${d}曜の時限数`}
                />
                {s.days.length > 1 && (
                  <button type="button" className="del day-del" onClick={() => confirmRemoveDay(i)} aria-label={`${d}曜を削除`} title="この曜日を削除">
                    ×消す
                  </button>
                )}
              </div>
            ))}
            <button type="button" className="add-day" onClick={() => setS({ days: [...s.days, '土'], periodsPerDay: [...s.periodsPerDay, 4] })}>
              ＋曜日
            </button>
          </div>
          <p className="hint">週の合計：{totalSlots(data)}コマ。土曜授業がある場合は曜日を足してください。</p>
        </div>
      </section>

      <section className="card">
        <h2>特別教室</h2>
        <p className="hint">理科室・音楽室・体育館など、同じ時限に使える授業の数が限られる場所です。授業の画面で、使う教室を選びます。</p>
        {data.rooms.length > 0 && (
          <TableScroll>
          <table className="grid-table compact">
            <thead>
              <tr>
                <th>教室名</th>
                <th className="num">同じ時限に使える数</th>
                <th className="num">使う授業</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.rooms.map((r) => {
                const used = data.lessons.filter((l) => l.roomId === r.id);
                const setR = (patch: Partial<typeof r>) => update((d) => ({ ...d, rooms: d.rooms.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) }));
                return (
                  <tr key={r.id}>
                    <td>
                      <input value={r.name} onChange={(e) => setR({ name: e.target.value })} aria-label="教室名" />
                    </td>
                    <td className="num">
                      <input type="number" className="tiny" min={0} max={20} value={r.capacity} onChange={(e) => setR({ capacity: toCount(e.target.value, 0) })} aria-label={`${r.name}を同じ時限に使える数`} />
                    </td>
                    <td className="num">{used.length ? `${used.length}件・週${used.reduce((a, l) => a + l.perWeek, 0)}コマ` : 'なし'}</td>
                    <td>
                      <button
                        type="button"
                        className="del"
                        aria-label={`${r.name}を削除`}
                        title="削除（使っている授業は教室なしになります）"
                        onClick={() => {
                          if (used.length && !confirm(`${r.name}は${used.length}件の授業で使っています。消すと、その授業は特別教室なしになります。消してよいですか。`)) return;
                          update((d) => ({ ...d, rooms: d.rooms.filter((x) => x.id !== r.id), lessons: d.lessons.map((l) => (l.roomId === r.id ? { ...l, roomId: undefined } : l)) }));
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </TableScroll>
        )}
        <button type="button" onClick={() => update((d) => ({ ...d, rooms: [...d.rooms, { id: newId('r'), name: '新しい教室', capacity: 1 }] }))}>
          ＋特別教室を追加
        </button>
      </section>

      <section className="card">
        <h2>教科</h2>
        <p className="hint">「略称」は時間割の表に出る短い名前です。</p>
        <TableScroll>
        <table className="grid-table compact">
          <thead>
            <tr>
              <th>教科名</th>
              <th>略称</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.subjects.map((sub) => (
              <tr key={sub.id}>
                <td>
                  <input value={sub.name} onChange={(e) => update((d) => ({ ...d, subjects: d.subjects.map((x) => (x.id === sub.id ? { ...x, name: e.target.value } : x)) }))} />
                </td>
                <td>
                  <input className="short subject-short" style={chipStyle(subjectHue(data, sub.id))} value={sub.short} onChange={(e) => update((d) => ({ ...d, subjects: d.subjects.map((x) => (x.id === sub.id ? { ...x, short: e.target.value } : x)) }))} />
                </td>
                <td>
                  <button
                    type="button"
                    className="del"
                    aria-label={`${sub.name}を削除`}
                    disabled={usedSubjects.has(sub.id)}
                    title={usedSubjects.has(sub.id) ? '授業で使われているため削除できません' : ''}
                    onClick={() => update((d) => ({ ...d, subjects: d.subjects.filter((x) => x.id !== sub.id) }))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </TableScroll>
        <button type="button" onClick={() => update((d) => ({ ...d, subjects: [...d.subjects, { id: newId('sub'), name: '新しい教科', short: '新' }] }))}>
          ＋教科を追加
        </button>
      </section>
      <ImportPanel data={data} update={update} />
    </div>
  );
}
