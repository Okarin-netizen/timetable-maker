import { useEffect, useRef, useState } from 'react';
import type { Importance, SchoolData } from '../model/types';
import { IMPORTANCE_WEIGHT } from '../model/types';
import { validate } from '../model/validate';
import type { ConflictInfo, SolveProgress, SolveResult } from '../solver/solver';
import type { SoftViolation } from '../solver/soft';
import { findSoftViolations } from '../solver/soft';
import { lockedCount, pruneLocks, withLocksAsFixed } from '../model/edit';
import { keepBeforeRegenerate } from '../model/drafts';
import { DraftsPanel } from './DraftsPanel';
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
  if (c.kind === 'room') {
    const r = data.rooms.find((x) => x.id === c.resourceId);
    return `${r?.name ?? '特別教室'}：${when}に${c.activityIds.length}つの授業が入り、使える数（${r?.capacity ?? '?'}）を超えています（${c.activityIds.map(what).join('、')}）。`;
  }
  if (c.kind === 'sameDay') return `${cl?.name}：${when}に同じ教科が2回入っています（${c.activityIds.map(what).join('、')}）。`;
  if (c.activityIds.length === 1) return `${t?.name}：${when}は勤務時間外ですが、${what(c.activityIds[0])}が入っています。`;
  return `${t?.name ?? cl?.name}：${when}に${c.activityIds.map(what).join('と')}が重なっています。`;
}

/** できれば守る条件の違反を、1行の文にする。 */
export function describeSoft(v: SoftViolation, data: SchoolData): string {
  const day = `${data.settings.days[v.day]}曜`;
  const t = data.teachers.find((x) => x.id === v.resourceId);
  const l = data.lessons.find((x) => x.id === v.resourceId);
  const lesson = l ? `${data.subjects.find((s) => s.id === l.subjectId)?.name ?? '?'}（${classesLabel(l.classIds, data)}）` : '';
  switch (v.kind) {
    case 'maxPerDay':
      return `${t?.name}：${day}の授業が上限（${data.soft.maxPerDay.limit}コマ）より${v.amount}コマ多い`;
    case 'maxConsecutive':
      return `${t?.name}：${day}に、上限（${data.soft.maxConsecutive.limit}コマ）を${v.amount}コマ超えて続けて授業`;
    case 'spread':
      return `${lesson}：${day}と${data.settings.days[v.day + 1]}曜の続いた日に入っている`;
    case 'prefer': {
      const pref = data.subjects.find((s) => s.id === l?.subjectId)?.prefer;
      return `${lesson}：${day}に${pref === 'am' ? '午後' : '午前'}の授業が${v.amount}コマ（希望は${pref === 'am' ? '午前' : '午後'}）`;
    }
    case 'teacherOff':
      return `${t?.name}：${day}の「できれば空けたいコマ」に授業が${v.amount}コマ`;
    case 'avoidPeriod':
      return `${lesson}：${day}に「入れない時限」の授業が${v.amount}コマ`;
  }
}

const SOFT_LABEL: Record<SoftViolation['kind'], string> = {
  maxPerDay: '教員の1日の授業数',
  maxConsecutive: '教員の連続授業',
  spread: '週の中で散らす',
  prefer: '教科の午前・午後',
  teacherOff: '教員のできれば空けたいコマ',
  avoidPeriod: '教科を入れない時限',
};

