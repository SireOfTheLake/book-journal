import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/adapter';
import { migrateNodeDb } from '../src/db/nodeDb';
import { createBook } from '../src/repo/books';
import { createRead, updateBook, updateRead } from '../src/repo/bookLog';
import * as ch from '../src/repo/challenges';
import { listChallengeLogos, pickLogo, setChallengeLogo } from '../src/repo/challengeLogos';
import { listIncompleteReads } from '../src/repo/home';
import { inPrintedMonth } from '../src/pages/print/printContext';

let db: Db;
beforeEach(() => { db = migrateNodeDb(); });
const img = (n: string) => ({ dataUrl: `data:image/png;base64,${n}`, width: 10, height: 10, mime: 'image/png' });

describe('challenge logos', () => {
  it('stores up to three logos, replaces and removes them', async () => {
    const id = await ch.createGrid(db, { year: 2026, name: 'Prompts', prompts: ['A', 'B'] });
    expect((await listChallengeLogos(db)).size).toBe(0);
    await setChallengeLogo(db, id, 'large', img('L'));
    await setChallengeLogo(db, id, 'square', img('S'));
    let logos = (await listChallengeLogos(db, id)).get(id)!;
    expect(logos).toEqual({ large: img('L').dataUrl, wide: null, square: img('S').dataUrl });
    await setChallengeLogo(db, id, 'large', img('L2'));
    expect((await listChallengeLogos(db, id)).get(id)!.large).toBe(img('L2').dataUrl);
    await setChallengeLogo(db, id, 'square', null);
    logos = (await listChallengeLogos(db, id)).get(id)!;
    expect(logos.square).toBeNull();
    expect((await ch.getChallenge(db, id))!.logos.large).toBe(img('L2').dataUrl);
    const [row] = (await ch.listChallenges(db, 2026));
    expect(row.logos?.large).toBe(img('L2').dataUrl);
  });
  it('falls back to the closest shape', () => {
    expect(pickLogo({ large: null, wide: 'w', square: null }, 'square')).toBe('w');
    expect(pickLogo({ large: 'l', wide: 'w', square: null }, 'wide')).toBe('w');
    expect(pickLogo({ large: null, wide: null, square: null }, 'large')).toBeNull();
    expect(pickLogo(undefined, 'large')).toBeNull();
  });
  it('shows a logo and sticker on the read\'s challenge list', async () => {
    const id = await ch.createSticker(db, { year: 2026, name: 'Stickers', stickers: [{ prompt: 'One', image: img('ST') }] });
    await setChallengeLogo(db, id, 'square', img('S'));
    const b = await createBook(db, { title: 'T', authors: ['A'] });
    const r = await createRead(db, b, 'finished');
    const c = (await ch.getChallenge(db, id))!;
    await ch.fillSlot(db, c.loose[0].id, r);
    const [item] = await ch.listReadChallenges(db, r);
    expect(item.art).toBe(img('ST').dataUrl);
    expect(item.logos?.square).toBe(img('S').dataUrl);
  });
});

describe('finished books to complete', () => {
  it('lists finished reads missing a format, source, rating, point of view or perspective', async () => {
    const b1 = await createBook(db, { title: 'Complete', authors: ['A'] });
    const r1 = await createRead(db, b1, 'finished');
    const b2 = await createBook(db, { title: 'Bare', authors: ['A'] });
    const r2 = await createRead(db, b2, 'finished');
    const b3 = await createBook(db, { title: 'Reading', authors: ['A'] });
    await createRead(db, b3, 'reading');
    await updateRead(db, r2, { format: 'audio' });
    await updateRead(db, r1, { format: 'audio', rating: 16 });
    await updateBook(db, b1, { pov: 'single', perspective: '1st' });
    const list = await listIncompleteReads(db);
    expect(list.map((x) => x.title).sort()).toEqual(['Bare', 'Complete']);
    expect(list.find((x) => x.title === 'Bare')!.missing).toEqual(['Source', 'Rating', 'Point of view', 'Perspective', 'Narration style', 'Narrator']);
    expect(list.find((x) => x.title === 'Complete')!.missing).toEqual(['Source', 'Narration style', 'Narrator']);
    await db.execute("INSERT INTO source (id, name) VALUES ('s1', 'Library')");
    await db.execute("INSERT INTO narrator (id, name) VALUES ('n1', 'Narrator One')");
    await updateRead(db, r1, { source_id: 's1', narration_style: 'solo' });
    await db.execute('INSERT INTO read_narrator (id, read_id, narrator_id) VALUES (?, ?, ?)', ['rn1', r1, 'n1']);
    expect((await listIncompleteReads(db)).find((x) => x.title === 'Complete')!.missing).toEqual(['Accent', 'Narrator rating', 'Characters voiced']);
    // accents live in read_narrator_accent (one accent can cover a narrator voicing several characters)
    await db.execute("INSERT INTO accent (id, name) VALUES ('a1', 'British')");
    await db.execute("INSERT INTO read_narrator_accent (id, read_narrator_id, accent_id) VALUES ('rna1', 'rn1', 'a1')");
    expect((await listIncompleteReads(db)).find((x) => x.title === 'Complete')!.missing).toEqual(['Narrator rating', 'Characters voiced']);
    // one accent for the listen is enough, even with two narrators; a narrator's usual accent counts too
    await db.execute("INSERT INTO narrator (id, name) VALUES ('n2', 'Narrator Two')");
    await db.execute('INSERT INTO read_narrator (id, read_id, narrator_id) VALUES (?, ?, ?)', ['rn2', r1, 'n2']);
    expect((await listIncompleteReads(db)).find((x) => x.title === 'Complete')!.missing).toEqual(['Narrator rating', 'Characters voiced']);
    await db.execute("UPDATE read_narrator_accent SET deleted_at = '2026-01-01' WHERE id = 'rna1'");
    expect((await listIncompleteReads(db)).find((x) => x.title === 'Complete')!.missing).toContain('Accent');
    await db.execute("INSERT INTO narrator_accent (id, narrator_id, accent_id) VALUES ('na1', 'n2', 'a1')");
    expect((await listIncompleteReads(db)).find((x) => x.title === 'Complete')!.missing).not.toContain('Accent');
  });
});

describe('printed month', () => {
  it('only points out dates in the printed month', () => {
    expect(inPrintedMonth({ year: 2026, month: 10 }, '2026-10-31')).toBe(true);
    expect(inPrintedMonth({ year: 2026, month: 10 }, '2026-11-01')).toBe(false);
    expect(inPrintedMonth({ year: 2026, month: null }, '2026-10-05')).toBe(false);
    expect(inPrintedMonth(null, '2026-10-05')).toBe(false);
    expect(inPrintedMonth({ year: 2026, month: 3 }, null)).toBe(false);
  });
});
