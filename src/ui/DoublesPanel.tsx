// 条件の画面の「続けて行う授業（2時間続き）」。
// 2時間続きは授業ごとに持つが、技術・家庭や美術のように教科で決まっていることが多いので、教科ごとにまとめて入れられるようにする。
// あわせて、2時間続きを昼休みをまたいで置かない設定もここで切り替える。
import type { TabProps } from './common';
import { chipStyle, subjectHue } from './colors';
import { doublesOf } from '../model/rules';

/** 教科の授業の2時間続きの回数（全部同じならその数、違えば 'mixed'）。 */
function subjectDoubles(lessons: { perWeek: number; doubles?: number }[]): number | 'mixed' {
  const set = new Set(lessons.map(doublesOf));
  return set.size === 1 ? [...set][0] : 'mixed';
}

export function DoublesPanel({ data, update }: TabProps) {
  const maxPeriods = Math.max(1, ...data.settings.periodsPerDay);
  const lunch = data.settings.lunchAfter;
  const rows = data.subjects
    .map((s) => {
      const ls = data.lessons.filter((l) => l.subjectId === s.id);
      return { s, ls, max: Math.floor(Math.max(0, ...ls.map((l) => l.perWeek)) / 2) };
    })
    .filter((r) => r.ls.length > 0);
  const setSubject = (subjectId: string, n: number) =>
    update((d) => ({
      ...d,
      lessons: d.lessons.map((l) => (l.subjectId === subjectId ? { ...l, doubles: Math.min(n, Math.floor(l.perWeek / 2)) || undefined } : l)),
    }));
  const setLunch = (v: number | undefined) => update((d) => ({ ...d, settings: { ...d.settings, lunchAfter: v } }));

  return (
    <section className="card">
      <h2>続けて行う授業（2時間続き）</h2>
      <p className="hint">教科ごとに、週の回数のうち何回を2時間続き（同じ日の続いた2コマ）にするかを選びます。その教科の授業すべてにまとめて入ります。クラスごとに変えたいときは、授業の画面の「2時間続き」で直してください。</p>
      {rows.length === 0 ? (
        <p className="hint">まだ授業がありません。授業の画面で入れると、ここに教科が出ます。</p>
      ) : (
        <div className="prefer-grid dbl-grid">
          {rows.map(({ s, ls, max }) => {
            const cur = subjectDoubles(ls);
            const withDbl = ls.filter((l) => doublesOf(l) > 0).length;
            return (
              <label key={s.id} className="prefer-item">
                <span className="chip" style={chipStyle(subjectHue(data, s.id))}>
                  {s.short}
                </span>
                <span className="prefer-name">
                  {s.name}
                  {cur === 'mixed' && <span className="dbl-mixed">（{ls.length}件中{withDbl}件）</span>}
                  {max === 0 && <span className="dbl-mixed">（週1回なので続けられません）</span>}
                </span>
                <select
                  value={cur === 'mixed' ? 'mixed' : String(cur)}
                  disabled={max === 0}
                  title={max === 0 ? '週1回の教科なので、2時間続きにはできません' : undefined}
                  aria-label={`${s.name}の2時間続き`} onChange={(e) => e.target.value !== 'mixed' && setSubject(s.id, Number(e.target.value))}>
                  {cur === 'mixed' && <option value="mixed">クラスで違う</option>}
                  <option value="0">続けない</option>
                  {Array.from({ length: max }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      週{i + 1}回を続ける
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
      <div className="dbl-lunch">
        <label className="inline">
          <input type="checkbox" checked={!!lunch} onChange={(e) => setLunch(e.target.checked ? Math.min(4, maxPeriods - 1) || 1 : undefined)} />
          2時間続きは昼休みをまたがない
        </label>
        <label className="inline">
          昼休みは
          <select value={lunch ?? Math.min(4, maxPeriods - 1)} disabled={!lunch} onChange={(e) => setLunch(Number(e.target.value))}>
            {Array.from({ length: Math.max(1, maxPeriods - 1) }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}時限目と{i + 2}時限目の間
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">入れると、たとえば4時限目と5時限目にまたがる2時間続きを作りません。手直しでも、そこへは動かせなくなります。</p>
    </section>
  );
}
