import { Inline, parseInline } from '@/lib/inline';
import { ArticleDoc, Block } from '@/lib/types';

function render(nodes: Inline[]): React.ReactNode[] {
  return nodes.map((n, i) => {
    if (n.kind === 'text') return n.text;
    if (n.kind === 'bold') return <strong key={i}>{render(n.children)}</strong>;
    if (n.kind === 'italic') return <em key={i}>{render(n.children)}</em>;
    return <a key={i} href={n.href} className="text-orange-700 underline">{render(n.children)}</a>;
  });
}
/** Text is turned into React elements, never raw HTML, so nothing can be injected. */
const inline = (text: string) => render(parseInline(text));

function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((b, i) => {
    if (b.type === 'paragraph')
      return b.text.split(/\n{2,}/).filter((p) => p.trim()).map((p, j) =>
        <p key={`${i}-${j}`} className="my-4 whitespace-pre-line leading-7">{inline(p)}</p>);
    if (b.type === 'list') {
      const List = b.ordered ? 'ol' : 'ul';
      return (
        <List key={i} className={`my-4 space-y-1 pl-6 ${b.ordered ? 'list-decimal' : 'list-disc'}`}>
          {b.items.filter((x) => x.trim()).map((x, j) => <li key={j}>{inline(x)}</li>)}
        </List>
      );
    }
    if (b.type === 'table')
      return (
        <div key={i} className="my-6 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            {b.headers.some((h) => h.trim()) && (
              <thead><tr>{b.headers.map((h, j) => <th key={j} scope="col" className="border border-slate-300 bg-slate-100 p-2 text-left">{inline(h)}</th>)}</tr></thead>
            )}
            <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border border-slate-300 p-2 align-top">{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    return b.url ? (
      <figure key={i} className="my-6">
        <img src={b.url} alt={b.alt} className="w-full rounded-lg" />
        {b.caption && <figcaption className="mt-2 text-center text-sm text-slate-500">{b.caption}</figcaption>}
      </figure>
    ) : null;
  });
}

const hasContent = (b: Block) =>
  b.type === 'paragraph' ? !!b.text.trim()
  : b.type === 'list' ? b.items.some((i) => i.trim())
  : b.type === 'table' ? b.rows.some((r) => r.some((c) => c.trim()))
  : !!b.url;

const h2 = 'mt-10 mb-3 text-2xl font-bold';
const h3 = 'mt-6 mb-2 text-xl font-semibold';

/** Used by both the admin preview and the public page, so they cannot drift apart. */
export function ArticleView({ doc }: { doc: ArticleDoc }) {
  const faqs = doc.faqs.filter((f) => f.question.trim() && f.answer.trim());
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-4xl font-extrabold leading-tight">{doc.h1 || doc.title}</h1>
      {doc.featuredImage.url && <img src={doc.featuredImage.url} alt={doc.featuredImage.alt} className="mt-6 w-full rounded-xl" />}
      <Blocks blocks={doc.intro} />
      {doc.sections.map((s) => (
        <section key={s.id}>
          {s.heading && <h2 className={h2}>{s.heading}</h2>}
          <Blocks blocks={s.blocks} />
          {s.subsections.map((x) => (
            <section key={x.id}>
              {x.heading && <h3 className={h3}>{x.heading}</h3>}
              <Blocks blocks={x.blocks} />
            </section>
          ))}
        </section>
      ))}
      {faqs.length > 0 && (
        <section>
          <h2 className={h2}>Frequently Asked Questions</h2>
          {faqs.map((f) => (
            <div key={f.id}>
              <h3 className={h3}>{f.question}</h3>
              <p className="whitespace-pre-line leading-7">{inline(f.answer)}</p>
            </div>
          ))}
        </section>
      )}
      {doc.conclusion.blocks.some(hasContent) && (
        <section>
          <h2 className={h2}>{doc.conclusion.heading || 'Conclusion'}</h2>
          <Blocks blocks={doc.conclusion.blocks} />
        </section>
      )}
      {(doc.cta.heading || doc.cta.text || doc.cta.buttonUrl) && (
        <aside className="mt-10 rounded-xl bg-navy text-white p-6 text-center">
          {doc.cta.heading && <h2 className="text-xl font-bold">{doc.cta.heading}</h2>}
          {doc.cta.text && <p className="mt-2">{inline(doc.cta.text)}</p>}
          {doc.cta.buttonUrl && (
            <a href={doc.cta.buttonUrl} className="mt-4 inline-block rounded-lg bg-brand px-5 py-2 font-semibold text-navy">
              {doc.cta.buttonLabel || 'Learn more'}
            </a>
          )}
        </aside>
      )}
    </article>
  );
}
