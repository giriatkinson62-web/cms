'use client';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';

export function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
}

export function Controls({ label, index, count, onMove, onRemove }: {
  label: string; index: number; count: number; onMove: (by: number) => void; onRemove: () => void;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      <button type="button" className="btn-sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>↑</button>
      <button type="button" className="btn-sm" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>↓</button>
      <button type="button" className="btn-sm text-red-600" aria-label={`Delete ${label}`}
        onClick={() => confirm(`Delete this ${label}?`) && onRemove()}>✕</button>
    </div>
  );
}

export function ImageField({ url, alt, onChange }: { url: string; alt: string; onChange: (v: { url: string; alt: string }) => void }) {
  const [state, setState] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const upload = async (file?: File) => {
    if (!file) return;
    setState('Uploading…');
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await api<{ url: string }>('uploads', 'POST', form);
      onChange({ url: res.url, alt });
      setState('');
    } catch (e: any) {
      setState(e.message);
    }
  };
  return (
    <div className="space-y-2">
      {url && <img src={url} alt={alt} className="max-h-40 rounded-md border" />}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
          onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => picker.current?.click()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
          </svg>
          {url ? 'Replace image' : 'Upload image'}
        </button>
        <span className="text-xs text-slate-500">JPG, PNG, WebP or GIF, up to 5 MB</span>
        {url && <button type="button" className="btn-sm" onClick={() => onChange({ url: '', alt: '' })}>Remove image</button>}
        {state && <span className="text-sm text-amber-700" role="status">{state}</span>}
      </div>
      <input className="input" placeholder="Image alt text (describe the picture)" aria-label="Image alt text" value={alt}
        onChange={(e) => onChange({ url, alt: e.target.value })} />
      {url && !alt.trim() && <p className="text-xs text-amber-700">Alt text is required before publishing.</p>}
    </div>
  );
}
