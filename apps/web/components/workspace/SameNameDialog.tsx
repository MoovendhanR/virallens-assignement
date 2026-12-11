'use client';

import type { ReactNode } from 'react';
import { Copy, History } from 'lucide-react';
import type { ConflictChoice, UploadItem } from '@/lib/hooks';
import { Button, focusRing } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { cn } from '@/lib/cn';

interface Props {
  item: UploadItem | null;
  onResolve: (id: string, choice: ConflictChoice) => void;
}

/** Asked when an upload has the same name as an existing document. */
export function SameNameDialog({ item, onResolve }: Props) {
  const conflict = item?.conflict;
  const title = conflict?.documentTitle ?? item?.file.name ?? '';

  const option = (choice: ConflictChoice, icon: ReactNode, heading: string, body: string, recommended = false) => (
    <button
      type="button"
      onClick={() => item && onResolve(item.id, choice)}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors',
        focusRing,
        recommended
          ? 'border-indigo-200 bg-indigo-50/60 hover:border-indigo-300 hover:bg-indigo-50 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:hover:border-indigo-500/50'
          : 'border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/50',
      )}
    >
      <span
        className={cn(
          'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg',
          recommended ? 'bg-indigo-600 text-white dark:bg-indigo-500' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
        )}
      >
        {icon}
      </span>
      <span>
        <span className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
          {heading}
          {recommended ? <span className="text-[0.6875rem] font-medium text-indigo-600 dark:text-indigo-400">Recommended</span> : null}
        </span>
        <span className="mt-0.5 block text-[0.8125rem] leading-5 text-zinc-600 dark:text-zinc-400">{body}</span>
      </span>
    </button>
  );

  return (
    <Dialog
      open={Boolean(item && conflict)}
      onClose={() => item && onResolve(item.id, 'skip')}
      title="A document with this name already exists"
      description={
        <>
          You already have a document named <strong className="font-medium text-zinc-900 dark:text-zinc-100">{title}</strong>. What should
          happen with <span className="font-medium text-zinc-900 dark:text-zinc-100">{item?.file.name}</span>?
        </>
      }
      footer={
        <Button variant="ghost" onClick={() => item && onResolve(item.id, 'skip')}>
          Don&apos;t upload
        </Button>
      }
    >
      <div className="space-y-2.5 pb-2">
        {option(
          'new_version',
          <History className="size-4" />,
          'Upload as a new version',
          'Answers will only use the new version once it is ready. The old version’s text is removed from search.',
          true,
        )}
        {option('keep_both', <Copy className="size-4" />, 'Keep both as separate documents', 'Both files stay searchable, and answers may cite either one.')}
      </div>
    </Dialog>
  );
}
