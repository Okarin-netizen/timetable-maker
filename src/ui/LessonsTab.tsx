import { Fragment, useMemo, useState } from 'react';
import type { Lesson } from '../model/types';
import { newId } from '../model/defaults';
import { MultiPick } from './MultiPick';
import { FixedEditor, fixedSummary } from './FixedEditor';
import type { TabProps } from './common';
import { classHours, totalSlots } from './common';
import { classesLabel } from './labels';
import { chipStyle, subjectHue } from './colors';

export function LessonsTab({ data, update }: TabProps) {
  const [filter, setFilter] = useState<string>(''); // '' | 'c:<id>' | 't:<id>' | 'g:<grade>'
  const [openId, setOpenId] = useState<string | null>(null);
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
    if (k === 'g') return l.classIds.some((c) => data.classes.find((x) => x.id === c)?.grade === Number(v));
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

  return (
    <div className="tab-body">
      <div className="toolbar">
        <label className="inline">
          表示：
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">すべての授業（{data.lessons.length}件）</option>
            <optgroup label="学年">
              {[...new Set(data.classes.map((c) => c.grade))].sort().map((g) => (
                <option key={g} value={`g:${g}`}>
                  {g}年
                </option>
              ))}
            </optgroup>
            <optgroup label="クラス">
              {classItems.map((c) => (
                <option key={c.id} value={`c:${c.id}`}>
                  {c.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="教員">
              {data.teachers.map((t) => (
                <option key={t.id} value={`t:${t.id}`}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {filteredClass && (
          <span className={`pill ${(hours.get(filteredClass.id) ?? 0) === slots ? 'ok' : 'warn'}`}>
            {filteredClass.name}：週{hours.get(filteredClass.id) ?? 0}／{slots}コマ
          </span>
        )}
        <span className="spacer" />
        <button type="button" className="primary" onClick={add}>
          ＋授業を追加
        </button>
      </div>
      <p className="hint">
        合同体育や技術・家庭のように、1つの授業に複数のクラスと教員を入れられます。学年一斉の総合や学活は、学年のクラスと担任全員を選んでください。「記号」を入れると、全体表にクラス名の代わりに表示します（例：C001）。
      </p>
      <table className="grid-table">
        <thead>
          <tr>
            <th>教科</th>
            <th>クラス</th>
            <th>担当教員</th>
            <th className="num">週</th>
            <th>記号</th>
            <th title="同じ日に2回以上入れてよい">同日可</th>
            <th>固定</th>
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
                      const n = Math.max(0, Number(e.target.value));
                      set(l.id, { perWeek: n, fixed: l.fixed.slice(0, n) });
                    }}
                  />
                </td>
                <td>
                  <input className="short" value={l.code ?? ''} onChange={(e) => set(l.id, { code: e.target.value || undefined })} />
                </td>
                <td className="center">
                  <input type="checkbox" checked={!!l.allowSameDay} onChange={(e) => set(l.id, { allowSameDay: e.target.checked })} />
                </td>
                <td>
                  <button type="button" className={`link ${openId === l.id ? 'active' : ''}`} onClick={() => setOpenId(openId === l.id ? null : l.id)}>
                    {l.fixed.length ? fixedSummary(data.settings, l.fixed) : '自動'}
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
                    <FixedEditor settings={data.settings} fixed={l.fixed} perWeek={l.perWeek} onChange={(f) => set(l.id, { fixed: f })} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p className="empty">授業がありません。「＋授業を追加」で登録してください。</p>}
    </div>
  );
}
