import { useMemo, useState } from 'react';
import type { PasteKind } from '../model/paste';
import { PASTE_COLUMNS, parsePaste } from '../model/paste';
import type { TabProps } from './common';

const LABEL: Record<PasteKind, string> = { teachers: '教員', classes: 'クラス', lessons: '授業' };
const EXAMPLE: Record<PasteKind, string> = {
  teachers: '山田 花子	1学年	国語		\n佐藤 一郎	2学年	数学・理科	非常勤	月〜木',
  classes: '1	1-1	通常	山田 花子\n1	なかよし1	特支	',
  lessons: '国語	1-1	山田 花子	4			\n保健体育	1-1・1-2	佐藤 一郎・鈴木 次郎	3	0	体育館	\n総合	1年		2			C001',
};

/** Excel からコピーした表を貼り付けて、まとめて加える。 */
export function PastePanel({ kind, data, update, onClose }: TabProps & { kind: PasteKind; onClose: () => void }) {
  const [text, setText] = useState('');
  const result = useMemo(() => (text.trim() ? parsePaste(kind, text, data) : null), [text, kind, data]);
  const cols = PASTE_COLUMNS[kind];
  const errors = result?.rows.filter((r) => r.error).length ?? 0;

  return (
    <section className="card paste-panel" aria-label={`${LABEL[kind]}をExcelから貼り付け`}>
      <div className="paste-head">
        <h2>{LABEL[kind]}をExcelから貼り付け</h2>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
      <p className="hint">
        Excel で次の順に列を並べ、表の範囲をコピーして下の欄に貼り付けてください（見出しの行はあってもなくてもかまいません）。複数のクラスや教員は「・」で区切ります。
        {kind === 'lessons' && '学年のクラスすべては「1年」のように書けます。'}
        {kind === 'teachers' && '勤務する曜日は「月〜木」「月・水・金」のように書きます（空ならすべての曜日）。教科は「保体」「技家」などの略し方でも、今ある教科に結び付けます。'}
      </p>
      <div className="paste-cols">
        {cols.map((c, i) => (
          <span key={c} className="paste-col">
            <b>{String.fromCharCode(65 + i)}</b>
            {c}
          </span>
        ))}
      </div>
      <textarea className="paste-area" value={text} onChange={(e) => setText(e.target.value)} placeholder={`例：\n${EXAMPLE[kind]}`} rows={6} spellCheck={false} aria-label="貼り付ける表" />
      {result && (
        <>
          <div className="table-scroll paste-preview">
            <table className="grid-table compact">
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                  <th>結果</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i} className={r.error ? 'paste-bad' : ''}>
                    {cols.map((_, j) => (
                      <td key={j}>{r.cells[j] ?? ''}</td>
                    ))}
                    <td className="paste-msg">{r.error ?? r.note ?? '加えます'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="primary"
              disabled={result.count === 0}
              onClick={() => {
                update(result.apply);
                setText('');
                onClose();
              }}
            >
              {result.count}件を加える
            </button>
            {errors > 0 && <span className="hint">{errors}行は加えません（理由は表の右端）。直してから貼り直すこともできます。</span>}
          </div>
        </>
      )}
    </section>
  );
}
