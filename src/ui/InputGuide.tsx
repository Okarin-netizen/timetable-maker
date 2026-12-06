// はじめての入力の案内。基本設定から自動作成までの画面の上に、その画面ですることと例を1つずつ出す。
// 工程の一覧は左の目次と同じなのでここには出さない（ver0.11.1）。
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
  const check = done && step.check ? step.check(data) : null;
  return (
    <section className="input-guide no-print" aria-label="入力の案内">
      <div className="ig-head">
        <strong>
          {`${step.no}\u3000${step.label}ですること`}
        </strong>
        <button type="button" className="link-btn ig-close" onClick={onClose}>
          案内を閉じる
        </button>
      </div>
      <p className="ig-todo">
        {step.todo}
        {step.optional && <span className="ig-opt">（なくてもかまいません）</span>}
      </p>
      <p className="ig-example">
        例：{step.example}
      </p>
      <div className="ig-nav">
        {prev && (
          <button type="button" onClick={() => onGo(prev.tab)}>
            ← {prev.no} {prev.label}へ戻る
          </button>
        )}
        <span className={`ig-state ${done && !check ? 'ok' : ''}`}>{check ? check : done ? (step.optional && !step.done(data) ? '' : step.tab === 'generate' ? '時間割ができました' : 'この画面は入力済みです') : step.optional ? '' : step.tab === 'generate' ? 'まだ作っていません。「作成する」を押してください' : 'まだ入っていません'}</span>
        {next ? (
          <button type="button" className={(done && !check) || step.optional ? 'primary' : ''} onClick={() => onGo(next.tab)}>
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
