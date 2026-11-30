import { useEffect, useRef, useState } from 'react';
import type { SchoolData } from '../model/types';
import { validate } from '../model/validate';
import type { ConflictInfo, SolveProgress, SolveResult } from '../solver/solver';
import SolverWorker from '../solver/worker?worker&inline';
import type { TabProps } from './common';
import { classesLabel } from './labels';

type State = { phase: 'idle' } | { phase: 'running'; progress?: SolveProgress } | { phase: 'done'; result: SolveResult };

export function describeConflict(c: ConflictInfo, data: SchoolData): string {
  const t = data.teachers.find((x) => x.id === c.resourceId);
  const cl = data.classes.find((x) => x.id === c.resourceId);
  const what = (id: string) => {
    const l = data.lessons.find((x) => x.id === id);
    if (l) return `${data.subjects.find((s) => s.id === l.subjectId)?.name ?? '?'}（${classesLabel(l.classIds, data)}）`;
    const m = data.meetings.find((x) => x.id === id);
    return m ? `会議「${m.name}」` : '?';
  };
  const when = c.slot.period >= 0 ? `${data.settings.days[c.slot.day]}${c.slot.period + 1}` : `${data.settings.days[c.slot.day]}曜`;
  if (c.kind === 'sameDay') return `${cl?.name}：${when}に同じ教科が2回入っています（${c.activityIds.map(what).join('、')}）。`;
  if (c.activityIds.length === 1) return `${t?.name}：${when}は勤務時間外ですが、${what(c.activityIds[0])}が入っています。`;
  return `${t?.name ?? cl?.name}：${when}に${c.activityIds.map(what).join('と')}が重なっています。`;
}

export function GenerateTab({ data, update, onShow }: TabProps & { onShow: () => void }) {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const [limitSec, setLimitSec] = useState(60);
  const worker = useRef<Worker | null>(null);
  const issues = validate(data);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');

  useEffect(() => () => worker.current?.terminate(), []);

  const run = () => {
    worker.current?.terminate();
    const w: Worker = new SolverWorker();
    worker.current = w;
    setState({ phase: 'running' });
    w.onmessage = (e) => {
      if (e.data.type === 'progress') setState({ phase: 'running', progress: e.data.progress });
      if (e.data.type === 'done') {
        const result: SolveResult = e.data.result;
        setState({ phase: 'done', result });
        update((d) => ({ ...d, timetable: { placements: result.placements, createdAt: new Date().toISOString(), conflicts: result.conflicts } }));
        w.terminate();
        worker.current = null;
      }
    };
    w.postMessage({ type: 'solve', data, timeLimitMs: limitSec * 1000, seed: Math.floor(Math.random() * 1e9) });
  };
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setState({ phase: 'idle' });
  };

  const lessonCount = data.lessons.reduce((a, l) => a + l.perWeek, 0) + data.meetings.reduce((a, m) => a + m.perWeek, 0);

  return (
    <div className="tab-body narrow">
      <section className="launch">
        <h2>{data.timetable ? '時間割を作り直す' : '時間割を作る'}</h2>
        <p className="hint">次の条件をすべて守って、{lessonCount}コマ分を置きます。</p>
        <ul className="rules">
          <li>教員とクラスが同じ時限に重ならない</li>
          <li>勤務時間外に入れない</li>
          <li>固定したコマを守る</li>
          <li>同じ教科を1日に2回入れない</li>
          <li>会議の参加者に授業を入れない</li>
        </ul>
        <div className="btn-row">
          <label className="inline">
            最長
            <select value={limitSec} onChange={(e) => setLimitSec(Number(e.target.value))} disabled={state.phase === 'running'}>
              <option value={30}>30秒</option>
              <option value={60}>1分</option>
              <option value={180}>3分</option>
              <option value={600}>10分</option>
            </select>
          </label>
          {state.phase === 'running' ? (
            <button type="button" onClick={stop}>
              中止
            </button>
          ) : (
            <button type="button" className="primary big" onClick={run} disabled={lessonCount === 0}>
              {data.timetable ? '作り直す' : '作成する'}
            </button>
          )}
          {errors.length > 0 && state.phase !== 'running' && <span className="hint">点検で見つかった問題があるため、重なりが残る可能性があります。</span>}
        </div>
        {data.timetable && state.phase !== 'running' && <p className="hint">作り直すと、今の時間割は置き換わります。残したい場合は先に「ファイルに保存」してください。</p>}

        {state.phase === 'running' && (
          <div className="progress">
            <div className="spinner" aria-hidden />
            <span>
              作成中…
              {state.progress && `残りの重なり ${state.progress.bestConflicts}／経過 ${(state.progress.elapsedMs / 1000).toFixed(0)}秒`}
            </span>
          </div>
        )}
        {state.phase === 'done' && (
          <div className={`result ${state.result.conflicts === 0 ? 'ok' : 'bad'}`}>
            {state.result.conflicts === 0 ? (
              <p>
                <strong>できました。</strong>必ず守る条件をすべて満たしています（{(state.result.elapsedMs / 1000).toFixed(1)}秒）。
              </p>
            ) : (
              <>
                <p>
                  <strong>重なりが{state.result.details.length}か所残りました。</strong>
                  条件を見直すか、時間を延ばして作り直してください。
                </p>
                <ul>
                  {state.result.details.slice(0, 30).map((c, i) => (
                    <li key={i}>{describeConflict(c, data)}</li>
                  ))}
                </ul>
              </>
            )}
            <button type="button" className="primary" onClick={onShow}>
              時間割を見る
            </button>
          </div>
        )}
      </section>
      <section className="card">
        <h2>作成前の点検</h2>
        <p className="hint">
          教員{data.teachers.length}名、クラス{data.classes.length}、授業{data.lessons.length}件、会議{data.meetings.length}件（合計{lessonCount}コマ分）
        </p>
        {issues.length === 0 && <p className="ok-line">矛盾は見つかりませんでした。</p>}
        {errors.length > 0 && (
          <div className="issues error">
            <h3>このままでは組めません（{errors.length}件）</h3>
            <ul>
              {errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}
        {warnings.length > 0 && (
          <details className="issues warning">
            <summary>確認してください（{warnings.length}件）</summary>
            <ul>
              {warnings.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

    </div>
  );
}
