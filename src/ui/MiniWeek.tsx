import type { Settings } from '../model/types';

/** 勤務時間を小さな週表で見せる。塗られたコマが勤務時間外。 */
export function MiniWeek({ settings, off }: { settings: Settings; off: string[] }) {
  const set = new Set(off);
  const maxP = Math.max(0, ...settings.periodsPerDay);
  return (
    <span className="miniweek" style={{ gridTemplateColumns: `repeat(${settings.days.length}, 6px)`, gridTemplateRows: `repeat(${maxP}, 4px)` }} aria-hidden>
      {Array.from({ length: maxP }, (_, p) =>
        settings.days.map((_, d) => <i key={`${d}-${p}`} className={p >= settings.periodsPerDay[d] ? 'none' : set.has(`${d}-${p}`) ? 'off' : ''} style={{ gridColumn: d + 1, gridRow: p + 1 }} />),
      )}
    </span>
  );
}

/** 担当コマ数を、勤務できるコマに対する棒で見せる。 */
export function LoadMeter({ load, avail }: { load: number; avail: number }) {
  const pct = avail ? Math.min(100, (load / avail) * 100) : 100;
  const level = load > avail ? 'bad' : pct > 85 ? 'high' : '';
  return (
    <span className={`meter ${level}`} title={`担当 ${load}コマ／勤務できる ${avail}コマ`}>
      <span className="meter-bar">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="meter-num">
        {load}
        <small>/{avail}</small>
      </span>
    </span>
  );
}
