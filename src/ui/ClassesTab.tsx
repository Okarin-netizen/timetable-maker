import { useState } from 'react';
import type { ClassGroup, ClassKind } from '../model/types';
import { newId } from '../model/defaults';
import type { TabProps } from './common';
import { PastePanel } from './PastePanel';
import { classHours, totalSlots } from './common';
import { Help } from './Help';
import { TableScroll } from './TableScroll';

export function ClassesTab({ data, update }: TabProps) {
  const hours = classHours(data);
  const slots = totalSlots(data);
  const set = (id: string, patch: Partial<ClassGroup>) => update((d) => ({ ...d, classes: d.classes.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const remove = (c: ClassGroup) => {
    const used = data.lessons.filter((l) => l.classIds.includes(c.id)).length;
    if (used && !confirm(`${c.name}には${used}件の授業があります。削除すると授業から外れます。削除しますか。`)) return;
    update((d) => ({
      ...d,
      classes: d.classes.filter((x) => x.id !== c.id),
      lessons: d.lessons.map((l) => ({ ...l, classIds: l.classIds.filter((x) => x !== c.id) })),
    }));
  };
  const addGrade = (grade: number) => {
    const n = data.classes.filter((c) => c.grade === grade && c.kind === 'regular').length + 1;
    update((d) => ({ ...d, classes: [...d.classes, { id: newId('c'), grade, name: `${grade}-${n}`, kind: 'regular' }] }));
  };
  const [pasting, setPasting] = useState(false);
  const grades = [...new Set(data.classes.map((c) => c.grade))].sort();
  const maxGrade = data.settings.schoolType === 'elementary' ? 6 : 3;

  return (
    <div className="tab-body">
      <div className="toolbar">
        <p className="hint">特別支援学級は「種類」を特別支援学級にしてください。学年は表の並びに使います。</p>
        <div className="btn-row">
          {Array.from({ length: maxGrade }, (_, i) => (
            <button type="button" key={i} onClick={() => addGrade(i + 1)}>
              ＋{i + 1}年
            </button>
          ))}
          <button type="button" onClick={() => update((d) => ({ ...d, classes: [...d.classes, { id: newId('c'), grade: 1, name: '特支', kind: 'special' }] }))}>
            ＋特別支援学級
          </button>
          <button type="button" onClick={() => setPasting(!pasting)} aria-expanded={pasting}>
            Excelから貼り付け
          </button>
        </div>
      </div>
      {pasting && <PastePanel kind="classes" data={data} update={update} onClose={() => setPasting(false)} />}
      <TableScroll>
      <table className="grid-table">
        <thead>
          <tr>
            <th>学年</th>
            <th>クラス名</th>
            <th>
              種類<Help term="種類">通常学級か特別支援学級かを選びます。特別支援学級は全体表やクラス一覧で学年の後ろにまとまります。</Help>
            </th>
            <th>担任</th>
            <th className="num">
              週の授業<Help term="週の授業">授業の画面で入れた、そのクラスの週のコマ数です。週のコマ数（基本設定の合計）と同じになるようにします。</Help>
            </th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {[...data.classes]
            .sort((a, b) => a.grade - b.grade || (a.kind === b.kind ? 0 : a.kind === 'regular' ? -1 : 1))
            .map((c, i, arr) => {
              const h = hours.get(c.id) ?? 0;
              return (
                <tr key={c.id} className={i > 0 && arr[i - 1].grade !== c.grade ? 'group-start' : ''}>
                  <td>
                    <select value={c.grade} onChange={(e) => set(c.id, { grade: Number(e.target.value) })}>
                      {Array.from({ length: Math.max(maxGrade, ...grades) }, (_, g) => (
                        <option key={g} value={g + 1}>
                          {g + 1}年
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input className="short-wide" value={c.name} onChange={(e) => set(c.id, { name: e.target.value })} />
                  </td>
                  <td>
                    <select value={c.kind} onChange={(e) => set(c.id, { kind: e.target.value as ClassKind })}>
                      <option value="regular">通常学級</option>
                      <option value="special">特別支援学級</option>
                    </select>
                  </td>
                  <td>
                    <select value={c.homeroomTeacherId ?? ''} onChange={(e) => set(c.id, { homeroomTeacherId: e.target.value || undefined })}>
                      <option value="">（なし）</option>
                      {data.teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={`num ${h > slots ? 'bad' : h < slots ? 'warn' : 'ok'}`}>
                    {h}
                    <span className="sub">/{slots}</span>
                  </td>
                  <td>
                    <button type="button" className="del" onClick={() => remove(c)} aria-label="削除" title="削除">
                    ×
                  </button>
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>
      </TableScroll>
      {data.classes.length === 0 && <p className="empty">クラスがまだありません。上のボタンで学年ごとに追加してください。</p>}
    </div>
  );
}
