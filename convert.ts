/** Translates between the stored article structure and the one-page editor. */
import type { JSONContent } from '@tiptap/react';
import { Inline, escapeInline, parseInline } from './inline';
import { ArticleDoc, Block, Section, Subsection } from './types';

type Mark = NonNullable<JSONContent['marks']>[number];

function inlineNodes(source: string): JSONContent[] {
  const out: JSONContent[] = [];
  const walk = (nodes: Inline[], marks: Mark[]) => {
    for (const n of nodes) {
      if (n.kind === 'text') {
        n.text.split('\n').forEach((line, i) => {
          if (i) out.push({ type: 'hardBreak' });
          if (line) out.push({ type: 'text', text: line, marks });
        });
      } else {
        walk(n.children, [...marks, n.kind === 'link' ? { type: 'link', attrs: { href: n.href } } : { type: n.kind }]);
      }
    }
  };
  walk(parseInline(source), []);
  return out;
}

/** Writes only the changes in bold and italic from one piece of text to the next. */
function marked(nodes: JSONContent[]): string {
  let out = '';
  let bold = false;
  let italic = false;
  for (const n of nodes) {
    const hard = n.type === 'hardBreak';
    const has = (type: string) => !hard && !!n.marks?.some((m) => m.type === type);
    if (!hard) {
      out += (has('bold') !== bold ? '**' : '') + (has('italic') !== italic ? '*' : '');
      bold = has('bold');
      italic = has('italic');
    }
    out += hard ? '\n' : escapeInline(n.text ?? '');
  }
  return out + (bold ? '**' : '') + (italic ? '*' : '');
}

function serialize(nodes: JSONContent[]): string {
  const href = (n: JSONContent): string => n.marks?.find((m) => m.type === 'link')?.attrs?.href ?? '';
  let out = '';
  for (let i = 0; i < nodes.length;) {
    const link = href(nodes[i]);
    let j = i + 1;
    while (j < nodes.length && href(nodes[j]) === link) j++;
    const inner = marked(nodes.slice(i, j));
    out += link && inner.trim() ? `[${inner}](${link.replace(/ /g, '%20').replace(/\)/g, '%29')})` : inner;
    i = j;
  }
  return out;
}

export const inlineText = (node: JSONContent) => serialize(node.content ?? []);
/** All text in a node, one line: used for list items and table cells. */
const flat = (node: JSONContent): string =>
  node.type === 'paragraph' ? inlineText(node).replace(/\n/g, ' ') : (node.content ?? []).map(flat).filter(Boolean).join(' ');

const paragraph = (source: string): JSONContent => ({ type: 'paragraph', content: inlineNodes(source) });

export function blocksToNodes(blocks: Block[]): JSONContent[] {
  return blocks.flatMap((b): JSONContent[] => {
    if (b.type === 'paragraph') return b.text.split(/\n{2,}/).filter((p) => p.trim()).map(paragraph);
    if (b.type === 'list') {
      const items = b.items.filter((i) => i.trim());
      return items.length
        ? [{ type: b.ordered ? 'orderedList' : 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [paragraph(i)] })) }]
        : [];
    }
    if (b.type === 'table') {
      if (!b.headers.length) return [];
      const row = (cells: string[], type: string) => ({ type: 'tableRow', content: cells.map((c) => ({ type, content: [paragraph(c)] })) });
      return [{ type: 'table', content: [row(b.headers, 'tableHeader'), ...b.rows.map((r) => row(r, 'tableCell'))] }];
    }
    return b.url ? [{ type: 'image', attrs: { src: b.url, alt: b.alt, caption: b.caption } }] : [];
  });
}

export function nodeToBlocks(node: JSONContent): Block[] {
  switch (node.type) {
    case 'paragraph': {
      const text = inlineText(node);
      return text.trim() ? [{ type: 'paragraph', text }] : [];
    }
    case 'bulletList':
    case 'orderedList': {
      const items: string[] = [];
      const collect = (list: JSONContent) => list.content?.forEach((li) => {
        const nested = (c: JSONContent) => c.type === 'bulletList' || c.type === 'orderedList';
        const text = (li.content ?? []).filter((c) => !nested(c)).map(flat).join(' ').trim();
        if (text) items.push(text);
        li.content?.filter(nested).forEach(collect);
      });
      collect(node);
      return items.length ? [{ type: 'list', ordered: node.type === 'orderedList', items }] : [];
    }
    case 'table': {
      const rows = node.content ?? [];
      const cells = rows.map((r) => (r.content ?? []).map(flat));
      if (!cells.length) return [];
      const hasHeader = rows[0].content?.every((c) => c.type === 'tableHeader');
      return [{ type: 'table', headers: hasHeader ? cells[0] : cells[0].map(() => ''), rows: hasHeader ? cells.slice(1) : cells }];
    }
    case 'image':
      return [{ type: 'image', url: node.attrs?.src ?? '', alt: node.attrs?.alt ?? '', caption: node.attrs?.caption ?? '' }];
    default:
      return (node.content ?? []).flatMap(nodeToBlocks);
  }
}

export function bodyToContent(doc: Pick<ArticleDoc, 'intro' | 'sections'>): JSONContent {
  const heading = (level: number, h: Subsection): JSONContent =>
    ({ type: 'heading', attrs: { level, sid: h.id }, content: h.heading ? [{ type: 'text', text: h.heading }] : [] });
  const content = [
    ...blocksToNodes(doc.intro),
    ...doc.sections.flatMap((s) => [
      heading(2, s), ...blocksToNodes(s.blocks),
      ...s.subsections.flatMap((h) => [heading(3, h), ...blocksToNodes(h.blocks)]),
    ]),
  ];
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

export function contentToBody(content: JSONContent): Pick<ArticleDoc, 'intro' | 'sections'> {
  const intro: Block[] = [];
  const sections: Section[] = [];
  const seen = new Set<string>();
  let target = intro;
  for (const node of content.content ?? []) {
    if (node.type !== 'heading') { target.push(...nodeToBlocks(node)); continue; }
    const text = (node.content ?? []).map((c) => c.text ?? ' ').join('').trim();
    if (!text) continue;
    let id: string = node.attrs?.sid ?? '';
    if (!id || seen.has(id)) id = Math.random().toString(36).slice(2, 10);
    seen.add(id);
    const part = { id, heading: text, blocks: [] as Block[] };
    // A subheading with no heading above it is treated as a heading.
    if (node.attrs?.level === 3 && sections.length) sections[sections.length - 1].subsections.push(part);
    else sections.push({ ...part, subsections: [] });
    target = part.blocks;
  }
  return { intro, sections };
}
