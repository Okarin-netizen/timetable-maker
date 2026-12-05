// 先生に配る「時間割の希望調査」の用紙（A4縦、1人1枚）。
// 来られないコマに ×、できれば授業を入れたくないコマに △ を書いてもらい、教員の画面の「勤務」に写す。
import { useState } from 'react';
import type { SchoolData } from '../model/types';
import { MultiPick } from './MultiPick';

export function SurveySheet({ data, onClose }: { data: SchoolData; onClose: () => void }) {
  const s = data.settings;
  const [teacherIds, setTeacherIds] = useState(() => data.teachers.map((t) => t.id));
  const [due, setDue] = useState('');
  const [showNow, setShowNow] = useState(true);
  const [blank, setBlank] = useState(false);
  const teacherItems = data.teachers.map((t) => ({ id: t.id, label: t.name, group: t.group || '（学年団なし）' }));
  const maxP = Math.max(1, ...s.periodsPerDay);
  const people = blank ? [null] : data.teachers.filter((t) => teacherIds.includes(t.id));

  return (
    <div className="survey-view">
      <style>{'@page { size: A4 portrait; margin: 14mm; }'}</style>
      <div className="survey-controls no-print">
        <label className="inline">
          <input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} />
          名前のない用紙を1枚
        </label>
        {!blank && (
          <div className="survey-pick">
            <MultiPick items={teacherItems} value={teacherIds} onChange={setTeacherIds} placeholder="先生を選ぶ" />
          </div>
        )}
        <label className="inline">
          提出期限
          <input value={due} onChange={(e) => setDue(e.target.value)} placeholder="例：3月20日（金）" aria-label="提出期限" />
        </label>
        {!blank && (
          <label className="inline" title="教員の画面で入れてある × と △ を、薄く印刷しておきます。先生には直すところだけ書いてもらえます">
            <input type="checkbox" checked={showNow} onChange={(e) => setShowNow(e.target.checked)} />
            今の入力を薄く出す
          </label>
        )}
        <span className="spacer" />
        <span className="survey-count">{people.length}枚</span>
        <button type="button" onClick={onClose}>
          閉じる
        </button>
        <button type="button" className="primary" onClick={() => window.print()} disabled={people.length === 0}>
          印刷
        </button>
      </div>
      <p className="hint no-print">A4縦に1人1枚で印刷します。集めた用紙の × と △ は、教員の画面の「勤務」の表に写してください。</p>
      <div className="survey-pages">
        {people.map((t) => {
          const off = new Set(showNow && t ? t.unavailable : []);
          const pref = new Set(showNow && t ? t.preferOff ?? [] : []);
          return (
            <section className="survey-page" key={t?.id ?? 'blank'}>
              <header className="survey-head">
                <h2>{s.schoolName ? `${s.schoolName}\u3000` : ''}時間割の希望調査</h2>
                <div className="survey-meta">
                  <span>
                    氏名<b>{t ? `${t.name} 先生` : ''}</b>
                  </span>
                  <span>
                    提出期限<b>{due}</b>
                  </span>
                </div>
              </header>
              <p className="survey-lead">
                勤務できない（来られない）コマに <b>×</b>、できれば授業を入れたくないコマ（研修日・通院など）に <b>△</b> を書いて、時間割係へ出してください。
                {t && showNow && (off.size > 0 || pref.size > 0) ? '薄く印刷してある印は、今わかっている分です。違っていれば直してください。' : ''}
              </p>
              <table className="survey-grid">
                <thead>
                  <tr>
                    <th aria-label="時限"></th>
                    {s.days.map((d, i) => (
                      <th key={i}>{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: maxP }, (_, p) => (
                    <tr key={p}>
                      <th>{p + 1}</th>
                      {s.days.map((_, d) => {
                        if (p >= s.periodsPerDay[d]) return <td key={d} className="none" />;
                        const k = `${d}-${p}`;
                        return <td key={d}>{off.has(k) ? <span className="now">×</span> : pref.has(k) ? <span className="now">△</span> : null}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="survey-free">
                <h3>そのほかの希望</h3>
                <p>続けて入れてほしくない授業、空けてほしい曜日、学年・学級の事情など</p>
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="rule" />
                ))}
              </div>
              <footer className="survey-foot">
                <span>{'受け付けた日\u3000\u3000\u3000月\u3000\u3000\u3000日'}</span>
                <span>時間割係</span>
              </footer>
            </section>
          );
        })}
      </div>
    </div>
  );
}
