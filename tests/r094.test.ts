import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/adapter';
import { migrateNodeDb } from '../src/db/nodeDb';
import { createBook } from '../src/repo/books';
import { getBookLog } from '../src/repo/bookLog';
import { addCharacterToBook, createCharacter, mergeCharacters, setCharacterPov } from '../src/repo/characters';
import { mergeBooks } from '../src/repo/bookMerge';

let db: Db;
beforeEach(() => { db = migrateNodeDb(); });

const povOf = async (bookId: string) => (await getBookLog(db, bookId, null))!.characters.map((c) => [c.name, c.pov]);

describe('POV characters', () => {
  it('belong to one book: the same character can be the POV in one book and not in another', async () => {
    const a = await createBook(db, { title: 'Wolf in Sheep\'s Clothing', authors: ['Charlie Adhara'] });
    const b = await createBook(db, { title: 'Another One', authors: ['Charlie Adhara'] });
    const cooper = await createCharacter(db, 'Cooper');
    const oliver = await createCharacter(db, 'Oliver');
    await addCharacterToBook(db, cooper, a, 'main'); await addCharacterToBook(db, oliver, a, 'main'); await addCharacterToBook(db, cooper, b, 'main');
    const bc = async (bookId: string, name: string) => (await getBookLog(db, bookId, null))!.characters.find((c) => c.name === name)!.bc_id;
    await setCharacterPov(db, await bc(a, 'Cooper'), true);
    expect(await povOf(a)).toEqual([['Cooper', 1], ['Oliver', 0]]);
    expect(await povOf(b)).toEqual([['Cooper', 0]]);
    await setCharacterPov(db, await bc(a, 'Cooper'), false);
    expect((await povOf(a)).map((x) => x[1])).toEqual([0, 0]);
  });

  it('survive merging two books and merging two characters', async () => {
    const a = await createBook(db, { title: 'Same', authors: ['A'] });
    const b = await createBook(db, { title: 'Same', authors: ['A'] });
    const x = await createCharacter(db, 'Cooper');
    const y = await createCharacter(db, 'Cooper (dup)');
    await addCharacterToBook(db, x, a, 'main'); await addCharacterToBook(db, y, b, 'main');
    await setCharacterPov(db, (await getBookLog(db, b, null))!.characters[0].bc_id, true);
    await mergeBooks(db, a, b, {});
    expect(await povOf(a)).toEqual([['Cooper', 0], ['Cooper (dup)', 1]]);
    await mergeCharacters(db, x, y);
    expect(await povOf(a)).toEqual([['Cooper', 1]]);
  });
});

describe('wrap-up export progress', () => {
  it('reports each book as it is read and keeps the books in order', async () => {
    const { buildWrapup } = await import('../src/backup/wrapup');
    const { createRead, updateRead } = await import('../src/repo/bookLog');
    for (const [t, d] of [['B', '2026-02-01'], ['A', '2026-01-01'], ['C', '2026-03-01']]) {
      const id = await createBook(db, { title: t, authors: ['X'] });
      const r = await createRead(db, id, 'finished'); await updateRead(db, r, { finish_date: d });
    }
    const seen: number[] = [];
    const out = await buildWrapup(db, { year: 2026, month: null }, { includeCovers: false, now: new Date('2026-12-31'), onProgress: (d, t) => { expect(t).toBe(3); seen.push(d); } });
    expect(seen).toEqual([1, 2, 3]);
    expect((out.data.books as { title: string }[]).map((b) => b.title)).toEqual(['A', 'B', 'C']);
  });
});

describe('wrap-up export: series counts and bracket', () => {
  it('counts released, unreleased and not-added series books, and includes the bracket', async () => {
    const { buildWrapup } = await import('../src/backup/wrapup');
    const { createRead, updateRead } = await import('../src/repo/bookLog');
    const { createSeries, setBookSeries } = await import('../src/repo/series');
    const { setMonthPick } = await import('../src/repo/bracket');
    const sid = await createSeries(db, 'Saga', { totalBooks: 5 });
    const ids: string[] = [];
    for (let i = 1; i <= 3; i++) { const id = await createBook(db, { title: `Saga ${i}`, authors: ['X'] }); await setBookSeries(db, id, sid, i); ids.push(id); }
    const r = await createRead(db, ids[0], 'finished'); await updateRead(db, r, { finish_date: '2026-02-01', rating: 18 });
    await db.execute("INSERT INTO format_release (id, book_id, format, status) VALUES ('fr1', ?, 'ebook', 'tba')", [ids[2]]);
    await setMonthPick(db, 2026, 2, r);
    const out = await buildWrapup(db, { year: 2026, month: null }, { includeCovers: false, now: new Date('2026-12-31') });
    const s = (out.data.series as Record<string, unknown>[])[0];
    expect(s).toMatchObject({ plannedBooks: 5, inApp: 3, released: 2, unreleased: 1, notAdded: 2, read_ever: 1 });
    const br = out.data.bracket as { months: { month: string; pick: { title: string } | null }[] };
    expect(br.months[1]).toMatchObject({ month: 'February', pick: { title: 'Saga 1' } });
    expect(br.months).toHaveLength(12);
  });
});
