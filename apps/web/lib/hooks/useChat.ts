'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Conversation, ConversationDetail, Message, Source } from '@docchat/shared';
import { api, errorMessage, isAbortError, isUnauthorized } from '@/lib/api';

/** The answer currently streaming in (or the one that just failed). */
export interface PendingAnswer {
  conversationId: string;
  question: Message;
  sources: Source[];
  text: string;
  /** Set when the request or stream failed */
  error: string | null;
  /** Whether the stream is still open */
  streaming: boolean;
  /** The scope used, so "Try again" can reuse it */
  documentIds: string[];
}

interface Options {
  onConversationCreated: (conversation: Conversation) => void;
  /** Called after an answer finished (or failed), e.g. to refresh titles and ordering. */
  onSettled: (conversationId: string) => void;
  onUnauthorized: () => void;
  onError: (message: string) => void;
}

export interface AskOptions {
  /** Start a new conversation even if one is open */
  newChat?: boolean;
}

/** Active conversation, its messages, and the streaming answer. */
export function useChat(options: Options) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState<PendingAnswer | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const abortRef = useRef<AbortController | null>(null);
  const loadTokenRef = useRef(0);
  const pendingRef = useRef<PendingAnswer | null>(null);
  pendingRef.current = pending;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const load = useCallback(async (conversationId: string, { quiet = false }: { quiet?: boolean } = {}) => {
    const token = (loadTokenRef.current += 1);
    if (!quiet) setLoading(true);
    try {
      const { conversation: detail } = await api.getConversation(conversationId);
      if (token === loadTokenRef.current) setConversation(detail);
      return detail;
    } catch (error) {
      if (token !== loadTokenRef.current) return null;
      if (isUnauthorized(error)) optionsRef.current.onUnauthorized();
      else optionsRef.current.onError(errorMessage(error, 'Could not open that chat.'));
      if (!quiet) {
        setActiveId(null);
        setConversation(null);
      }
      return null;
    } finally {
      if (token === loadTokenRef.current && !quiet) setLoading(false);
    }
  }, []);

  /** Open a conversation (or the empty "new chat" state with null). */
  const select = useCallback(
    (conversationId: string | null) => {
      abortRef.current?.abort();
      setPending(null);
      setActiveId(conversationId);
      if (conversationId) {
        setConversation((current) => (current?.id === conversationId ? current : null));
        void load(conversationId);
      } else {
        loadTokenRef.current += 1;
        setConversation(null);
        setLoading(false);
      }
    },
    [load],
  );

  const reload = useCallback(() => {
    if (activeId) void load(activeId, { quiet: true });
  }, [activeId, load]);

  const ask = useCallback(
    async (question: string, documentIds: string[], askOptions: AskOptions = {}) => {
      const text = question.trim();
      if (!text || pendingRef.current?.streaming) return;

      let conversationId = askOptions.newChat ? null : activeId;
      if (!conversationId) {
        try {
          const { conversation: created } = await api.createConversation();
          conversationId = created.id;
          loadTokenRef.current += 1;
          setActiveId(created.id);
          setConversation({ ...created, messages: [] });
          setLoading(false);
          optionsRef.current.onConversationCreated(created);
        } catch (error) {
          if (isUnauthorized(error)) optionsRef.current.onUnauthorized();
          else optionsRef.current.onError(errorMessage(error, 'Could not start a new chat.'));
          return;
        }
      }

      const id = conversationId;
      const questionMessage: Message = {
        id: `local-${Date.now()}`,
        role: 'user',
        content: text,
        status: null,
        citations: [],
        createdAt: new Date().toISOString(),
      };
      setPending({ conversationId: id, question: questionMessage, sources: [], text: '', error: null, streaming: true, documentIds });

      const controller = new AbortController();
      abortRef.current = controller;
      let finished = false;

      try {
        await api.ask(
          id,
          { question: text, documentIds: documentIds.length ? documentIds : undefined },
          {
            signal: controller.signal,
            onEvent: (event) => {
              switch (event.type) {
                case 'question':
                  setPending((current) => (current && current.conversationId === id ? { ...current, question: event.message } : current));
                  break;
                case 'sources':
                  setPending((current) => (current && current.conversationId === id ? { ...current, sources: event.sources } : current));
                  break;
                case 'token':
                  setPending((current) => (current && current.conversationId === id ? { ...current, text: current.text + event.text } : current));
                  break;
                case 'done': {
                  finished = true;
                  const asked = pendingRef.current?.conversationId === id ? pendingRef.current.question : questionMessage;
                  setConversation((current) => {
                    if (!current || current.id !== id) return current;
                    const messages = current.messages.filter((message) => message.id !== asked.id && message.id !== event.message.id);
                    return { ...current, messages: [...messages, asked, event.message] };
                  });
                  setPending((current) => (current && current.conversationId === id ? null : current));
                  break;
                }
                case 'error':
                  finished = true;
                  setPending((current) =>
                    current && current.conversationId === id ? { ...current, error: event.message, streaming: false } : current,
                  );
                  break;
              }
            },
          },
        );
        if (!finished) {
          setPending((current) =>
            current && current.conversationId === id
              ? { ...current, error: 'The answer was interrupted. Please try again.', streaming: false }
              : current,
          );
        }
      } catch (error) {
        if (isAbortError(error)) {
          // Stopped by the user (or by switching chats): show what the server kept.
          setPending((current) => (current && current.conversationId === id ? null : current));
        } else if (isUnauthorized(error)) {
          optionsRef.current.onUnauthorized();
        } else {
          setPending((current) =>
            current && current.conversationId === id ? { ...current, error: errorMessage(error), streaming: false } : current,
          );
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        optionsRef.current.onSettled(id);
        // Sync with what the server stored (ids, status, citations) if the chat is still open.
        if (activeIdRef.current === id) void load(id, { quiet: true });
      }
    },
    [activeId, load],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const dismissError = useCallback(() => {
    setPending((current) => (current && !current.streaming ? null : current));
  }, []);

  /** Re-ask the question of a failed answer. */
  const retry = useCallback(() => {
    const failed = pendingRef.current;
    if (!failed || failed.streaming) return;
    setPending(null);
    void ask(failed.question.content, failed.documentIds);
  }, [ask]);

  /** Forget the active conversation if it was deleted. */
  const forget = useCallback(
    (conversationId: string) => {
      if (activeId === conversationId) select(null);
    },
    [activeId, select],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  return { activeId, conversation, setConversation, loading, pending, select, reload, ask, stop, retry, dismissError, forget };
}
