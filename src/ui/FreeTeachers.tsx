// 時間割の右の欄に出す「空いている先生」。曜日と時限を選ぶと、そのコマに授業・会議がない先生を並べる。
import { useMemo } from 'react';
import type { SchoolData, SlotPos } from '../model/types';
import { freeTeachersAt } from '../model/free';
import { slotLabel } from './labels';

export function FreeTeachers({ data, pos, onChange }: { data: SchoolData; pos: SlotPos; onChange: (p: SlotPos) => void }) {
  const s = data.settings;
  const day = Math.min(pos.day, s.days.length - 1);
  const period = Math.min(pos.period, (s.periodsPerDay[day] ?? 1) - 1);
  const at = { day, period };
  const { free, off } = useMemo(() => freeTeachersAt(data, data.timetable?.placements ?? {}, at), [data, day, period]); // eslint-disable-line react-hooks/exhaustive-deps
  // 学年団ごとにまとめる。学年団は全体表の並び、学年団の中はその日の授業が少ない順
  const groups: { group: string; list: typeof free }[] = [];
  for (const t of data.teachers) if (!groups.some((g) => g.group === t.group)) groups.push({ group: t.group, list: [] });
  for (const f of free) groups.find((g) => g.group === f.teacher.group)?.list.push(f);
  const shown = groups.filter((g) => g.list.length > 0);
  return (
    <section className="free-panel" aria-label="空いている先生">
      <h3>空いている先生</h3>
      <div className="free-pick">
        <select aria-label="曜日" value={day} onChange={(e) => onChange({ day: Number(e.target.value), period })}>
          {s.days.map((d, i) => (
            <option key={i} value={i}>
              {d}曜
            </option>
          ))}
        </select>
        <select aria-label="時限" value={period} onChange={(e) => onChange({ day, period: Number(e.target.value) })}>
          {Array.from({ length: s.periodsPerDay[day] ?? 0 }, (_, p) => (
            <option key={p} value={p}>
              {p + 1}時限
            </option>
          ))}
        </select>
        <span className="free-count">{free.length}人</span>
      </div>
      <p className="hint">
        {slotLabel(s.days, day, period)}に授業も会議もない先生です。その日の授業が少ない先生から並べています。表の上の時限の番号を押しても選べます。
      </p>
      {free.length === 0 ? (
        <p className="hint">このコマに空いている先生はいません。</p>
      ) : (
        <dl className="free-list">
          {shown.map((g) => (
            <div key={g.group || '-'}>
              <dt>{g.group || '（学年団なし）'}</dt>
              <dd>
                {g.list.map((f, i) => (
                  <span key={f.teacher.id}>
                    {f.teacher.name}
                    <small>（{s.days[day]}曜 {f.dayCount}コマ）</small>
                    {i < g.list.length - 1 && '、'}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {off.length > 0 && <p className="hint">勤務時間外：{off.map((t) => t.name).join('、')}</p>}
    </section>
  );
}
