// 授業の「固定・その他」の「入れ違い」。クラス2つ・先生2人の2時間続きで、1時間目と2時間目に先生どうしでクラスを入れ替える
// （例：技術・家庭で、技術の先生は 1-1→2-1、家庭の先生は 2-1→1-1）。
import type { Lesson, SchoolData } from '../model/types';
import { rotationOf } from '../model/rules';

export function RotateEditor({ data, lesson: l, onChange }: { data: SchoolData; lesson: Lesson; onChange: (patch: Partial<Lesson>) => void }) {
  if (l.classIds.length !== 2 || l.teacherIds.length !== 2) return null;
  const tName = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? '?';
  const cName = (id: string) => data.classes.find((c) => c.id === id)?.name ?? '?';
  const [t0, t1] = l.teacherIds;
  const [c0, c1] = l.classIds;
  const on = !!l.rotate;
  const rot = rotationOf(l);
  const turnOn = (checked: boolean) => {
    if (!checked) return onChange({ rotate: undefined });
    // 2時間続きがなければ、週の回数でとれるだけ2時間続きにする
    const doubles = Math.max(l.doubles ?? 0, Math.floor(l.perWeek / 2)) || undefined;
    onChange({ rotate: { [t0]: c0, [t1]: c1 }, doubles });
  };
  const setFirst = (teacher: string, cls: string) => {
    const other = teacher === t0 ? t1 : t0;
    onChange({ rotate: { [teacher]: cls, [other]: cls === c0 ? c1 : c0 } });
  };
  return (
    <div className="rotate-box">
      <label className="inline">
        <input type="checkbox" checked={on} disabled={l.perWeek < 2} onChange={(e) => turnOn(e.target.checked)} />
        入れ違いにする（2時間続きの1時間目と2時間目で、2人の先生がクラスを入れ替える）
      </label>
      {on && (
        <div className="rotate-rows">
          {[t0, t1].map((t) => {
            const first = l.rotate?.[t] ?? '';
            const second = first === c0 ? c1 : first === c1 ? c0 : '';
            return (
              <div key={t} className="rotate-row">
                <span className="rotate-name">{tName(t)}</span>
                <label className="inline">
                  1時間目
                  <select value={first} onChange={(e) => setFirst(t, e.target.value)}>
                    {!first && <option value="">選ぶ</option>}
                    <option value={c0}>{cName(c0)}</option>
                    <option value={c1}>{cName(c1)}</option>
                  </select>
                </label>
                <span>→ 2時間目 {second ? cName(second) : '―'}</span>
              </div>
            );
          })}
          {!rot && <p className="hint">2時間続きがないので、まだ入れ違いになりません。「2時間続き」に回数を入れてください。</p>}
          {rot && (l.doubles ?? 0) * 2 < l.perWeek && <p className="hint">1時間だけの回は入れ違いにならず、2人で2クラスを合同で受け持つ形になります。</p>}
        </div>
      )}
    </div>
  );
}
