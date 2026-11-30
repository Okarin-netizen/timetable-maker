import type { Settings, SlotPos } from '../model/types';
import { parseSlotKey, slotKey } from '../model/types';
import { SlotPicker } from './SlotPicker';

/** 固定コマの指定。週の回数を超えては選べない。 */
export function FixedEditor({ settings, fixed, perWeek, onChange }: { settings: Settings; fixed: SlotPos[]; perWeek: number; onChange: (f: SlotPos[]) => void }) {
  const keys = new Set(fixed.map(slotKey));
  return (
    <div className="detail">
      <SlotPicker
        settings={settings}
        tone="fixed"
        selected={keys}
        legend={`この曜日・時限に固定する（週${perWeek}回のうち${fixed.length}回を固定中）。残りは自動で置きます。`}
        onToggle={(k) => {
          const pos = parseSlotKey(k);
          if (keys.has(k)) onChange(fixed.filter((f) => slotKey(f) !== k));
          else if (fixed.length < perWeek) onChange([...fixed, pos]);
          // 週1回の授業は、別のコマを押すとそこへ固定し直す
          else if (perWeek === 1) onChange([pos]);
        }}
      />
      <div className="detail-actions">
        <button type="button" onClick={() => onChange([])}>
          固定をすべて外す
        </button>
      </div>
    </div>
  );
}
