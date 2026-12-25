'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { blocksToNodes, bodyToContent, contentToBody, nodeToBlocks } from '@/lib/convert';
import { seoReport } from '@/lib/seo';
import { BLOG_PATH } from '@/lib/site';
import { Article, ArticleDoc, Permission, emptyDoc } from '@/lib/types';
import { ArticleView } from './ArticleView';
import { Controls, ImageField, move } from './fields';
import { RichEditor } from './RichEditor';
import { SeoPanel } from './SeoPanel';

// Works on plain http too, where crypto.randomUUID is unavailable.
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export function Editor({ id }: { id: string }) {
  const router = useRouter();
  const [article, setArticle] = useState<Article | null>(null);
  const [doc, setDoc] = useState<ArticleDoc | null>(id === 'new' ? emptyDoc() : null);
  const [perms, setPerms] = useState<Permission[]>([]);
  const [tab, setTab] = useState<'content' | 'seo'>('content');
  const [preview, setPreview] = useState(false);
  const [when, setWhen] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    api<{ permissions: Permission[] }>('me').then((m) => setPerms(m.permissions)).catch((e) => setMessage({ text: e.message, error: true }));
    if (id !== 'new') api<Article>(`articles/${id}`).then((a) => { setArticle(a); setDoc(a.doc); }).catch((e) => setMessage({ text: e.message, error: true }));
  }, [id]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!doc) return <p className="p-8">{message?.text ?? 'Loading…'}</p>;

  const canWrite = perms.includes('cms.write');
  const canPublish = perms.includes('cms.publish');
  const update = (update: (d: ArticleDoc) => ArticleDoc) => {
    setDoc((d) => update(d!));
    setDirty(true);
    setMessage(null);
  };
  const change = (next: ArticleDoc) => update(() => next);
  const patch = (p: Partial<ArticleDoc>) => update((d) => ({ ...d, ...p }));
  const setFaq = (id: string, p: object) => update((d) => ({ ...d, faqs: d.faqs.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

  async function persist(): Promise<Article> {
    const saved = article
      ? await api<Article>(`articles/${article.id}`, 'PUT', { doc, version: article.version })
      : await api<Article>('articles', 'POST', { doc });
    // Changes the address without remounting, so messages stay on screen.
    if (!article) window.history.replaceState(null, '', `/platform/cms/${saved.id}`);
    setArticle(saved);
    setDoc(saved.doc);
    setDirty(false);
    return saved;
  }

  async function run(done: string, work: () => Promise<Article | void>) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await work();
      if (result) setArticle(result);
      setMessage({ text: done });
    } catch (e: any) {
      setMessage({ text: e.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  const saveDraft = () => run('Draft saved.', async () => { await persist(); });

  /** Saves what is on screen first (if this admin may edit), then applies the action to that version. */
  const act = (action: string, done: string, extra: object = {}) =>
    run(done, async () => {
      const current = canWrite && (dirty || !article) ? await persist() : article!;
      return api<Article>(`articles/${current.id}/${action}`, 'POST', { version: current.version, ...extra });
    });

  const publish = () => {
    const { missing } = seoReport(doc);
    if (missing.length && !confirm(`These SEO fields are missing: ${missing.join(', ')}.\n\nPublish anyway?`)) return;
    act('publish', 'Published. The article is live.');
  };

  const status = article?.status ?? 'draft';

  return (
    <div className="mx-auto max-w-6xl p-4">
      <header className="sticky top-0 z-10 -mx-4 mb-4 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/platform/cms" className="btn-sm" onClick={(e) => { if (dirty && !confirm('Leave without saving?')) e.preventDefault(); }}>← Articles</Link>
          <span className="rounded-full bg-slate-200 px-2 py-1 text-xs font-semibold uppercase">{status}</span>
          {article?.hasUnpublishedChanges && <span className="text-xs text-amber-700">Live page has older content</span>}
          {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            {article?.liveSlug && <a className="btn" href={`${BLOG_PATH}/${article.liveSlug}`} target="_blank" rel="noreferrer">View live</a>}
            <button className="btn" onClick={() => setPreview(true)}>Preview</button>
            {canWrite && <button className="btn" disabled={busy} onClick={saveDraft}>Save draft</button>}
            {canPublish && article?.liveSlug && (
              <button className="btn" disabled={busy} onClick={() => confirm('Take this article off the website?') &&
                run('Unpublished.', () => api<Article>(`articles/${article.id}/unpublish`, 'POST', { version: article.version }))}>Unpublish</button>
            )}
            {canPublish && <button className="btn-primary" disabled={busy} onClick={publish}>{article?.liveSlug ? 'Publish changes' : 'Publish'}</button>}
          </div>
        </div>
        {canPublish && (
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-sm">
            {article?.scheduledAt ? (
              <>
                <span>Scheduled for {new Date(article.scheduledAt).toLocaleString()} (later edits are not included until you reschedule)</span>
                <button className="btn-sm" disabled={busy} onClick={() => run('Schedule cancelled.', () => api<Article>(`articles/${article.id}/cancel-schedule`, 'POST', { version: article.version }))}>Cancel schedule</button>
              </>
            ) : null}
            <input type="datetime-local" className="input w-auto" aria-label="Publish date and time" value={when} onChange={(e) => setWhen(e.target.value)} />
            <button className="btn-sm" disabled={busy || !when} onClick={() => act('schedule', 'Publication scheduled.', { at: new Date(when).toISOString() })}>Schedule</button>
          </div>
        )}
        {message && <p role="status" className={`mt-2 rounded p-2 text-sm ${message.error ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'}`}>{message.text}</p>}
      </header>

      <label className="mb-4 block"><span className="label">Article title</span>
        <input className="input text-lg font-semibold" disabled={!canWrite || busy} value={doc.title} placeholder="Best Digital Marketing Courses for Beginners"
          onChange={(e) => patch({ title: e.target.value, h1: doc.h1 === doc.title ? e.target.value : doc.h1 })} />
      </label>

      <nav className="mb-4 flex gap-2 border-b border-slate-200">
        {(['content', 'seo'] as const).map((t) => (
          <button key={t} className={tab === t ? 'tab-on' : 'tab'} onClick={() => setTab(t)}>{t === 'seo' ? 'SEO settings' : 'Content'}</button>
        ))}
      </nav>

      <fieldset disabled={!canWrite || busy} className="min-w-0">
        {tab === 'seo' ? <SeoPanel doc={doc} articleId={article?.id ?? null} onChange={change} /> : (
          <div className="space-y-4">
            <div className="card space-y-3">
              <h2 className="card-title">Headline and cover image</h2>
              <label className="block"><span className="label">Page headline</span>
                <input className="input text-base font-bold" value={doc.h1} onChange={(e) => patch({ h1: e.target.value })} />
              </label>
              <span className="label">Featured image</span>
              <ImageField {...doc.featuredImage} onChange={(featuredImage) => patch({ featuredImage })} />
            </div>

            <div className="card space-y-2">
              <div>
                <h2 className="card-title">Article content</h2>
                <p className="hint">Type as you would in Word. Select text to make it bold, and use the style menu for headings.</p>
              </div>
              <RichEditor variant="full" label="Article content" disabled={!canWrite || busy} content={bodyToContent(doc)}
                onChange={(json) => patch(contentToBody(json))} />
            </div>

            <div className="card space-y-3">
              <h2 className="card-title">Frequently asked questions</h2>
              {doc.faqs.map((f, i) => {
                const set = (p: object) => setFaq(f.id, p);
                return (
                  <div key={f.id} className="space-y-2 rounded-md border p-3">
                    <div className="flex gap-2">
                      <input className="input" placeholder="Question" aria-label={`Question ${i + 1}`} value={f.question} onChange={(e) => set({ question: e.target.value })} />
                      <Controls label="FAQ" index={i} count={doc.faqs.length} onMove={(by) => patch({ faqs: move(doc.faqs, i, by) })} onRemove={() => patch({ faqs: doc.faqs.filter((_, j) => j !== i) })} />
                    </div>
                    <RichEditor variant="inline" label={`Answer ${i + 1}`} disabled={!canWrite || busy}
                      content={{ type: 'doc', content: blocksToNodes([{ type: 'paragraph', text: f.answer }]) }}
                      onChange={(json) => setFaq(f.id, { answer: nodeToBlocks(json).map((x) => (x.type === 'paragraph' ? x.text : '')).join('\n\n') })} />
                  </div>
                );
              })}
              <button type="button" className="btn-sm" onClick={() => patch({ faqs: [...doc.faqs, { id: uid(), question: '', answer: '' }] })}>+ Add FAQ</button>
            </div>

            <div className="card space-y-3">
              <label className="block"><span className="label">Conclusion heading</span>
                <input className="input" value={doc.conclusion.heading} onChange={(e) => patch({ conclusion: { ...doc.conclusion, heading: e.target.value } })} />
              </label>
              <RichEditor variant="blocks" label="Conclusion text" disabled={!canWrite || busy}
                content={{ type: 'doc', content: blocksToNodes(doc.conclusion.blocks) }}
                onChange={(json) => update((d) => ({ ...d, conclusion: { ...d.conclusion, blocks: nodeToBlocks(json) } }))} />
            </div>

            <div className="card space-y-2">
              <h2 className="card-title">Call to action</h2>
              {([['heading', 'CTA heading'], ['text', 'CTA text'], ['buttonLabel', 'Button label'], ['buttonUrl', 'Button link (https://… or /page)']] as const).map(([key, label]) => (
                <input key={key} className="input" placeholder={label} aria-label={label} value={doc.cta[key]} onChange={(e) => patch({ cta: { ...doc.cta, [key]: e.target.value } })} />
              ))}
            </div>
          </div>
        )}
      </fieldset>

      {preview && (
        <div className="fixed inset-0 z-20 overflow-auto bg-white" role="dialog" aria-label="Article preview">
          <div className="sticky top-0 flex items-center justify-between border-b bg-amber-50 px-4 py-2 text-sm">
            <span>Preview — includes unsaved changes; only you can see this.</span>
            <button className="btn-sm" onClick={() => setPreview(false)}>Close preview</button>
          </div>
          <ArticleView doc={doc} />
        </div>
      )}
    </div>
  );
}
