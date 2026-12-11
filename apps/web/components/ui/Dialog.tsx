'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { IconButton } from './Button';

type Placement = 'center' | 'right' | 'left';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  placement?: Placement;
  /** Max width for centered dialogs / width for drawers */
  className?: string;
  /** Hide the built-in header (render your own) */
  bare?: boolean;
  /** Accessible name when `bare` */
  ariaLabel?: string;
}

const PLACEMENT: Record<Placement, string> = {
  center:
    'm-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-zinc-200 shadow-2xl shadow-zinc-950/10 animate-scale-in max-h-[calc(100dvh-2rem)] dark:border-zinc-800',
  right:
    'ml-auto mr-0 my-0 h-dvh max-h-dvh w-full max-w-md border-l border-zinc-200 shadow-2xl animate-slide-in-right dark:border-zinc-800',
  left: 'mr-auto ml-0 my-0 h-dvh max-h-dvh w-[18.5rem] max-w-[85vw] border-r border-zinc-200 shadow-2xl animate-slide-in-left dark:border-zinc-800',
};

/**
 * Modal built on the native <dialog>: focus trapping, Escape to close and
 * inert background come from the browser.
 */
export function Dialog({ open, onClose, title, description, children, footer, placement = 'center', className, bare = false, ariaLabel }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={!bare && title ? titleId : undefined}
      aria-label={bare ? ariaLabel : undefined}
      aria-describedby={description ? descriptionId : undefined}
      onClick={(event) => {
        // Clicks on the backdrop land on the <dialog> itself.
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'overflow-hidden bg-white p-0 text-zinc-900 open:flex open:flex-col dark:bg-zinc-900 dark:text-zinc-100',
        PLACEMENT[placement],
        className,
      )}
    >
      {open ? (
        <>
          {!bare && (title || description) ? (
            <div className="flex items-start gap-3 px-5 pt-5 pb-1">
              <div className="min-w-0 flex-1">
                {title ? (
                  <h2 id={titleId} className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {title}
                  </h2>
                ) : null}
                {description ? (
                  <div id={descriptionId} className="mt-1.5 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                    {description}
                  </div>
                ) : null}
              </div>
              <IconButton label="Close" size="sm" onClick={onClose} className="-mt-1 -mr-1.5">
                <X className="size-4" />
              </IconButton>
            </div>
          ) : null}
          {children ? <div className={cn(bare ? 'flex min-h-0 flex-1 flex-col' : 'min-h-0 flex-1 overflow-y-auto px-5 py-3')}>{children}</div> : null}
          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 bg-zinc-50/70 px-5 py-3.5 sm:flex-row sm:justify-end dark:border-zinc-800 dark:bg-zinc-900/60">
              {footer}
            </div>
          ) : null}
        </>
      ) : null}
    </dialog>
  );
}
