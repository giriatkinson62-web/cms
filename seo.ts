import { toPlain } from './inline';
import { ArticleDoc, Block } from './types';

export const META_TITLE = { min: 30, max: 60 };
export const META_DESC = { min: 70, max: 160 };

export function slugify(input: string): string {
  return input
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');
}

export const blockText = (b: Block): string =>
  b.type === 'paragraph' ? b.text
  : b.type === 'list' ? b.items.join(' ')
  : b.type === 'table' ? [...b.headers, ...b.rows.flat()].join(' ')
  : b.caption;

const words = (s: string) => ` ${toPlain(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
/** Whole-word match, so "seo" is not found inside "Seoul". */
export const contains = (text: string, kw: string) => !!kw.trim() && words(text).includes(words(kw));

export interface Check { label: string; ok: boolean }

export function seoReport(doc: ArticleDoc) {
  const { seo } = doc;
  const missing = [
    !seo.metaTitle && 'Meta title', !seo.metaDescription && 'Meta description', !doc.h1.trim() && 'Page headline',
    !seo.primaryKeyword && 'Primary keyword', !seo.secondaryKeywords.length && 'Secondary keywords',
    !seo.slug && 'URL slug', !doc.featuredImage.url && 'Featured image',
  ].filter(Boolean) as string[];

  const kw = seo.primaryKeyword;
  const body = [
    ...doc.intro, ...doc.sections.flatMap((s) => [...s.blocks, ...s.subsections.flatMap((h) => h.blocks)]),
    ...doc.conclusion.blocks,
  ].map(blockText).join(' ');
  const subheads = doc.sections.flatMap((s) => [s.heading, ...s.subsections.map((h) => h.heading)]).join(' | ');
  const opening = words(body).trim().split(' ').slice(0, 100).join(' ');

  const keywordChecks: Check[] = kw ? [
    { label: 'in the meta title', ok: contains(seo.metaTitle, kw) },
    { label: 'in the meta description', ok: contains(seo.metaDescription, kw) },
    { label: 'in the page headline', ok: contains(doc.h1, kw) },
    { label: 'in the URL slug', ok: contains(seo.slug.replace(/-/g, ' '), kw) },
    { label: 'in the first 100 words', ok: contains(opening, kw) },
    { label: 'in a section heading', ok: contains(subheads, kw) },
  ] : [];

  const everywhere = [doc.h1, subheads, body, ...doc.faqs.flatMap((f) => [f.question, f.answer])].join(' | ');
  const secondary: Check[] = seo.secondaryKeywords.map((k) => ({ label: k, ok: contains(everywhere, k) }));
  return { missing, keywordChecks, secondary };
}
