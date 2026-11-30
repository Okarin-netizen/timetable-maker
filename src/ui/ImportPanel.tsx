import { useRef, useState } from 'react';
import type { SchoolData } from '../model/types';
import { normalize } from '../state/storage';
import { importGrid, importPrevious, mergeData } from '../model/importer';
import type { GridPasteResult, ImportResult, MergeSummary } from '../model/importer';
import { keepBeforeRegenerate } from '../model/drafts';
import type { TabProps } from './common';

type Pending =
  | { kind: 'merge'; file: string; data: SchoolData; summary: MergeSummary }
  | { kind: 'prev'; file: string; result: ImportResult }
  | null;

const readFile = async (f: File) => normalize(JSON.parse(await f.text()));

/** ほかのデータを取り込む：分担入力の合体、前年度の時間割、Excel の時間割の貼り付け。 */
export function ImportPanel({ data, update }: TabProps) {
  const mergeRef = useRef<HTMLInputElement>(null);
  const prevRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [grid, setGrid] = useState('');
  const gridResult: GridPasteResult | null = grid.trim() ? importGrid(data, grid) : null;

  const pick = (ref: React.RefObject<HTMLInputElement>) => {
    setError('');
    setDone('');
    ref.current?.click();
  };
  const onMergeFile = async (f: File) => {
    try {
      const other = await readFile(f);
      const r = mergeData(data, other);
      setPending({ kind: 'merge', file: f.name, data: r.data, summary: r.summary });
    } catch (e) {
      setError(`ファイルを開けませんでした。${e instanceof Error ? e.message : ''}`);
    }
  };
  const onPrevFile = async (f: File) => {
    try {
      const prev = await readFile(f);
      setPending({ kind: 'prev', file: f.name, result: importPrevious(data, prev) });
    } catch (e) {
      setError(`ファイルを開けませんでした。${e instanceof Error ? e.message : ''}`);
    }
  };
  const applyTimetable = (r: ImportResult, from: string) => {
    update((d) => ({ ...(d.timetable ? keepBeforeRegenerate(d) : d), timetable: r.timetable }));
    setDone(
      `${from}から${r.placed}コマを置き、固定しました（全部で${r.total}コマ）。${data.timetable ? '前の時間割は「作り直す前」の案として残しました。' : ''}置けなかった授業は、「自動作成」で「固定したコマは動かさず、残りだけを作り直す」を使うと入ります。`,
    );
  };
  const s = pending?.kind === 'merge' ? pending.summary : null;

  return (
    <section className="card import-panel">
      <h2>ほかのデータを取り込む</h2>
      {error && <p className="bad-line">{error}</p>}
      {done && <p className="ok-line">{done}</p>}

      <h3>分担して入力したファイルを合わせる</h3>
      <p className="hint">学年ごとなど、分担して入力して「ファイルに保存」したファイルを、今のデータに合わせます。教員・クラス・教科・会議は名前で、授業は教科・クラス・教員が同じものを同じとみなし、ないものだけを加えます。基本設定・条件・時間割は今のままです。</p>
      <button type="button" onClick={() => pick(mergeRef)}>
        合わせるファイルを選ぶ…
      </button>
      <input ref={mergeRef} type="file" accept=".json,application/json" hidden onChange={(e) => (e.target.files?.[0] && onMergeFile(e.target.files[0]), (e.target.value = ''))} />
      {pending?.kind === 'merge' && s && (
        <div className="import-preview">
          <p>
            「{pending.file}」から、教員{s.added.teachers}名、クラス{s.added.classes}、授業{s.added.lessons}件、会議{s.added.meetings}件、教科{s.added.subjects}、特別教室{s.added.rooms}を加えます。
            {s.skipped.teachers + s.skipped.classes + s.skipped.lessons + s.skipped.meetings > 0 &&
              `（すでにある教員${s.skipped.teachers}名、クラス${s.skipped.classes}、授業${s.skipped.lessons}件、会議${s.skipped.meetings}件は加えません）`}
          </p>
          {s.notes.map((n) => (
            <p key={n} className="hint">
              {n}
            </p>
          ))}
          <div className="btn-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                const next = pending.data;
                update(() => next);
                setPending(null);
                setDone(`「${pending.file}」を合わせました。`);
              }}
            >
              合わせる
            </button>
            <button type="button" onClick={() => setPending(null)}>
              やめる
            </button>
          </div>
        </div>
      )}

      <h3>前年度の時間割を下敷きにする</h3>
      <p className="hint">このアプリで保存した前年度などのファイルから、時間割の置き方を取り込みます。同じ教科・同じクラス名の授業に、前の曜日・時限をそのまま当てはめて固定します（担当の先生は変わってかまいません）。</p>
      <button type="button" onClick={() => pick(prevRef)}>
        前の時間割のファイルを選ぶ…
      </button>
      <input ref={prevRef} type="file" accept=".json,application/json" hidden onChange={(e) => (e.target.files?.[0] && onPrevFile(e.target.files[0]), (e.target.value = ''))} />
      {pending?.kind === 'prev' && (
        <div className="import-preview">
          <p>
            「{pending.file}」から、{pending.result.total}コマのうち{pending.result.placed}コマを置けます。{data.timetable && '今の時間割は「作り直す前」の案として残ります。'}
          </p>
          {pending.result.notes.map((n) => (
            <p key={n} className="hint">
              {n}
            </p>
          ))}
          <div className="btn-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                applyTimetable(pending.result, `「${pending.file}」`);
                setPending(null);
              }}
            >
              この時間割を使う
            </button>
            <button type="button" onClick={() => setPending(null)}>
              やめる
            </button>
          </div>
        </div>
      )}

      <h3>Excel の時間割を貼り付ける</h3>
      <p className="hint">
        ほかのソフトや Excel で作った時間割を取り込みます。1行に1クラスで、A列にクラス名、B列から {data.settings.days.map((d, i) => `${d}1〜${d}${data.settings.periodsPerDay[i]}`).join('、')} の順に教科名か略称（「国」「国語」）を並べた表をコピーして貼り付けてください。セルの教科の後ろに先生の名前などがあってもかまいません。授業の画面で入れた授業に当てはめます。
      </p>
      <textarea className="paste-area" rows={5} value={grid} onChange={(e) => setGrid(e.target.value)} placeholder={'例：\n1-1\t国\t数\t英\t理\t社\t…'} aria-label="貼り付ける時間割" spellCheck={false} />
      {gridResult && (
        <div className="import-preview">
          <p>
            {gridResult.rows.filter((r) => !r.error).length}クラスを読み、{gridResult.total}コマのうち{gridResult.placed}コマを置けます。
          </p>
          <ul className="import-rows">
            {gridResult.rows
              .filter((r) => r.error || r.missed.length)
              .slice(0, 20)
              .map((r, i) => (
                <li key={i} className={r.error ? 'bad' : ''}>
                  {r.error ?? `${r.name}：当てはまらなかったセル ${r.missed.slice(0, 6).join('、')}${r.missed.length > 6 ? ` ほか${r.missed.length - 6}個` : ''}`}
                </li>
              ))}
          </ul>
          {gridResult.notes.map((n) => (
            <p key={n} className="hint">
              {n}
            </p>
          ))}
          <div className="btn-row">
            <button
              type="button"
              className="primary"
              disabled={gridResult.placed === 0}
              onClick={() => {
                applyTimetable(gridResult, '貼り付けた表');
                setGrid('');
              }}
            >
              この時間割を使う
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
