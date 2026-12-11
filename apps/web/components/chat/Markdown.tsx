'use client';

import { memo, useMemo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Citation } from '@docchat/shared';
import { remarkCitations, remarkHighlight } from '@/lib/citations';
import { cn } from '@/lib/cn';
import { CitationButton } from './CitationButton';

const baseComponents: Components = {
  table: ({ node: _node, ...props }) => (
    <div className="table-wrap scrollbar-thin">
      <table {...props} />
    </div>
  ),
  a: ({ node: _node, href, children, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" {...props}>
      {children}
    </a>
  ),
  // Images in answers could point anywhere; show their alt text instead.
  img: ({ alt }) => <span className="text-zinc-500 italic">{alt ? `[image: ${alt}]` : '[image]'}</span>,
};

interface AnswerMarkdownProps {
  content: string;
  /** Sources by number; markers without a source render as plain text. */
  sources: ReadonlyMap<number, Citation>;
  activeN?: number | null;
  onCite?: (n: number) => void;
  className?: string;
  /** Show a blinking caret at the end while streaming */
  streaming?: boolean;
}

/** An answer: Markdown (tables included) with [n] markers turned into citation buttons. */
export const AnswerMarkdown = memo(function AnswerMarkdown({ content, sources, activeN, onCite, className, streaming }: AnswerMarkdownProps) {
  const components = useMemo<Components>(
    () => ({
      ...baseComponents,
      cite: ({ node }) => {
        const raw = node?.properties?.dataNums;
        const numbers = String(raw ?? '')
          .split(',')
          .map((value) => Number.parseInt(value, 10))
          .filter((value) => !Number.isNaN(value));
        const buttons: ReactNode[] = numbers.map((n) => {
          const source = sources.get(n);
          return (
            <CitationButton key={n} n={n} source={source ?? null} active={activeN === n} onClick={source && onCite ? () => onCite(n) : undefined} />
          );
        });
        return <span className="inline-flex gap-0.5 align-baseline">{buttons}</span>;
      },
    }),
    [sources, activeN, onCite],
  );

  return (
    <div className={cn('md-body', streaming && 'md-streaming', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkCitations]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
});

interface PlainMarkdownProps {
  content: string;
  className?: string;
  /** Words to lightly highlight (relevance to the answer) */
  highlightTerms?: Set<string>;
}

/** Markdown for excerpts and summaries, optionally highlighting relevant sentences. */
export function PlainMarkdown({ content, className, highlightTerms }: PlainMarkdownProps) {
  const plugins = useMemo(
    () => (highlightTerms && highlightTerms.size ? [remarkGfm, remarkHighlight(highlightTerms)] : [remarkGfm]),
    [highlightTerms],
  );
  return (
    <div className={cn('md-body', className)}>
      <ReactMarkdown remarkPlugins={plugins} components={baseComponents}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
