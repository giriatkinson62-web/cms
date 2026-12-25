/**
 * How bold, italic and links are stored: **bold**, *italic*, [text](url), with a
 * backslash before a literal * [ ] or \. The website and the editor share this parser.
 */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; children: Inline[] }
  | { kind: 'italic'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] };

const LINK = /\[((?:\\.|[^\]\\\n])+)\]\(([^)\s]+)\)/y;

export const isSafeHref = (url: string) => /^(https?:\/\/|mailto:|tel:|\/(?![\/\\]))/i.test(url);

/** `**` switches bold on or off, `*` italic, `***` both. An unpaired one is ordinary text. */
function parseMarks(source: string): Inline[] {
  const parts: ({ text: string } | { stars: number })[] = [];
  for (const m of source.matchAll(/\\([\\*[\]])|(\*{1,3})|([^\\*]+|\\)/g))
    parts.push(m[2] ? { stars: m[2].length } : { text: m[1] ?? m[3] });
  const paired = (bit: 1 | 2) => {
    const uses = parts.filter((p) => 'stars' in p && p.stars & bit);
    return new Set(uses.slice(0, uses.length - (uses.length % 2)));
  };
  const italics = paired(1);
  const bolds = paired(2);

  const out: Inline[] = [];
  let bold = false;
  let italic = false;
  const add = (text: string) => {
    let list = out;
    for (const kind of [bold && 'bold', italic && 'italic'] as const) {
      if (!kind) continue;
      let last = list[list.length - 1];
      if (last?.kind !== kind) list.push((last = { kind, children: [] }));
      list = (last as { children: Inline[] }).children;
    }
    const last = list[list.length - 1];
    if (last?.kind === 'text') last.text += text;
    else list.push({ kind: 'text', text });
  };
  for (const p of parts) {
    if ('text' in p) { add(p.text); continue; }
    if (p.stars & 2) bolds.has(p) ? (bold = !bold) : add('**');
    if (p.stars & 1) italics.has(p) ? (italic = !italic) : add('*');
  }
  return out;
}

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\\') { i++; continue; }
    if (source[i] !== '[') continue;
    LINK.lastIndex = i;
    const m = LINK.exec(source);
    if (!m || !isSafeHref(m[2])) continue;
    out.push(...parseMarks(source.slice(start, i)), { kind: 'link', href: m[2], children: parseMarks(m[1]) });
    start = LINK.lastIndex;
    i = start - 1;
  }
  out.push(...parseMarks(source.slice(start)));
  return out;
}

export const toPlain = (source: string): string => {
  const walk = (nodes: Inline[]): string => nodes.map((n) => (n.kind === 'text' ? n.text : walk(n.children))).join('');
  return walk(parseInline(source));
};

export const escapeInline = (s: string) => s.replace(/[\\*[\]]/g, '\\$&');
