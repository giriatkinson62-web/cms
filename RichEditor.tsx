'use client';
import Heading from '@tiptap/extension-heading';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { Fragment } from '@tiptap/pm/model';
import { Editor, EditorContent, JSONContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { isSafeHref } from '@/lib/inline';

const Headings = Heading.extend({
  addAttributes() {
    return { ...this.parent?.(), sid: { default: null, rendered: false, keepOnSplit: false } };
  },
}).configure({ levels: [2, 3] });

const Pictures = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), alt: { default: '' }, caption: { default: '' } };
  },
});

/** full: headings, lists, tables, images. blocks: no headings. inline: bold, italic, link. */
type Variant = 'full' | 'blocks' | 'inline';

const ICONS: Record<string, string> = {
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'm15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500',
  bullets: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 4h1v4M4 8h2M4 14h2l-2 4h2',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01',
};
const Icon = ({ name }: { name: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={ICONS[name]} />
  </svg>
);

function Tool({ title, on, disabled, onClick, children }: {
  title: string; on?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button type="button" className={on ? 'tool tool-on' : 'tool'} title={title} aria-label={title} aria-pressed={on} disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );
}
const Divider = () => <span className="mx-1 h-6 w-px bg-slate-200" aria-hidden="true" />;

function addLink(editor: Editor) {
  const current = editor.getAttributes('link').href ?? '';
  let url = prompt('Link address (https://… or /page). Leave empty to remove the link.', current)?.trim();
  if (url === undefined) return;
  const chain = editor.chain().focus().extendMarkRange('link');
  if (!url) return void chain.unsetLink().run();
  if (!isSafeHref(url)) url = `https://${url}`;
  if (editor.state.selection.empty && !editor.isActive('link'))
    chain.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
  else chain.setLink({ href: url }).run();
}

function Toolbar({ editor, variant }: { editor: Editor; variant: Variant }) {
  const picker = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const run = () => editor.chain().focus();

  const upload = async (file?: File) => {
    if (!file) return;
    setStatus('Uploading…');
    const form = new FormData();
    form.append('file', file);
    try {
      const { url } = await api<{ url: string }>('uploads', 'POST', form);
      run().setImage({ src: url, alt: '' }).run();
      setStatus('');
    } catch (e: any) {
      setStatus(e.message);
    }
  };

  const style = editor.isActive('heading', { level: 2 }) ? '2' : editor.isActive('heading', { level: 3 }) ? '3' : '0';
  const inTable = editor.isActive('table');
  const inList = editor.isActive('bulletList') || editor.isActive('orderedList');
  const image = editor.isActive('image') ? editor.getAttributes('image') : null;

  return (
    <div className="border-b border-slate-200 bg-slate-50" role="toolbar" aria-label="Formatting">
      <div className="flex flex-wrap items-center gap-0.5 p-1.5">
        <Tool title="Undo (Ctrl+Z)" disabled={!editor.can().undo()} onClick={() => run().undo().run()}><Icon name="undo" /></Tool>
        <Tool title="Redo (Ctrl+Y)" disabled={!editor.can().redo()} onClick={() => run().redo().run()}><Icon name="redo" /></Tool>
        <Divider />
        {variant === 'full' && (
          <>
            <select className="h-8 rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label="Text style" value={style} disabled={inTable || inList}
              onChange={(e) => (e.target.value === '0' ? run().setParagraph().run() : run().setHeading({ level: Number(e.target.value) as 2 | 3 }).run())}>
              <option value="0">Normal text</option>
              <option value="2">Heading</option>
              <option value="3">Subheading</option>
            </select>
            <Divider />
          </>
        )}
        <Tool title="Bold (Ctrl+B)" on={editor.isActive('bold')} onClick={() => run().toggleBold().run()}><b>B</b></Tool>
        <Tool title="Italic (Ctrl+I)" on={editor.isActive('italic')} onClick={() => run().toggleItalic().run()}><i className="font-serif">I</i></Tool>
        <Tool title="Link" on={editor.isActive('link')} onClick={() => addLink(editor)}><Icon name="link" /></Tool>
        {variant !== 'inline' && (
          <>
            <Divider />
            <Tool title="Bulleted list" on={editor.isActive('bulletList')} disabled={inTable} onClick={() => run().toggleBulletList().run()}><Icon name="bullets" /></Tool>
            <Tool title="Numbered list" on={editor.isActive('orderedList')} disabled={inTable} onClick={() => run().toggleOrderedList().run()}><Icon name="numbers" /></Tool>
            <Divider />
            <Tool title="Insert table" disabled={inTable} onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Icon name="table" /></Tool>
            <Tool title="Insert image" onClick={() => picker.current?.click()}><Icon name="image" /></Tool>
            <input ref={picker} type="file" className="hidden" accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </>
        )}
        {status && <span className="ml-2 text-xs text-amber-700" role="status">{status}</span>}
      </div>
      {inTable && (
        <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 px-2 py-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-500">Table</span>
          <button type="button" className="btn-sm" onClick={() => run().addRowAfter().run()}>Add row</button>
          <button type="button" className="btn-sm" onClick={() => run().addColumnAfter().run()}>Add column</button>
          <button type="button" className="btn-sm" onClick={() => run().deleteRow().run()}>Delete row</button>
          <button type="button" className="btn-sm" onClick={() => run().deleteColumn().run()}>Delete column</button>
          <button type="button" className="btn-sm text-red-600" onClick={() => run().deleteTable().run()}>Delete table</button>
        </div>
      )}
      {image && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-2 py-1.5">
          <input className="input max-w-xs" aria-label="Alt text for selected image" placeholder="Alt text (required)" value={image.alt ?? ''}
            onChange={(e) => editor.commands.updateAttributes('image', { alt: e.target.value })} />
          <input className="input max-w-xs" aria-label="Caption for selected image" placeholder="Caption (optional)" value={image.caption ?? ''}
            onChange={(e) => editor.commands.updateAttributes('image', { caption: e.target.value })} />
          <button type="button" className="btn-sm text-red-600" onClick={() => run().deleteSelection().run()}>Remove image</button>
        </div>
      )}
    </div>
  );
}

