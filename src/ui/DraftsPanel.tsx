import { useMemo } from 'react';
import type { SchoolData } from '../model/types';
import { findConflicts } from '../solver/conflicts';
import { findSoftViolations } from '../solver/soft';
import { currentDraft, nextDraftName, placementDiffCount, removeDraft, renameDraft, saveDraft, switchToDraft } from '../model/drafts';
import type { Update } from './common';
import { shortDateTime } from '../model/dates';

const when = (iso: string) => shortDateTime(new Date(iso));

/** 時間割の案の一覧。残す・切り替える・名前を変える・消す。 */
export function DraftsPanel({ data, update }: { data: SchoolData; update: Update }) {
  const drafts = useMemo(() => data.drafts ?? [], [data.drafts]);
  const cur = currentDraft(data);
  const stats = useMemo(
    () =>
      new Map(
        drafts.map((d) => {
          const soft = findSoftViolations(data, d.timetable.placements);
          return [d.id, { conflicts: findConflicts(data, d.timetable.placements).length, soft: soft.list.length, penalty: soft.total, diff: data.timetable ? placementDiffCount(data.timetable, d.timetable) : 0 }];
        }),
      ),
    // 授業や条件が変われば数え直す
    [drafts, data],
  );
  const now = useMemo(() => (data.timetable ? findSoftViolations(data, data.timetable.placements) : null), [data]);

  return (
    <section className="card drafts">
      <h2>案（作った時間割を残して比べる）</h2>
      <p className="hint">
        作った時間割を「案」として残すと、あとで比べたり戻したりできます。作り直す前の時間割は、自動で「作り直す前」の案になります（自動で残すのは新しい5つまで）。案は「ファイルに保存」したファイルにも入ります。
      </p>
      <div className="btn-row">
        <button type="button" className="primary" disabled={!data.timetable || !!cur} onClick={() => update((d) => saveDraft(d, nextDraftName(d)))}>
          今の時間割を案として残す
        </button>
        {cur && <span className="hint">今の時間割は「{cur.name}」として残っています。</span>}
        {!data.timetable && <span className="hint">まだ時間割がありません。</span>}
      </div>
      {drafts.length > 0 && (
        <table className="grid-table drafts-table">
          <thead>
            <tr>
              <th>名前</th>
              <th>残した日時</th>
              <th>重なり</th>
              <th title="（ ）の点数は、優先度の高い条件ほど重く数えた合計です。小さいほどよい案です">守れなかった条件</th>
              <th title="今の時間割と置き場所が違うコマの数。時間割の画面の「案と比べる」で、どこが違うかを色で見られます">今と違うコマ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {drafts.map((d) => {
              const st = stats.get(d.id)!;
              const isCur = cur?.id === d.id;
              return (
                <tr key={d.id} className={isCur ? 'current' : ''}>
                  <td>
                    <input value={d.name} onChange={(e) => update((x) => renameDraft(x, d.id, e.target.value))} aria-label="案の名前" />
                  </td>
                  <td>{when(d.savedAt)}</td>
                  <td className={st.conflicts ? 'bad' : ''}>{st.conflicts ? `${st.conflicts}か所` : 'なし'}</td>
                  <td>
                    {st.soft}か所<small>（点数 {st.penalty}）</small>
                  </td>
                  <td>{isCur ? '—' : `${st.diff}コマ`}</td>
                  <td className="drafts-actions">
                    {isCur ? (
                      <span className="hint">今の時間割</span>
                    ) : (
                      <button type="button" onClick={() => update((x) => switchToDraft(x, d.id))}>
                        この案にする
                      </button>
                    )}
                    <button type="button" className="del" onClick={() => update((x) => removeDraft(x, d.id))} aria-label={`${d.name}を消す`} title="消す">
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {now && !cur && drafts.length > 0 && (
        <p className="hint">
          今の時間割：守れなかった条件 {now.list.length}か所（点数 {now.total}）
        </p>
      )}
    </section>
  );
}
