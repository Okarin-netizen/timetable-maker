// 日々の授業変更。出張・年休などでいない先生を入れると、その日の授業を交換・補欠にする案を出し、連絡用の表を作る。
// 時間割そのものは変えない。入れた内容はこのパソコンに覚えておく（データのファイルには入らない）。
import { useEffect, useMemo, useState } from 'react';
import type { SchoolData } from '../model/types';
import type { Absence, AffectedLesson } from '../model/dayChange';
import { proposeDayChanges } from '../model/dayChange';
import { activityLabel, classesLabel } from './labels';

const STORE_KEY = 'timetable-maker:day-change';

interface Saved {
  date: string;
  day: number;
  absences: Absence[];
  /** 授業（lessonId|時限）ごとに選んだ案。'swap:相手の id:時限'、'sub:教員の id'、'self'（自習）。 */
  choices: Record<string, string>;
}

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? '');
    if (v && Array.isArray(v.absences)) return { date: v.date ?? '', day: v.day ?? 0, absences: v.absences, choices: v.choices ?? {} };
  } catch {
    /* 覚えていなければ空から */
  }
  return { date: '', day: 0, absences: [], choices: {} };
}

const keyOf = (a: { lessonId: string; period: number }) => `${a.lessonId}|${a.period}`;

export function DayChangeTab({ data }: { data: SchoolData }) {
  const [st, setSt] = useState<Saved>(load);
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(st));
    } catch {
      /* 覚えておけなくても使える */
    }
  }, [st]);
  const s = data.settings;
  const day = Math.min(st.day, s.days.length - 1);
  const periods = s.periodsPerDay[day] ?? 0;
  const tt = data.timetable;
  const teacherName = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? '?';
  const lessonText = (id: string) => {
    const l = data.lessons.find((x) => x.id === id);
    return l ? `${activityLabel(data, id)}・${l.teacherIds.map(teacherName).join('・')}` : activityLabel(data, id);
  };
  const result = useMemo(() => (tt ? proposeDayChanges(data, tt.placements, day, st.absences) : { lessons: [], meetings: [] }), [data, tt, day, st.absences]);

  // 日付を入れたら、その曜日にそろえる
  const setDate = (date: string) => {
    let d = day;
    if (date) {
      const w = '日月火水木金土'[new Date(`${date}T00:00:00`).getDay()];
      const i = s.days.indexOf(w);
      if (i >= 0) d = i;
    }
    setSt({ ...st, date, day: d, choices: {} });
  };
  const setAbs = (i: number, a: Partial<Absence>) => setSt({ ...st, absences: st.absences.map((x, j) => (j === i ? { ...x, ...a } : x)), choices: {} });
  const allPeriods = Array.from({ length: periods }, (_, p) => p);

  // 交換は、ほかの行で使った授業・時限とぶつからないものだけ選べる
  const usedBySwap = (except: string) => {
    const used = new Set<string>();
    for (const [k, v] of Object.entries(st.choices)) {
      if (k === except || !v.startsWith('swap:')) continue;
      const [, id, p] = v.split(':');
      used.add(`${id}|${p}`);
      used.add(k);
    }
    return used;
  };
  const choiceText = (a: AffectedLesson, v: string | undefined) => {
    const l = data.lessons.find((x) => x.id === a.lessonId);
    const subj = data.subjects.find((x) => x.id === l?.subjectId)?.name ?? '';
    if (!v) return '未定';
    if (v === 'self') return '自習';
    if (v === 'rest') return `${subj}（${l?.teacherIds.filter((t) => !a.absentTeacherIds.includes(t)).map(teacherName).join('・')} 先生）`;
    if (v.startsWith('sub:')) {
      const o = a.subs.find((x) => `sub:${x.teacherId}` === v);
      return o?.sameSubject ? `${subj}（${teacherName(o.teacherId)} 先生）` : `自習（監督 ${teacherName(v.slice(4))} 先生）`;
    }
    const [, id, p] = v.split(':');
    return `${activityLabel(data, id)}（${Number(p) + 1}時限と入れ替え）`;
  };

  // 連絡用の表の行（時限の順）
  const notice = useMemo(() => {
    const rows: { period: number; cls: string; before: string; after: string }[] = [];
    for (const a of result.lessons) {
      const v = st.choices[keyOf(a)];
      const l = data.lessons.find((x) => x.id === a.lessonId);
      const cls = l ? classesLabel(l.classIds, data) : '';
      if (v?.startsWith('swap:')) {
        const [, id, p] = v.split(':');
        rows.push({ period: a.period, cls, before: lessonText(a.lessonId), after: lessonText(id) });
        rows.push({ period: Number(p), cls, before: lessonText(id), after: lessonText(a.lessonId) });
      } else rows.push({ period: a.period, cls, before: lessonText(a.lessonId), after: choiceText(a, v) });
    }
    return rows.sort((x, y) => x.period - y.period || x.cls.localeCompare(y.cls, 'ja'));
  }, [result, st.choices, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tt) return <p className="empty">まだ時間割がありません。「七 自動作成」で作ってから使います。</p>;
  const dateText = st.date ? `${Number(st.date.slice(5, 7))}月${Number(st.date.slice(8, 10))}日（${s.days[day]}）` : `${s.days[day]}曜日`;

  return (
    <div className="tab-body day-change">
      <section className="card no-print">
        <h2>いない先生</h2>
        <p className="hint">出張・年休などで授業ができない先生と時限を入れると、その日の授業を交換するか、補欠を入れるかの案を出します。時間割そのものは変わりません。</p>
        <div className="dc-when">
          <label className="field">
            <span>日付</span>
            <input type="date" value={st.date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>曜日</span>
            <select value={day} onChange={(e) => setSt({ ...st, day: Number(e.target.value), choices: {} })}>
              {s.days.map((d, i) => (
                <option key={i} value={i}>
                  {d}曜
                </option>
              ))}
            </select>
          </label>
        </div>
        <table className="grid-table dc-abs">
          <thead>
            <tr>
              <th>先生</th>
              <th>いない時限</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {st.absences.map((a, i) => (
              <tr key={i}>
                <td>
                  <select value={a.teacherId} onChange={(e) => setAbs(i, { teacherId: e.target.value })} aria-label="いない先生">
                    {data.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <div className="dc-periods">
                    <button type="button" onClick={() => setAbs(i, { periods: allPeriods })}>
                      終日
                    </button>
                    {allPeriods.map((p) => (
                      <label key={p} className="inline">
                        <input type="checkbox" checked={a.periods.includes(p)} onChange={(e) => setAbs(i, { periods: e.target.checked ? [...a.periods, p].sort() : a.periods.filter((x) => x !== p) })} />
                        {p + 1}
                      </label>
                    ))}
                  </div>
                </td>
                <td>
                  <button type="button" className="del" onClick={() => setSt({ ...st, absences: st.absences.filter((_, j) => j !== i), choices: {} })} aria-label="消す" title="消す">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="btn-row">
          <button type="button" className="primary" disabled={data.teachers.length === 0} onClick={() => setSt({ ...st, absences: [...st.absences, { teacherId: data.teachers[0].id, periods: allPeriods }], choices: {} })}>
            ＋いない先生を加える
          </button>
          {st.absences.length > 0 && (
            <button type="button" onClick={() => setSt({ date: st.date, day, absences: [], choices: {} })}>
              すべて消す
            </button>
          )}
        </div>
      </section>

      {st.absences.length > 0 && (
        <section className="card no-print">
          <h2>{dateText}の授業をどうするか</h2>
          {result.lessons.length === 0 && <p className="hint">いない時限に、その先生の授業はありません。</p>}
          {result.lessons.length > 0 && (
            <>
              <p className="hint">授業ごとに選んでください。「交換」は同じクラスのその日のほかの授業と時限を入れ替えます（いない先生が戻っている時限に移ります）。「補欠」はその時限に空いている先生で、専科が同じ先生、その日の授業が少ない先生から並べています。</p>
              <table className="grid-table dc-list">
                <thead>
                  <tr>
                    <th>時限</th>
                    <th>授業</th>
                    <th>いない先生</th>
                    <th>どうするか</th>
                  </tr>
                </thead>
                <tbody>
                  {result.lessons.map((a) => {
                    const k = keyOf(a);
                    const used = usedBySwap(k);
                    const v = st.choices[k] ?? '';
                    return (
                      <tr key={k} className={v ? '' : 'undecided'}>
                        <td className="num">{a.period + 1}</td>
                        <td>{lessonText(a.lessonId)}</td>
                        <td>{a.absentTeacherIds.map(teacherName).join('・')}</td>
                        <td>
                          <select value={v} onChange={(e) => setSt({ ...st, choices: { ...st.choices, [k]: e.target.value } })} aria-label="どうするか">
                            <option value="">未定</option>
                            {(data.lessons.find((x) => x.id === a.lessonId)?.teacherIds.length ?? 0) > a.absentTeacherIds.length && <option value="rest">ほかの担当の先生だけで行う</option>}
                            {a.swaps.length > 0 && (
                              <optgroup label="交換（同じ日のほかの授業と入れ替え）">
                                {a.swaps.map((o) => {
                                  const ov = `swap:${o.lessonId}:${o.period}`;
                                  return (
                                    <option key={ov} value={ov} disabled={used.has(`${o.lessonId}|${o.period}`) || used.has(k)}>
                                      {o.period + 1}時限の {lessonText(o.lessonId)} と入れ替え
                                    </option>
                                  );
                                })}
                              </optgroup>
                            )}
                            {a.subs.length > 0 && (
                              <optgroup label="補欠（空いている先生）">
                                {a.subs.slice(0, 15).map((o) => (
                                  <option key={o.teacherId} value={`sub:${o.teacherId}`}>
                                    {teacherName(o.teacherId)}
                                    {o.sameSubject ? '（専科が同じ）' : ''}・その日{o.dayCount}コマ
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <option value="self">自習（監督なし）</option>
                          </select>
                          {a.swaps.length === 0 && <small className="dc-note">交換できる授業はありません</small>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
          {result.meetings.length > 0 && (
            <p className="hint">
              会議：{result.meetings.map((m) => `${m.period + 1}時限の${activityLabel(data, m.meetingId)}に ${m.absentTeacherIds.map(teacherName).join('・')} 先生は出られません`).join('。')}。
            </p>
          )}
          <div className="btn-row">
            <button type="button" className="primary" onClick={() => window.print()} disabled={notice.length === 0}>
              授業変更のお知らせを印刷
            </button>
            {notice.some((r) => r.after === '未定') && <span className="hint">「未定」の授業が残っています。</span>}
          </div>
        </section>
      )}

      {notice.length > 0 && (
        <section className="dc-notice">
          <style>{'@page { size: A4 portrait; margin: 15mm; }'}</style>
          <h2>
            授業変更のお知らせ{' '}<span>{dateText}</span>
          </h2>
          <p className="dc-absent">
            {st.absences
              .filter((a) => a.periods.length)
              .map((a) => `${teacherName(a.teacherId)} 先生（${a.periods.length === periods ? '終日' : `${a.periods.map((p) => p + 1).join('・')}時限`}）`)
              .join('、')}
          </p>
          <table className="dc-table">
            <thead>
              <tr>
                <th>時限</th>
                <th>クラス</th>
                <th>変更前</th>
                <th>変更後</th>
              </tr>
            </thead>
            <tbody>
              {notice.map((r, i) => (
                <tr key={i}>
                  <td className="num">{r.period + 1}</td>
                  <td>{r.cls}</td>
                  <td>{r.before}</td>
                  <td className={r.after === '未定' ? 'undecided' : ''}>{r.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="dc-foot">{s.schoolName}</p>
        </section>
      )}
    </div>
  );
}
