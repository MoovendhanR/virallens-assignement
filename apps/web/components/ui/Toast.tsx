'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ToastApi {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION: Record<ToastTone, number> = { success: 3500, info: 4500, error: 6500 };

const ICONS: Record<ToastTone, ReactNode> = {
  success: <CheckCircle2 className="size-4 text-emerald-500" />,
  error: <AlertCircle className="size-4 text-red-500" />,
  info: <Info className="size-4 text-indigo-500" />,
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDismiss(toast.id), DURATION[toast.tone]);
    return () => clearTimeout(timer);
  }, [paused, toast.id, toast.tone, onDismiss]);

  return (
    <li
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-xl border border-zinc-200 bg-white/95 p-3.5 shadow-lg shadow-zinc-950/5 backdrop-blur animate-toast-in dark:border-zinc-800 dark:bg-zinc-900/95"
    >
      <span className="mt-0.5 shrink-0">{ICONS[toast.tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">{toast.title}</p>
        {toast.description ? <p className="mt-0.5 text-[0.8125rem] leading-5 text-zinc-600 dark:text-zinc-400">{toast.description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="-m-1 rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback((tone: ToastTone, title: string, description?: string) => {
    setToasts((current) => {
      // Do not stack the exact same message twice.
      if (current.some((toast) => toast.title === title && toast.description === description)) return current;
      const next = [...current, { id: nextId.current++, tone, title, description }];
      return next.slice(-4);
    });
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (title, description) => push('success', title, description),
      error: (title, description) => push('error', title, description),
      info: (title, description) => push('info', title, description),
    }),
    [push],
  );

  // The list is a manual popover so toasts render in the top layer, above open dialogs.
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof list.showPopover !== 'function') return;
    const isOpen = list.matches(':popover-open');
    if (toasts.length === 0) {
      if (isOpen) list.hidePopover();
      return;
    }
    // Re-show to move the toasts above a dialog that opened after them.
    if (isOpen) list.hidePopover();
    list.showPopover();
  }, [toasts]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ol
        ref={listRef}
        popover="manual"
        aria-live="polite"
        className={cn(
          'pointer-events-none fixed inset-x-0 top-auto bottom-0 z-[100] m-0 flex h-auto w-full flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-4',
          'sm:left-auto sm:right-0 sm:w-[24rem] sm:items-end',
          '[&:not(:popover-open)]:hidden',
        )}
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </ol>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
