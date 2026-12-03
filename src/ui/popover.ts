import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

const MARGIN = 8;
const GAP = 4;

/**
 * 押したボタンの近くに開く小窓の位置。
 * 表の中や横に送れる枠の中に置いても切れないよう、画面に対して固定の位置で出し、
 * 画面の端からはみ出さない幅・高さに収める。下に場所がなければ上に開く。
 */
export function usePopoverStyle(anchor: RefObject<HTMLElement>, open: boolean, width: number, minHeight = 200): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }
    const place = () => {
      const el = anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const w = Math.min(width, vw - MARGIN * 2);
      const left = Math.min(Math.max(r.left, MARGIN), vw - MARGIN - w);
      const below = vh - r.bottom - GAP - MARGIN;
      const above = r.top - GAP - MARGIN;
      const down = below >= minHeight || below >= above;
      setStyle(
        down
          ? { position: 'fixed', left, width: w, top: r.bottom + GAP, maxHeight: below }
          : { position: 'fixed', left, width: w, bottom: vh - r.top + GAP, maxHeight: above },
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, open, width, minHeight]);
  return style;
}
