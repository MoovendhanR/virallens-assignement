'use client';

import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import type { DocumentSummary } from '@docchat/shared';
import { LIMITS } from '@docchat/shared';
import { useAutosize } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { ScopeSelector } from './ScopeSelector';

export interface ComposerHandle {
  focus: () => void;
}

interface Props {
  readyDocuments: DocumentSummary[];
  hasProcessing: boolean;
  scope: string[];
  onScopeChange: (ids: string[]) => void;
  streaming: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { readyDocuments, hasProcessing, scope, onScopeChange, streaming, onSend, onStop },
  ref,
) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useAutosize(textareaRef, value);
  useImperativeHandle(ref, () => ({ focus: () => textareaRef.current?.focus() }), []);

  const noDocuments = readyDocuments.length === 0;
  const tooLong = value.length > LIMITS.maxQuestionChars;
  const canSend = !streaming && !noDocuments && value.trim().length > 0 && !tooLong;

  const send = () => {
    if (!canSend) return;
    onSend(value.trim());
    setValue('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };

  const placeholder = noDocuments
    ? hasProcessing
      ? 'Your documents are still being processed...'
      : 'Upload a document to start asking questions'
    : scope.length === 1
      ? 'Ask about the selected document...'
      : scope.length > 1
        ? `Ask about the ${scope.length} selected documents...`
        : 'Ask a question about your documents...';

  return (
    <div className="space-y-2">
      <ScopeSelector documents={readyDocuments} selected={scope} onChange={onScopeChange} disabled={noDocuments} />
      <div
        className={cn(
          'relative rounded-2xl border bg-white shadow-sm transition-[border-color,box-shadow] dark:bg-zinc-900',
          'focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10 dark:focus-within:border-indigo-500/60',
          tooLong ? 'border-red-300 dark:border-red-500/50' : 'border-zinc-200 dark:border-zinc-800',
        )}
      >
        <label htmlFor="composer-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="composer-input"
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          disabled={noDocuments}
          aria-describedby="composer-hint"
          className="block max-h-[220px] w-full resize-none bg-transparent py-3.5 pr-14 pl-4 text-[0.9375rem] leading-6 text-zinc-900 outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <div className="absolute right-2.5 bottom-2.5">
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop generating"
              className="inline-flex size-9 items-center justify-center rounded-xl bg-zinc-900 text-white transition-colors hover:bg-zinc-700 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              aria-label="Send question"
              title="Send (Enter)"
              className="inline-flex size-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition-colors hover:bg-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:ring-offset-2 focus-visible:outline-none disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none dark:bg-indigo-500 dark:hover:bg-indigo-400 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
            >
              <ArrowUp className="size-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
      <p id="composer-hint" className="flex justify-between gap-3 px-1 text-[0.6875rem] text-zinc-400 dark:text-zinc-500">
        <span className="hidden sm:inline">Enter to send · Shift + Enter for a new line</span>
        <span className="sm:hidden">Answers cite their sources</span>
        {value.length > LIMITS.maxQuestionChars * 0.8 ? (
          <span className={cn('tabular-nums', tooLong && 'font-medium text-red-600 dark:text-red-400')}>
            {value.length.toLocaleString()} / {LIMITS.maxQuestionChars.toLocaleString()}
          </span>
        ) : (
          <span className="hidden sm:inline">Answers cite their sources. Click a number to see the passage.</span>
        )}
      </p>
    </div>
  );
});
