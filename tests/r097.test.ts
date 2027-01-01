import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/adapter';
import { migrateNodeDb } from '../src/db/nodeDb';
import { attachToUpNext, findBooks } from '../src/repo/boardGame';
import { createGrid, getChallenge, listReadChallenges } from '../src/repo/challenges';
import { getBookLog } from '../src/repo/bookLog';
import { addToShelf, listShelf } from '../src/repo/shelf';
import { generateBoard, planTile, linkedReadIds, takeTurn, type Board } from '../src/domain/boardGame/board';

let db: Db;
beforeEach(() => { db = migrateNodeDb(); });

describe('board game: add a book to Up Next for a space', () => {
  it('moves a TBR book to Up Next with a planned read and puts it on the linked challenge prompts', async () => {
    const id = await createGrid(db, { year: 2026, name: 'Reading 2026', prompts: ['Red cover'] });
    await db.execute('UPDATE challenge SET published = 1 WHERE id = ?', [id]);
    const slotId = (await getChallenge(db, id))!.loose[0].id;
    const tbr = await addToShelf(db, { title: 'Shelf Book', authors: ['Wren'], shelf: 'tbr' });
    expect((await findBooks(db, '')).map((b) => b.title)).toEqual(['Shelf Book']);
    const res = await attachToUpNext(db, tbr, [{ challenge: 'Reading 2026', label: 'Red cover', slotId, auto: true } as never]);
    expect(res.added).toEqual(['Reading 2026: Red cover']);
    const log = (await getBookLog(db, tbr, res.readId))!;
    expect(log.read?.status).toBe('on_hold');
    expect(log.read?.start_date).toBeNull();
    expect(log.book.shelf).toBe('up_next');
    expect((await listShelf(db)).map((b) => b.title)).toEqual(['Shelf Book']);
    expect((await listReadChallenges(db, res.readId)).map((x) => x.label)).toEqual(['Red cover']);
    // adding it again does not make a second read
    const again = await attachToUpNext(db, tbr, []);
    expect(again.readId).toBe(res.readId);
  });
  it('remembers the book on the space and counts its read as used', () => {
    let b: Board = generateBoard({ seed: 7, size: 25, stretch: 'balanced' });
    b = takeTurn(b, [3], false);
    expect(b.phase).toBe('play');
    b = planTile(b, { bookId: 'b1', readId: 'r1', title: 'Shelf Book' });
    expect(b.tiles[b.current!].planned).toEqual({ bookId: 'b1', readId: 'r1', title: 'Shelf Book' });
    expect(linkedReadIds(b)).toContain('r1');
  });
});
