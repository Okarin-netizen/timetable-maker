import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * 横に長い表を画面の幅に収める入れ物。
 * 表が入りきらないときだけ、この中で横に送れるようにする。
 * 入りきるときは送らないので、見出し行は画面の上に貼り付いたまま使える。
 */
export function TableScroll({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      const table = el.firstElementChild as HTMLElement | null;
      setOver(!!table && table.scrollWidth > el.clientWidth + 1);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={`table-scroll ${over ? 'over' : ''} ${className}`}>
      {children}
    </div>
  );
}
