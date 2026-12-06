import type { ReactNode } from 'react';
import type { Importance, SoftRules } from '../model/types';
import type { TabProps } from './common';
import { toCount } from './common';
import { chipStyle, subjectHue } from './colors';
import { MultiPick } from './MultiPick';
import { DoublesPanel } from './DoublesPanel';

const IMPORTANCE: [Importance, string][] = [
  ['low', '低'],
  ['mid', '中'],
  ['high', '高'],
];

function ImportancePick({ value, onChange, disabled, label }: { value: Importance; onChange: (v: Importance) => void; disabled: boolean; label: string }) {
  return (
    <span className="toggle" role="group" aria-label={`${label}の優先度`}>
      {IMPORTANCE.map(([k, v]) => (
        <button type="button" key={k} className={value === k ? 'on' : ''} aria-pressed={value === k} disabled={disabled} onClick={() => onChange(k)}>
          {v}
        </button>
      ))}
    </span>
  );
}

type CondRowProps = { title: string; desc: string; on: boolean; importance: Importance; onToggle: (on: boolean) => void; onImportance: (v: Importance) => void; children?: ReactNode };

function CondRow({ title, desc, on, importance, onToggle, onImportance, children }: CondRowProps) {
  return (
    <div className={`cond-row ${on ? '' : 'off'}`}>
      <label className="cond-on">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span>{title}</span>
      </label>
      <div className="cond-body">
        <p className="cond-desc">{desc}</p>
        {children}
      </div>
      <div className="cond-imp">
        <span className="cond-imp-label">優先度</span>
        <ImportancePick label={title} value={importance} disabled={!on} onChange={onImportance} />
      </div>
    </div>
  );
}

