// できれば守る条件の違反の一覧。「自動作成」と「時間割」の両方の画面で使う。
import type { Importance, SchoolData } from '../model/types';
import { IMPORTANCE_WEIGHT } from '../model/types';
import type { SoftViolation } from '../solver/soft';
import { SOFT_KINDS, SOFT_LABEL, describeSoft } from './describe';

const IMPORTANCE_LABEL: Record<Importance, string> = { low: '低', mid: '中', high: '高' };

/** 一覧で、1つの条件について出す行の上限。 */
const MAX_ROWS = 60;

/** できれば守る条件の違反を、条件ごとにまとめて見せる。重要度の高い条件から並べ、件数の多い条件は畳んでおく。 */
export function SoftReport({ data, list, onPick }: { data: SchoolData; list: SoftViolation[]; onPick?: (v: SoftViolation) => void }) {
  if (list.length === 0) return <p className="ok-line">できれば守る条件も、すべて守れています。</p>;
  const groups = SOFT_KINDS.map((k, order) => ({ k, order, weight: IMPORTANCE_WEIGHT[data.soft[k].importance], items: list.filter((v) => v.kind === k) }))
    .filter((g) => g.items.length)
    .sort((a, b) => b.weight - a.weight || a.items.length - b.items.length || a.order - b.order);
  return (
    <details className="issues soft">
      <summary>できれば守る条件で、守れなかったところが{list.length}か所あります</summary>
      {onPick && <p className="hint">行を押すと、時間割のそのコマを枠で示します。重要度の高い条件から並べています。</p>}
      {groups.map((g) => (
        <details key={g.k} className="soft-group" open={g.items.length <= 10}>
          <summary>
            {SOFT_LABEL[g.k]}（{g.items.length}か所・重要度{IMPORTANCE_LABEL[data.soft[g.k].importance]}）
          </summary>
          <ul>
            {g.items.slice(0, MAX_ROWS).map((v, i) => (
              <li key={i}>
                {onPick ? (
                  <button type="button" className="link-btn" onClick={() => onPick(v)}>
                    {describeSoft(v, data)}
                  </button>
                ) : (
                  describeSoft(v, data)
                )}
              </li>
            ))}
            {g.items.length > MAX_ROWS && <li>ほか{g.items.length - MAX_ROWS}か所</li>}
          </ul>
        </details>
      ))}
    </details>
  );
}
