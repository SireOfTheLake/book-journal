import { alignRows } from '../challenges/alignRows';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { layoutPages, periodLabel, shortPeriodLabel, tocSections, type Period, type SheetSpec } from '../../domain/printPlan';
import { monthColor } from '../../domain/months';
import SheetContent from './SheetContent';
import { PeriodContext, PrintContext } from './printContext';

// Letter paper with 0.4 inch margins, in CSS pixels (96 to the inch), a hair smaller so rounding never spills a blank page.
export const PAGE = { portrait: { w: 737, h: 975 }, landscape: { w: 975, h: 737 } };
const FOOT = 24;
const CHUNK = 6; // pages are drawn a few at a time, so a year of books does not ask the database for everything at once

/** One sheet of paper. Its content is laid out wide enough to fill the paper once shrunk, and shrunk only as much as it needs to fit; very long pages carry on to extra sheets. */
/** Sticker challenges show stickers and books as two cards whose rows are matched in pixels: redo that for the current width. */
const realign = (root: HTMLElement) => {
  root.querySelectorAll<HTMLElement>('.gcards.split').forEach((box) => alignRows(box.querySelector('.stickersheet'), box.querySelector('.gcard.main .gslots')));
  root.querySelectorAll<HTMLElement>('.bl-cols').forEach((box) => box.dispatchEvent(new Event('bl-remeasure'))); // book log card rows
};

function Sheet({ id, landscape, width, number, left, onPages, children, bare, forceZ, onFree, frozen }: { frozen?: boolean; id: string; landscape: boolean; width: number; number: number; left: string; onPages(n: number): void; children?: ReactNode; bare?: boolean; forceZ?: number; onFree?(z: number): void }) {
  const body = useRef<HTMLDivElement>(null);
  const size = landscape ? PAGE.landscape : PAGE.portrait;
  const pagesCb = useRef(onPages);
  const lastH = useRef(0); // the page's height as of the last fit, so only a real change makes it fit again
  pagesCb.current = onPages;
  const freeCb = useRef(onFree);
  freeCb.current = onFree;
  const fit = useCallback(() => {
    const el = body.current; if (!el) return;
    const room = size.h - FOOT - 40;
    el.style.zoom = '1';
    // The page is laid out at a width of paper-width / zoom, so at any zoom it fills the paper from edge to edge. The zoom is the biggest one
    // at which the page is not taller than the paper (and nothing sticks out sideways); past the floor it carries on to another sheet.
    const across = Math.min(1, size.w / width);
    const FLOOR = 0.42;
    const tall = (z: number) => { // the height the page would take at this zoom, or Infinity when something is wider than the page
      const w = size.w / z;
      el.style.width = `${w}px`;
      realign(el); // sticker and book rows are matched in pixels, so they have to be measured again for this width
      if (el.scrollWidth > w + 1) return Infinity;
      return el.scrollHeight * z;
    };
    const solve = () => {
      let z = across;
      let used = tall(z);
      if (used > room) {
        let lo = FLOOR, hi = across; // lo may not fit either, in which case the page takes more than one sheet
        if (tall(lo) <= room) {
          for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (tall(mid) <= room) lo = mid; else hi = mid; }
        }
        z = lo;
        used = tall(z);
        if (!Number.isFinite(used)) { // something is wider than the page even at the floor: shrink until it fits across
          let w = size.w / z; el.style.width = `${w}px`;
          w = Math.max(w, el.scrollWidth); z = size.w / w; el.style.width = `${w}px`; used = el.scrollHeight * z;
        }
      }
      return { z, used };
    };
    // Pictures set in a fixed number of columns (stickers and covers, the state tiles) are as tall as the page is wide, so shrinking the page never makes
    // them fit. Such a page is given more columns, a step at a time, until it fits at a zoom that is still comfortable to read.
    const boosts = el.querySelector('[data-boost]') ? [0, 1, 2, 3, 4, 6, 8, 10] : [0];
    const GOOD = 0.62;
    let best = { boost: 0, z: 1, used: Infinity };
    for (const boost of boosts) {
      el.style.setProperty('--boost', String(boost));
      const r = solve();
      const fits = r.used <= room + 0.5;
      const better = fits ? (best.used > room + 0.5 || r.z > best.z) : (best.used > room + 0.5 && r.used < best.used);
      if (better) best = { boost, ...r };
      if (fits && r.z >= GOOD) { best = { boost, ...r }; break; }
    }
    el.style.setProperty('--boost', String(best.boost));
    let { z, used } = solve();
    freeCb.current?.(z); // the zoom this page needs on its own, so pages of a kind can share the smallest
    if (forceZ !== undefined && forceZ < z - 0.001) { // pages of one kind print at one size: the smallest any of them needs
      z = forceZ; el.style.width = `${size.w / z}px`; used = el.scrollHeight * z;
    }
    realign(el);
    el.style.zoom = String(z);
    // Measured again as it will print: a layout that lands exactly on the edge (a card wrapping to another row) can come out differently once the zoom is on.
    const sheet = el.closest('.psheet');
    const seen = () => { const ratio = sheet ? sheet.getBoundingClientRect().width / size.w || 1 : 1; return Math.max(el.getBoundingClientRect().height / ratio, el.scrollHeight * z); };
    used = seen();
    for (let i = 0; i < 40 && used > room + 0.5 && z > 0.34; i++) { // too tall: shrink a little more until everything is above the footer
      z *= 0.97; el.style.zoom = String(z); el.style.width = `${size.w / z}px`; realign(el); used = seen();
    }
    lastH.current = el.scrollHeight;
    pagesCb.current(Math.max(1, Math.ceil((used + FOOT) / size.h)));
  }, [size.w, size.h, width, forceZ]);
  useLayoutEffect(() => { fit(); }, [fit]);
  useEffect(() => {
    const el = body.current; if (!el || frozen) return; // once the document is ready every page is left exactly as it is
    let t: ReturnType<typeof setTimeout> | null = null;
    const later = () => { if (t) clearTimeout(t); t = setTimeout(fit, 80); };
    const mo = new MutationObserver(later);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    el.addEventListener('load', later, true);
    void document.fonts?.ready.then(later);
    // Anything that changes the page's height after it was fitted (a cover that finishes loading, a row that grows) needs a new fit.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (Math.abs(el.scrollHeight - lastH.current) > 1) later(); }) : null;
    ro?.observe(el); Array.from(el.children).forEach((c) => ro?.observe(c));
    return () => { mo.disconnect(); ro?.disconnect(); el.removeEventListener('load', later, true); if (t) clearTimeout(t); };
  }, [fit, frozen]);
  return (
    <div className={`ppaper${landscape ? ' land' : ''}`}>
      <section className="psheet" data-sheet={id} style={{ width: size.w, minHeight: size.h }}>
        <div className="pbody" ref={body} style={{ width }}>{children}</div>
        {!bare && <footer className="pfoot" style={{ top: size.h - FOOT, width: size.w }}><span>{left}</span><span className="pno">{number}</span></footer>}
      </section>
    </div>
  );
}

