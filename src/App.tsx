import { useCallback, useEffect, useRef, useState } from 'react';
import type { SchoolData } from './model/types';
import { emptyData } from './model/defaults';
import { LARGE_SAMPLE, SMALL_SAMPLE, makeSample } from './model/sample';
import { downloadJson, loadLocal, normalize, saveLocal } from './state/storage';
import { SettingsTab } from './ui/SettingsTab';
import { TeachersTab } from './ui/TeachersTab';
import { ClassesTab } from './ui/ClassesTab';
import { LessonsTab } from './ui/LessonsTab';
import { MeetingsTab } from './ui/MeetingsTab';
import { GenerateTab } from './ui/GenerateTab';
import { TimetableTab } from './ui/TimetableTab';
import type { Update } from './ui/common';

type Tab = 'settings' | 'teachers' | 'classes' | 'lessons' | 'meetings' | 'generate' | 'timetable';
const TABS: [Tab, string][] = [
  ['settings', '基本設定'],
  ['teachers', '教員'],
  ['classes', 'クラス'],
  ['lessons', '授業'],
  ['meetings', '会議'],
  ['generate', '自動作成'],
  ['timetable', '時間割'],
];

export default function App() {
  const [data, setData] = useState<SchoolData>(() => loadLocal());
  const [tab, setTab] = useState<Tab>(() => (loadLocal().teachers.length ? 'timetable' : 'settings'));
  const [saved, setSaved] = useState<'ok' | 'fail'>('ok');
  const fileRef = useRef<HTMLInputElement>(null);

  // ブラウザ内へ自動保存
  useEffect(() => {
    const id = setTimeout(() => setSaved(saveLocal(data) ? 'ok' : 'fail'), 300);
    return () => clearTimeout(id);
  }, [data]);

  const update: Update = useCallback((fn) => setData((d) => fn(d)), []);

  const replace = (next: SchoolData, message: string) => {
    const hasData = data.teachers.length || data.classes.length || data.lessons.length;
    if (hasData && !confirm(`${message}\n今のデータは置き換わります。必要なら先に「ファイルに保存」してください。続けますか。`)) return;
    setData(next);
    setTab(next.teachers.length ? 'teachers' : 'settings');
  };

  const openFile = async (f: File) => {
    try {
      const next = normalize(JSON.parse(await f.text()));
      replace(next, `「${f.name}」を開きます。`);
    } catch (e) {
      alert(`ファイルを開けませんでした。${e instanceof Error ? e.message : ''}`);
    }
  };

  return (
    <div className="app">
      <header className="app-head no-print">
        <div className="brand">
          <span className="logo" aria-hidden>
            時
          </span>
          <div>
            <h1>時間割づくり</h1>
            <p>{data.settings.schoolName || '学校名は「基本設定」で入力'}</p>
          </div>
        </div>
        <div className="head-actions">
          <span className={`save-state ${saved}`} title="データはこのパソコンのブラウザの中だけに保存され、外部には送られません">
            {saved === 'ok' ? 'このパソコンに自動保存済み' : '自動保存できませんでした'}
          </span>
          <button type="button" onClick={() => downloadJson(data)}>
            ファイルに保存
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}>
            ファイルを開く
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) openFile(f);
              e.target.value = '';
            }}
          />
          <select
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'small') replace(makeSample(SMALL_SAMPLE), 'サンプル（14クラス・教員30名）を読み込みます。');
              if (v === 'large') replace(makeSample(LARGE_SAMPLE), 'サンプル（40クラス・教員80名）を読み込みます。');
              if (v === 'new') replace(emptyData(), '新しく作り始めます。');
            }}
            aria-label="サンプルと新規作成"
          >
            <option value="">サンプル・新規…</option>
            <option value="small">サンプル：14クラス・教員30名</option>
            <option value="large">サンプル：40クラス・教員80名</option>
            <option value="new">空のデータから始める</option>
          </select>
        </div>
      </header>
      <nav className="tabs no-print" role="tablist">
        {TABS.map(([k, label], i) => (
          <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <span className="step">{i + 1}</span>
            {label}
            {k === 'teachers' && <span className="count">{data.teachers.length}</span>}
            {k === 'classes' && <span className="count">{data.classes.length}</span>}
            {k === 'lessons' && <span className="count">{data.lessons.length}</span>}
            {k === 'meetings' && <span className="count">{data.meetings.length}</span>}
          </button>
        ))}
      </nav>
      <main>
        {tab === 'settings' && <SettingsTab data={data} update={update} />}
        {tab === 'teachers' && <TeachersTab data={data} update={update} />}
        {tab === 'classes' && <ClassesTab data={data} update={update} />}
        {tab === 'lessons' && <LessonsTab data={data} update={update} />}
        {tab === 'meetings' && <MeetingsTab data={data} update={update} />}
        {tab === 'generate' && <GenerateTab data={data} update={update} onShow={() => setTab('timetable')} />}
        {tab === 'timetable' && <TimetableTab data={data} />}
      </main>
    </div>
  );
}
