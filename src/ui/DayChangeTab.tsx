// 日々の授業変更。出張・年休などでいない先生を入れると、その日の授業を交換・補欠にする案を出し、連絡用の表を作る。
// 時間割そのものは変えない。入れた内容はこのパソコンに覚えておく（データのファイルには入らない）。
import { useEffect, useMemo, useState } from 'react';
import type { SchoolData } from '../model/types';
import type { Absence, AffectedLesson, Choice } from '../model/dayChange';
import { encodeChoice, planDay, proposeDayChanges, rowKey } from '../model/dayChange';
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

/** 日付の曜日に当たる、基本設定の曜日の番号（「月」「月曜」どちらの書き方でも合う。なければ -1）。 */
function dayIndexOf(date: string, days: string[]): number {
  const w = '日月火水木金土'[new Date(`${date}T00:00:00`).getDay()];
  return w ? days.findIndex((d) => d.startsWith(w)) : -1;
}

export function DayChangeTab({ data, onGoGenerate }: { data: SchoolData; onGoGenerate?: () => void }) {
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
  const teacherIds = new Set(data.teachers.map((t) => t.id));
  // 先生を消したり別のファイルを開いたりした後に残った、今のデータにいない先生・時限は使わない
  const absences = useMemo(
    () => st.absences.filter((a) => teacherIds.has(a.teacherId)).map((a) => ({ ...a, periods: a.periods.filter((p) => p < periods) })),
    [st.absences, data.teachers, periods], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const teacherName = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? '?';
  const lessonText = (id: string) => {
    const l = data.lessons.find((x) => x.id === id);
    return l ? `${activityLabel(data, id)}・${l.teacherIds.map(teacherName).join('・')}` : activityLabel(data, id);
  };
  const result = useMemo(() => (tt ? proposeDayChanges(data, tt.placements, day, absences) : { lessons: [], meetings: [] }), [data, tt, day, absences]);
  // 選んだ案を、今の案の一覧・ほかの行の選択と突き合わせたもの
  const plan = useMemo(() => planDay(data, result.lessons, st.choices), [data, result, st.choices]);

  // 日付を入れたら、その曜日にそろえる
  const dateDay = st.date ? dayIndexOf(st.date, s.days) : day;
  const setDate = (date: string) => {
    const i = date ? dayIndexOf(date, s.days) : -1;
    setSt({ ...st, date, day: i >= 0 ? i : day, choices: {} });
  };
  const setAbs = (i: number, a: Partial<Absence>) => setSt({ ...st, absences: st.absences.map((x, j) => (j === i ? { ...x, ...a } : x)), choices: {} });
  const allPeriods = Array.from({ length: periods }, (_, p) => p);

  /** お知らせの「変更後」の欄に書く文（交換は別に2行にする）。 */
  const choiceText = (a: AffectedLesson, c: Choice | undefined) => {
    const l = data.lessons.find((x) => x.id === a.lessonId);
    const subj = data.subjects.find((x) => x.id === l?.subjectId)?.name ?? '';
    if (!c) return '未定';
    switch (c.kind) {
      case 'self':
        return '自習';
      case 'rest':
        return `${subj}（${l?.teacherIds.filter((t) => !a.absentTeacherIds.includes(t)).map(teacherName).join('・')} 先生）`;
      case 'sub':
        return a.subs.find((x) => x.teacherId === c.teacherId)?.sameSubject ? `${subj}（${teacherName(c.teacherId)} 先生）` : `自習（監督 ${teacherName(c.teacherId)} 先生）`;
      case 'swap':
        return `${activityLabel(data, c.lessonId)}（${c.period + 1}時限と入れ替え）`;
    }
  };

  // 連絡用の表の行（時限の順）。ほかの行の交換で片付いた行は、その交換の2行に含まれるので出さない
  const notice = useMemo(() => {
    const rows: { period: number; cls: string; before: string; after: string }[] = [];
    for (const a of result.lessons) {
      const k = rowKey(a);
      if (plan.coveredBy.has(k)) continue;
      const c = plan.chosen.get(k);
      const l = data.lessons.find((x) => x.id === a.lessonId);
      const cls = l ? classesLabel(l.classIds, data) : '';
      if (c?.kind === 'swap') {
        rows.push({ period: a.period, cls, before: lessonText(a.lessonId), after: lessonText(c.lessonId) });
        rows.push({ period: c.period, cls, before: lessonText(c.lessonId), after: lessonText(a.lessonId) });
      } else rows.push({ period: a.period, cls, before: lessonText(a.lessonId), after: choiceText(a, c) });
    }
    return rows.sort((x, y) => x.period - y.period || x.cls.localeCompare(y.cls, 'ja'));
  }, [result, plan, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tt)
    return (
      <div className="empty">
        <p>まだ時間割がありません。「七 自動作成」で作ってから使います。</p>
        {onGoGenerate && (
          <button type="button" className="primary" onClick={onGoGenerate}>
            七 自動作成へ →
          </button>
        )}
      </div>
    );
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
        {st.date && dateDay < 0 && <p className="hint dc-warn">この日付の曜日は、基本設定の曜日にありません。曜日を選び直してください。</p>}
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
                  <select value={teacherIds.has(a.teacherId) ? a.teacherId : ''} onChange={(e) => setAbs(i, { teacherId: e.target.value })} aria-label="いない先生">
                    {!teacherIds.has(a.teacherId) && (
                      <option value="" disabled>
                        （先生を選んでください）
                      </option>
                    )}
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
                        <input type="checkbox" checked={a.periods.includes(p)} onChange={(e) => setAbs(i, { periods: e.target.checked ? [...a.periods, p].sort((x, y) => x - y) : a.periods.filter((x) => x !== p) })} />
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
          {result.lessons.length === 0 && absences.length > 0 && <p className="hint">いない時限に、その先生の授業はありません。</p>}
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
                    const k = rowKey(a);
                    const by = plan.coveredBy.get(k);
                    const c = plan.chosen.get(k);
                    const v = c ? encodeChoice(c) : '';
                    /** ほかの行で選んだ内容とぶつかる案は選べない（今選んでいる案はそのまま出す）。 */
                    const blocked = (o: Choice) => encodeChoice(o) !== v && plan.conflicts(k, o);
                    return (
                      <tr key={k} className={v || by ? '' : 'undecided'}>
                        <td className="num">{a.period + 1}</td>
                        <td>{lessonText(a.lessonId)}</td>
                        <td>{a.absentTeacherIds.map(teacherName).join('・')}</td>
                        <td>
                          {by ? (
                            <span className="dc-covered">{Number(by.split('|').pop()) + 1}時限の授業と入れ替え（その行で選んだ交換）</span>
                          ) : (
                            <>
                              <select value={v} onChange={(e) => setSt({ ...st, choices: { ...st.choices, [k]: e.target.value } })} aria-label="どうするか">
                                <option value="">未定</option>
                                {a.canRest && <option value="rest">ほかの担当の先生だけで行う</option>}
                                {a.swaps.length > 0 && (
                                  <optgroup label="交換（同じ日のほかの授業と入れ替え）">
                                    {a.swaps.map((o) => {
                                      const choice: Choice = { kind: 'swap', ...o };
                                      return (
                                        <option key={encodeChoice(choice)} value={encodeChoice(choice)} disabled={blocked(choice)}>
                                          {o.period + 1}時限の {lessonText(o.lessonId)} と入れ替え
                                        </option>
                                      );
                                    })}
                                  </optgroup>
                                )}
                                {a.subs.length > 0 && (
                                  <optgroup label="補欠（空いている先生）">
                                    {a.subs.slice(0, 15).map((o) => (
                                      <option key={o.teacherId} value={`sub:${o.teacherId}`} disabled={blocked({ kind: 'sub', teacherId: o.teacherId })}>
                                        {teacherName(o.teacherId)}
                                        {o.sameSubject ? '（専科が同じ）' : ''}・その日{o.dayCount}コマ
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <option value="self">自習（監督なし）</option>
                              </select>
                              {a.swaps.length === 0 && <small className="dc-note">交換できる授業はありません</small>}
                            </>
                          )}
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
            {absences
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