/** Headings in the document, each movable or removable together with its content. */
function Outline({ editor }: { editor: Editor }) {
  const nodes: { level: number; text: string; from: number; index: number }[] = [];
  editor.state.doc.forEach((node, offset, index) => {
    if (node.type.name === 'heading') nodes.push({ level: node.attrs.level, text: node.textContent, from: offset, index });
  });
  const end = (i: number) => {
    const next = nodes.slice(i + 1).find((n) => n.level <= nodes[i].level);
    return next ? next.from : editor.state.doc.content.size;
  };
  /** Nearest heading of the same level before or after, without leaving the parent section. */
  const sibling = (i: number, by: -1 | 1) => {
    for (let j = i + by; j >= 0 && j < nodes.length; j += by) {
      if (nodes[j].level === nodes[i].level) return j;
      if (nodes[j].level < nodes[i].level) return -1;
    }
    return -1;
  };
  const swap = (first: number, second: number) => {
    const { doc, tr } = editor.state;
    const a: Fragment = doc.content.cut(nodes[first].from, end(first));
    const b: Fragment = doc.content.cut(nodes[second].from, end(second));
    editor.view.dispatch(tr.replaceWith(nodes[first].from, end(second), b.append(a)));
  };
  const remove = (i: number) => {
    if (!confirm(`Delete “${nodes[i].text || 'this heading'}” and the text under it?`)) return;
    editor.chain().focus().deleteRange({ from: nodes[i].from, to: end(i) }).run();
  };

  return (
    <aside className="hidden w-64 shrink-0 overflow-auto border-l border-slate-200 p-3 lg:block" aria-label="Article outline">
      <p className="label">Article outline</p>
      {!nodes.length && <p className="text-xs text-slate-500">Choose “Heading” in the toolbar to add a section. It will appear here.</p>}
      <ul className="space-y-1">
        {nodes.map((n, i) => {
          const up = sibling(i, -1);
          const down = sibling(i, 1);
          return (
            <li key={n.from} className={`group flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100 ${n.level === 3 ? 'ml-4' : ''}`}>
              <button type="button" className={`min-w-0 flex-1 truncate text-left text-sm ${n.level === 2 ? 'font-semibold' : 'text-slate-600'}`}
                onClick={() => editor.chain().focus(n.from + 1).scrollIntoView().run()}>{n.text || 'Empty heading'}</button>
              <button type="button" className="btn-sm" aria-label={`Move ${n.text} up`} disabled={up < 0} onClick={() => swap(up, i)}>↑</button>
              <button type="button" className="btn-sm" aria-label={`Move ${n.text} down`} disabled={down < 0} onClick={() => swap(i, down)}>↓</button>
              <button type="button" className="btn-sm text-red-600" aria-label={`Delete ${n.text}`} onClick={() => remove(i)}>✕</button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

/** Uncontrolled: `content` is read once, later changes flow out through `onChange`. */
export function RichEditor({ content, onChange, variant, label, disabled }: {
  content: JSONContent; onChange: (json: JSONContent) => void; variant: Variant; label: string; disabled: boolean;
}) {
  const changed = useRef(onChange);
  changed.current = onChange;
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: false, blockquote: false, code: false, codeBlock: false, strike: false, underline: false, horizontalRule: false,
        ...(variant === 'inline' && { bulletList: false, orderedList: false, listItem: false, listKeymap: false }),
        link: { openOnClick: false, protocols: ['mailto', 'tel'], isAllowedUri: (url) => isSafeHref(url) },
      }),
      ...(variant === 'full' ? [Headings] : []),
      ...(variant === 'inline' ? [] : [Pictures, TableKit.configure({ table: { resizable: false } })]),
    ],
    editorProps: { attributes: { class: `doc doc-${variant}`, 'aria-label': label, role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor }) => changed.current(editor.getJSON()),
  });

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);

  if (!editor) return <div className="h-32 rounded-lg border border-slate-200" />;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-brand">
      <Toolbar editor={editor} variant={variant} />
      <div className={variant === 'full' ? 'flex h-[70vh] min-h-96' : ''}>
        <div className={variant === 'full' ? 'min-w-0 flex-1 overflow-auto' : 'max-h-96 overflow-auto'}>
          <EditorContent editor={editor} />
        </div>
        {variant === 'full' && <Outline editor={editor} />}
      </div>
    </div>
  );
}
