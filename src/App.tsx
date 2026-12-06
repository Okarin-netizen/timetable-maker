import { useCallback, useEffect, useRef, useState } from 'react';
import type { SchoolData } from './model/types';
import { emptyData } from './model/defaults';
import { LARGE_SAMPLE, SMALL_SAMPLE, makeSample } from './model/sample';
import { describeSaveAge, downloadJson, loadLocal, loadMarks, markChanged, markFileSaved, normalize, saveLocal } from './state/storage';
import { Welcome } from './ui/Welcome';
import { InputGuide } from './ui/InputGuide';
import { DayChangeTab } from './ui/DayChangeTab';
import { GUIDE_STEPS } from './ui/guideSteps';
import type { GuideTab } from './ui/guideSteps';
import { SettingsTab } from './ui/SettingsTab';
import { TeachersTab } from './ui/TeachersTab';
import { ClassesTab } from './ui/ClassesTab';
import { LessonsTab } from './ui/LessonsTab';
import { MeetingsTab } from './ui/MeetingsTab';
import { ConditionsTab } from './ui/ConditionsTab';
import { GenerateTab } from './ui/GenerateTab';
import { TimetableTab } from './ui/TimetableTab';
import { AboutPage } from './ui/AboutPage';
import { GuidePage } from './ui/GuidePage';
import { VERSION } from './about';
import './ui/extra.css';
import type { Update } from './ui/common';

type Tab = 'about' | 'guide' | 'settings' | 'teachers' | 'classes' | 'lessons' | 'meetings' | 'conditions' | 'generate' | 'timetable' | 'changes';
const TABS: [Tab, string][] = [
  ['settings', '基本設定'],
  ['teachers', '教員'],
  ['classes', 'クラス'],
  ['lessons', '授業'],
  ['meetings', '会議'],
  ['conditions', '条件'],
  ['generate', '自動作成'],
  ['timetable', '時間割'],
  ['changes', '授業変更'],
];

/** 目次の番号。校内の文書と同じく漢数字で振る。 */
const KANJI_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const GUIDE_KEY = 'timetable-maker:input-guide';

