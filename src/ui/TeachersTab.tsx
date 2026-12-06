import { Fragment, useState } from 'react';
import type { Teacher } from '../model/types';
import { newId } from '../model/defaults';
import { MultiPick } from './MultiPick';
import { SlotPicker } from './SlotPicker';
import { TableScroll } from './TableScroll';
import { LoadMeter, MiniWeek } from './MiniWeek';
import { chipStyle, subjectHue } from './colors';
import type { TabProps } from './common';
import { PastePanel } from './PastePanel';
import { teacherLoads, totalSlots } from './common';
import { Help } from './Help';
import { SurveySheet } from './SurveySheet';

export function TeachersTab({ data, update }: TabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [query, setQuery] = useState('');
  /** 希望調査の用紙を出しているか。 */
  const [survey, setSurvey] = useState(false);
  const q = query.replace(/\s+/g, '');
  const matches = (t: Teacher) => {
    if (!q) return true;
    const subs = t.subjectIds.map((id) => data.subjects.find((x) => x.id === id)).flatMap((x) => (x ? [x.name, x.short] : []));
    return [t.name, t.group, t.note ?? '', homeroomOf.get(t.id) ?? '', ...subs].some((v) => v.replace(/\s+/g, '').includes(q));
  };
  const loads = teacherLoads(data);
  const slots = totalSlots(data);
  const groups = [...new Set(data.teachers.map((t) => t.group).filter(Boolean))];
  const homeroomOf = new Map(data.classes.filter((c) => c.homeroomTeacherId).map((c) => [c.homeroomTeacherId!, c.name]));
  const subjectItems = data.subjects.map((s) => ({ id: s.id, label: s.name }));

  const set = (id: string, patch: Partial<Teacher>) => update((d) => ({ ...d, teachers: d.teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const move = (i: number, dir: -1 | 1) =>
    update((d) => {
      const ts = [...d.teachers];
      const j = i + dir;
      if (j < 0 || j >= ts.length) return d;
      [ts[i], ts[j]] = [ts[j], ts[i]];
      return { ...d, teachers: ts };
    });
  const remove = (t: Teacher) => {
    const used = data.lessons.filter((l) => l.teacherIds.includes(t.id)).length + data.meetings.filter((m) => m.teacherIds.includes(t.id)).length;
    if (used && !confirm(`${t.name}は${used}件の授業・会議を担当しています。削除すると担当から外れます。削除しますか。`)) return;
    update((d) => ({
      ...d,
      teachers: d.teachers.filter((x) => x.id !== t.id),
      lessons: d.lessons.map((l) => ({ ...l, teacherIds: l.teacherIds.filter((x) => x !== t.id) })),
      meetings: d.meetings.map((m) => ({ ...m, teacherIds: m.teacherIds.filter((x) => x !== t.id) })),
      classes: d.classes.map((c) => (c.homeroomTeacherId === t.id ? { ...c, homeroomTeacherId: undefined } : c)),
    }));
  };
  const sortTeachers = () =>
    update((d) => {
      const groupOrder = [...new Set(d.teachers.map((t) => t.group))];
      const subOrder = d.subjects.map((x) => x.id);
      const subIdx = (t: Teacher) => (t.subjectIds.length ? subOrder.indexOf(t.subjectIds[0]) : 999);
      const teachers = [...d.teachers].sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || subIdx(a) - subIdx(b) || a.name.localeCompare(b.name, 'ja'));
      return { ...d, teachers };
    });
  const add = () => {
    const t: Teacher = { id: newId('t'), name: `教員${data.teachers.length + 1}`, group: groups[groups.length - 1] ?? '', subjectIds: [], unavailable: [] };
    update((d) => ({ ...d, teachers: [...d.teachers, t] }));
    setAddedId(t.id);
  };
  /** 追加したばかりの教員。氏名の欄に入力の位置を移し、仮の名前を選んだ状態にする。 */
  const [addedId, setAddedId] = useState<string | null>(null);

  if (survey) return <div className="tab-body"><SurveySheet data={data} onClose={() => setSurvey(false)} /></div>;

  return (
    <div className="tab-body">
      <div className="toolbar">
        <p className="hint">
          全体表はこの順に並び、「学年団」が変わるところに太線が入ります。来ない時間は「勤務」の欄を押し、そのコマを押して×を付けてください。
        </p>
        <input type="search" className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="氏名・教科・学年団で探す" aria-label="教員を探す" />
        <button type="button" onClick={sortTeachers} title="学年団の今の並びを保ったまま、学年団の中を教科順に並べ替えます">
          学年団・教科順に並べる
        </button>
        <button type="button" onClick={() => setSurvey(true)} title="先生に配って、来られないコマ（×）とできれば空けたいコマ（△）を書いてもらう用紙を印刷します">
          希望調査
        </button>
        <button type="button" onClick={() => setPasting(!pasting)} aria-expanded={pasting}>
          Excelから貼り付け
        </button>
        <button type="button" className="primary" onClick={add}>
          ＋教員を追加
        </button>
      </div>
      {pasting && <PastePanel kind="teachers" data={data} update={update} onClose={() => setPasting(false)} />}
      <datalist id="groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <TableScroll>
      <table className="grid-table">
        <thead>
          <tr>
            <th className="num">順</th>
            <th>氏名</th>
            <th>
              学年団<Help term="学年団">全体表で同じ学年団の教員がまとまり、学年団が変わるところに太線が入ります。例：1学年、2学年、管理職。</Help>
            </th>
            <th>
              専科<Help term="専科">その教員が教える教科です。授業の画面で担当を選ぶときや、「学年でまとめて作る」で担当を仮に入れるときに使います。</Help>
            </th>
            <th>
              担任<Help term="担任">クラスの画面で決めた、担任をしているクラスです。</Help>
            </th>
            <th>
              担当コマ<Help term="担当コマ">授業と会議で受け持つ週のコマ数／勤務できるコマ数です。左の数が右の数を超えると、時間割が組めません。</Help>
            </th>
            <th>
              勤務<Help term="勤務">押すと1週間の表が開きます。×のコマは勤務時間外で、授業も会議も入りません。△のコマは、できれば授業を入れたくないコマです。</Help>
            </th>
            <th>メモ（非常勤など）</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {data.teachers.map((t, i) => {
            if (!matches(t)) return null;
            const load = loads.get(t.id) ?? 0;
            const avail = slots - t.unavailable.length;
            const groupStart = i > 0 && data.teachers[i - 1].group !== t.group;
            return (
              <Fragment key={t.id}>
                <tr className={groupStart ? 'group-start' : ''}>
                  <td className="order">
                    <span className="order-btns">
                      <button type="button" className="icon" onClick={() => move(i, -1)} aria-label={`${t.name}を上へ`} disabled={i === 0}>
                        ▲
                      </button>
                      <button type="button" className="icon" onClick={() => move(i, 1)} aria-label={`${t.name}を下へ`} disabled={i === data.teachers.length - 1}>
                        ▼
                      </button>
                    </span>
                  </td>
                  <td>
                    <input
                      className="name"
                      value={t.name}
                      onChange={(e) => set(t.id, { name: e.target.value })}
                      autoFocus={t.id === addedId}
                      onFocus={(e) => {
                        if (t.id === addedId) {
                          e.target.select();
                          setAddedId(null);
                        }
                      }}
                      aria-label="氏名"
                    />
                  </td>
                  <td>
                    <input className="short-wide tag-input" list="groups" placeholder="例：1学年" aria-label={`${t.name}の学年団`} value={t.group} onChange={(e) => set(t.id, { group: e.target.value })} />
                  </td>
                  <td className="wide">
                    <MultiPick
                      items={subjectItems}
                      value={t.subjectIds}
                      onChange={(v) => set(t.id, { subjectIds: v })}
                      placeholder="未設定"
                      render={(ids) => (
                        <span className="chips">
                          {ids.map((id) => (
                            <span key={id} className="chip" style={chipStyle(subjectHue(data, id))}>
                              {data.subjects.find((x) => x.id === id)?.short ?? '?'}
                            </span>
                          ))}
                        </span>
                      )}
                    />
                  </td>
                  <td>{homeroomOf.get(t.id) ?? ''}</td>
                  <td>
                    <LoadMeter load={load} avail={avail} />
                  </td>
                  <td>
                    <button type="button" className={`week-btn ${openId === t.id ? 'active' : ''}`} onClick={() => setOpenId(openId === t.id ? null : t.id)} aria-expanded={openId === t.id}>
                      <MiniWeek settings={data.settings} off={t.unavailable} />
                      <span>
                        {t.unavailable.length ? `×${t.unavailable.length}コマ` : '全コマ勤務'}
                        {t.preferOff?.length ? `・△${t.preferOff.length}` : ''}
                        {t.pack && <small className="pack-mark">授業を詰める</small>}
                      </span>
                    </button>
                  </td>
                  <td>
                    <input className="note" value={t.note ?? ''} onChange={(e) => set(t.id, { note: e.target.value })} aria-label={`${t.name}のメモ`} />
                  </td>
                  <td>
                    <button type="button" className="del" onClick={() => remove(t)} aria-label={`${t.name}を削除`} title="削除">
                      ×
                    </button>
                  </td>
                </tr>
                {openId === t.id && (
                  <tr className="detail-row">
                    <td colSpan={9}>
                      <div className="detail">
                        <div className="detail-pickers">
                          <SlotPicker
                            settings={data.settings}
                            selected={new Set(t.unavailable)}
                            title="勤務時間外（×）"
                            legend="授業・会議を入れないコマです。押すと × が付きます"
                            onToggle={(k) => set(t.id, { unavailable: t.unavailable.includes(k) ? t.unavailable.filter((x) => x !== k) : [...t.unavailable, k] })}
                          />
                          <SlotPicker
                            settings={data.settings}
                            selected={new Set(t.preferOff ?? [])}
                            tone="prefer"
                            title="できれば空けたいコマ（△）"
                            legend="研修日など、できれば授業を入れたくないコマです。押すと △ が付きます。条件の画面で優先度を決めます"
                            onToggle={(k) => {
                              const cur = t.preferOff ?? [];
                              set(t.id, { preferOff: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] });
                            }}
                          />
                        </div>
                        <div className="detail-actions">
                          <label className="inline pack-check" title="条件の画面の「授業を詰める先生」で、優先度を決めます">
                            <input type="checkbox" checked={!!t.pack} onChange={(e) => set(t.id, { pack: e.target.checked || undefined })} />
                            授業を詰める（空きコマと、授業が1コマだけの日を減らす。非常勤の先生など）
                          </label>
                          {data.settings.days.map((d, di) => {
                            const keys = Array.from({ length: data.settings.periodsPerDay[di] }, (_, p) => `${di}-${p}`);
                            const allOff = keys.every((k) => t.unavailable.includes(k));
                            return (
                              <button
                                type="button"
                                key={di}
                                onClick={() => set(t.id, { unavailable: allOff ? t.unavailable.filter((k) => !keys.includes(k)) : [...new Set([...t.unavailable, ...keys])] })}
                              >
                                {d}曜を{allOff ? '勤務にする' : '勤務外にする'}
                              </button>
                            );
                          })}
                          <button type="button" onClick={() => set(t.id, { unavailable: [] })}>
                            すべて勤務にする
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      </TableScroll>
      {q && data.teachers.length > 0 && !data.teachers.some(matches) && <p className="empty">「{query}」に当てはまる教員はいません。</p>}
      {data.teachers.length === 0 && <p className="empty">教員がまだいません。「＋教員を追加」か「Excelから貼り付け」で入れてください。試しに使うときは、左下の「サンプルを開く…」から例を読み込めます。</p>}
    </div>
  );
}
