import { useEffect, useRef } from 'react';

/** 見出しの横の「？」。押すと短い説明が開く。外を押すか Esc で閉じる。 */
export function Help({ term, children }: { term: string; children: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  return (
    <details className="help" ref={ref}>
      <summary aria-label={`「${term}」の説明`} title={`「${term}」の説明`}>
        ?
      </summary>
      <span className="help-pop" role="note">
        <strong>{term}</strong>
        {children}
      </span>
    </details>
  );
}
