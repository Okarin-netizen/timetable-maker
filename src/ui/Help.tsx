import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePopoverStyle } from './popover';

/** 見出しの横の「？」。押すと短い説明が開く。外を押すか Esc で閉じる。 */
export function Help({ term, children }: { term: string; children: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const sumRef = useRef<HTMLElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const style = usePopoverStyle(sumRef, open, 260, 120);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node) && !popRef.current?.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details className="help" ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary ref={sumRef} aria-label={`「${term}」の説明`} title={`「${term}」の説明`}>
        ?
      </summary>
      {open &&
        style &&
        createPortal(
          <span className="help-pop" role="note" ref={popRef} style={style}>
            <strong>{term}</strong>
            {children}
          </span>,
          document.body,
        )}
    </details>
  );
}
