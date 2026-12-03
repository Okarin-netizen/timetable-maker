import { Fragment, useMemo, useState } from 'react';
import type { Lesson } from '../model/types';
import { newId } from '../model/defaults';
import { MultiPick } from './MultiPick';
import { TableScroll } from './TableScroll';
import { FixedEditor } from './FixedEditor';
import type { TabProps } from './common';
import { PastePanel } from './PastePanel';
import { classHours, toCount, totalSlots } from './common';
import { classesLabel, slotsLabel } from './labels';
import { chipStyle, subjectHue } from './colors';
import { Help } from './Help';

export function LessonsTab({ data, update }: TabProps) {
  // '' | 'c:<id>' | 't:<id>'。始めは最初のクラスを開いておく。
  const [filter, setFilter] = useState<string>(() => {
    const first = [...data.classes].sort((a, b) => a.grade - b.grade)[0];
    return first ? `c:${first.id}` : '';
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const hours = classHours(data);
  const slots = totalSlots(data);

  const classItems = useMemo(
    () => [...data.classes].sort((a, b) => a.grade - b.grade).map((c) => ({ id: c.id, label: c.name, group: c.kind === 'special' ? '特別支援学級' : `${c.grade}年` })),
    [data.classes],
  );
  const teacherItems = useMemo(() => data.teachers.map((t) => ({ id: t.id, label: t.name, group: t.group || '（学年団なし）' })), [data.teachers]);
  const subjectName = new Map(data.subjects.map((s) => [s.id, s.name]));

  const shown = data.lessons.filter((l) => {
    if (!filter) return true;
    const [k, v] = filter.split(':');
    if (k === 'c') return l.classIds.includes(v);
    if (k === 't') return l.teacherIds.includes(v);
    return true;
  });

  const set = (id: string, patch: Partial<Lesson>) => update((d) => ({ ...d, lessons: d.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const add = () => {
    const [k, v] = filter.split(':');
    const l: Lesson = {
      id: newId('l'),
      subjectId: data.subjects[0]?.id ?? '',
      classIds: k === 'c' ? [v] : [],
      teacherIds: k === 't' ? [v] : [],
      perWeek: 1,
      fixed: [],
    };
    update((d) => ({ ...d, lessons: [...d.lessons, l] }));
  };
  const filteredClass = filter.startsWith('c:') ? data.classes.find((c) => c.id === filter.slice(2)) : undefined;

  const groups: { label: string; items: typeof data.classes }[] = [];
  for (const c of [...data.classes].sort((x, y) => x.grade - y.grade || (x.kind === y.kind ? 0 : x.kind === 'regular' ? -1 : 1))) {
    const label = c.kind === 'special' ? '特別支援学級' : `${c.grade}年`;
    let g = groups.find((x) => x.label === label);
    if (!g) groups.push((g = { label, items: [] }));
    g.items.push(c);
  }
  const filteredTeacher = filter.startsWith('t:') ? data.teachers.find((t) => t.id === filter.slice(2)) : undefined;
  // 選んだクラス（教員）の週の内訳。授業の回数だけ教科の色を並べる。
  const strip = shown.flatMap((l) => Array.from({ length: l.perWeek }, () => l.subjectId));
  const stripTotal = filteredClass ? hours.get(filteredClass.id) ?? 0 : strip.length;

  return (
    <div className="tab-body lessons-layout">
      <aside className="class-picker" aria-label="クラスを選ぶ">
        {groups.map((g) => (
          <div key={g.label} className="cp-group">
            <h3>{g.label}</h3>
            <div className="cp-items">
              {g.items.map((c) => {
                const h = hours.get(c.id) ?? 0;
                const st = h === slots ? 'ok' : h > slots ? 'bad' : 'warn';
                return (
                  <button type="button" key={c.id} className={`cp-item ${filter === `c:${c.id}` ? 'on' : ''}`} onClick={() => setFilter(`c:${c.id}`)} title={`${c.name}：週${h}／${slots}コマ`}>
                    <span className="cp-name">{c.name}</span>
                    <span className={`cp-hours ${st}`}>{h}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="cp-group">
          <h3>ほかの見方</h3>
          <select value={filter.startsWith('t:') ? filter : ''} onChange={(e) => e.target.value && setFilter(e.target.value)} aria-label="教員で見る">
            <option value="">教員で見る…</option>
            {data.teachers.map((t) => (
              <option key={t.id} value={`t:${t.id}`}>
                {t.name}
              </option>
            ))}
          </select>
          <button type="button" className={`cp-all ${filter === '' ? 'on' : ''}`} onClick={() => setFilter('')}>
            すべての授業（{data.lessons.length}件）
          </button>
        </div>
      </aside>

      <section className="lessons-main">
        <header className="lessons-head">
          <div>
            <h3>{filteredClass ? filteredClass.name : filteredTeacher ? `${filteredTeacher.name} の担当` : 'すべての授業'}</h3>
            {(filteredClass || filteredTeacher) && (
              <p className="hint">
                {filteredClass
                  ? stripTotal === slots
                    ? `週${slots}コマがちょうど埋まっています。`
                    : stripTotal < slots
                      ? `あと${slots - stripTotal}コマ足りません。`
                      : `${stripTotal - slots}コマ多すぎます。`
                  : `週${strip.length}コマを担当しています。`}
              </p>
            )}
          </div>
          {(filteredClass || filteredTeacher) && (
            <div className="week-strip" aria-label="週の内訳">
              <div className="ws-cells" style={{ gridTemplateColumns: `repeat(${Math.max(slots, strip.length)}, minmax(0, 1fr))` }}>
                {Array.from({ length: Math.max(slots, strip.length) }, (_, i) => (
                  <i key={i} className={i >= strip.length ? 'empty' : i >= slots ? 'over' : ''} style={i < strip.length ? chipStyle(subjectHue(data, strip[i])) : undefined} />
                ))}
              </div>
              <span className="ws-num">
                {stripTotal}
                <small>／{slots}</small>
              </span>
            </div>
          )}
          <div className="btn-row">
            <button type="button" onClick={() => setPasting(!pasting)} aria-expanded={pasting}>
              Excelから貼り付け
            </button>
            <button type="button" className="primary" onClick={add}>
              ＋授業を追加
            </button>
          </div>
        </header>
        {pasting && <PastePanel kind="lessons" data={data} update={update} onClose={() => setPasting(false)} />}
        <p className="hint">
          合同体育や技術・家庭のように、1つの授業に複数のクラスと教員を入れられます。学年一斉の総合や学活は、学年のクラスと担任全員を選んでください。「固定・その他」で、コマの固定のほか、全体表にクラス名の代わりに出す記号（例：C001）も決められます。交流授業は、通常学級の授業に特別支援学級も加えると、同じ時間にそろいます。
        </p>
      <TableScroll>
      <table className="grid-table">
        <thead>
          <tr>
            <th>教科</th>
            <th>クラス</th>
            <th>担当教員</th>
            <th className="num">
              週<Help term="週">1週間にその授業が入る回数です。</Help>
            </th>
            <th className="num wrap-head" title="2時間続きにする回数">
              2時間<br />続き<Help term="2時間続き">週の回数のうち、続けて2コマで行う回数です。例：週3回で1にすると、2時間続き1回と1時間1回になります。</Help>
            </th>
            <th className="wrap-head">
              特別<br />教室<Help term="特別教室">理科室・音楽室・体育館など、同じ時限に使える授業の数に限りがある場所です。基本設定で登録し、ここで選びます。</Help>
            </th>
            <th className="wrap-head">
              固定・<br />その他<Help term="固定・その他">曜日と時限を決めておく「固定」と、全体表にクラス名の代わりに出す記号（例：C001。学年一斉の授業などで使います）、同じ日に2回入れてよいかを決めます。</Help>
            </th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((l) => (
            <Fragment key={l.id}>
              <tr>
                <td>
                  <select className="subject-select" style={chipStyle(subjectHue(data, l.subjectId))} value={l.subjectId} onChange={(e) => set(l.id, { subjectId: e.target.value })}>
                    {!subjectName.has(l.subjectId) && <option value="">（未設定）</option>}
                    {data.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="wide">
                  <MultiPick items={classItems} value={l.classIds} onChange={(v) => set(l.id, { classIds: v })} placeholder="クラスを選ぶ" summary={(ids) => classesLabel(ids, data)} />
                </td>
                <td className="wide">
                  <MultiPick items={teacherItems} value={l.teacherIds} onChange={(v) => set(l.id, { teacherIds: v })} placeholder="教員を選ぶ" />
                </td>
                <td className="num">
                  <input
                    type="number"
                    className="tiny"
                    min={0}
                    max={slots}
                    value={l.perWeek}
                    onChange={(e) => {
                      const n = toCount(e.target.value, 0);
                      set(l.id, { perWeek: n, fixed: l.fixed.slice(0, n), doubles: Math.min(l.doubles ?? 0, Math.floor(n / 2)) || undefined });
                    }}
                  />
                </td>
                <td className="num">
                  <input
                    type="number"
                    className="tiny"
                    min={0}
                    max={Math.floor(l.perWeek / 2)}
                    value={l.doubles ?? 0}
                    disabled={l.perWeek < 2}
                    aria-label="2時間続きにする回数"
                    onChange={(e) => set(l.id, { doubles: toCount(e.target.value, 0, Math.floor(l.perWeek / 2)) || undefined })}
                  />
                </td>
                <td>
                  <select className="room-select" value={l.roomId ?? ''} onChange={(e) => set(l.id, { roomId: e.target.value || undefined })} aria-label="特別教室">
                    <option value="">なし</option>
                    {data.rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button type="button" className={`link ${openId === l.id ? 'active' : ''}`} onClick={() => setOpenId(openId === l.id ? null : l.id)}>
                    {[l.fixed.length ? slotsLabel(data.settings, l.fixed) : '自動', l.code, l.allowSameDay ? '同日可' : ''].filter(Boolean).join('、')}
                  </button>
                </td>
                <td>
                  <button type="button" className="del" onClick={() => update((d) => ({ ...d, lessons: d.lessons.filter((x) => x.id !== l.id) }))} aria-label="削除" title="削除">
                    ×
                  </button>
                </td>
              </tr>
              {openId === l.id && (
                <tr className="detail-row">
                  <td colSpan={8}>
                    <div className="lesson-extra">
                      <label className="inline">
                        記号
                        <input className="short" value={l.code ?? ''} onChange={(e) => set(l.id, { code: e.target.value || undefined })} />
                      </label>
                      <label className="inline">
                        <input type="checkbox" checked={!!l.allowSameDay} onChange={(e) => set(l.id, { allowSameDay: e.target.checked })} />
                        同じ日に2回以上入れてよい
                      </label>
                    </div>
                    <FixedEditor settings={data.settings} fixed={l.fixed} perWeek={l.perWeek} onChange={(f) => set(l.id, { fixed: f })} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      </TableScroll>
      {shown.length === 0 && <p className="empty">授業がありません。「＋授業を追加」で登録してください。</p>}
      </section>
    </div>
  );
}
