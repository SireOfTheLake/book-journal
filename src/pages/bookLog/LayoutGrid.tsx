import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { solveRows, type CardId, type LayoutCard } from '../../domain/bookLayout';

const GAP = 12;

/** The Book Log cards: the cover column (cards as tall as their content) beside the four-column grid (each row as tall as its tallest card). */
export default function LayoutGrid({ cards, render, cover }: { cards: LayoutCard[]; render(id: CardId): ReactNode; cover: ReactNode }) {
  const cells = useRef(new Map<string, HTMLDivElement>());
  const [tracks, setTracks] = useState<number[] | null>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const colsEl = useRef<HTMLDivElement>(null);
  const coverCards = cards.filter((x) => x.col === 0).sort((a, b) => a.row - b.row);
  const grid = cards.filter((x) => x.col > 0);

  const measure = () => {
    const natural: Record<string, number> = {};
    let any = false;
    // All the cells are switched to their own height first and read afterwards, so the page is laid out once, not once per card.
    const els = grid.flatMap((x) => { const el = cells.current.get(x.id); return el ? [{ id: x.id, el, keep: el.style.flex }] : []; });
    els.forEach((c) => { c.el.style.flex = 'none'; });
    els.forEach((c) => { natural[c.id] = c.el.offsetHeight; if (natural[c.id] > 0) any = true; });
    els.forEach((c) => { c.el.style.flex = c.keep; });
    if (!any) { setTracks(null); return; }
    const next = solveRows(cards, natural, GAP);
    if (gridEl.current) gridEl.current.style.gridTemplateRows = next.map((t) => `${t}px`).join(' '); // now, so a printed page measuring itself sees the rows for its current width
    setTracks((cur) => (cur && cur.length === next.length && cur.every((v, i) => Math.abs(v - next[i]) < 0.5) ? cur : next));
  };
  useLayoutEffect(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    cells.current.forEach((el) => ro.observe(el));
    const again = () => measure(); // a printed page asks for this after it changes the page width
    const box = colsEl.current;
    box?.addEventListener('bl-remeasure', again);
    return () => { ro.disconnect(); box?.removeEventListener('bl-remeasure', again); };
  });

  const hold = (id: string) => (el: HTMLDivElement | null) => { if (el) cells.current.set(id, el); else cells.current.delete(id); };
  return (
    <div className="bl-cols" ref={colsEl}>
      <div className="bl-left">
        {cover}
        {coverCards.map((x) => <div key={x.id} className="lcell lcover" data-card={x.id}>{render(x.id)}</div>)}
      </div>
      <div className="bl-layout" ref={gridEl} style={{ gridTemplateRows: tracks ? tracks.map((t) => `${t}px`).join(' ') : undefined }}>
        {grid.map((x) => (
          <div key={x.id} className="lcell" data-card={x.id} style={{ gridColumn: `${x.col} / span ${x.w}`, gridRow: `${x.row + 1} / span ${x.h}` }}>
            <div className="lcell-in" ref={hold(x.id)}>{render(x.id)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
