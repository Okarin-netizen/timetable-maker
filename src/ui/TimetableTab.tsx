import { useMemo, useState } from 'react';
import type { SchoolData } from '../model/types';
import { findConflicts } from '../solver/solver';
import { SoftReport, describeConflict } from './GenerateTab';
import { findSoftViolations } from '../solver/soft';
import { classesLabel } from './labels';
import { chipStyle, subjectHue } from './colors';

interface Entry {
  top: string;
  bottom: string;
  subjectId?: string;
  meeting?: boolean;
}

type View = 'overview' | 'classes' | 'teacher' | 'class';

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
    const placements = data.timetable?.placements ?? {};
    const sub = new Map(data.subjects.map((s) => [s.id, s]));
    const tName = new Map(data.teachers.map((t) => [t.id, t.name]));
    for (const l of data.lessons) {
      const short = sub.get(l.subjectId)?.short ?? '?';
      const cls = l.code || classesLabel(l.classIds, data);
      for (const p of placements[l.id] ?? []) {
        const k = `${p.day}-${p.period}`;
        for (const t of l.teacherIds) push(byTeacher, `${t}|${k}`, { top: cls, bottom: short, subjectId: l.subjectId });
        for (const c of l.classIds) push(byClass, `${c}|${k}`, { top: short, bottom: l.teacherIds.length > 3 ? `教員${l.teacherIds.length}名` : l.teacherIds.map((t) => tName.get(t) ?? '').join('・'), subjectId: l.subjectId });
      }
    }
    for (const m of data.meetings) {
      for (const p of placements[m.id] ?? []) {
        for (const t of m.teacherIds) push(byTeacher, `${t}|${p.day}-${p.period}`, { top: '', bottom: m.short || m.name, meeting: true });
      }
    }
    return { byTeacher, byClass };
  }, [data]);
}

function Cell({ entries, data, off, dayStart }: { entries?: Entry[]; data: SchoolData; off?: boolean; dayStart?: boolean }) {
  const ds = dayStart ? 'day-start' : '';
  if (!entries || entries.length === 0) return <td className={`tt-cell ${off ? 'off' : ''} ${ds}`} />;
  const clash = entries.length > 1;
  const e = entries[0];
  return (
    <td className={`tt-cell filled ${clash ? 'clash' : ''} ${e.meeting ? 'meeting' : ''} ${e.subjectId && !clash ? 'chipcell' : ''} ${ds}`} style={clash || e.meeting ? undefined : chipStyle(subjectHue(data, e.subjectId))} title={entries.map((x) => `${x.top} ${x.bottom}`).join(' / ')}>
      <div className="tt-top">{clash ? entries.map((x) => x.top).join('/') : e.top}</div>
      <div className="tt-bottom">{clash ? entries.map((x) => x.bottom).join('/') : e.bottom}</div>
    </td>
  );
}

export function TimetableTab({ data }: { data: SchoolData }) {
  const [view, setView] = useState<View>('overview');
  const [dense, setDense] = useState(false);
  const [teacherId, setTeacherId] = useState(data.teachers[0]?.id ?? '');
  const [classId, setClassId] = useState(data.classes[0]?.id ?? '');
  const idx = useIndex(data);
  const s = data.settings;
  const conflicts = useMemo(() => (data.timetable ? findConflicts(data, data.timetable.placements) : []), [data]);
  const softList = useMemo(() => (data.timetable ? findSoftViolations(data, data.timetable.placements).list : []), [data]);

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
        <span className="spacer" />
        {(view === 'overview' || view === 'classes') && (
          <label className="inline">
            <input type="checkbox" checked={dense} onChange={(e) => setDense(e.target.checked)} />
            行を詰めて表示
          </label>
        )}
        <button type="button" onClick={() => window.print()}>
          印刷
        </button>
      </div>

      {conflicts.length === 0 && (
        <div className="no-print soft-wrap">
          <SoftReport data={data} list={softList} />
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
        <div className={`tt-scroll ${dense ? 'dense' : ''}`}>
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
                    {slotKeys.map(({ p, k }) => (
                      <Cell key={k} dayStart={p === 0} entries={idx.byTeacher.get(`${t.id}|${k}`)} data={data} off={offSet.get(t.id)?.has(k)} />
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === 'classes' && (
        <div className={`tt-scroll ${dense ? 'dense' : ''}`}>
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
                  {slotKeys.map(({ p, k }) => (
                    <Cell key={k} dayStart={p === 0} entries={idx.byClass.get(`${c.id}|${k}`)} data={data} />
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
                    <Cell key={d} entries={idx.byTeacher.get(`${teacherId}|${k}`)} data={data} off={offSet.get(teacherId)?.has(k)} />
                  ) : (
                    <Cell key={d} entries={idx.byClass.get(`${classId}|${k}`)} data={data} />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint no-print">斜線のコマは勤務時間外です。赤い太枠のコマは、同じ時限に2つ以上入っているところです。</p>
    </div>
  );
}

