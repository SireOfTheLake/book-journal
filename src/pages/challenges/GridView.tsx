import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ColorField from '../../ui/ColorField';
import { MAX_COLS } from '../../domain/challengeLayout';
import type { Candidate, Challenge, Slot, StickerImage } from '../../repo/challenges';
import { readableOn } from '../../theme/themes';
import ReadPicker from './ReadPicker';
import StickerStaging, { type Staged } from './StickerStaging';
import Blurb from './Blurb';
import { usePrinting } from '../print/printContext';
import LogoBar from './LogoBar';
import type { LogoImage, LogoKind } from '../../repo/challengeLogos';
import { useAlignedRows } from './alignRows';
import { ZoomImage } from '../bookLog/parts';
import TrackerBar from './TrackerBar';
import { splitPrompts } from '../../domain/challenges';

export interface GridActions {
  describe?(text: string): void;
  setLogo?(kind: LogoKind, image: LogoImage | null): void;
  fill(slotId: string, readId: string, note?: string): void;
  clear(slotId: string): void;
  search(query: string, seriesLen?: number | null): Promise<Candidate[]>;
  rename(name: string): void;
  color(hex: string): void;
  remove(): void;
  addGroup(name: string): void;
  renameGroup(id: string, name: string): void;
  groupColor(id: string, hex: string): void;
  removeGroup(id: string): void;
  addPrompt(groupId: string | null, label: string): void;
  renamePrompt(slotId: string, label: string): void;
  removePrompt(slotId: string): void;
  askAll?(ask: boolean, label: string): void; // every prompt asks for a short note (a character's name...), and what that note is called
  askPrompt?(slotId: string, ask: boolean | null): void; // one prompt decides for itself (null = follow the challenge)
  note?(slotId: string, text: string): void;
  addStickers?(items: { prompt: string; image: StickerImage; groupId?: string | null }[]): Promise<void>;
  replaceSticker?(slotId: string, file: File): void;
  attachStickers?(files: File[]): void; // pictures for the prompts that have none yet, in order
  cardCols(key: string, cols: number): void;
  moveCard(key: string, beforeKey: string | null): void;
  shuffleCards(): void;
  moveRow?(groupId: string, delta: -1 | 1): void; // a pyramid row up or down
  movePrompt(slotId: string, groupId: string | null, beforeSlotId: string | null): void;
  shufflePrompts(groupId: string | null): void;
  setLimit?(required: number | null, allowBonus: boolean): void; // a limited challenge needs only some of its prompts; bonus prompts keep earning points after
  optional?(slotId: string, optional: boolean): void; // an optional prompt is always a bonus
  reveal?(): void; // show the stickers that were not needed
}

// What is being dragged while you rearrange in Edit mode.
export interface Dnd { start(e: React.DragEvent, d: { kind: 'slot' | 'card'; id: string }): void; end(): void; slotDrop(e: React.DragEvent, beforeSlotId: string): void; over(e: React.DragEvent): void }

const COVER_COLORS = ['#5a1f3a', '#2f3a5a', '#3a2f5a', '#4a2f3a', '#2d4a3a', '#5a3a1f'];
const hue = (t: string) => COVER_COLORS[[...t].reduce((n, c) => n + c.charCodeAt(0), 0) % COVER_COLORS.length];

export function Swatches({ value, label, onPick }: { value: string; label: string; onPick(hex: string): void }) {
  return <ColorField value={value} label={label} onPick={onPick} />;
}

// A text box that saves when you leave it or press Enter.
export function SaveText({ value, label, onSave, className = 'field small' }: { value: string; label: string; onSave(v: string): void; className?: string }) {
  const [v, setV] = useState(value);
  const commit = () => { if (v.trim() && v.trim() !== value) onSave(v.trim()); else setV(value); };
  return <input className={className} aria-label={label} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur())} />;
}

export /** Book title that shrinks to fit its row (down to a floor), then truncates with an ellipsis. */
function FitText({ to, title, className }: { to: string; title: string; className?: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [size, setSize] = useState(13.5);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      let px = 13.5;
      el.style.fontSize = `${px}px`;
      while (px > 10 && el.scrollWidth > el.clientWidth + 1) { px -= 0.5; el.style.fontSize = `${px}px`; }
      setSize(px);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [title]);
  return <Link ref={ref} className={className} to={to} title={title} style={{ fontSize: size }}>{title}</Link>;
}