export default function App() {
  const [data, setData] = useState<SchoolData>(() => loadLocal());
  // 入力済みのデータがあれば時間割の画面から、なければ基本設定から始める
  const [tab, setTab] = useState<Tab>(() => (data.teachers.length ? 'timetable' : 'settings'));
  const [saved, setSaved] = useState<'ok' | 'fail'>('ok');
  const fileRef = useRef<HTMLInputElement>(null);
  const [marks, setMarks] = useState(() => loadMarks());
  const [welcomeClosed, setWelcomeClosed] = useState(false);
  // 入力の案内：閉じたかどうかはこのパソコンに覚えておく。時間割がまだないときは、はじめから出す
  const [guideOff, setGuideOff] = useState(() => {
    try {
      const v = localStorage.getItem(GUIDE_KEY);
      return v ? v === 'off' : !!data.timetable;
    } catch {
      return !!data.timetable;
    }
  });
  const setGuide = (off: boolean) => {
    setGuideOff(off);
    try {
      localStorage.setItem(GUIDE_KEY, off ? 'off' : 'on');
    } catch {
      /* 覚えておけなくても、この間は従う */
    }
  };
  const guideTab = GUIDE_STEPS.some((g) => g.tab === tab) ? (tab as GuideTab) : null;
  // 読み込んだ直後のデータは「変更」として数えない
  const loadedRef = useRef<SchoolData | null>(data);

  // ブラウザ内へ自動保存
  useEffect(() => {
    const id = setTimeout(() => setSaved(saveLocal(data) ? 'ok' : 'fail'), 300);
    if (loadedRef.current === data) loadedRef.current = null;
    else {
      markChanged();
      setMarks(loadMarks());
    }
    return () => clearTimeout(id);
  }, [data]);

  const update: Update = useCallback((fn) => setData((d) => fn(d)), []);

  const hasData = !!(data.teachers.length || data.classes.length || data.lessons.length || data.meetings.length);
  const replace = (next: SchoolData, message: string, fromFile = false, goTo?: Tab) => {
    if (hasData && !confirm(`${message}\n今のデータは置き換わります。必要なら先に「ファイルに保存」してください。続けますか。`)) return false;
    if (fromFile) {
      loadedRef.current = next;
      markFileSaved();
      markChanged(new Date(Date.now() - 2000));
      setMarks(loadMarks());
    }
    setData(next);
    setWelcomeClosed(true);
    setTab(goTo ?? (next.teachers.length ? 'teachers' : 'settings'));
    return true;
  };

  const openFile = async (f: File) => {
    try {
      const next = normalize(JSON.parse(await f.text()));
      const summary = `学校名：${next.settings.schoolName || '未設定'}、教員${next.teachers.length}名、クラス${next.classes.length}、授業${next.lessons.length}件${next.timetable ? '、時間割あり' : ''}`;
      replace(next, `「${f.name}」を開きます。\n（${summary}）`, true);
    } catch (e) {
      alert(`ファイルを開けませんでした。${e instanceof Error ? e.message : ''}`);
    }
  };

  const counts: Partial<Record<Tab, number>> = {
    teachers: data.teachers.length,
    classes: data.classes.length,
    lessons: data.lessons.length,
    meetings: data.meetings.length,
  };
  const saveAge = describeSaveAge(marks, hasData);
  const current = TABS.find(([k]) => k === tab) ?? (tab === 'guide' ? (['guide', '使い方'] as [Tab, string]) : (['about', 'このアプリについて'] as [Tab, string]));

  return (
    <div className="app">
      <aside className="rail no-print">
        <div className="brand">
          <h1>時間割づくり</h1>
          <p>{data.settings.schoolName || '学校名は未設定'}</p>
        </div>
        <p className="toc-head" aria-hidden>
          目次
        </p>
        <nav className="steps" role="tablist" aria-label="作成の手順">
          {TABS.map(([k, label], i) => (
            <button type="button" role="tab" key={k} aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              <span className="step-no" aria-label={`${i + 1}`}>
                {KANJI_NUM[i] ?? i + 1}
              </span>
              <span className="step-label">{label}</span>
              {counts[k] !== undefined && <span className="step-count">{counts[k]}</span>}
              {k === 'timetable' && data.timetable && <span className={`step-mark ${data.timetable.conflicts ? 'bad' : 'ok'}`}>{data.timetable.conflicts ? '重なり' : '済'}</span>}
            </button>
          ))}
        </nav>
        <div className="rail-foot">
          <button
            type="button"
            className="rail-btn"
            onClick={() => {
              downloadJson(data);
              setMarks(loadMarks());
            }}
          >
            ファイルに保存
          </button>
          {saveAge.text && (
            <p className={`save-age ${saveAge.warn ? 'warn' : ''}`} title="データはこのパソコンのブラウザの中にあります。ブラウザの閲覧データを消すと消えることがあるので、ときどき「ファイルに保存」してください">
              {saveAge.text}
            </p>
          )}
          {saveAge.warn && <p className="save-why">データはこのブラウザの中だけにあります。控えをファイルに保存してください。</p>}
          <button type="button" className="rail-btn" onClick={() => fileRef.current?.click()}>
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
            className="rail-select"
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'small') replace(makeSample(SMALL_SAMPLE), 'サンプル（14クラス・教員30名）を読み込みます。', false, 'generate');
              if (v === 'large') replace(makeSample(LARGE_SAMPLE), 'サンプル（40クラス・教員80名）を読み込みます。', false, 'generate');
            }}
            aria-label="サンプルを開く"
          >
            <option value="">サンプルを開く…</option>
            <option value="small">サンプル：14クラス・教員30名</option>
            <option value="large">サンプル：40クラス・教員80名</option>
          </select>
          {hasData && (
            <button type="button" className="rail-link" onClick={() => replace(emptyData(), '新しく作り始めます（入力したものはすべて消えます）。')}>
              新しく作る（データを空にする）
            </button>
          )}
          <p className={`save-state ${saved}`} title="データはこのパソコンのブラウザの中だけに保存され、外部には送られません">
            {saved === 'ok' ? 'このパソコンに自動保存済み' : '自動保存できませんでした'}
          </p>
          {guideOff && (
            <button
              type="button"
              className="about-link"
              onClick={() => {
                setGuide(false);
                if (!guideTab) setTab('settings');
              }}
            >
              入力の案内を出す
            </button>
          )}
          <button type="button" className={`about-link ${tab === 'guide' ? 'on' : ''}`} onClick={() => setTab('guide')}>
            使い方（操作の手引き）
          </button>
          <button type="button" className={`about-link ${tab === 'about' ? 'on' : ''}`} onClick={() => setTab('about')}>
            このアプリについて（ver {VERSION}）
          </button>
        </div>
      </aside>
      <main>
        <h2 className="page-title no-print">{current[1]}</h2>
        {tab === 'settings' && !hasData && !welcomeClosed && (
          <Welcome
            onSample={() => replace(makeSample(SMALL_SAMPLE), '', false, 'generate')}
            onNew={() => setWelcomeClosed(true)}
            onOpen={() => fileRef.current?.click()}
          />
        )}
        {guideTab && !guideOff && !(tab === 'settings' && !hasData && !welcomeClosed) && <InputGuide data={data} tab={guideTab} onGo={setTab} onClose={() => setGuide(true)} />}
        {tab === 'settings' && <SettingsTab data={data} update={update} />}
        {tab === 'teachers' && <TeachersTab data={data} update={update} />}
        {tab === 'classes' && <ClassesTab data={data} update={update} />}
        {tab === 'lessons' && <LessonsTab data={data} update={update} />}
        {tab === 'meetings' && <MeetingsTab data={data} update={update} />}
        {tab === 'conditions' && <ConditionsTab data={data} update={update} />}
        {tab === 'generate' && <GenerateTab data={data} update={update} onShow={() => setTab('timetable')} onGo={setTab} />}
        {tab === 'about' && <AboutPage />}
        {tab === 'guide' && <GuidePage />}
        {tab === 'timetable' && <TimetableTab data={data} update={update} onGoGenerate={() => setTab('generate')} />}
        {tab === 'changes' && <DayChangeTab data={data} onGoGenerate={() => setTab('generate')} />}
      </main>
    </div>
  );
}