export function ConditionsTab(props: TabProps) {
  const { data, update } = props;
  const soft = data.soft;
  const set = <K extends keyof SoftRules>(k: K, patch: Partial<SoftRules[K]>) => update((d) => ({ ...d, soft: { ...d.soft, [k]: { ...d.soft[k], ...patch } } }));
  const rowProps = (k: keyof SoftRules) => ({
    on: soft[k].on,
    importance: soft[k].importance,
    onToggle: (on: boolean) => set(k, { on }),
    onImportance: (v: Importance) => set(k, { importance: v }),
  });
  const maxPeriods = Math.max(1, ...data.settings.periodsPerDay);
  const roomLessons = data.lessons.filter((l) => l.roomId).length;
  const teachersWithOff = data.teachers.filter((t) => t.preferOff?.length).length;
  const doubleLessons = data.lessons.filter((l) => (l.doubles ?? 0) > 0).length;
  const partLessons = data.lessons.filter((l) => l.part).length;
  const packIds = data.teachers.filter((t) => t.pack).map((t) => t.id);
  const teacherItems = data.teachers.map((t) => ({ id: t.id, label: t.name, group: t.group || '（学年団なし）' }));
  // 前のファイルには新しい条件がないので、決まった値で補う
  const cond = (k: 'avoidDay' | 'pack') => soft[k] ?? { on: true, importance: 'mid' as Importance };

  return (
    <div className="tab-body narrow">
      <DoublesPanel {...props} />
      <section className="card">
        <h2>できれば守る条件</h2>
        <p className="hint">
          時間割を作るとき、なるべく守ります。全部は守れないことがあるので、優先度「高」の条件から先に守ります。迷ったら「中」のままでかまいません。
        </p>
        <div className="cond-list">
          <CondRow {...rowProps('maxPerDay')} title="教員の1日の授業数" desc="1日に受け持つ授業がこの数を超えないようにします。会議は数えません。">
            <label className="inline">
              1日
              <input type="number" className="tiny" min={1} max={maxPeriods} value={soft.maxPerDay.limit} disabled={!soft.maxPerDay.on} onChange={(e) => set('maxPerDay', { limit: toCount(e.target.value, 1) })} />
              コマまで
            </label>
          </CondRow>
          <CondRow {...rowProps('maxConsecutive')} title="教員の連続授業" desc="空き時間なしで続けて受け持つ授業が、この数を超えないようにします。">
            <label className="inline">
              続けて
              <input type="number" className="tiny" min={1} max={maxPeriods} value={soft.maxConsecutive.limit} disabled={!soft.maxConsecutive.on} onChange={(e) => set('maxConsecutive', { limit: toCount(e.target.value, 1) })} />
              コマまで
            </label>
          </CondRow>
          <CondRow {...rowProps('spread')} title="週の中で散らす" desc="週2〜3回の授業を、続いた曜日（月と火など）に入れないようにします。" />
          <CondRow {...rowProps('prefer')} title="教科の午前・午後" desc="下で選んだ教科を、午前または午後に寄せます。">
            <label className="inline">
              午前は
              <input type="number" className="tiny" min={1} max={maxPeriods} value={soft.prefer.amPeriods} disabled={!soft.prefer.on} onChange={(e) => set('prefer', { amPeriods: toCount(e.target.value, 1) })} />
              時限目まで
            </label>
            <div className="prefer-grid">
              {data.subjects.map((s) => (
                <label key={s.id} className="prefer-item">
                  <span className="chip" style={chipStyle(subjectHue(data, s.id))}>
                    {s.short}
                  </span>
                  <span className="prefer-name">{s.name}</span>
                  <select
                    value={s.prefer ?? ''}
                    disabled={!soft.prefer.on}
                    onChange={(e) => update((d) => ({ ...d, subjects: d.subjects.map((x) => (x.id === s.id ? { ...x, prefer: (e.target.value || undefined) as 'am' | 'pm' | undefined } : x)) }))}
                  >
                    <option value="">どちらでも</option>
                    <option value="am">午前</option>
                    <option value="pm">午後</option>
                  </select>
                </label>
              ))}
            </div>
          </CondRow>
          <CondRow {...rowProps('teacherOff')} title="教員のできれば空けたいコマ" desc="教員の画面の「勤務」で△を付けたコマ（研修日の午後など）に、授業をできるだけ入れないようにします。会議は入れます。">
            <p className="hint">{teachersWithOff ? `${teachersWithOff}名の教員に△のコマがあります。` : 'まだ△を付けた教員はいません。教員の画面で「勤務」の欄を押して付けてください。'}</p>
          </CondRow>
          <CondRow {...rowProps('avoidPeriod')} title="教科を入れない時限" desc="教科ごとに、できるだけ入れない時限を選びます（例：6時限目に保健体育を入れない）。優先度を「高」にすると、ほとんど入らなくなります。">
            <div className="avoid-grid" role="table" aria-label="教科を入れない時限">
              {data.subjects.map((x) => (
                <div key={x.id} className="avoid-row" role="row">
                  <span className="chip" style={chipStyle(subjectHue(data, x.id))}>
                    {x.short}
                  </span>
                  <span className="prefer-name">{x.name}</span>
                  <span className="avoid-periods">
                    {Array.from({ length: maxPeriods }, (_, p) => {
                      const on = !!x.avoidPeriods?.includes(p);
                      return (
                        <button
                          type="button"
                          key={p}
                          className={`avoid-btn ${on ? 'on' : ''}`}
                          aria-pressed={on}
                          disabled={!soft.avoidPeriod.on}
                          title={`${x.name}を${p + 1}時限目に${on ? '入れてよいことにする' : '入れない'}`}
                          onClick={() =>
                            update((d) => ({
                              ...d,
                              subjects: d.subjects.map((y) => (y.id === x.id ? { ...y, avoidPeriods: on ? (y.avoidPeriods ?? []).filter((q) => q !== p) : [...(y.avoidPeriods ?? []), p].sort((a, b) => a - b) } : y)),
                            }))
                          }
                        >
                          {p + 1}
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
            <p className="hint">押した時限（色の付いた数字）には、その教科をできるだけ入れません。もう一度押すと元に戻ります。</p>
          </CondRow>
          <CondRow
            on={cond('avoidDay').on}
            importance={cond('avoidDay').importance}
            onToggle={(on) => update((d) => ({ ...d, soft: { ...d.soft, avoidDay: { ...cond('avoidDay'), on } } }))}
            onImportance={(v) => update((d) => ({ ...d, soft: { ...d.soft, avoidDay: { ...cond('avoidDay'), importance: v } } }))}
            title="教科を入れない曜日"
            desc="教科ごとに、できるだけ入れない曜日を選びます。月曜は祝日で授業が減るので、週1回の音楽・美術・道徳などを月曜に入れない、といった使い方をします。"
          >
            <div className="avoid-grid" role="table" aria-label="教科を入れない曜日">
              {data.subjects.map((x) => (
                <div key={x.id} className="avoid-row" role="row">
                  <span className="chip" style={chipStyle(subjectHue(data, x.id))}>
                    {x.short}
                  </span>
                  <span className="prefer-name">{x.name}</span>
                  <span className="avoid-periods">
                    {data.settings.days.map((dn, day) => {
                      const on = !!x.avoidDays?.includes(day);
                      return (
                        <button
                          type="button"
                          key={day}
                          className={`avoid-btn ${on ? 'on' : ''}`}
                          aria-pressed={on}
                          disabled={!cond('avoidDay').on}
                          title={`${x.name}を${dn}曜に${on ? '入れてよいことにする' : '入れない'}`}
                          onClick={() =>
                            update((d) => ({
                              ...d,
                              subjects: d.subjects.map((y) => (y.id === x.id ? { ...y, avoidDays: on ? (y.avoidDays ?? []).filter((q) => q !== day) : [...(y.avoidDays ?? []), day].sort((a, b) => a - b) } : y)),
                            }))
                          }
                        >
                          {dn}
                        </button>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
            <p className="hint">押した曜日（色の付いた字）には、その教科をできるだけ入れません。もう一度押すと元に戻ります。</p>
          </CondRow>
          <CondRow
            on={cond('pack').on}
            importance={cond('pack').importance}
            onToggle={(on) => update((d) => ({ ...d, soft: { ...d.soft, pack: { ...cond('pack'), on } } }))}
            onImportance={(v) => update((d) => ({ ...d, soft: { ...d.soft, pack: { ...cond('pack'), importance: v } } }))}
            title="授業を詰める先生"
            desc="選んだ先生（非常勤の先生など）の授業を、来る日の中で続けて入れます。授業と授業の間の空きコマと、授業が1コマだけの日をできるだけ減らします。来られない曜日は、教員の画面の「勤務」で×を付けてください。"
          >
            <div className="pack-pick">
              <MultiPick
                items={teacherItems}
                value={packIds}
                onChange={(ids) => update((d) => ({ ...d, teachers: d.teachers.map((t) => ({ ...t, pack: ids.includes(t.id) || undefined })) }))}
                placeholder="先生を選ぶ"
              />
            </div>
            <p className="hint">{packIds.length ? `${packIds.length}名の先生の授業を詰めます。教員の画面の「勤務」の欄でも選べます。` : 'まだ選んだ先生はいません。'}</p>
          </CondRow>
        </div>
      </section>

      <section className="card">
        <h2>必ず守る条件</h2>
        <p className="hint">次の条件は、いつも守ります。守れなかった所は「重なり」と呼び、時間割に赤い太枠で出ます。</p>
        <ul className="must-list">
          <li>教員とクラスが同じ時限に重ならない</li>
          <li>勤務時間外のコマに入れない</li>
          <li>固定したコマを守る</li>
          <li>同じ教科を1日に2回入れない（授業の画面で「同じ日に2回以上入れてよい」にしたものを除く）</li>
          <li>会議の参加者に、同じ時限の授業を入れない</li>
          <li>特別教室を、同じ時限に使える数より多く使わない（{roomLessons ? `${roomLessons}件の授業が特別教室を使います` : '特別教室は基本設定で入れます'}）</li>
          <li>
            2時間続きの授業は、同じ日の続いた2コマに置く（{doubleLessons ? `${doubleLessons}件の授業にあります` : 'この画面の上か、授業の画面で回数を入れます'}）
            {data.settings.lunchAfter ? `。${data.settings.lunchAfter}時限目と${data.settings.lunchAfter + 1}時限目の間の昼休みはまたがない` : ''}
          </li>
        </ul>
        {partLessons > 0 && <p className="hint">隔週（A週・B週）と前期・後期の授業が{partLessons}件あります。A週とB週、前期と後期の授業は、同じクラス・同じ先生でも同じコマに入れられます。</p>}
      </section>
    </div>
  );
}
