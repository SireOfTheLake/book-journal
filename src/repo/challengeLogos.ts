import type { Db } from '../db/adapter';
import { newId } from '../domain/ids';

export interface LogoImage { dataUrl: string; width?: number; height?: number; mime?: string }

/** The three shapes of challenge logo: a large one with no limits on its look, a small landscape rectangle, and a square. */
export type LogoKind = 'large' | 'wide' | 'square';
export const LOGO_KINDS: { kind: LogoKind; label: string; about: string }[] = [
  { kind: 'large', label: 'Large logo', about: 'Any shape. Shown big, such as at the top of the challenge and on its Book Log card.' },
  { kind: 'wide', label: 'Landscape logo', about: 'A small rectangle. Shown on the challenge tracker and in lists.' },
  { kind: 'square', label: 'Square logo', about: 'A small square. Shown beside a challenge on the Book Log and next to a tracked challenge.' },
];
export interface ChallengeLogos { large: string | null; wide: string | null; square: string | null }
export const NO_LOGOS: ChallengeLogos = { large: null, wide: null, square: null };
const COLUMN: Record<LogoKind, string> = { large: 'logo_large_id', wide: 'logo_wide_id', square: 'logo_square_id' };

/** The logo to show where a given shape is wanted: that shape if it exists, otherwise the closest one. */
export const pickLogo = (logos: ChallengeLogos | undefined, want: LogoKind): string | null => {
  if (!logos) return null;
  const order: Record<LogoKind, LogoKind[]> = { large: ['large', 'wide', 'square'], wide: ['wide', 'large', 'square'], square: ['square', 'wide', 'large'] };
  for (const k of order[want]) if (logos[k]) return logos[k];
  return null;
};

const IMG = (col: string) => `(SELECT i.file_path FROM image i WHERE i.id = c.${col} AND i.deleted_at IS NULL AND i.file_path <> '')`;

/** Logos of every challenge (or of one), keyed by challenge id. Challenges with no logo are left out. */
export async function listChallengeLogos(db: Db, challengeId?: string): Promise<Map<string, ChallengeLogos>> {
  const rows = await db.select<{ id: string; large: string | null; wide: string | null; square: string | null }>(
    `SELECT c.id AS id, ${IMG('logo_large_id')} AS large, ${IMG('logo_wide_id')} AS wide, ${IMG('logo_square_id')} AS square
     FROM challenge c WHERE c.deleted_at IS NULL${challengeId ? ' AND c.id = ?' : ''}`, challengeId ? [challengeId] : []);
  return new Map(rows.filter((r) => r.large || r.wide || r.square).map((r) => [r.id, { large: r.large, wide: r.wide, square: r.square }]));
}

/** Sets one logo of a challenge (null removes it). The old picture is deleted. */
export async function setChallengeLogo(db: Db, challengeId: string, kind: LogoKind, image: LogoImage | null) {
  const col = COLUMN[kind];
  const [old] = await db.select<{ id: string | null }>(`SELECT ${col} AS id FROM challenge WHERE id = ? AND deleted_at IS NULL`, [challengeId]);
  if (!old) throw new Error('That challenge no longer exists.');
  let next: string | null = null;
  if (image) {
    next = newId();
    await db.execute('INSERT INTO image (id, file_path, mime_type, width, height) VALUES (?, ?, ?, ?, ?)', [next, image.dataUrl, image.mime ?? null, image.width ?? null, image.height ?? null]);
  }
  await db.execute(`UPDATE challenge SET ${col} = ? WHERE id = ?`, [next, challengeId]);
  if (old.id) await db.execute("UPDATE image SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?", [old.id]);
}
