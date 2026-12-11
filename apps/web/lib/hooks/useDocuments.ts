'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentSummary } from '@docchat/shared';
import { api, errorMessage, isUnauthorized } from '@/lib/api';
import { documentIsBusy } from '@/lib/format';

const POLL_MS = 2000;

/**
 * The user's documents. While any document is queued or processing the list is
 * re-fetched every 2 seconds until everything is ready or failed.
 */
export function useDocuments(enabled: boolean, onUnauthorized: () => void) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  const refresh = useCallback(async (): Promise<DocumentSummary[] | null> => {
    try {
      const { documents: next } = await api.listDocuments();
      setDocuments(next);
      setError(null);
      return next;
    } catch (caught) {
      if (isUnauthorized(caught)) onUnauthorizedRef.current();
      else setError(errorMessage(caught, 'Could not load your documents.'));
      return null;
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  const busy = documents?.some(documentIsBusy) ?? false;

  useEffect(() => {
    if (!enabled || !busy) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await refresh();
      if (!cancelled) timer = setTimeout(() => void tick(), POLL_MS);
    };
    timer = setTimeout(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, busy, refresh]);

  /** Insert or replace one document (e.g. straight from an upload response). */
  const upsert = useCallback((document: DocumentSummary) => {
    setDocuments((current) => {
      const list = current ?? [];
      const index = list.findIndex((item) => item.id === document.id);
      if (index === -1) return [document, ...list];
      const copy = list.slice();
      copy[index] = document;
      return copy;
    });
  }, []);

  const remove = useCallback((documentId: string) => {
    setDocuments((current) => current?.filter((item) => item.id !== documentId) ?? current);
  }, []);

  return { documents, error, refresh, upsert, remove };
}
