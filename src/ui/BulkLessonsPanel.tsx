// 授業を学年ごとにまとめて作る小窓。標準時数のひな形から全クラス分を作り、担当の先生だけ選ぶ。
import { useMemo, useState } from 'react';
import type { LessonPart } from '../model/types';
import type { BulkRow } from '../model/bulkLessons';
import { buildLessons, guessTeachers, lessonDefaults, lessonsOnlyIn, regularClassesOf, templateRows } from '../model/bulkLessons';
import { PART_LABEL, slotLoad } from '../model/rules';
import type { TabProps } from './common';
import { toCount, totalSlots } from './common';
import { chipStyle, subjectHue } from './colors';
import { TableScroll } from './TableScroll';
import { activityLabel } from './labels';

export function BulkLessonsPanel({ data, update, onClose, onDone }: TabProps & { onClose: () => void; onDone: (text: string, classId?: string) => void }) {
  const grades = useMemo(() => [...new Set(data.classes.filter((c) => c.kind === 'regular').map((c) => c.grade))].sort((a, b) => a - b), [data.classes]);
  const [grade, setGrade] = useState(grades[0] ?? 1);
  const [classIds, setClassIds] = useState(() => regularClassesOf(data, grades[0] ?? 1).map((c) => c.id));
  const classes = data.classes.filter((c) => classIds.includes(c.id));
  const [rows, setRows] = useState<BulkRow[]>(() => templateRows(data, grades[0] ?? 1, regularClassesOf(data, grades[0] ?? 1)));
  const [replace, setReplace] = useState(false);
  const slots = totalSlots(data);
  const existing = lessonsOnlyIn(data, classIds);
  // クラスごとの週のコマ数：作る授業に、残る授業（ほかの学年・学級との合同など）を足す
  const removed = new Set(replace ? existing.map((l) => l.id) : []);
  const perClass = classes.map((c) => ({
    c,
    n: slotLoad([...rows.filter((r) => r.perWeek > 0), ...data.lessons.filter((l) => l.classIds.includes(c.id) && !removed.has(l.id))]),
    kept: data.lessons.filter((l) => l.classIds.includes(c.id) && !removed.has(l.id)),
  }));
  const total = perClass.length ? Math.max(...perClass.map((x) => x.n)) : slotLoad(rows.filter((r) => r.perWeek > 0));
  const keptJoint = perClass.flatMap((x) => x.kept).filter((l, i, a) => a.indexOf(l) === i);
  const nNew = rows.filter((r) => r.perWeek > 0).reduce((a, r) => a + (r.together ? 1 : classes.length), 0);

  const changeGrade = (g: number) => {
    const cs = regularClassesOf(data, g);
    setGrade(g);
    setClassIds(cs.map((c) => c.id));
    setRows(templateRows(data, g, cs));
  };
  const toggleClass = (id: string) => {
    const next = classIds.includes(id) ? classIds.filter((x) => x !== id) : [...classIds, id];
    setClassIds(next);
    const cs = data.classes.filter((c) => next.includes(c.id));
    setRows((rs) => rs.map((r) => guessTeachers(data, grade, cs, { ...r, teachers: { ...r.teachers } })));
  };
  const setRow = (key: string, patch: Partial<BulkRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setTeacher = (key: string, classId: string, teacherId: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, teachers: { ...r.teachers, [classId]: teacherId } } : r)));
  const addRow = () => setRows((rs) => [...rs, guessTeachers(data, grade, classes, { key: `n${Date.now()}`, subjectId: data.subjects[0]?.id ?? '', perWeek: 1, together: false, teachers: {} })]);

  const create = () => {
    const made = buildLessons(rows, classes);
    const removeIds = new Set(replace ? existing.map((l) => l.id) : []);
    update((d) => ({ ...d, lessons: [...d.lessons.filter((l) => !removeIds.has(l.id)), ...made] }));
    const missing = made.filter((l) => l.teacherIds.length === 0).length;
    onDone(
      `${classes.map((c) => c.name).join('・')}の授業を${made.length}件作りました${removeIds.size ? `（前の${removeIds.size}件は消しました）` : ''}。${missing ? `担当の先生が決まっていない授業が${missing}件あります。` : ''}`,
      classes[0]?.id,
    );
  };

  const teacherOptions = (subjectId: string) => {
    const fit = data.teachers.filter((t) => t.subjectIds.includes(subjectId));
    const rest = data.teachers.filter((t) => !t.subjectIds.includes(subjectId));
    return { fit, rest };
  };

  return (
    <section className="card bulk-panel" role="region" aria-label="学年でまとめて作る">
      <div className="bulk-head">
        <h3>学年でまとめて作る</h3>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
      <p className="hint">
        学年の標準時数（週{slots}コマ）をひな形にして、選んだクラス全部の授業を一度に作ります。担当の先生は専科と学年団から仮に入れてあるので、違うところだけ直してください。特別教室と2時間続きは、今ある同じ教科の授業に合わせます。道徳・学活・総合は「学年一斉」で、担任の先生が同じ時間に行う1つの授業になります。
      </p>
      <div className="bulk-pick">
        <label className="inline">
          学年
          <select value={grade} onChange={(e) => changeGrade(Number(e.target.value))}>
            {grades.map((g) => (
              <option key={g} value={g}>
                {g}年
              </option>
            ))}
          </select>
        </label>
        <span className="bulk-classes" role="group" aria-label="作るクラス">
          {data.classes
            .filter((c) => c.grade === grade)
            .map((c) => (
              <label key={c.id} className="inline">
                <input type="checkbox" checked={classIds.includes(c.id)} onChange={() => toggleClass(c.id)} />
                {c.name}
              </label>
            ))}
        </span>
        <span className={`bulk-total ${perClass.every((x) => x.n === slots) ? 'ok' : total > slots ? 'bad' : 'warn'}`}>
          {perClass.length > 0 && perClass.some((x) => x.n !== perClass[0].n)
            ? perClass.map((x) => `${x.c.name} ${x.n}`).join('、') + `／${slots}コマ`
            : `1クラス 週${total}／${slots}コマ`}
        </span>
      </div>
      <TableScroll>
        <table className="grid-table bulk-table">
          <thead>
            <tr>
              <th>教科</th>
              <th className="num">週</th>
              <th>行う週</th>
              <th title="選んだクラスを1つの授業にまとめ、同じ時間に置きます">一斉</th>
              {classes.map((c) => (
                <th key={c.id}>{c.name} の担当</th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const opts = teacherOptions(r.subjectId);
              return (
                <tr key={r.key} className={r.perWeek <= 0 ? 'muted' : ''}>
                  <td>
                    <select
                      className="subject-select"
                      style={chipStyle(subjectHue(data, r.subjectId))}
                      value={r.subjectId}
                      onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? guessTeachers(data, grade, classes, { ...x, subjectId: e.target.value, teachers: {}, roomId: undefined, doubles: undefined, ...lessonDefaults(data, e.target.value, grade) }) : x)))}
                      aria-label="教科"
                    >
                      {data.subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {(r.roomId || r.doubles) && (
                      <small className="bulk-extra">
                        {[data.rooms.find((x) => x.id === r.roomId)?.name, r.doubles ? `2時間続き${r.doubles}` : ''].filter(Boolean).join('・')}
                      </small>
                    )}
                  </td>
                  <td className="num">
                    <input type="number" className="tiny" min={0} max={slots} value={r.perWeek} onChange={(e) => setRow(r.key, { perWeek: toCount(e.target.value, 0, slots) })} aria-label="週の回数" />
                  </td>
                  <td>
                    <select value={r.part ?? ''} onChange={(e) => setRow(r.key, { part: (e.target.value || undefined) as LessonPart | undefined })} aria-label="行う週">
                      <option value="">毎週</option>
                      {(Object.keys(PART_LABEL) as LessonPart[]).map((p) => (
                        <option key={p} value={p}>
                          {PART_LABEL[p].long}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="center">
                    <input type="checkbox" checked={r.together} onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? guessTeachers(data, grade, classes, { ...x, together: e.target.checked, teachers: {} }) : x)))} aria-label="学年一斉" />
                  </td>
                  {classes.map((c) => (
                    <td key={c.id}>
                      <select className={r.teachers[c.id] ? '' : 'unset'} value={r.teachers[c.id] ?? ''} onChange={(e) => setTeacher(r.key, c.id, e.target.value)} aria-label={`${c.name}の担当`}>
                        <option value="">（未定）</option>
                        {opts.fit.length > 0 && (
                          <optgroup label="専科が合う先生">
                            {opts.fit.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="ほかの先生">
                          {opts.rest.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </td>
                  ))}
                  <td>
                    <button type="button" className="del" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="この行を消す" title="この行を消す">
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
      <div className="bulk-foot">
        <button type="button" onClick={addRow}>
          ＋教科を足す
        </button>
        <span className="spacer" />
        {existing.length > 0 && (
          <label className="inline" title="選んだクラスだけで行う授業を消してから作ります。ほかの学年・学級と合同の授業は残します">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            今ある{existing.length}件の授業を消してから作る
          </label>
        )}
        <button type="button" className="primary" onClick={create} disabled={classes.length === 0 || nNew === 0}>
          {nNew}件の授業を作る
        </button>
      </div>
      {existing.length > 0 && !replace && <p className="hint warn-text">選んだクラスには、もう授業が{existing.length}件あります。このまま作ると今の授業に加わります。</p>}
      {keptJoint.length > 0 && (replace || existing.length === 0) && (
        <p className="hint warn-text">
          ほかの学年・学級と合同の授業（{keptJoint.slice(0, 3).map((l) => activityLabel(data, l.id)).join('、')}
          {keptJoint.length > 3 ? ` ほか${keptJoint.length - 3}件` : ''}）は残ります。その分の教科の行は減らすか消してください。
        </p>
      )}
    </section>
  );
}