// The short note a prompt asks for: plain text under the prompt name. Click it to change it; it saves when you leave the box, press Enter, or press Escape.
export function NoteText({ value, onSave }: { value: string; onSave(text: string): void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  const done = useRef(false);
  useLayoutEffect(() => setV(value), [value]);
  const finish = () => { if (done.current) return; done.current = true; setEditing(false); if (v.trim() !== value) onSave(v.trim()); setTimeout(() => { done.current = false; }, 0); };
  if (editing) return <input autoFocus className="field small gnote" aria-label="Note" placeholder="Note" value={v} onChange={(e) => setV(e.target.value)} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(); } }} />;
  return <button type="button" className={`gnotetext${value ? '' : ' empty'}`} aria-label={value ? `Note: ${value}. Click to change` : 'Add a note'} onClick={() => { done.current = false; setEditing(true); }}>{value || 'Note'}</button>;
}

function SlotCard({ slot, cover, editing, sticker, revealed, onPick, act, dnd, askAll, noteLabel, locked }: { slot: Slot; cover: string | undefined; editing: boolean; locked?: boolean; sticker?: boolean; revealed?: boolean; onPick(): void; act: GridActions; dnd?: Dnd; askAll: boolean; noteLabel: string }) {
  const [confirming, setConfirming] = useState(false);
  const f = slot.fill;
  const planned = !!f && f.status !== 'finished'; // a book is on the prompt but has not been read yet
  const asks = slot.askNote ?? askAll;
  return (
    <li className="gslot" draggable={editing && !!dnd} onDragStart={(e) => { if (editing && dnd) { e.stopPropagation(); dnd.start(e, { kind: 'slot', id: slot.id }); } }} onDragEnd={() => dnd?.end()}
      onDragOver={(e) => editing && dnd?.over(e)} onDrop={(e) => editing && dnd?.slotDrop(e, slot.id)}>
      {sticker && (
        <>
          <span className={`sticker${(f && !planned) || editing || revealed ? ' got' : ''}${revealed && !f ? ' revealed' : ''}`} title={slot.label}>
            {((f && !planned) || editing || revealed) && slot.art ? (editing ? <img src={slot.art} alt={`Sticker for ${slot.label}`} /> : <ZoomImage src={slot.art} alt={f ? `Sticker: ${slot.label}` : `Sticker for ${slot.label}`} />) : <span className="num" aria-hidden="true">?</span>}
          </span>
          {editing && act.replaceSticker && <ReplaceSticker has={!!slot.art} label={slot.label} onFile={(file) => act.replaceSticker!(slot.id, file)} />}
        </>
      )}
      <button type="button" className={`gframe${f ? ' filled' : ''}${planned ? ' planned' : ''}`} aria-label={f ? `Change the book for ${slot.label}` : `Add a book for ${slot.label}`} onClick={onPick}>
        {f ? (cover ? <img className="libimg" src={cover} alt="" /> : <div className="libgen" style={{ background: hue(f.title) }}><span className="ttl">{f.title.toUpperCase()}</span></div>) : <span className="plus" aria-hidden="true">+</span>}
      </button>
      {slot.is_optional && <span className="plannedtag" title="Always a bonus: it does not count toward finishing">optional</span>}
      {planned && <span className="plannedtag" title="It counts once the book is read">planned</span>}
      {editing && !locked ? <SaveText value={slot.label} label={`Prompt: ${slot.label}`} onSave={(v) => act.renamePrompt(slot.id, v)} /> : <span className="glabel" title={slot.label}>{slot.label}</span>}
      {asks && f && act.note && <NoteText value={slot.note ?? ''} onSave={(t) => act.note!(slot.id, t)} />}
      <span className="gbook">
        {f ? <><FitText className="l" to={`/book/${f.book_id}/${f.read_id}`} title={f.title} />
          <button type="button" className="xbtn" aria-label={`Take ${f.title} off ${slot.label}`} title="Take this book off" onClick={() => act.clear(slot.id)}>&times;</button></> : null}
      </span>
      {editing && !locked && act.optional && <label className="inline small"><input type="checkbox" role="switch" className="toggle" aria-label={`Optional: ${slot.label}`} checked={slot.is_optional} onChange={(e) => act.optional!(slot.id, e.target.checked)} /><span>Optional</span></label>}
      {editing && !locked && act.askPrompt && (
        <select className="gasks" aria-label={`Note for ${slot.label}`} value={slot.askNote === null ? '' : slot.askNote ? 'yes' : 'no'} onChange={(e) => act.askPrompt!(slot.id, e.target.value === '' ? null : e.target.value === 'yes')}>
          <option value="">{`${noteLabel}: as the challenge`}</option><option value="yes">{`${noteLabel}: ask`}</option><option value="no">{`${noteLabel}: don't ask`}</option>
        </select>
      )}
      {editing && !locked && (confirming
        ? <span className="movebtns"><button type="button" className="mini danger" onClick={() => act.removePrompt(slot.id)}>Delete it</button><button type="button" className="mini" onClick={() => setConfirming(false)}>Keep</button></span>
        : <button type="button" className="mini" aria-label={`Delete prompt ${slot.label}`} onClick={() => setConfirming(true)}>Delete prompt</button>)}
    </li>
  );
}