const SPINES = [0.78, 0.92, 0.7, 1, 0.84, 0.74, 0.96, 0.8, 0.9, 0.72, 0.98, 0.86];
function TitlePage({ period, title, name }: { period: Period; title: string; name: string }) {
  return (
    <div className="tpage">
      <span className="tp-kicker">{name.trim() ? 'THE READING JOURNAL OF' : 'A READING JOURNAL'}</span>
      {name.trim() && <span className="tp-name">{name.trim()}</span>}
      <div className="tp-rule"><i /><b>&#9733;</b><i /></div>
      <h1 className="tp-title">{title.trim() || 'Book Journal'}</h1>
      <span className="tp-period">{shortPeriodLabel(period)}</span>
      <div className="tp-shelf" aria-hidden="true">
        {SPINES.map((h, i) => <span key={i} className={`tp-spine${period.month === i + 1 ? ' lit' : ''}`} style={{ height: `${h * 100}%`, background: monthColor(i + 1) }}><i /></span>)}
      </div>
      <div className="tp-line" aria-hidden="true" />
    </div>
  );
}

function Toc({ period, sheets, starts, counts, total }: { period: Period; sheets: SheetSpec[]; starts: number[]; counts: number[]; total: number }) {
  const sections = tocSections(sheets, starts, counts);
  const MAX = 60; // a very long list of books is cut, the page ranges still show
  let budget = MAX;
  const cut = sections.map((sec) => { const keep = sec.entries.slice(0, Math.max(0, budget)); budget -= keep.length; return { keep, more: sec.entries.length - keep.length }; });
  return (
    <div className="toc">
      <div className="toc-head">
        <h1 className="toc-title">Contents</h1>
        <span className="toc-sub">{sheets.length === 0 ? 'Nothing chosen to print' : `${periodLabel(period)} · ${total} page${total === 1 ? '' : 's'}`}</span>
      </div>
      <ol className="toc-list">
        {sections.map((s, i) => (
          <li key={i} className="toc-sec">
            <div className="toc-row"><span className="toc-name">{s.title}</span><span className="toc-dots" aria-hidden="true" /><span className="toc-pg">{s.from === s.to ? s.from : `${s.from}–${s.to}`}</span></div>
            {s.entries.length > 0 && (
              <ul className={`toc-sub-list${s.entries.length > 8 ? ' cols' : ''}`}>
                {cut[i].keep.map((e, j) => <li key={j}><span className="toc-ent">{e.label}</span><span className="toc-dots" aria-hidden="true" /><span className="toc-pg">{e.page}</span></li>)}
                {cut[i].more > 0 && <li className="toc-more">and {cut[i].more} more</li>}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The whole printed journal: a table of contents, then every chosen page, each with its page number. Calls onReady once everything has loaded. */
export default function PrintDocument({ period, sheets, onReady, onTotal, title = 'Book Journal', name = '' }: { period: Period; sheets: SheetSpec[]; onReady(ready: boolean): void; onTotal?(pages: number): void; title?: string; name?: string }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [limit, setLimit] = useState(CHUNK);
  const [frozen, setFrozen] = useState(false); // set once everything is laid out: from then on nothing is measured again, so nothing shifts
  const root = useRef<HTMLDivElement>(null);
  const [free, setFree] = useState<Record<string, number>>({});
  const setFreeZ = useCallback((k: string, z: number) => setFree((f) => (f[k] !== undefined && Math.abs(f[k] - z) < 0.01 ? f : { ...f, [k]: z })), []);
  // Book logs all print with their covers the same size: the zoom the most crowded one needs, unless one is so crowded that it would shrink them all too far.
  const sameZ = useMemo(() => {
    // Worked out once, when every book log is on the page and has reported what it needs, so the pages are fitted once more at the end and not after each one arrives.
    const books = sheets.filter((x) => x.type === 'bookLogs');
    if (!books.length || limit < sheets.length || books.some((x) => free[x.key] === undefined)) return undefined;
    return Math.max(0.6, Math.floor(Math.min(...books.map((x) => free[x.key])) * 100) / 100);
  }, [sheets, free, limit]);
  const setCount = useCallback((k: string, n: number) => setCounts((c) => (c[k] === n ? c : { ...c, [k]: n })), []);
  const countArr = useMemo(() => sheets.map((s) => counts[s.key] ?? 1), [sheets, counts]);
  const lay = useMemo(() => layoutPages(countArr, sheets.map((x) => x.align)), [countArr, sheets]);
  const { starts, blankBefore, total } = lay;
  const label = periodLabel(period);
  useEffect(() => { onTotal?.(total); }, [total, onTotal]);
  useEffect(() => { setLimit(CHUNK); setFrozen(false); onReady(false); }, [sheets]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let stable = 0;
    const id = setInterval(() => {
      const el = root.current; if (!el) return;
      const shown = [...el.querySelectorAll<HTMLElement>('[data-sheet]')];
      const busy = shown.some((s) => /Loading\.\.\./.test(s.textContent ?? '') || [...s.querySelectorAll('img')].some((i) => !i.complete));
      if (busy) { stable = 0; setFrozen(false); onReady(false); return; }
      if (++stable < 2) return;
      if (limit < sheets.length) { setLimit((l) => l + CHUNK); stable = 0; } else { onReady(true); setFrozen(true); }
    }, 350);
    return () => clearInterval(id);
  }, [limit, sheets.length, onReady]);
  return (
    <PrintContext.Provider value={true}><PeriodContext.Provider value={period}><div className="printdoc" ref={root}>
      <Sheet id="title" landscape={false} width={737} number={1} left="" bare onPages={() => undefined}>
        <TitlePage period={period} title={title} name={name} />
      </Sheet>
      <Sheet id="toc" landscape={false} width={760} number={2} left={`${title.trim() || 'Book Journal'} · ${label}`} onPages={() => undefined}>
        <Toc period={period} sheets={sheets} starts={starts} counts={countArr} total={total} />
      </Sheet>
      {sheets.map((s, i) => (
        <Fragment key={s.key}>
          {blankBefore[i] && <Sheet id={`blank-${s.key}`} landscape={s.landscape} width={s.width} number={starts[i] - 1} left="" bare onPages={() => undefined} />}
          {i < limit ? (
            <Sheet id={s.key} landscape={s.landscape} width={s.width} number={starts[i]} left={`${title.trim() || 'Book Journal'} · ${label}`} onPages={(n) => setCount(s.key, n)} forceZ={s.type === 'bookLogs' ? sameZ : undefined} frozen={frozen} onFree={s.type === 'bookLogs' ? (z) => setFreeZ(s.key, z) : undefined}>
              <SheetContent view={s.view} />
            </Sheet>
          ) : <div className="ppaper pending"><span className="muted">Getting page {starts[i]} ready...</span></div>}
        </Fragment>
      ))}
    </div></PeriodContext.Provider></PrintContext.Provider>
  );
}
