import { useEffect, useRef, useState } from 'react';
import { validate } from '../model/validate';
import type { SolveProgress, SolveResult } from '../solver/solver';
import type { WorkerReply, WorkerRequest } from '../solver/worker';
import { findSoftViolations } from '../solver/soft';
import { lockedCount, pruneLocks, withLocksAsFixed } from '../model/edit';
import { keepBeforeRegenerate } from '../model/drafts';
import { DraftsPanel } from './DraftsPanel';
import SolverWorker from '../solver/worker?worker&inline';
import type { TabProps } from './common';
import { SOFT_KINDS, SOFT_LABEL, describeConflict } from './describe';
import { SoftReport } from './SoftReport';

type State =
  | { phase: 'idle' }
  | { phase: 'running'; progress?: SolveProgress }
  | { phase: 'done'; result: SolveResult }
  | { phase: 'failed'; message: string };

export function GenerateTab({ data, update, onShow, onGo }: TabProps & { onShow: () => void; onGo?: (tab: 'teachers' | 'classes' | 'lessons') => void }) {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const [limitSec, setLimitSec] = useState(60);
  const nLocked = lockedCount(data.timetable);
  const [keepLocked, setKeepLocked] = useState(true);
  const useLocks = keepLocked && nLocked > 0;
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
    const finish = () => {
      w.terminate();
      worker.current = null;
    };
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data;
      if (msg.type === 'progress') setState({ phase: 'running', progress: msg.progress });
      if (msg.type === 'done') {
        const result = msg.result;
        setState({ phase: 'done', result });
        update((d) => ({
          ...(d.timetable ? keepBeforeRegenerate(d) : d),
          timetable: pruneLocks({ placements: result.placements, createdAt: new Date().toISOString(), conflicts: result.conflicts, softPenalty: result.softPenalty, locked: useLocks ? d.timetable?.locked : undefined }),
        }));
        finish();
      }
    };
    // 作成の途中で止まったときに、「作成中」のまま動かなくならないようにする
    w.onerror = (e) => {
      e.preventDefault();
      setState({ phase: 'failed', message: e.message || '原因がわからないエラー' });
      finish();
    };
    const request: WorkerRequest = { type: 'solve', data: useLocks ? withLocksAsFixed(data, data.timetable) : data, timeLimitMs: limitSec * 1000, seed: Math.floor(Math.random() * 1e9) };
    w.postMessage(request);
  };
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setState({ phase: 'idle' });
  };

  const softOn = SOFT_KINDS.filter((k) => data.soft[k].on).map((k) => SOFT_LABEL[k]);
  const doneSoft = state.phase === 'done' ? findSoftViolations(data, state.result.placements).list : [];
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
          {data.rooms.length > 0 && <li>特別教室の数を超えない</li>}
          {data.lessons.some((l) => l.doubles) && <li>2時間続きを続いた2コマに置く</li>}
        </ul>
        {lessonCount === 0 && (
          <div className="next-steps">
            <p>
              <strong>まだ作れません。</strong>次の順に入力してください。
            </p>
            <ol>
              <li className={data.teachers.length ? 'done' : ''}>
                教員を入れる（今 {data.teachers.length}名）
                {!data.teachers.length && onGo && (
                  <button type="button" onClick={() => onGo('teachers')}>
                    二 教員へ
                  </button>
                )}
              </li>
              <li className={data.classes.length ? 'done' : ''}>
                クラスを入れる（今 {data.classes.length}）
                {data.teachers.length > 0 && !data.classes.length && onGo && (
                  <button type="button" onClick={() => onGo('classes')}>
                    三 クラスへ
                  </button>
                )}
              </li>
              <li>
                授業を入れる（今 {data.lessons.length}件）
                {data.teachers.length > 0 && data.classes.length > 0 && onGo && (
                  <button type="button" onClick={() => onGo('lessons')}>
                    四 授業へ
                  </button>
                )}
              </li>
            </ol>
          </div>
        )}
        {softOn.length > 0 && <p className="hint">そのうえで、条件の画面の「できれば守る条件」（{softOn.join('、')}）をなるべく守ります。</p>}
        <div className="btn-row">
          <label className="inline">
            かける時間（最長）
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
            <button type="button" className={data.timetable ? 'big' : 'primary big'} onClick={run} disabled={lessonCount === 0}>
              {data.timetable ? '作り直す' : '作成する'}
            </button>
          )}
          {lessonCount === 0 && state.phase !== 'running' && <span className="hint">授業がまだないので押せません。上の順に入力してください。</span>}
          {errors.length > 0 && state.phase !== 'running' && <span className="hint">下の「このままでは組めません」を直さないと、重なりが残ります。</span>}
          {errors.length === 0 && warnings.length > 0 && state.phase !== 'running' && <span className="hint">確かめてほしいことが{warnings.length}件あります（この画面の下の「作成前の点検」）。</span>}
        </div>
        {nLocked > 0 && state.phase !== 'running' && (
          <label className="inline keep-locked">
            <input type="checkbox" checked={keepLocked} onChange={(e) => setKeepLocked(e.target.checked)} />
            時間割の画面で固定した{nLocked}コマは動かさず、残りだけを作り直す
          </label>
        )}
        {data.timetable && state.phase !== 'running' && (
          <p className="hint">
            今の時間割は「作り直す前」の案として下に残ります。
            {nLocked > 0 && !keepLocked && '手で動かしたコマも置き直されます。残したいときは、上の「残りだけを作り直す」に印を付けてください。'}
          </p>
        )}

        {state.phase === 'running' && (
          <div className="progress">
            <div className="spinner" aria-hidden />
            <span>
              作成中…
              {state.progress &&
                (state.progress.phase === 'hard'
                  ? `重なりを減らしています（残り ${state.progress.bestConflicts}か所）／経過 ${(state.progress.elapsedMs / 1000).toFixed(0)}秒`
                  : `重なりはなくなりました。できれば守る条件を守れるように直しています（点数 ${state.progress.softPenalty}。0に近いほどよい）／経過 ${(state.progress.elapsedMs / 1000).toFixed(0)}秒`)}
            </span>
          </div>
        )}
        {state.phase === 'failed' && (
          <div className="result bad">
            <p>
              <strong>作成の途中で止まりました。</strong>今の時間割はそのままです。もう一度「{data.timetable ? '作り直す' : '作成する'}」を押してください。（{state.message}）
            </p>
          </div>
        )}
        {state.phase === 'done' && (
          <div className={`result ${state.result.conflicts === 0 ? 'ok' : 'bad'}`}>
            {state.result.conflicts === 0 ? (
              <>
              <p>
                <strong>できました。</strong>重なりはありません（{(state.result.elapsedMs / 1000).toFixed(1)}秒）。
              </p>
              <SoftReport data={data} list={doneSoft} />
              </>
            ) : (
              <>
                <p>
                  <strong>重なりが{state.result.details.length}か所残りました。</strong>
                  「かける時間」を延ばして作り直すか、下の「作成前の点検」と条件を見直してください。
                </p>
                <ul>
                  {state.result.details.slice(0, 30).map((c, i) => (
                    <li key={i}>{describeConflict(c, data)}</li>
                  ))}
                </ul>
              </>
            )}
            <button type="button" className="primary big" onClick={onShow}>
              時間割を見る
            </button>
          </div>
        )}
      </section>
      <DraftsPanel data={data} update={update} />
      <section className="card">
        <h2>作成前の点検</h2>
        <p className="hint">
          教員{data.teachers.length}名、クラス{data.classes.length}、授業{data.lessons.length}件、会議{data.meetings.length}件（合計{lessonCount}コマ分）
        </p>
        {issues.length === 0 && lessonCount > 0 && <p className="ok-line">問題は見つかりませんでした。</p>}
        {lessonCount === 0 && <p className="hint">授業を入れると、ここで週の時数の過不足などを確かめます。</p>}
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
          <details className="issues warning" open={warnings.length <= 10}>
            <summary>確かめてください（{warnings.length}件。このままでも作れます）</summary>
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
