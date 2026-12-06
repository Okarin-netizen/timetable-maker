// 時間割の表の1コマ（画面の表示・選ぶ・ドラッグで動かす）。全体表・クラス一覧・教員別・クラス別・特別教室で共通に使う。
import type { SchoolData, SlotPos } from '../model/types';
import type { TargetState } from '../model/edit';
import type { CellEntry } from './cells';
import { chipStyle, subjectHue } from './colors';
import { overloaded } from '../model/rules';

const TARGET_TITLE: Record<TargetState, string> = {
  ok: 'ここへ動かせます（押すと、動かす前に確かめます）',
  swap: 'ここのコマと入れ替えられます（押すと、動かす前に確かめます）',
  bad: 'ここへ動かすと重なりができます',
  none: 'ここへは動かせません',
};

export interface CellProps {
  entries?: CellEntry[];
  data: SchoolData;
  off?: boolean;
  dayStart?: boolean;
  /** 同じコマに入れる数（特別教室の使える数）。これを超えると重なり。ふつうは1。 */
  cap?: number;
  pos: SlotPos;
  /** この行が選んだ授業に関わるとき、動かした先の見込み。 */
  target?: TargetState;
  selected?: boolean;
  /** 守れなかった条件の一覧から選んだコマ。 */
  focus?: boolean;
  /** 比べている案と中身が違うコマ（その案での中身）。 */
  diff?: { name: string; was: string };
  /** 直前の操作で動いたコマ（点線の枠）。 */
  moved?: boolean;
  /** 動かす先として押し、確かめているコマ（二重線の太枠）。 */
  pending?: boolean;
  /** byKey：Enter・スペースで選んだとき。 */
  onPick: (e: CellEntry | undefined, pos: SlotPos, target?: TargetState, byKey?: boolean) => void;
  onDragFrom: (e: CellEntry) => void;
  onDropTo: (pos: SlotPos) => void;
  /** 動かした先の見込みがあるコマに、マウスを重ねた・キーで移ったとき（理由を右の欄に出す）。 */
  onHover?: (pos: SlotPos | null) => void;
}

/** 教科の略称は小さな札（枠つき）にして、色がなくても教科と分かるようにする。 */
function Label({ text, subject }: { text: string; subject: boolean }) {
  return subject && text ? <span className="tt-subj">{text}</span> : <>{text}</>;
}

export function Cell({ entries, data, off, dayStart, cap = 1, pos, target, selected, focus, diff, moved, pending, onPick, onDragFrom, onDropTo, onHover }: CellProps) {
  const filled = !!entries && entries.length > 0;
  // A週とB週（前期と後期）の授業は、同じコマに2つ入っていても重なりではない
  const clash = filled && overloaded(entries.map((x) => x.mask), cap);
  /** 2つ以上を並べて出す（重なり、または使える数が2以上の特別教室）。 */
  const multi = filled && entries.length > 1;
  const e = filled ? entries[0] : undefined;
  const cls = ['tt-cell', off ? 'off' : '', dayStart ? 'day-start' : '', filled ? 'filled' : '', clash ? 'clash' : '', e?.meeting ? 'meeting' : '', e?.subjectId && !multi ? 'chipcell' : '', e?.locked ? 'locked' : '', selected ? 'selected' : '', focus ? 'focus' : '', diff ? 'diff' : '', moved ? 'moved' : '', pending ? 'pending' : '', target ? `target-${target}` : '']
    .filter(Boolean)
    .join(' ');
  const interactive = filled || (target && target !== 'none');
  const title = [filled ? entries.map((x) => `${x.top} ${x.bottom}`).join(' / ') : '', e?.locked ? '（固定）' : '', moved ? '（今動いたコマ）' : '', diff ? `［${diff.name}では ${diff.was || '空き'}］` : '', pending ? '動かす先として選んでいます。右の欄で確かめてください' : target ? TARGET_TITLE[target] : ''].filter(Boolean).join(' ');
  return (
    <td
      className={cls}
      style={!filled || multi || e?.meeting ? undefined : chipStyle(subjectHue(data, e?.subjectId))}
      title={title || undefined}
      tabIndex={interactive ? 0 : undefined}
      draggable={filled && !e?.locked}
      onClick={() => onPick(e, pos, target)}
      onMouseEnter={target ? () => onHover?.(pos) : undefined}
      onMouseLeave={target ? () => onHover?.(null) : undefined}
      onFocus={target ? () => onHover?.(pos) : undefined}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          onPick(e, pos, target, true);
        }
      }}
      onDragStart={(ev) => {
        if (!e) return;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', e.id);
        onDragFrom(e);
      }}
      onDragOver={(ev) => {
        if (target && target !== 'none') ev.preventDefault();
      }}
      onDrop={(ev) => {
        ev.preventDefault();
        onDropTo(pos);
      }}
    >
      {filled && (
        <>
          <div className="tt-top">{multi ? entries.map((x) => x.top).join('/') : <Label text={e!.top} subject={e!.subjectAt === 'top'} />}</div>
          <div className="tt-bottom">{multi ? entries.map((x) => x.bottom).join('/') : <Label text={e!.bottom} subject={e!.subjectAt === 'bottom'} />}</div>
        </>
      )}
    </td>
  );
}
