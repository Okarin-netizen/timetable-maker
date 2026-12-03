// 教員別・クラス別の時間割を名刺サイズ（91×55mm）のカードにして、A4縦に10面ずつ並べて印刷する。
// 並べ方は市販の名刺用紙（A4・10面、上下11mm・左右14mm の余白）に合わせてあるので、
// ミシン目入りの用紙にそのまま印刷でき、普通紙なら切り取り線で切れる。
import { useMemo, useState } from 'react';
import type { SchoolData } from '../model/types';
import type { CellEntry, CellIndex } from './cells';
import { cellKey, lessonCount, sortClasses } from './cells';
import { MultiPick } from './MultiPick';

type Kind = 'teacher' | 'class';

/** 1枚の用紙に並ぶカードの数（2列×5段）。 */
const CARDS_PER_SHEET = 10;
/** 1人・1クラスあたりの枚数の上限（クラスの生徒全員に配る分まで）。 */
const MAX_COPIES = 50;

/** 時限の数から、1時限の行の高さ（mm）を決める。カードの中の表の高さ 41.5mm から見出し行 4mm を引いて割る。 */
const cardRowMm = (periods: number) => (41.5 - 4) / Math.max(periods, 1);

interface CardData {
  key: string;
  title: string;
  /** 題の右に小さく出す（教員は時数）。 */
  note?: string;
  ownerId: string;
  kind: Kind;
}

/** 1つのコマに出す2段の文字。上段を太く、下段を小さく出す。会議は名前を上段に出す。 */
function cellText(entries: CellEntry[] | undefined): { main: string; sub: string } {
  if (!entries || entries.length === 0) return { main: '', sub: '' };
  if (entries.length > 1) return { main: entries.map((e) => e.top || e.bottom).join('/'), sub: '重なり' };
  const e = entries[0];
  return e.top ? { main: e.top, sub: e.bottom } : { main: e.bottom, sub: '' };
}

