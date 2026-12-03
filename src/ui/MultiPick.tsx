import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePopoverStyle } from './popover';

export interface PickItem {
  id: string;
  label: string;
  group?: string;
}

interface Props {
  items: PickItem[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  summary?: (ids: string[]) => string;
  /** ボタンの中身を自前で描く（教科の駒など）。 */
  render?: (ids: string[]) => React.ReactNode;
}

/** 複数選択。押すと一覧が開き、チェックで選ぶ。グループ単位でまとめて選べる。 */
export function MultiPick({ items, value, onChange, placeholder = '選ぶ', summary, render }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const popStyle = usePopoverStyle(btnRef, open, 440, 260);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      btnRef.current?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const label = value.length === 0 ? placeholder : summary ? summary(value) : value.map((id) => items.find((i) => i.id === id)?.label ?? '?').join('・');
  const shown = items.filter((i) => !q || i.label.includes(q) || i.group?.includes(q));
  const groups = [...new Set(shown.map((i) => i.group ?? ''))];
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <div className="multipick" ref={ref}>
      <button ref={btnRef} type="button" className={`multipick-btn ${value.length ? '' : 'empty'}`} onClick={() => setOpen(!open)} title={label} aria-expanded={open}>
        {render && value.length ? render(value) : label}
      </button>
      {open &&
        popStyle &&
        createPortal(
        <div className="multipick-pop" ref={popRef} style={popStyle}>
          <input autoFocus placeholder="絞り込み" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="multipick-list">
            {groups.map((g) => {
              const gi = shown.filter((i) => (i.group ?? '') === g);
              const allOn = gi.every((i) => value.includes(i.id));
              return (
                <div key={g} className="multipick-group">
                  {g && (
                    <label className="multipick-ghead">
                      <input
                        type="checkbox"
                        checked={allOn}
                        onChange={() => onChange(allOn ? value.filter((v) => !gi.some((i) => i.id === v)) : [...new Set([...value, ...gi.map((i) => i.id)])])}
                      />
                      {g}
                    </label>
                  )}
                  <div className="multipick-items">
                    {gi.map((i) => (
                      <label key={i.id}>
                        <input type="checkbox" checked={value.includes(i.id)} onChange={() => toggle(i.id)} />
                        {i.label}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="multipick-foot">
            <button type="button" onClick={() => onChange([])}>すべて外す</button>
            <button type="button" className="primary" onClick={() => setOpen(false)}>閉じる</button>
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}