// A sticker challenge without sub-categories keeps its stickers in a card of their own, next to the card of book covers.
function StickerSheet({ slots, editing, revealed, act }: { slots: Slot[]; editing: boolean; revealed: boolean; act: GridActions }) {
  return (
    <ul className="stickersheet">
      {slots.map((s) => {
        const got = !!s.fill && s.fill.status === 'finished';
        return (
          <li key={s.id} className="stickerspot">
            <span className={`sticker${got || editing || revealed ? ' got' : ''}${revealed && !got ? ' revealed' : ''}`} title={s.label}>
              {(got || editing || revealed) && s.art ? (editing ? <img src={s.art} alt={`Sticker for ${s.label}`} /> : <ZoomImage src={s.art} alt={got ? `Sticker: ${s.label}` : `Sticker for ${s.label}`} />) : <span className="num" aria-hidden="true">?</span>}
            </span>
            {editing && act.replaceSticker && <ReplaceSticker has={!!s.art} label={s.label} onFile={(file) => act.replaceSticker!(s.id, file)} />}
            <span className="glabel" title={s.label}>{s.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ReplaceSticker({ label, onFile, has = true }: { label: string; onFile(f: File): void; has?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="mini" onClick={() => ref.current?.click()}>{has ? 'Replace' : 'Add sticker'}</button>
      <input ref={ref} type="file" accept="image/*" hidden aria-label={`${has ? 'Replace' : 'Add'} sticker for ${label}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </>
  );
}
function AddStickers({ add, attach, missing, groups }: { add(items: { prompt: string; image?: StickerImage | null; groupId?: string | null }[]): Promise<void>; attach?(files: File[]): void; missing: number; groups: { id: string; name: string }[] }) {
  const [later, setLater] = useState('');
  const pics = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try { await add(staged.map((s) => ({ prompt: s.prompt, image: s.image, groupId: s.group || null }))); setStaged([]); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div className="bcard">
      <span className="lbl2">Add stickers</span>
      <StickerStaging value={staged} onChange={setStaged} groups={groups.map((g) => ({ value: g.id, label: g.name }))} />
      {error && <div className="muted" role="alert">{error}</div>}
      {staged.length > 0 && <div><button type="button" className="btn on" onClick={save}>Add {staged.length} sticker{staged.length === 1 ? '' : 's'}</button></div>}
      <details className="stagelistbox"><summary className="small">Add prompts now, stickers later</summary>
        <textarea className="field" rows={4} aria-label="Prompts without stickers yet" placeholder="One prompt per line" value={later} onChange={(e) => setLater(e.target.value)} />
        <button type="button" className="mini" onClick={async () => { const lines = splitPrompts(later); if (!lines.length) return; try { await add(lines.map((prompt) => ({ prompt, image: null }))); setLater(''); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>Add prompts</button>
      </details>
      {missing > 0 && attach && (
        <div className="addrow"><span className="muted small">{missing} {missing === 1 ? 'prompt has' : 'prompts have'} no sticker yet.</span>
          <button type="button" className="mini" onClick={() => pics.current?.click()}>Attach stickers in order</button>
          <input ref={pics} type="file" accept="image/*" multiple hidden aria-label="Attach stickers in order" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) attach(f); }} /></div>
      )}
    </div>
  );
}

// "Ask for a Label": a small text box under each book (a character's name, a sport...), for every prompt or only the ones you choose.
function NoteSettings({ ask, label, onSave }: { ask: boolean; label: string; onSave(ask: boolean, label: string): void }) {
  const [text, setText] = useState(label === 'Note' ? '' : label);
  return (
    <div className="notesettings">
      <div className="toggleline">
        <label className="inline"><input type="checkbox" role="switch" className="toggle" checked={ask} onChange={(e) => onSave(e.target.checked, text)} /><span>Ask for a Label</span></label>
        {ask && <input className="field tiny wide" aria-label="Label" placeholder="Label" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== (label === 'Note' ? '' : label) && onSave(ask, text)} />}
      </div>
    </div>
  );
}

// "Limited Challenge": only some of the prompts are needed. The number sits on the toggle's line and the bonus switch appears underneath once it is on.
export function LimitSettings({ required, allowBonus, prompts, onSave }: { required: number | null; allowBonus: boolean; prompts: number; onSave(required: number | null, allowBonus: boolean): void }) {
  const [text, setText] = useState(required === null ? String(Math.max(1, prompts)) : String(required));
  useLayoutEffect(() => { if (required !== null) setText(String(required)); }, [required]);
  const limited = required !== null;
  return (
    <div className="notesettings">
      <div className="toggleline">
        <label className="inline"><input type="checkbox" role="switch" className="toggle" checked={limited} onChange={(e) => onSave(e.target.checked ? Math.max(1, Math.min(prompts, Number(text) || prompts)) : null, false)} /><span>Limited Challenge</span></label>
        {limited && <input className="field tiny" type="number" min={1} max={prompts} aria-label="Prompts needed" title={`Prompts needed (1 to ${prompts})`} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => Number(text) !== required && onSave(Number(text), allowBonus)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}
      </div>
      {limited && <label className="inline"><input type="checkbox" role="switch" className="toggle" checked={allowBonus} onChange={(e) => onSave(required, e.target.checked)} /><span>Bonus prompts</span></label>}
    </div>
  );
}

function AddPrompt({ onAdd, label }: { onAdd(text: string): void; label: string }) {
  const [t, setT] = useState('');
  const go = () => { if (t.trim()) { onAdd(t.trim()); setT(''); } };
  return <div className="addrow"><input className="field small" aria-label={label} placeholder="New prompt" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} /><button type="button" className="mini" onClick={go}>Add prompt</button></div>;
}


const FULL_FROM = 6; // "narrower" from full width goes to this many books wide

// A card of the challenge. In Edit mode it can be dragged by its grip, moved earlier or later, made wider or narrower, and its prompts put in random order.
function Card({ cardKey, label, color, cols, cell, editing, groupId, onEarlier, onLater, act, dnd, className = '', noShuffle, children }: {
  cardKey: string; label: string; color: string; cols: number; cell?: 'sticker'; editing: boolean; groupId: string | null; onEarlier?: () => void; onLater?: () => void; act: GridActions; dnd: Dnd & { cardDrop(e: React.DragEvent, key: string, groupId: string | null): void }; className?: string; noShuffle?: boolean; children: React.ReactNode;
}) {
  const wider = () => act.cardCols(cardKey, cols === 0 ? 0 : cols >= MAX_COLS ? 0 : cols + 1);
  const narrower = () => act.cardCols(cardKey, cols === 0 ? FULL_FROM : Math.max(1, cols - 1));
  return (
    <section className={`bcard gcard ${cell === 'sticker' ? 'stickercard' : ''} ${cols === 0 ? 'full' : ''} ${className}`} style={{ ['--gc' as string]: color, ['--cols' as string]: cols || undefined }} aria-label={label}
      onDragOver={(e) => editing && dnd.over(e)} onDrop={(e) => editing && dnd.cardDrop(e, cardKey, groupId)}>
      {editing && (
        <div className="cardtools" role="group" aria-label={`Arrange ${label}`}>
          <span className="grip" draggable onDragStart={(e) => dnd.start(e, { kind: 'card', id: cardKey })} onDragEnd={() => dnd.end()} title="Drag to move this card" aria-hidden="true">&#8942;&#8942; Drag</span>
          <button type="button" className="mini" aria-label={`Move ${label} earlier`} disabled={!onEarlier} onClick={onEarlier}>&#9664;</button>
          <button type="button" className="mini" aria-label={`Move ${label} later`} disabled={!onLater} onClick={onLater}>&#9654;</button>
          <span className="widthctl">
            <button type="button" className="mini" aria-label={`Make ${label} narrower`} disabled={cols === 1} onClick={narrower}>&minus;</button>
            <span className="small" aria-live="polite">{cols === 0 ? 'Full width' : `${cols} ${cols === 1 ? 'book' : 'books'} wide`}</span>
            <button type="button" className="mini" aria-label={`Make ${label} wider`} disabled={cols === 0} onClick={wider}>+</button>
            <button type="button" className={`mini${cols === 0 ? ' on' : ''}`} aria-pressed={cols === 0} aria-label={`Full width for ${label}`} onClick={() => act.cardCols(cardKey, cols === 0 ? FULL_FROM : 0)}>Full</button>
          </span>
          {!noShuffle && <button type="button" className="mini" aria-label={`Random order for ${label}`} onClick={() => act.shufflePrompts(groupId)}>Random order</button>}
        </div>
      )}
      {children}
    </section>
  );
}

export default function GridView({ challenge: c, covers, act }: { challenge: Challenge; covers: Record<string, string>; act: GridActions }) {
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState<Slot | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newGroup, setNewGroup] = useState('');
  const [groupGone, setGroupGone] = useState<string | null>(null);
  const drag = useRef<{ kind: 'slot' | 'card'; id: string } | null>(null);
  const sticker = c.kind === 'sticker';
  const stacked = sticker && c.groups.length > 0; // the sticker sits above the cover only when there are sub-categories
  const split = sticker && c.groups.length === 0; // otherwise the stickers have a card of their own
  const cardsBox = useRef<HTMLDivElement>(null);
  useAlignedRows(cardsBox, split); // each sticker sits level with the top of its book

  const dnd: Dnd & { cardDrop(e: React.DragEvent, key: string, groupId: string | null): void } = {
    start: (e, d) => { drag.current = d; try { e.dataTransfer?.setData('text/plain', d.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; } catch { /* some browsers refuse */ } },
    end: () => { drag.current = null; },
    over: (e) => { if (drag.current) e.preventDefault(); },
    slotDrop: (e, before) => {
      const d = drag.current; if (!d || d.kind !== 'slot') return;
      e.preventDefault(); e.stopPropagation(); drag.current = null;
      if (d.id !== before) act.movePrompt(d.id, null, before);
    },
    cardDrop: (e, key, groupId) => {
      const d = drag.current; if (!d) return;
      e.preventDefault(); drag.current = null;
      if (d.kind === 'card') { if (d.id !== key) act.moveCard(d.id, key); } else act.movePrompt(d.id, groupId, null);
    },
  };

  const slotList = (slots: Slot[], groupId: string | null) => (
    <>
      <ul className="gslots">{slots.map((s) => <SlotCard key={s.id} slot={s} sticker={stacked} revealed={c.revealed} cover={s.fill ? covers[s.fill.book_id] : undefined} editing={editing} onPick={() => setPicking(s)} act={act} dnd={dnd} askAll={c.askNote} noteLabel={c.noteLabel} />)}</ul>
      {editing && !sticker && <AddPrompt label={groupId ? 'New prompt for this sub-category' : 'New main prompt'} onAdd={(t) => act.addPrompt(groupId, t)} />}
    </>
  );

  // Which cards are on screen, in the saved order.
  const showMain = (c.loose.length > 0 || editing) && (c.groups.length === 0 || c.loose.length > 0);
  const present = new Set<string>([...(split ? ['stickers'] : []), ...(showMain ? ['main'] : []), ...c.groups.map((g) => g.id)]);
  const keys = c.layout.order.filter((k) => present.has(k));
  const at = (k: string) => keys.indexOf(k);
  const nav = (k: string) => ({
    onEarlier: at(k) > 0 ? () => act.moveCard(k, keys[at(k) - 1]) : undefined,
    onLater: at(k) < keys.length - 1 ? () => act.moveCard(k, keys[at(k) + 2] ?? null) : undefined,
  });
  const cols = (k: string) => c.layout.cols[k] ?? 0;
  const printing = usePrinting();
  // On paper the cards run biggest first, so the ones in a row are about as tall as each other and no card leaves a gap under it.
  const size = (k: string) => (k === 'main' ? c.loose.length : c.groups.find((g) => g.id === k)?.slots.length ?? 0);
  const shownKeys = printing && !split ? [...keys].sort((a, b) => size(b) - size(a)) : keys;

  const renderCard = (k: string) => {
    if (k === 'stickers') return (
      <Card key={k} cardKey={k} label="Stickers" color={c.color} cols={cols(k)} cell="sticker" editing={editing} groupId={null} {...nav(k)} act={act} dnd={dnd} noShuffle>
        <StickerSheet slots={c.loose} editing={editing} revealed={c.revealed} act={act} />
      </Card>);
    if (k === 'main') return (
      <Card cardKey={k} label={c.groups.length ? 'Main prompts' : c.name} color={c.color} cols={cols(k)} editing={editing} groupId={null} {...nav(k)} act={act} dnd={dnd} className="main">
        {c.groups.length > 0 && <header className="ghead"><h2 className="gname" style={{ background: c.color, color: readableOn(c.color) }}>Main prompts</h2></header>}
        {slotList(c.loose, null)}
      </Card>);
    const g = c.groups.find((x) => x.id === k);
    if (!g) return null;
    return (
      <Card key={k} cardKey={k} label={g.name} color={g.color} cols={cols(k)} editing={editing} groupId={g.id} {...nav(k)} act={act} dnd={dnd}>
        <header className="ghead">
          {editing ? <SaveText value={g.name} label={`Sub-category name: ${g.name}`} onSave={(v) => act.renameGroup(g.id, v)} className="field" /> : <h2 className="gname" style={{ background: g.color, color: readableOn(g.color) }}>{g.name}</h2>}
          <span className="muted small">{g.slots.filter((s) => s.fill).length}/{g.slots.length}</span>
        </header>
        {editing && <div className="gedit"><Swatches value={g.color} label={`Color for ${g.name}`} onPick={(h) => act.groupColor(g.id, h)} />
          {groupGone === g.id
            ? <span className="movebtns"><button type="button" className="mini danger" onClick={() => { setGroupGone(null); act.removeGroup(g.id); }}>Delete it and its prompts</button><button type="button" className="mini" onClick={() => setGroupGone(null)}>Keep</button></span>
            : <button type="button" className="mini" aria-label={`Delete sub-category ${g.name}`} onClick={() => setGroupGone(g.id)}>Delete sub-category</button>}</div>}
        {slotList(g.slots, g.id)}
      </Card>);
  };

  const pyramidRows = c.pyramid && (
    <div className="pyramid">
      {c.groups.map((g, i) => (
        <section key={g.id} className="bcard gcard pyrow" style={{ ['--gc' as string]: g.color }} aria-label={`Row ${i + 1}: ${g.name}`}>
          <header className="ghead">
            {editing ? <SaveText value={g.name} label={`Row title: ${g.name}`} onSave={(v) => act.renameGroup(g.id, v)} className="field" /> : <h2 className="gname" style={{ background: g.color, color: readableOn(g.color) }}>{g.name}</h2>}
            <span className="muted small">{g.slots.filter((x) => x.fill).length}/{g.slots.length}</span>
          </header>
          {editing && <div className="gedit"><Swatches value={g.color} label={`Color for ${g.name}`} onPick={(h) => act.groupColor(g.id, h)} />
            {act.moveRow && <span className="movebtns"><button type="button" className="mini" aria-label={`Move ${g.name} up`} disabled={i === 0} onClick={() => act.moveRow!(g.id, -1)}>&#9650;</button><button type="button" className="mini" aria-label={`Move ${g.name} down`} disabled={i === c.groups.length - 1} onClick={() => act.moveRow!(g.id, 1)}>&#9660;</button></span>}
            {groupGone === g.id
              ? <span className="movebtns"><button type="button" className="mini danger" onClick={() => { setGroupGone(null); act.removeGroup(g.id); }}>Delete the row</button><button type="button" className="mini" onClick={() => setGroupGone(null)}>Keep</button></span>
              : <button type="button" className="mini" aria-label={`Delete row ${g.name}`} onClick={() => setGroupGone(g.id)}>Delete row</button>}</div>}
          <ul className="gslots pyr">{g.slots.map((sl) => <SlotCard key={sl.id} slot={sl} locked revealed={c.revealed} cover={sl.fill ? covers[sl.fill.book_id] : undefined} editing={editing} onPick={() => setPicking(sl)} act={act} askAll={c.askNote} noteLabel={c.noteLabel} />)}</ul>
        </section>
      ))}
    </div>
  );

  return (
    <div className={`gridpage${c.total > 40 ? ' dense' : ''}`} style={{ ['--cc' as string]: c.color }}>
      <div className="gtop">
        <div className="gtitle">
          {editing ? <SaveText value={c.name} label="Challenge name" onSave={act.rename} className="field big" /> : <h2 className="pagetitle small2">{c.name}</h2>}
          <span className="muted small">{c.pyramid ? 'Pyramid' : sticker ? 'Sticker' : 'Grid'} · Journal {c.year}</span>
        </div>
        <TrackerBar t={c} color={c.color} bonus={c.bonus} />
        {c.canReveal && act.reveal && <button type="button" className="btn" onClick={act.reveal}>Reveal all stickers</button>}
        <button type="button" className={`btn${editing ? ' on' : ''}`} aria-pressed={editing} onClick={() => setEditing((e) => !e)}>{editing ? 'Done editing' : 'Edit'}</button>
      </div>
      <LogoBar logos={c.logos} editing={editing} onSet={act.setLogo} />
      <Blurb text={c.description} editing={editing} onSave={act.describe} />
      {editing && (
        <div className="bcard gedit">
          <span className="lbl2">Challenge color</span><Swatches value={c.color} label="Challenge color" onPick={act.color} />
 {<div className="addrow"><input className="field small" aria-label={c.pyramid ? 'New row' : 'New sub-category'} placeholder={c.pyramid ? 'New row (for example Duology)' : 'New sub-category'} value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
            <button type="button" className="mini" onClick={() => { if (newGroup.trim()) { act.addGroup(newGroup.trim()); setNewGroup(''); } }}>{c.pyramid ? 'Add row' : 'Add sub-category'}</button></div>}
          {act.setLimit && <LimitSettings required={c.required} allowBonus={c.allowBonus} prompts={c.loose.concat(c.groups.flatMap((g) => g.slots)).filter((x) => !x.is_optional).length} onSave={act.setLimit} />}
          {act.askAll && <NoteSettings ask={c.askNote} label={c.noteLabel} onSave={act.askAll} />}
          {!c.pyramid && keys.length > 1 && <button type="button" className="mini" onClick={act.shuffleCards}>Shuffle the cards</button>}
          {deleting
            ? <span className="movebtns"><button type="button" className="mini danger" onClick={act.remove}>Delete the whole challenge</button><button type="button" className="mini" onClick={() => setDeleting(false)}>Keep</button></span>
            : <button type="button" className="mini" onClick={() => setDeleting(true)}>Delete challenge</button>}
        </div>
      )}
      {sticker && editing && act.addStickers && <AddStickers add={act.addStickers} attach={act.attachStickers} missing={c.loose.concat(c.groups.flatMap((g) => g.slots)).filter((x) => !x.art && !x.is_free).length} groups={c.groups.map((g) => ({ id: g.id, name: g.name }))} />}
      {c.pyramid ? (
        <>
          <h3 className="pyrhead">Pyramid</h3>
          {pyramidRows}
          {(c.loose.length > 0 || editing) && (
            <section className="bcard gcard extras" style={{ ['--gc' as string]: c.color }} aria-label="Extra prompts">
              <header className="ghead"><h2 className="gname" style={{ background: c.color, color: readableOn(c.color) }}>Extra prompts</h2></header>
              {slotList(c.loose, null)}
            </section>
          )}
        </>
      ) : <div ref={cardsBox} data-boost={split ? '' : undefined} className={`gcards${split ? ' split' : ''}`} style={{ ['--k' as string]: keys.length <= 3 ? 1 : keys.length <= 5 ? 2 : keys.length <= 6 ? 3 : 4 }}>{shownKeys.map(renderCard)}</div>}
      {c.total === 0 && !editing && <p className="muted">This challenge has no prompts yet. Choose Edit to add some.</p>}
      {picking && <ReadPicker prompt={picking.label} search={act.search} noteLabel={(picking.askNote ?? c.askNote) && act.note ? c.noteLabel : undefined} onClose={() => setPicking(null)} onPick={(readId, note) => { act.fill(picking.id, readId, note); setPicking(null); }} />}
    </div>
  );
}
