'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { RefreshCw, UploadCloud } from 'lucide-react';
import type { Conversation, Health, User } from '@docchat/shared';
import { type OpenCitation } from '@/components/chat/AssistantAnswer';
import { ChatView, type SuggestedQuestion } from '@/components/chat/ChatView';
import type { ComposerHandle } from '@/components/chat/Composer';
import { SourcePanel } from '@/components/chat/SourcePanel';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { LogoMark } from '@/components/ui/Logo';
import { Skeleton } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { api, errorMessage, isUnauthorized } from '@/lib/api';
import { documentIsBusy, documentIsReady } from '@/lib/format';
import { useChat, useDocuments, useMediaQuery, useUploadQueue } from '@/lib/hooks';
import { DocumentDrawer } from './DocumentDrawer';
import { SameNameDialog } from './SameNameDialog';
import { Sidebar } from './Sidebar';

const MAX_SUGGESTIONS = 6;

function readConversationParam(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('c');
}

function WorkspaceSkeleton() {
  return (
    <div className="flex h-dvh" aria-busy="true" aria-label="Loading your workspace">
      <div className="hidden w-72 shrink-0 flex-col gap-4 border-r border-zinc-200/80 bg-zinc-50/80 p-4 lg:flex dark:border-zinc-800/80 dark:bg-zinc-900/40">
        <div className="flex items-center gap-2">
          <LogoMark />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-9 w-full rounded-lg" />
        <div className="space-y-2 pt-2">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/5" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      </div>
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b border-zinc-200/80 dark:border-zinc-800/80" />
        <div className="mx-auto w-full max-w-2xl flex-1 space-y-3 px-6 pt-24">
          <Skeleton className="mx-auto h-6 w-1/2" />
          <Skeleton className="mx-auto h-4 w-2/3" />
        </div>
        <div className="mx-auto w-full max-w-3xl px-6 pb-6">
          <Skeleton className="h-14 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export function Workspace() {
  const router = useRouter();
  const toast = useToast();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const isWide = useMediaQuery('(min-width: 1280px)');

  const [user, setUser] = useState<User | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);
  const [activeCitation, setActiveCitation] = useState<OpenCitation | null>(null);
  const [scope, setScope] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const composerRef = useRef<ComposerHandle>(null);
  const dragDepth = useRef(0);

  const redirectToLogin = useCallback(() => {
    router.replace('/login');
  }, [router]);

  // ---------- session ----------

  const loadSession = useCallback(() => {
    setSessionError(null);
    api
      .me()
      .then(({ user: me }) => setUser(me))
      .catch((error: unknown) => {
        if (isUnauthorized(error)) redirectToLogin();
        else setSessionError(errorMessage(error, 'Could not reach the server.'));
      });
  }, [redirectToLogin]);

  useEffect(() => {
    loadSession();
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, [loadSession]);

  // ---------- data ----------

  const docs = useDocuments(user !== null, redirectToLogin);

  const refreshConversations = useCallback(async () => {
    try {
      const { conversations: list } = await api.listConversations();
      setConversations(list);
    } catch (error) {
      if (isUnauthorized(error)) redirectToLogin();
      else setConversations((current) => current ?? []);
    }
  }, [redirectToLogin]);

  useEffect(() => {
    if (user) void refreshConversations();
  }, [user, refreshConversations]);

  const chat = useChat({
    onConversationCreated: (conversation) =>
      setConversations((current) => [conversation, ...(current ?? []).filter((item) => item.id !== conversation.id)]),
    onSettled: () => void refreshConversations(),
    onUnauthorized: redirectToLogin,
    onError: (message) => toast.error(message),
  });
  const { select: selectChat, activeId } = chat;

  // Open the chat from ?c= on load, and keep the URL in sync afterwards.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!user || restoredRef.current) return;
    restoredRef.current = true;
    const fromUrl = readConversationParam();
    if (fromUrl) selectChat(fromUrl);
  }, [user, selectChat]);

  useEffect(() => {
    if (!restoredRef.current) return;
    const url = new URL(window.location.href);
    if (activeId) url.searchParams.set('c', activeId);
    else url.searchParams.delete('c');
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [activeId]);

  const uploads = useUploadQueue({
    onUploaded: (document, item) => {
      docs.upsert(document);
      toast.success(
        item.documentId ? `New version of "${document.title}" uploaded` : `"${document.title}" uploaded`,
        item.documentId
          ? 'Answers keep using the current version until the new one is processed.'
          : 'Processing now. You can ask about it as soon as it is ready.',
      );
      void docs.refresh();
    },
    onUnchanged: (_message, item) => toast.info('Nothing to update', `${item.file.name} is identical to the current version.`),
    onError: (message) => toast.error('Upload failed', message),
    onUnauthorized: redirectToLogin,
  });
  const { enqueue } = uploads;

  const readyDocuments = useMemo(() => docs.documents?.filter(documentIsReady) ?? [], [docs.documents]);
  const hasProcessing = useMemo(() => docs.documents?.some(documentIsBusy) ?? false, [docs.documents]);

  // Drop documents from the scope once they are deleted or no longer ready.
  useEffect(() => {
    if (!docs.documents) return;
    const ready = new Set(readyDocuments.map((doc) => doc.id));
    setScope((current) => (current.every((id) => ready.has(id)) ? current : current.filter((id) => ready.has(id))));
  }, [docs.documents, readyDocuments]);

  const suggestions = useMemo<SuggestedQuestion[]>(() => {
    const out: SuggestedQuestion[] = [];
    // Round-robin across documents so one document does not take every slot.
    for (let round = 0; round < 3 && out.length < MAX_SUGGESTIONS; round += 1) {
      for (const doc of readyDocuments) {
        const question = doc.overview?.suggestedQuestions[round];
        if (question) out.push({ question, documentId: doc.id, documentTitle: doc.title });
        if (out.length >= MAX_SUGGESTIONS) break;
      }
    }
    return out;
  }, [readyDocuments]);

  // ---------- actions ----------

  const focusComposer = () => setTimeout(() => composerRef.current?.focus(), 50);

  const newChat = () => {
    selectChat(null);
    setActiveCitation(null);
    setSidebarOpen(false);
    focusComposer();
  };

  const selectConversation = (id: string) => {
    if (id !== activeId) {
      selectChat(id);
      setActiveCitation(null);
    }
    setSidebarOpen(false);
  };

  const renameConversation = async (id: string, title: string) => {
    try {
      const { conversation } = await api.renameConversation(id, title);
      setConversations((current) => current?.map((item) => (item.id === id ? { ...item, ...conversation } : item)) ?? current);
      chat.setConversation((current) => (current && current.id === id ? { ...current, title: conversation.title } : current));
    } catch (error) {
      if (isUnauthorized(error)) redirectToLogin();
      else toast.error('Could not rename the chat', errorMessage(error));
    }
  };

  const deleteConversation = async (id: string) => {
    await api.deleteConversation(id);
    setConversations((current) => current?.filter((item) => item.id !== id) ?? current);
    chat.forget(id);
    if (activeCitation && activeId === id) setActiveCitation(null);
    toast.success('Chat deleted');
  };

  const ask = (question: string) => {
    void chat.ask(question, scope);
  };

  const askSuggestion = (suggestion: SuggestedQuestion) => {
    setScope([suggestion.documentId]);
    void chat.ask(suggestion.question, [suggestion.documentId]);
  };

  const askFromDocument = (question: string, documentId: string, newChat: boolean) => {
    setOpenDocumentId(null);
    setSidebarOpen(false);
    setActiveCitation(null);
    setScope([documentId]);
    void chat.ask(question, [documentId], { newChat });
  };

  const deleteDocument = async (documentId: string) => {
    await api.deleteDocument(documentId);
    docs.remove(documentId);
    setOpenDocumentId(null);
    setActiveCitation((current) => (current?.citation.documentId === documentId ? null : current));
    chat.reload();
    void docs.refresh();
    toast.success('Document deleted', 'Its file, extracted text, search index and the answers that used it were removed.');
  };

  const uploadVersion = (documentId: string, file: File) => {
    if (enqueue([file], { documentId }) > 0) toast.info('Uploading new version', file.name);
  };

  const signOut = async () => {
    try {
      await api.logout();
    } catch {
      // The cookie may already be gone; leave anyway.
    }
    router.replace('/login');
  };

  const accountDeleted = () => {
    toast.success('Your account was deleted', 'Every document, file, chat and answer has been erased.');
    router.replace('/');
  };

  const openCitation = useCallback((open: OpenCitation) => {
    setActiveCitation((current) =>
      current && current.messageId === open.messageId && current.citation.n === open.citation.n ? null : open,
    );
  }, []);

  // Escape closes the inline source panel (dialogs handle their own Escape).
  useEffect(() => {
    if (!activeCitation || !isWide) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setActiveCitation(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeCitation, isWide]);

  // ---------- drag and drop anywhere ----------

  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');
  const dragHandlers = {
    onDragEnter: (event: DragEvent<HTMLDivElement>) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (hasFiles(event)) event.preventDefault();
    },
    onDragLeave: (event: DragEvent<HTMLDivElement>) => {
      if (!hasFiles(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer.files);
      if (files.length) enqueue(files);
    },
  };

  // ---------- render ----------

  if (sessionError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <LogoMark className="size-10 rounded-xl" />
        <div>
          <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">DocChat is not reachable</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{sessionError}</p>
        </div>
        <Button variant="outline" icon={<RefreshCw className="size-4" />} onClick={loadSession}>
          Try again
        </Button>
      </div>
    );
  }

  if (!user) return <WorkspaceSkeleton />;

  const openSummary = openDocumentId ? (docs.documents?.find((doc) => doc.id === openDocumentId) ?? null) : null;

  const sidebar = (inDrawer: boolean) => (
    <Sidebar
      user={user}
      conversations={conversations}
      activeConversationId={activeId}
      onNewChat={newChat}
      onSelectConversation={selectConversation}
      onRenameConversation={renameConversation}
      onDeleteConversation={deleteConversation}
      documents={docs.documents}
      documentsError={docs.error}
      uploads={uploads.items}
      onFiles={(files) => void enqueue(files)}
      onCancelUpload={uploads.cancel}
      onOpenDocument={(id) => {
        setOpenDocumentId(id);
        setSidebarOpen(false);
      }}
      activeDocumentId={openDocumentId}
      onSignOut={() => void signOut()}
      onAccountDeleted={accountDeleted}
      onClose={inDrawer ? () => setSidebarOpen(false) : undefined}
    />
  );

  const sourcePanel = activeCitation ? (
    <SourcePanel
      open={activeCitation}
      documents={docs.documents}
      onClose={() => setActiveCitation(null)}
      onOpenDocument={(id) => setOpenDocumentId(id)}
    />
  ) : null;

  return (
    <div className="relative flex h-dvh overflow-hidden" {...dragHandlers}>
      {isDesktop ? (
        <aside className="w-72 shrink-0 border-r border-zinc-200/80 dark:border-zinc-800/80">{sidebar(false)}</aside>
      ) : (
        <Dialog open={sidebarOpen} onClose={() => setSidebarOpen(false)} placement="left" bare ariaLabel="Sidebar">
          {sidebar(true)}
        </Dialog>
      )}

      <main className="flex min-w-0 flex-1">
        <ChatView
          ref={composerRef}
          conversation={chat.conversation}
          loading={chat.loading}
          pending={chat.pending}
          documents={docs.documents}
          readyDocuments={readyDocuments}
          hasProcessing={hasProcessing}
          suggestions={suggestions}
          scope={scope}
          onScopeChange={setScope}
          onAsk={ask}
          onAskSuggestion={askSuggestion}
          onStop={chat.stop}
          onRetry={chat.retry}
          onDismissError={chat.dismissError}
          activeCitation={activeCitation}
          onOpenCitation={openCitation}
          onOpenSidebar={() => setSidebarOpen(true)}
          onFiles={(files) => void enqueue(files)}
          demoMode={health?.aiProvider === 'offline'}
        />
      </main>

      {isWide ? (
        sourcePanel ? (
          <aside aria-label="Source" className="w-[26rem] shrink-0 border-l border-zinc-200/80 bg-white animate-fade-in dark:border-zinc-800/80 dark:bg-zinc-950">
            {sourcePanel}
          </aside>
        ) : null
      ) : (
        <Dialog open={activeCitation !== null} onClose={() => setActiveCitation(null)} placement="right" bare ariaLabel="Source">
          {sourcePanel}
        </Dialog>
      )}

      <DocumentDrawer
        documentId={openDocumentId}
        summary={openSummary}
        hasActiveConversation={activeId !== null}
        onClose={() => setOpenDocumentId(null)}
        onRenamed={(document) => {
          docs.upsert(document);
          toast.success('Document renamed');
        }}
        onDeleted={deleteDocument}
        onUploadVersion={uploadVersion}
        onAsk={askFromDocument}
        onUnauthorized={redirectToLogin}
      />

      <SameNameDialog item={uploads.conflict} onResolve={uploads.resolveConflict} />

      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-indigo-600/10 p-6 backdrop-blur-[2px] animate-fade-in">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-400 bg-white/95 px-10 py-8 text-center shadow-2xl dark:border-indigo-500/60 dark:bg-zinc-900/95">
            <UploadCloud className="size-8 text-indigo-500" />
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">Drop to upload</p>
            <p className="text-sm text-zinc-500">PDF, DOCX, Markdown or text, up to 25 MB each</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
