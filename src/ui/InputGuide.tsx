// はじめての入力の案内。基本設定から自動作成までの画面の上に、その画面ですることと例を1つずつ出す。
// 時間割ができるまでは出しておき、「案内を閉じる」で消せる（左下の「入力の案内を出す」でまた出せる）。
import type { SchoolData } from '../model/types';
import { GUIDE_STEPS } from './guideSteps';
import type { GuideTab } from './guideSteps';

export function InputGuide({ data, tab, onGo, onClose }: { data: SchoolData; tab: GuideTab; onGo: (t: GuideTab | 'timetable') => void; onClose: () => void }) {
  const i = GUIDE_STEPS.findIndex((s) => s.tab === tab);
  const step = GUIDE_STEPS[i];
  const next = GUIDE_STEPS[i + 1];
  const prev = GUIDE_STEPS[i - 1];
  const done = step.done(data);
  return (
    <section className="input-guide no-print" aria-label="入力の案内">
      <div className="ig-head">
        <strong>入力の案内</strong>
        <ol className="ig-steps">
          {GUIDE_STEPS.map((s) => (
            <li key={s.tab} className={`${s.tab === tab ? 'on' : ''} ${s.done(data) && !s.optional ? 'done' : ''}`}>
              <button type="button" onClick={() => onGo(s.tab)} title={s.label}>
                {s.no}
                <span className="ig-label">{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="link-btn ig-close" onClick={onClose}>
          案内を閉じる
        </button>
      </div>
      <p className="ig-todo">
        <span className="ig-no">{step.no}</span>
        {step.todo}
        {step.optional && <span className="ig-opt">（なくてもかまいません）</span>}
      </p>
      <p className="ig-example">
        <span>例</span>
        {step.example}
      </p>
      <div className="ig-nav">
        {prev && (
          <button type="button" onClick={() => onGo(prev.tab)}>
            ← {prev.no} {prev.label}へ戻る
          </button>
        )}
        <span className={`ig-state ${done ? 'ok' : ''}`}>{done ? (step.optional && !step.done(data) ? '' : step.tab === 'generate' ? '時間割ができました' : 'この画面は入力済みです') : step.optional ? '' : 'まだ入っていません'}</span>
        {next ? (
          <button type="button" className={done || step.optional ? 'primary' : ''} onClick={() => onGo(next.tab)}>
            次へ：{next.no} {next.label} →
          </button>
        ) : (
          data.timetable && (
            <button type="button" className="primary" onClick={() => onGo('timetable')}>
              八 時間割を見る →
            </button>
          )
        )}
      </div>
    </section>
  );
}