function Card({ card, data, idx }: { card: CardData; data: SchoolData; idx: CellIndex }) {
  const s = data.settings;
  const maxP = Math.max(...s.periodsPerDay);
  const off = card.kind === 'teacher' ? new Set(data.teachers.find((t) => t.id === card.ownerId)?.unavailable ?? []) : new Set<string>();
  const map = card.kind === 'teacher' ? idx.byTeacher : idx.byClass;
  return (
    <div className="biz-card" style={{ '--row': `${cardRowMm(maxP)}mm`, '--days': s.days.length } as React.CSSProperties}>
      <div className="card-head">
        <strong>{card.title}</strong>
        {card.note && <span className="card-note">{card.note}</span>}
        <span className="card-school">{s.schoolName}</span>
      </div>
      <table className={`card-table ${maxP >= 8 ? 'one-line' : ''}`}>
        <thead>
          <tr>
            <th className="card-p" aria-label="時限"></th>
            {s.days.map((d, i) => (
              <th key={i}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: maxP }, (_, p) => (
            <tr key={p}>
              <th className="card-p">{p + 1}</th>
              {s.days.map((_, d) => {
                if (p >= s.periodsPerDay[d]) return <td key={d} className="none" />;
                const pos = { day: d, period: p };
                const entries = map.get(cellKey(card.ownerId, pos));
                const { main, sub } = cellText(entries);
                const cls = [off.has(`${d}-${p}`) ? 'off' : '', entries && entries.length > 1 ? 'clash' : '', entries?.[0]?.meeting ? 'meeting' : ''].filter(Boolean).join(' ');
                return (
                  <td key={d} className={cls || undefined}>
                    {main && <span className="card-main">{main}</span>}
                    {sub && <span className="card-sub">{sub}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 時間割の画面の「名刺サイズ」。誰の分を何枚印刷するかを選び、A4の用紙に並べた見本を出す。 */
export function CardSheet({ data, idx }: { data: SchoolData; idx: CellIndex }) {
  const [kind, setKind] = useState<Kind>('teacher');
  const sortedClasses = useMemo(() => sortClasses(data.classes), [data.classes]);
  const [teacherIds, setTeacherIds] = useState<string[]>(() => data.teachers.map((t) => t.id));
  const [classIds, setClassIds] = useState<string[]>(() => sortedClasses.map((c) => c.id));
  const [copies, setCopies] = useState(1);
  const [cutLines, setCutLines] = useState(true);

  const cards = useMemo(() => {
    const owners: CardData[] =
      kind === 'teacher'
        ? data.teachers
            .filter((t) => teacherIds.includes(t.id))
            .map((t) => ({ key: t.id, title: `${t.name} 先生`, note: `授業 週${lessonCount(idx, data, t.id)}時間`, ownerId: t.id, kind }))
        : sortedClasses.filter((c) => classIds.includes(c.id)).map((c) => ({ key: c.id, title: c.name, note: '時間割', ownerId: c.id, kind }));
    // 同じ人・クラスの分は続けて並べる（切ったあと配りやすいように）
    return owners.flatMap((o) => Array.from({ length: copies }, (_, i) => ({ ...o, key: `${o.key}#${i}` })));
  }, [kind, data, idx, teacherIds, classIds, sortedClasses, copies]);

  const sheets: CardData[][] = [];
  for (let i = 0; i < cards.length; i += CARDS_PER_SHEET) sheets.push(cards.slice(i, i + CARDS_PER_SHEET));

  return (
    <div className="cards-view">
      {/* 名刺用紙は余白なしの A4縦。位置は用紙の中の余白（.card-sheet の padding）で合わせる */}
      <style>{'@page { size: A4 portrait; margin: 0; }'}</style>
      <div className="cards-controls no-print">
        <div className="seg" role="group" aria-label="何の時間割か">
          <button type="button" className={kind === 'teacher' ? 'on' : ''} onClick={() => setKind('teacher')}>
            教員
          </button>
          <button type="button" className={kind === 'class' ? 'on' : ''} onClick={() => setKind('class')}>
            クラス
          </button>
        </div>
        {kind === 'teacher' ? (
          <MultiPick
            items={data.teachers.map((t) => ({ id: t.id, label: t.name, group: t.group || undefined }))}
            value={teacherIds}
            onChange={setTeacherIds}
            placeholder="教員を選ぶ"
            summary={(ids) => (ids.length === data.teachers.length ? `教員 全員（${ids.length}名）` : `教員 ${ids.length}名`)}
          />
        ) : (
          <MultiPick
            items={sortedClasses.map((c) => ({ id: c.id, label: c.name, group: c.kind === 'regular' ? `${c.grade}年` : '特別支援学級' }))}
            value={classIds}
            onChange={setClassIds}
            placeholder="クラスを選ぶ"
            summary={(ids) => (ids.length === data.classes.length ? `クラス 全部（${ids.length}）` : `クラス ${ids.length}`)}
          />
        )}
        <label className="inline">
          {kind === 'teacher' ? '1人' : '1クラス'}につき
          <input
            type="number"
            min={1}
            max={MAX_COPIES}
            step={1}
            value={copies}
            onChange={(e) => setCopies(Math.min(MAX_COPIES, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
            style={{ width: '4.5em' }}
          />
          枚
        </label>
        <label className="inline">
          <input type="checkbox" checked={cutLines} onChange={(e) => setCutLines(e.target.checked)} />
          切り取り線
        </label>
        <span className="cards-count">
          {cards.length}枚 → A4 {sheets.length}枚
        </span>
      </div>
      <p className="hint no-print cards-hint">
        91×55mm の名刺サイズで、A4縦に10枚ずつ並べます。市販の名刺用紙（A4・10面）にもそのまま印刷できます。印刷の画面では、倍率を100%（「実際のサイズ」）にしてください。
      </p>
      {sheets.length === 0 ? (
        <p className="hint">印刷する{kind === 'teacher' ? '教員' : 'クラス'}を選んでください。</p>
      ) : (
        <div className={`card-sheets ${cutLines ? 'cut-lines' : ''}`}>
          {sheets.map((sheet, i) => (
            <div className="card-sheet" key={i}>
              {sheet.map((c) => (
                <Card key={c.key} card={c} data={data} idx={idx} />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