/** できれば守る条件の違反を、条件ごとにまとめて見せる。重要度の高い条件から並べ、件数の多い条件は畳んでおく。 */
export function SoftReport({ data, list, onPick }: { data: SchoolData; list: SoftViolation[]; onPick?: (v: SoftViolation) => void }) {
  if (list.length === 0) return <p className="ok-line">できれば守る条件も、すべて守れています。</p>;
  const groups = (Object.keys(SOFT_LABEL) as SoftViolation['kind'][])
    .map((k, order) => ({ k, order, weight: IMPORTANCE_WEIGHT[softImportance(data, k)], items: list.filter((v) => v.kind === k) }))
    .filter((g) => g.items.length)
    .sort((a, b) => b.weight - a.weight || a.items.length - b.items.length || a.order - b.order);
  return (
    <details className="issues soft">
      <summary>できれば守る条件で、守れなかったところが{list.length}か所あります</summary>
      {onPick && <p className="hint">行を押すと、時間割のそのコマを枠で示します。重要度の高い条件から並べています。</p>}
      {groups.map((g) => (
        <details key={g.k} className="soft-group" open={g.items.length <= 10}>
          <summary>
            {SOFT_LABEL[g.k]}（{g.items.length}か所・重要度{IMPORTANCE_LABEL[softImportance(data, g.k)]}）
          </summary>
          <ul>
            {g.items.slice(0, 60).map((v, i) => (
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
            {g.items.length > 60 && <li>ほか{g.items.length - 60}か所</li>}
          </ul>
        </details>
      ))}
    </details>
  );
}

const IMPORTANCE_LABEL: Record<Importance, string> = { low: '低', mid: '中', high: '高' };
/** 違反の種類ごとの重要度。 */
export function softImportance(data: SchoolData, k: SoftViolation['kind']): Importance {
  return data.soft[k].importance;
}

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
    w.onmessage = (e) => {
      if (e.data.type === 'progress') setState({ phase: 'running', progress: e.data.progress });
      if (e.data.type === 'done') {
        const result: SolveResult = e.data.result;
        setState({ phase: 'done', result });
        update((d) => ({ ...(d.timetable ? keepBeforeRegenerate(d) : d), timetable: pruneLocks({ placements: result.placements, createdAt: new Date().toISOString(), conflicts: result.conflicts, softPenalty: result.softPenalty, locked: useLocks ? d.timetable?.locked : undefined }) }));
        w.terminate();
        worker.current = null;
      }
    };
    w.postMessage({ type: 'solve', data: useLocks ? withLocksAsFixed(data, data.timetable) : data, timeLimitMs: limitSec * 1000, seed: Math.floor(Math.random() * 1e9) });
  };
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setState({ phase: 'idle' });
  };

  const softOn = (Object.keys(SOFT_LABEL) as SoftViolation['kind'][]).filter((k) => data.soft[k].on).map((k) => SOFT_LABEL[k]);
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
                    2 教員へ
                  </button>
                )}
              </li>
              <li className={data.classes.length ? 'done' : ''}>
                クラスを入れる（今 {data.classes.length}）
                {data.teachers.length > 0 && !data.classes.length && onGo && (
                  <button type="button" onClick={() => onGo('classes')}>
                    3 クラスへ
                  </button>
                )}
              </li>
              <li>
                授業を入れる（今 {data.lessons.length}件）
                {data.teachers.length > 0 && data.classes.length > 0 && onGo && (
                  <button type="button" onClick={() => onGo('lessons')}>
                    4 授業へ
                  </button>
                )}
              </li>
            </ol>
          </div>
        )}
        {softOn.length > 0 && <p className="hint">そのうえで、できれば守る条件（{softOn.join('、')}）の違反をできるだけ減らします。</p>}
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
        {nLocked > 0 && state.phase !== 'running' && (
          <label className="inline keep-locked">
            <input type="checkbox" checked={keepLocked} onChange={(e) => setKeepLocked(e.target.checked)} />
            時間割の画面で固定した{nLocked}コマは動かさず、残りだけを作り直す
          </label>
        )}
        {data.timetable && state.phase !== 'running' && <p className="hint">作り直すと、今の時間割は「作り直す前」の案として下の一覧に残ります。戻したいときは、案の一覧で「この案にする」を押してください。</p>}

        {state.phase === 'running' && (
          <div className="progress">
            <div className="spinner" aria-hidden />
            <span>
              作成中…
              {state.progress &&
                (state.progress.phase === 'hard'
                  ? `重なりをなくしています。残り ${state.progress.bestConflicts}／経過 ${(state.progress.elapsedMs / 1000).toFixed(0)}秒`
                  : `重なりはなくなりました。できれば守る条件を整えています（違反の点数 ${state.progress.softPenalty}）／経過 ${(state.progress.elapsedMs / 1000).toFixed(0)}秒`)}
            </span>
          </div>
        )}
        {state.phase === 'done' && (
          <div className={`result ${state.result.conflicts === 0 ? 'ok' : 'bad'}`}>
            {state.result.conflicts === 0 ? (
              <>
              <p>
                <strong>できました。</strong>必ず守る条件をすべて満たしています（{(state.result.elapsedMs / 1000).toFixed(1)}秒）。
              </p>
              <SoftReport data={data} list={doneSoft} />
              </>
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
      <DraftsPanel data={data} update={update} />
      <section className="card">
        <h2>作成前の点検</h2>
        <p className="hint">
          教員{data.teachers.length}名、クラス{data.classes.length}、授業{data.lessons.length}件、会議{data.meetings.length}件（合計{lessonCount}コマ分）
        </p>
        {issues.length === 0 && lessonCount > 0 && <p className="ok-line">矛盾は見つかりませんでした。</p>}
        {lessonCount === 0 && <p className="hint">授業を入れると、ここで週の時数の過不足などを点検します。</p>}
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
