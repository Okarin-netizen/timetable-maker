import type { Settings } from '../model/types';

interface Props {
  settings: Settings;
  /** 選ばれているコマ（"曜日-時限"）。 */
  selected: Set<string>;
  onToggle: (key: string) => void;
  /** 選ばれたコマの意味（凡例に出す）。 */
  legend: string;
  /** 選んだコマの印。off：勤務時間外（×）、fixed：固定（●）、prefer：できれば空けたい（△）。 */
  tone?: 'off' | 'fixed' | 'prefer';
}

/** 曜日×時限の表をクリックしてコマを選ぶ。勤務時間外や固定コマの指定に使う。 */
export function SlotPicker({ settings, selected, onToggle, legend, tone = 'off' }: Props) {
  const maxP = Math.max(0, ...settings.periodsPerDay);
  return (
    <div className="slot-picker">
      <table>
        <thead>
          <tr>
            <th></th>
            {settings.days.map((d, i) => (
              <th key={i}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: maxP }, (_, p) => (
            <tr key={p}>
              <th>{p + 1}</th>
              {settings.days.map((_, d) => {
                const exists = p < settings.periodsPerDay[d];
                const k = `${d}-${p}`;
                const on = selected.has(k);
                return (
                  <td key={d}>
                    {exists && (
                      <button type="button" className={`slot ${on ? `on ${tone}` : ''}`} aria-pressed={on} onClick={() => onToggle(k)} title={`${settings.days[d]}曜${p + 1}時限`}>
                        {on ? (tone === 'off' ? '×' : tone === 'prefer' ? '△' : '●') : ''}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        <span className={`swatch ${tone}`}></span>
        {legend}
      </p>
    </div>
  );
}
