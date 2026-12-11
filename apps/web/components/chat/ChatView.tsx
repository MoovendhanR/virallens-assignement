'use client';

import { forwardRef, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { AlertCircle, BookOpenCheck, FileSearch, Info, Menu as MenuIcon, MessageSquareText, RotateCcw, Sparkles, Table2 } from 'lucide-react';
import type { ConversationDetail, DocumentSummary, Message } from '@docchat/shared';
import { Button, IconButton } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/Logo';
import { Skeleton } from '@/components/ui/Spinner';
import { UploadDropzone } from '@/components/workspace/DocumentsPanel';
import { cn } from '@/lib/cn';
import type { PendingAnswer } from '@/lib/hooks';
import { AnswerProgress, AssistantAnswer, type OpenCitation } from './AssistantAnswer';
import { Composer, type ComposerHandle } from './Composer';

export interface SuggestedQuestion {
  question: string;
  documentId: string;
  documentTitle: string;
}

interface Props {
  conversation: ConversationDetail | null;
  loading: boolean;
  pending: PendingAnswer | null;
  documents: DocumentSummary[] | null;
  readyDocuments: DocumentSummary[];
  hasProcessing: boolean;
  suggestions: SuggestedQuestion[];
  scope: string[];
  onScopeChange: (ids: string[]) => void;
  onAsk: (question: string) => void;
  onAskSuggestion: (suggestion: SuggestedQuestion) => void;
  onStop: () => void;
  onRetry: () => void;
  onDismissError: () => void;
  activeCitation: OpenCitation | null;
  onOpenCitation: (open: OpenCitation) => void;
  onOpenSidebar: () => void;
  onFiles: (files: File[]) => void;
  demoMode: boolean;
}

function UserBubble({ content }: { content: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[0.9375rem] leading-6 break-words whitespace-pre-wrap text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
        {content}
      </div>
    </div>
  );
}

function AssistantRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <LogoMark className="mt-0.5 hidden size-6 rounded-md sm:inline-flex [&>svg]:size-3.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ConversationSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading conversation">
      <div className="flex justify-end">
        <Skeleton className="h-10 w-2/3 rounded-2xl" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-10 w-1/2 rounded-2xl" />
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-4 w-10/12" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

const TIPS = [
  { icon: FileSearch, title: 'Find specifics', body: 'Dates, amounts, names, clauses: answers point to the page.' },
  { icon: Table2, title: 'Read tables', body: 'Ask for a row or compare columns across long tables.' },
  { icon: BookOpenCheck, title: 'Get the gist', body: 'Summarise a document you did not write, section by section.' },
];

function EmptyState({
  documents,
  readyCount,
  hasProcessing,
  suggestions,
  onAskSuggestion,
  onFiles,
}: {
  documents: DocumentSummary[] | null;
  readyCount: number;
  hasProcessing: boolean;
  suggestions: SuggestedQuestion[];
  onAskSuggestion: (suggestion: SuggestedQuestion) => void;
  onFiles: (files: File[]) => void;
}) {
  if (documents === null) {
    return (
      <div className="mx-auto max-w-xl space-y-3 pt-16">
        <Skeleton className="mx-auto h-6 w-1/2" />
        <Skeleton className="mx-auto h-4 w-2/3" />
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center pt-10 text-center sm:pt-20">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400 dark:ring-indigo-500/20">
          <MessageSquareText className="size-5" />
        </span>
        <h2 className="mt-5 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Start with a document</h2>
        <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Upload a PDF, Word file, Markdown or text file. Once it is processed you can ask questions and every answer will show where it came
          from.
        </p>
        <div className="mt-6 w-full">
          <UploadDropzone onFiles={onFiles} />
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-xs text-zinc-500">
          <Info className="size-3.5" /> Files are private to your account and can be deleted at any time.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pt-6 sm:pt-14">
      <div className="text-center">
        <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">What would you like to know?</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          {readyCount > 0
            ? 'Answers come only from your documents, with a numbered source for every claim. If it is not in there, you will be told.'
            : hasProcessing
              ? 'Your documents are being processed. You can ask as soon as one is ready.'
              : 'None of your documents could be processed yet. Open one in the sidebar to see why.'}
        </p>
      </div>

      <ul className="mt-8 grid gap-2.5 sm:grid-cols-3">
        {TIPS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Icon className="size-4 text-indigo-500" />
            <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</p>
            <p className="mt-0.5 text-xs leading-5 text-zinc-500 dark:text-zinc-400">{body}</p>
          </li>
        ))}
      </ul>

      {suggestions.length ? (
        <div className="mt-8">
          <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            <Sparkles className="size-3.5 text-indigo-500" /> Suggested from your documents
          </p>
          <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {suggestions.map((suggestion) => (
              <li key={`${suggestion.documentId}-${suggestion.question}`}>
                <button
                  type="button"
                  onClick={() => onAskSuggestion(suggestion)}
                  className="group flex h-full w-full flex-col items-start rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] outline-none hover:border-indigo-300 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-indigo-500/70 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-indigo-500/40"
                >
                  <span className="text-sm leading-5 text-zinc-800 group-hover:text-zinc-950 dark:text-zinc-200 dark:group-hover:text-white">
                    {suggestion.question}
                  </span>
                  <span className="mt-1.5 max-w-full truncate text-[0.6875rem] text-zinc-500">{suggestion.documentTitle}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export const ChatView = forwardRef<ComposerHandle, Props>(function ChatView(
  {
    conversation,
    loading,
    pending,
    documents,
    readyDocuments,
    hasProcessing,
    suggestions,
    scope,
    onScopeChange,
    onAsk,
    onAskSuggestion,
    onStop,
    onRetry,
    onDismissError,
    activeCitation,
    onOpenCitation,
    onOpenSidebar,
    onFiles,
    demoMode,
  },
  composerRef,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const messages: Message[] = conversation?.messages ?? [];
  const pendingHere = pending && pending.conversationId === conversation?.id ? pending : null;
  const showPendingQuestion = pendingHere && !messages.some((message) => message.id === pendingHere.question.id);
  const isEmpty = !conversation && !pending && !loading;

  // Keep the newest content in view unless the reader scrolled up.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && stickRef.current) element.scrollTop = element.scrollHeight;
  }, [messages.length, pendingHere?.text, pendingHere?.sources.length, pendingHere?.error, loading]);

  // Jump to the bottom when switching conversations.
  useEffect(() => {
    stickRef.current = true;
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [conversation?.id]);

  const title = conversation?.title?.trim() || (conversation ? 'New chat' : 'DocChat');

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200/80 px-3 sm:px-5 dark:border-zinc-800/80">
        <IconButton label="Open sidebar" onClick={onOpenSidebar} className="lg:hidden">
          <MenuIcon className="size-[1.125rem]" />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">{title}</h1>
      </header>

      {demoMode ? (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-200/70 bg-amber-50/80 px-4 py-1.5 text-center text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/5 dark:text-amber-300">
          <Info className="size-3.5 shrink-0" />
          Demo mode: add GEMINI_API_KEY for real AI answers.
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120;
        }}
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
          {isEmpty ? (
            <EmptyState
              documents={documents}
              readyCount={readyDocuments.length}
              hasProcessing={hasProcessing}
              suggestions={suggestions}
              onAskSuggestion={onAskSuggestion}
              onFiles={onFiles}
            />
          ) : loading && messages.length === 0 ? (
            <ConversationSkeleton />
          ) : (
            <ol className="space-y-8" aria-label="Messages">
              {messages.map((message) => (
                <li key={message.id}>
                  {message.role === 'user' ? (
                    <UserBubble content={message.content} />
                  ) : (
                    <AssistantRow>
                      <AssistantAnswer
                        messageId={message.id}
                        content={message.content}
                        status={message.status ?? 'ok'}
                        citations={message.citations}
                        activeCitation={activeCitation}
                        onOpenCitation={onOpenCitation}
                      />
                    </AssistantRow>
                  )}
                </li>
              ))}
              {pendingHere ? (
                <>
                  {showPendingQuestion ? (
                    <li>
                      <UserBubble content={pendingHere.question.content} />
                    </li>
                  ) : null}
                  <li aria-live="polite">
                    <AssistantRow>
                      {pendingHere.error ? (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-500/30 dark:bg-red-500/10"
                        >
                          <p className="flex items-start gap-2 text-sm font-medium text-red-800 dark:text-red-300">
                            <AlertCircle className="mt-0.5 size-4 shrink-0" />
                            The answer could not be completed
                          </p>
                          <p className="mt-1 pl-6 text-[0.8125rem] leading-5 text-red-700/90 dark:text-red-300/80">{pendingHere.error}</p>
                          <div className="mt-3 flex gap-2 pl-6">
                            <Button size="sm" variant="outline" icon={<RotateCcw className="size-3.5" />} onClick={onRetry}>
                              Try again
                            </Button>
                            <Button size="sm" variant="ghost" onClick={onDismissError}>
                              Dismiss
                            </Button>
                          </div>
                        </div>
                      ) : pendingHere.text ? (
                        <AssistantAnswer
                          messageId="pending"
                          content={pendingHere.text}
                          status={null}
                          citations={pendingHere.sources}
                          streaming
                          activeCitation={activeCitation}
                          onOpenCitation={onOpenCitation}
                        />
                      ) : (
                        <AnswerProgress sources={pendingHere.sources} />
                      )}
                    </AssistantRow>
                  </li>
                </>
              ) : null}
            </ol>
          )}
        </div>
      </div>

      <div className={cn('shrink-0 px-3 pt-2 pb-3 sm:px-6 sm:pb-4', 'bg-linear-to-t from-white via-white to-white/0 dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-950/0')}>
        <div className="mx-auto w-full max-w-3xl">
          <Composer
            ref={composerRef}
            readyDocuments={readyDocuments}
            hasProcessing={hasProcessing}
            scope={scope}
            onScopeChange={onScopeChange}
            streaming={Boolean(pending?.streaming)}
            onSend={onAsk}
            onStop={onStop}
          />
        </div>
      </div>
    </div>
  );
});
