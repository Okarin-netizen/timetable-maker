import { Fragment, useMemo, useState } from 'react';
import type { Lesson, LessonPart } from '../model/types';
import { PART_LABEL } from '../model/rules';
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
import { RotateEditor } from './RotateEditor';
import { BulkLessonsPanel } from './BulkLessonsPanel';
import { copyLessonsFromClass } from '../model/bulkLessons';

export function LessonsTab({ data, update }: TabProps) {
  // '' | 'c:<id>' | 't:<id>'。始めは最初のクラスを開いておく。
  const [filter, setFilter] = useState<string>(() => {
    const first = [...data.classes].sort((a, b) => a.grade - b.grade)[0];
    return first ? `c:${first.id}` : '';
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState('');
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
  // 隔週・前期後期の授業は、A週とB週（前期と後期）を組にして1コマに2色で出す。
  const strip = weekStrip(shown);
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
                  <i
                    key={i}
                    className={[i >= strip.length ? 'empty' : i >= slots ? 'over' : '', strip[i]?.b !== undefined ? 'pair' : ''].filter(Boolean).join(' ')}
                    style={i < strip.length ? { ...chipStyle(subjectHue(data, strip[i].a)), ...(strip[i].b !== undefined ? ({ '--h2': subjectHue(data, strip[i].b) ?? 0 } as React.CSSProperties) : {}) } : undefined}
                    title={strip[i]?.label}
                  />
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
        <div className="lessons-tools">
          <button type="button" onClick={() => setBulk(!bulk)} aria-expanded={bulk} title="学年の標準時数をひな形に、学年の全クラス分の授業を一度に作ります">
            学年でまとめて作る
          </button>
          {filteredClass && (
            <select
              value=""
              aria-label="ほかのクラスから写す"
              title={`ほかのクラスの授業を、${filteredClass.name}に写します`}
              onChange={(e) => {
                const from = data.classes.find((c) => c.id === e.target.value);
                if (!from) return;
                const r = copyLessonsFromClass(data, from.id, filteredClass.id);
                if (r.lessons.length === 0) {
                  setNotice(`${from.name}だけで行う授業がないので、写せるものがありません（合同の授業は写しません）。`);
                  return;
                }
                if (!confirm(`${from.name}の授業${r.lessons.length}件を${filteredClass.name}に写します。担当の先生は${from.name}と同じになるので、違うところは写したあとで直してください。`)) return;
                update((d) => ({ ...d, lessons: [...d.lessons, ...r.lessons] }));
                setNotice(`${from.name}の授業${r.lessons.length}件を${filteredClass.name}に写しました。${r.skipped ? `合同の授業${r.skipped}件は写していません。` : ''}担当の先生を確かめてください。`);
              }}
            >
              <option value="">ほかのクラスから写す…</option>
              {data.classes
                .filter((c) => c.id !== filteredClass.id)
                .map((c) => {
                  const n = data.lessons.filter((l) => l.classIds.length === 1 && l.classIds[0] === c.id).length;
                  return (
                    <option key={c.id} value={c.id} disabled={n === 0}>
                      {c.name}（{n}件）
                    </option>
                  );
                })}
            </select>
          )}
          {notice && (
            <span className="lessons-notice" role="status">
              {notice}
            </span>
          )}
        </div>
        {bulk && (
          <BulkLessonsPanel
            data={data}
            update={update}
            onClose={() => setBulk(false)}
            onDone={(text, classId) => {
              setBulk(false);
              setNotice(text);
              if (classId) setFilter(`c:${classId}`);
            }}
          />
        )}
        {pasting && <PastePanel kind="lessons" data={data} update={update} onClose={() => setPasting(false)} />}
        <p className="hint">
          合同体育・技術家庭などは、1つの授業に複数のクラスと教員を入れます。学年一斉の総合・学活は、学年のクラスと担任全員を選びます。交流授業は、通常学級の授業に特別支援学級も加えます。「固定・その他」を押すと、曜日と時限の固定などを決められます。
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
              2時間<br />続き<Help term="2時間続き">週の回数のうち、2コマ続けて行う回数です。例：週3回で1にすると、2時間続き1回と1時間1回になります。教科ごとにまとめて入れるときは、条件の画面の「続けて行う授業」を使います。</Help>
            </th>
            <th className="wrap-head">
              特別<br />教室<Help term="特別教室">理科室・音楽室・体育館など、同じ時限に使える授業の数に限りがある場所です。基本設定で登録し、ここで選びます。</Help>
            </th>
            <th className="wrap-head">
              固定・<br />その他<Help term="固定・その他">押すと、次のことを決められます。曜日と時限の固定／全体表でクラス名の代わりに出す記号（例：C001。学年一斉の授業など）／同じ日に2回入れてよいか／行う週（隔週・前期・後期）／2クラスを2人の先生で入れ違いにするか。</Help>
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
                    {[l.part ? PART_LABEL[l.part].long : '', l.fixed.length ? `固定：${slotsLabel(data.settings, l.fixed)}` : '固定なし', l.code ? `記号${l.code}` : '', l.allowSameDay ? '1日2回可' : '', l.rotate ? '入れ違い' : '']
                      .filter(Boolean)
                      .map((t, i) => (
                        <span key={i} className="extra-line">
                          {t}
                        </span>
                      ))}
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    className="del"
                    onClick={() => {
                      const placed = data.timetable?.placements[l.id]?.length ?? 0;
                      const name = `${subjectName.get(l.subjectId) ?? '教科未設定'}（${classesLabel(l.classIds, data) || 'クラス未設定'}）`;
                      if ((placed || l.fixed.length) && !confirm(`${name}の授業を消します。${placed ? `時間割に置いてある${placed}コマも消えます。` : ''}消してよいですか。`)) return;
                      update((d) => ({ ...d, lessons: d.lessons.filter((x) => x.id !== l.id) }));
                    }}
                    aria-label="この授業を削除"
                    title="この授業を削除"
                  >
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
                      <label className="inline">
                        行う週
                        <select value={l.part ?? ''} onChange={(e) => set(l.id, { part: (e.target.value || undefined) as LessonPart | undefined })}>
                          <option value="">毎週</option>
                          <option value="weekA">隔週（A週）</option>
                          <option value="weekB">隔週（B週）</option>
                          <option value="term1">前期だけ</option>
                          <option value="term2">後期だけ</option>
                        </select>
                      </label>
                    </div>
                    {l.part && (
                      <p className="hint part-hint">
                        {l.part === 'weekA' || l.part === 'weekB'
                          ? `A週の授業とB週の授業は、同じクラス・同じ先生でも同じコマに入れられます。たとえば 1-1 の音楽を「A週」、美術を「B週」にすると、1コマを隔週で交代します。時間割の表では「${(data.subjects.find((x) => x.id === l.subjectId)?.short ?? '')}${PART_LABEL[l.part].short}」のように出ます。`
                          : `前期の授業と後期の授業は、同じクラス・同じ先生でも同じコマに入れられます。たとえば 3年の技術を「前期」、家庭を「後期」にすると、1コマを前期と後期で入れ替えます。時間割の表では「${(data.subjects.find((x) => x.id === l.subjectId)?.short ?? '')}${PART_LABEL[l.part].short}」のように出ます。`}
                      </p>
                    )}
                    <RotateEditor data={data} lesson={l} onChange={(patch) => set(l.id, patch)} />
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

/** 週の内訳の1コマ。b があれば、A週とB週（前期と後期）で交代するコマ。 */
interface StripCell {
  a: string;
  b?: string;
  label: string;
}

/** 授業の一覧から、週の内訳（1コマずつ）を作る。隔週・前期後期は相手と組にして1コマにする。 */
function weekStrip(lessons: Lesson[]): StripCell[] {
  const out: StripCell[] = [];
  const expand = (part: LessonPart) => lessons.filter((l) => l.part === part).flatMap((l) => Array.from({ length: l.perWeek }, () => l.subjectId));
  for (const l of lessons) if (!l.part) for (let k = 0; k < l.perWeek; k++) out.push({ a: l.subjectId, label: '' });
  const pairUp = (x: LessonPart, y: LessonPart) => {
    const xs = expand(x);
    const ys = expand(y);
    for (let k = 0; k < Math.max(xs.length, ys.length); k++) {
      out.push({ a: xs[k] ?? ys[k], b: xs[k] !== undefined && ys[k] !== undefined ? ys[k] : undefined, label: `${PART_LABEL[x].long}と${PART_LABEL[y].long}で交代` });
    }
  };
  pairUp('weekA', 'weekB');
  pairUp('term1', 'term2');
  return out;
}
