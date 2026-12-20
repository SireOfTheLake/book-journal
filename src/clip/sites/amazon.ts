import type { BookClip, ClipTag } from '../types';
import { clean, htmlToText, parseSeries, toIsoDate, validAsin, validIsbn } from '../dom';

// A product page on any Amazon store. The Kindle, paperback and audiobook pages lay things out the same way.
const FORMATS: [RegExp, NonNullable<BookClip['format']>][] = [
  [/audible|audiobook|audio cd/i, 'audio'], [/kindle|ebook/i, 'ebook'], [/paperback|hardcover|mass market|board book|library binding|spiral/i, 'physical'],
];

/** The page's picture is a small copy with a "Kindle Unlimited" sticker or similar; the same picture without any of that is at a fixed address. */
export function cleanAmazonCover(src: string | null | undefined): string | undefined {
  const m = /^(https?:\/\/[^/]*(?:media-amazon|images-amazon|ssl-images-amazon)\.com)\/images\/(?:W\/[^/]+\/images\/)?I\/([^./?]+)\./i.exec((src ?? '').trim());
  return m ? `${m[1]}/images/I/${m[2]}._SL1500_.jpg` : undefined;
}

// "Book 3 of 4: The Wild Edges" (under the title) or "(The Wild Edges Book 3)" (inside it)
function seriesOf(doc: Document, rawTitle: string): { series: string; position?: number } | null {
  const bullet = clean(doc.querySelector('#seriesBulletWidget_feature_div')?.textContent);
  const b = /^Book\s+([\d.]+)\s+of\s+[\d.]+\s*:\s*(.+)$/i.exec(bullet);
  if (b) return { series: clean(b[2]), position: Number(b[1]) };
  const t = /\(([^()]*?(?:Book|#|Vol\.?|Volume)\s*[\d.]+)\)\s*$/i.exec(rawTitle);
  return t ? parseSeries(t[1]) : null;
}

// Amazon titles carry marketing: "Calan: MM Shifter Romance (The Wild Edges Book 3)". The series bracket and a tagline after a colon are dropped; a real subtitle stays.
const TAGLINE = /\b(romance|novel|series|duet|trilogy|standalone|stand-alone|thriller|mystery|fantasy|mm|ff|mf|billionaire|enemies|fated|shifter|paranormal|contemporary|a [\w'’ -]+ story|book \d+)\b/i;
export function cleanAmazonTitle(raw: string): string {
  let t = clean(raw).replace(/\s*\([^()]*?(?:Book|#|Vol\.?|Volume)\s*[\d.]+\)\s*$/i, '').trim();
  const i = t.indexOf(':');
  if (i > 0 && TAGLINE.test(t.slice(i + 1))) t = t.slice(0, i).trim();
  return t;
}

export function fromAmazon(doc: Document, url: string): BookClip | null {
  const rawTitle = clean(doc.querySelector('#productTitle')?.textContent) || clean(doc.querySelector('#ebooksProductTitle')?.textContent);
  if (!rawTitle) return null;
  const title = cleanAmazonTitle(rawTitle);

  // The details list: "ASIN : B0G5YR17JD", "Publication date : Dec 4 2026", "Print length : 498 pages"
  const facts = new Map<string, string>();
  for (const li of Array.from(doc.querySelectorAll('#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li, #productDetails_detailBullets_sections1 tr'))) {
    const label = clean(li.querySelector('.a-text-bold, th')?.textContent).replace(/[\u200e\u200f:]/g, '').trim().toLowerCase();
    const value = clean(li.querySelector('.a-text-bold + span, td')?.textContent);
    if (label && value && !facts.has(label)) facts.set(label, value);
  }
  const rpiPages = clean(doc.querySelector('#rpi-attribute-book_details-ebook_pages .rpi-attribute-value')?.textContent);
  const pagesText = [facts.get('print length'), facts.get('paperback'), facts.get('hardcover'), rpiPages].find((v) => /\d/.test(v ?? ''));
  const pages = /(\d[\d,]*)\s*pages/i.exec(pagesText ?? '')?.[1];

  // "by Lark Taylor (Author)": narrators, illustrators and translators are not authors.
  const byline = Array.from(doc.querySelectorAll('#bylineInfo .author, #bylineInfo_feature_div .author'));
  const role = (el: Element) => clean(el.querySelector('.contribution')?.textContent).toLowerCase();
  const person = (el: Element) => clean(el.querySelector('a')?.textContent) || clean(el.firstChild?.textContent).replace(/,$/, '');
  const authors = Array.from(new Set(byline.filter((e) => !role(e) || /author|writer/.test(role(e))).map(person).filter(Boolean)));
  const narrators = Array.from(new Set(byline.filter((e) => /narrat/.test(role(e))).map(person).filter(Boolean)));
  const bylineText = clean(doc.querySelector('#bylineInfo')?.textContent);
  const fmtText = /Format:\s*([A-Za-z ]+?)(?:\s{2,}|$|Author)/.exec(bylineText)?.[1] ?? clean(doc.querySelector('#productSubtitle')?.textContent) ?? '';
  const selected = clean(doc.querySelector('#tmmSwatches .swatchElement.selected .slot-title, #tmm-grid-swatch-KINDLE.selected')?.textContent);
  const format = FORMATS.find(([re]) => re.test(`${fmtText} ${selected}`))?.[1];

  const parsed = seriesOf(doc, rawTitle);
  const asin = validAsin(facts.get('asin')) ?? /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/.exec(url)?.[1];
  const isbn = validIsbn(facts.get('isbn-13')) ?? validIsbn(facts.get('isbn-10'));
  const publisher = clean(facts.get('publisher')).replace(/\s*[;(].*$/, '') || undefined;

  const box = doc.querySelector('#bookDescription_feature_div .a-expander-content') ?? doc.querySelector('#bookDescription_feature_div') ?? doc.querySelector('#productDescription');
  const description = box ? htmlToText(doc, box.innerHTML.replace(/<span class="a-expander-prompt">.*?<\/span>/g, '')).replace(/\n*(Read more|Read less)\s*$/i, '').trim() || undefined : undefined;

  // The store's own category trail (Kindle Store > Kindle eBooks > Romance > Paranormal > Werewolves & Shifters): the store levels are left out.
  const tags: ClipTag[] = [];
  const crumbs = Array.from(doc.querySelectorAll('#wayfinding-breadcrumbs_feature_div a')).map((a) => clean(a.textContent)).filter(Boolean);
  for (const name of crumbs) if (!/^(kindle store|kindle ebooks|books|audible books( & originals)?|audiobooks|ebooks|all)$/i.test(name)) tags.push({ name, hint: 'genre' });

  // Audiobooks have square covers (like Audible's), so none is used for them.
  const img = doc.querySelector('#landingImage, #imgBlkFront, #ebooksImgBlkFront') as HTMLImageElement | null;
  const dynamic = Object.keys((() => { try { return JSON.parse(img?.getAttribute('data-a-dynamic-image') ?? '{}') as Record<string, unknown>; } catch { return {}; } })())[0];
  const cover = format === 'audio' ? undefined : cleanAmazonCover(img?.getAttribute('data-old-hires') || dynamic || img?.getAttribute('src'));
  const listening = clean(facts.get('listening length'));
  const lm = /(?:(\d+)\s*hours?)?\s*(?:and\s*)?(?:(\d+)\s*minutes?)?/i.exec(listening);
  const audioSeconds = listening && lm && (lm[1] || lm[2]) ? (Number(lm[1] ?? 0) * 60 + Number(lm[2] ?? 0)) * 60 : undefined;

  if (!authors.length) return null;
  return {
    v: 1, site: 'amazon', url: url.split('?')[0], title, authors,
    ...(narrators.length ? { narrators } : {}),
    ...(parsed ? { series: parsed.series, seriesPosition: parsed.position } : {}),
    pages: pages ? Number(pages.replace(/,/g, '')) : undefined,
    published: toIsoDate(facts.get('publication date')), publisher, isbn, asin, format, audioSeconds,
    description, cover, tags,
  };
}
