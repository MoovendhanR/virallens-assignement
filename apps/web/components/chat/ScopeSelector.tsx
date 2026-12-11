'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Files, Search, X } from 'lucide-react';
import type { DocumentSummary } from '@docchat/shared';
import { cn } from '@/lib/cn';

interface Props {
  documents: DocumentSummary[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

const chip =
  'inline-flex h-7 max-w-[14rem] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70';

/** "All documents" or a chosen subset of ready documents. */
export function ScopeSelector({ documents, selected, onChange, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const all = selected.length === 0;
  const byId = new Map(documents.map((doc) => [doc.id, doc]));
  const chosen = selected.map((id) => byId.get(id)).filter((doc): doc is DocumentSummary => Boolean(doc));
  const visible = filter.trim()
    ? documents.filter((doc) => doc.title.toLowerCase().includes(filter.trim().toLowerCase()))
    : documents;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  };

  return (
    <div ref={rootRef} className="relative">
      <div className="scrollbar-thin -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
        <span className="sr-only">Answer from:</span>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={all}
          onClick={() => onChange([])}
          className={cn(
            chip,
            all
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300'
              : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800',
          )}
        >
          <Files className="size-3.5" />
          All documents
        </button>
        {chosen.map((doc) => (
          <span
            key={doc.id}
            className={cn(chip, 'border-indigo-200 bg-indigo-50 pr-1 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300')}
          >
            <span className="truncate">{doc.title}</span>
            <button
              type="button"
              onClick={() => toggle(doc.id)}
              aria-label={`Remove ${doc.title} from the selection`}
              className="rounded-full p-0.5 transition-colors hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:bg-indigo-500/20"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <button
          type="button"
          disabled={disabled || documents.length === 0}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={listId}
          aria-haspopup="listbox"
          className={cn(
            chip,
            'border-dashed border-zinc-300 bg-transparent text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100',
          )}
        >
          {all ? 'Choose documents' : 'Edit'}
          <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
        </button>
      </div>

      {open ? (
        <div className="absolute bottom-full left-0 z-30 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl shadow-zinc-950/10 animate-scale-in dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            <p className="text-xs font-medium text-zinc-500">Answer only from</p>
            {!all ? (
              <button type="button" onClick={() => onChange([])} className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                Use all documents
              </button>
            ) : null}
          </div>
          {documents.length > 6 ? (
            <label className="mx-1 mb-1.5 flex items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1.5 focus-within:border-indigo-400 dark:border-zinc-800">
              <Search className="size-3.5 text-zinc-400" />
              <input
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter documents"
                aria-label="Filter documents"
                className="w-full bg-transparent text-sm outline-none placeholder:text-zinc-400"
                autoFocus
              />
            </label>
          ) : null}
          <ul id={listId} role="listbox" aria-multiselectable="true" aria-label="Documents" className="scrollbar-thin max-h-64 overflow-y-auto">
            {visible.map((doc) => {
              const checked = selected.includes(doc.id);
              return (
                <li key={doc.id} role="option" aria-selected={checked}>
                  <button
                    type="button"
                    onClick={() => toggle(doc.id)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-zinc-700 transition-colors outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:focus-visible:bg-zinc-800"
                  >
                    <span
                      className={cn(
                        'inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                        checked ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500' : 'border-zinc-300 dark:border-zinc-600',
                      )}
                    >
                      {checked ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="truncate">{doc.title}</span>
                  </button>
                </li>
              );
            })}
            {visible.length === 0 ? <li className="px-2 py-3 text-center text-xs text-zinc-500">No matching documents</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
