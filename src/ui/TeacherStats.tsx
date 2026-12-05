// 先生ごとのようす（時間割の画面の「教員別」で「全員の一覧」を選んだとき）。
import { useMemo, useState } from 'react';
import type { SchoolData } from '../model/types';
import type { TeacherStat } from '../model/teacherStats';
import { teacherStats } from '../model/teacherStats';

type Key = 'lessons' | 'maxDay' | 'maxRun' | 'gaps' | 'lastPeriod' | 'singleDays';

const COLS: { key: Key; label: string; title: string }[] = [
  { key: 'lessons', label: '時数', title: '1週間の授業のコマ数' },
  { key: 'maxDay', label: '1日の最大', title: '授業がいちばん多い日のコマ数' },
  { key: 'maxRun', label: '連続の最大', title: '空きなしで続けて授業をするコマ数の最大' },
  { key: 'gaps', label: '空きコマ', title: 'その日の最初から最後の授業・会議までの間で、何も入っていないコマの数（週の合計）' },
  { key: 'lastPeriod', label: '最後の時限', title: 'その日の最後の時限（月曜は5時限目、ほかは6時限目など）に入っている授業の数' },
  { key: 'singleDays', label: '1コマの日', title: '授業が1コマだけの日の数' },
];

export function TeacherStats({ data, onOpen }: { data: SchoolData; onOpen: (teacherId: string) => void }) {
  const stats = useMemo(() => teacherStats(data, data.timetable?.placements ?? {}), [data]);
  const [sortKey, setSortKey] = useState<Key | 'order'>('order');
  const s = data.settings;
  const soft = data.soft;
  const order = new Map(data.teachers.map((t, i) => [t.id, i]));
  const sorted = sortKey === 'order' ? stats : [...stats].sort((a, b) => b[sortKey] - a[sortKey] || order.get(a.teacher.id)! - order.get(b.teacher.id)!);
  // 授業のある先生の中で多い方から4分の1に入る値は、目立つように印を付ける
  const high = (k: Key) => {
    const vals = stats.filter((x) => x.lessons > 0).map((x) => x[k]).sort((a, b) => b - a);
    const v = vals[Math.floor(vals.length / 4)] ?? Infinity;
    return Math.max(1, v);
  };
  const highOf = Object.fromEntries(COLS.map((c) => [c.key, high(c.key)])) as Record<Key, number>;
  const over = (st: TeacherStat, k: Key) =>
    (k === 'maxDay' && soft.maxPerDay.on && st.maxDay > soft.maxPerDay.limit) || (k === 'maxRun' && soft.maxConsecutive.on && st.maxRun > soft.maxConsecutive.limit);
  const mark = (st: TeacherStat, k: Key) => (over(st, k) ? 'over' : k !== 'lessons' && st.lessons > 0 && st[k] >= highOf[k] && st[k] > 0 ? 'high' : '');
  const avg = (k: Key) => {
    const xs = stats.filter((x) => x.lessons > 0);
    return xs.length ? (xs.reduce((a, x) => a + (x[k]), 0) / xs.length).toFixed(1) : '-';
  };

  return (
    <div className="tstats">
      <style>{'@page { size: A4 portrait; margin: 12mm; }'}</style>
      <p className="hint no-print">
        先生の間で偏りがないかを確かめる表です。見出しを押すと、多い順に並べ替えます（「氏名」で元の並び）。赤は条件の画面の上限を超えたところ、黄色は多い方から4分の1に入るところです。氏名を押すと、その先生の時間割を開きます。
      </p>
      <table className="tstats-table">
        <thead>
          <tr>
            <th>
              <button type="button" className={`sort-btn ${sortKey === 'order' ? 'on' : ''}`} onClick={() => setSortKey('order')}>
                氏名
              </button>
            </th>
            <th>学年団</th>
            {COLS.map((c) => (
              <th key={c.key} className="num" title={c.title}>
                <button type="button" className={`sort-btn ${sortKey === c.key ? 'on' : ''}`} onClick={() => setSortKey(c.key)}>
                  {c.label}
                </button>
              </th>
            ))}
            <th className="days-col" title={`曜日ごとの授業のコマ数（${s.days.join('・')}）`}>
              曜日ごと
              <br />
              <span className="days-head">{s.days.map((d) => <span key={d} className="dcount">{d}</span>)}</span>
            </th>
            <th className="num" title="会議のコマ数">
              会議
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((st) => (
            <tr key={st.teacher.id} className={st.lessons === 0 && st.meetings === 0 ? 'muted' : ''}>
              <th>
                <button type="button" className="link-btn" onClick={() => onOpen(st.teacher.id)}>
                  {st.teacher.name}
                </button>
                {st.teacher.pack && <span className="tstats-tag">詰める</span>}
              </th>
              <td className="group">{st.teacher.group}</td>
              {COLS.map((c) => (
                <td key={c.key} className={`num ${mark(st, c.key)}`}>
                  {st[c.key]}
                </td>
              ))}
              <td className="days-col">
                {st.perDay.map((n, d) => (
                  <span key={d} className={`dcount ${n === 0 ? 'zero' : ''} ${soft.maxPerDay.on && n > soft.maxPerDay.limit ? 'over' : ''}`} title={`${s.days[d]}曜 ${n}コマ`}>
                    {n}
                  </span>
                ))}
              </td>
              <td className="num">{st.meetings}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2}>平均（授業のある先生）</th>
            {COLS.map((c) => (
              <td key={c.key} className="num">
                {avg(c.key)}
              </td>
            ))}
            <td></td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
