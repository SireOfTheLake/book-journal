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
