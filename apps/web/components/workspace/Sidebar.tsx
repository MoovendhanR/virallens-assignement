'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, PenSquare, X } from 'lucide-react';
import type { Conversation, DocumentSummary, User } from '@docchat/shared';
import { Button, IconButton } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';
import { cn } from '@/lib/cn';
import type { UploadItem } from '@/lib/hooks';
import { AccountMenu } from './AccountMenu';
import { ConversationList } from './ConversationList';
import { DocumentsPanel } from './DocumentsPanel';

interface Props {
  user: User | null;
  conversations: Conversation[] | null;
  activeConversationId: string | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  documents: DocumentSummary[] | null;
  documentsError: string | null;
  uploads: UploadItem[];
  onFiles: (files: File[]) => void;
  onCancelUpload: (id: string) => void;
  onOpenDocument: (id: string) => void;
  activeDocumentId: string | null;
  onSignOut: () => void;
  onAccountDeleted: () => void;
  /** Shown in the mobile drawer */
  onClose?: () => void;
}

function Section({ title, count, children, defaultOpen = true }: { title: string; count?: number; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="group mb-1 flex w-full items-center gap-1 rounded-md px-2 py-1 text-[0.6875rem] font-semibold tracking-wide text-zinc-500 uppercase outline-none hover:text-zinc-800 focus-visible:ring-2 focus-visible:ring-indigo-500/70 dark:hover:text-zinc-200"
      >
        <ChevronDown className={cn('size-3.5 transition-transform', !open && '-rotate-90')} />
        {title}
        {count !== undefined ? <span className="ml-auto font-medium tabular-nums opacity-70">{count}</span> : null}
      </button>
      {open ? children : null}
    </section>
  );
}

export function Sidebar(props: Props) {
  const { user, documents } = props;
  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-50/80 dark:bg-zinc-900/40">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 px-3">
        <Logo className="pl-1" />
        {props.onClose ? (
          <IconButton label="Close sidebar" size="sm" onClick={props.onClose}>
            <X className="size-4" />
          </IconButton>
        ) : null}
      </div>

      <div className="px-3 pb-2">
        <Button variant="outline" className="w-full justify-start" icon={<PenSquare className="size-4" />} onClick={props.onNewChat}>
          New chat
        </Button>
      </div>

      <nav aria-label="Chats and documents" className="scrollbar-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-2 pt-2 pb-4">
        <Section title="Chats">
          <ConversationList
            conversations={props.conversations}
            activeId={props.activeConversationId}
            onSelect={props.onSelectConversation}
            onRename={props.onRenameConversation}
            onDelete={props.onDeleteConversation}
          />
        </Section>
        <Section title="Documents" count={documents?.length}>
          <div className="px-1">
            <DocumentsPanel
              documents={documents}
              error={props.documentsError}
              uploads={props.uploads}
              onFiles={props.onFiles}
              onCancelUpload={props.onCancelUpload}
              onOpenDocument={props.onOpenDocument}
              activeDocumentId={props.activeDocumentId}
            />
          </div>
        </Section>
      </nav>

      <div className="shrink-0 border-t border-zinc-200/80 p-2 dark:border-zinc-800/80">
        {user ? (
          <AccountMenu user={user} onSignOut={props.onSignOut} onAccountDeleted={props.onAccountDeleted} />
        ) : (
          <div className="h-11" />
        )}
      </div>
    </div>
  );
}
