'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentSummary, SameNameConflict } from '@docchat/shared';
import { api, errorMessage, isAbortError, isUnauthorized } from '@/lib/api';
import { validateFile } from '@/lib/format';

export type UploadItemState = 'waiting' | 'uploading' | 'conflict';

export interface UploadItem {
  id: string;
  file: File;
  /** Upload as a new version of this document */
  documentId?: string;
  keepBoth?: boolean;
  state: UploadItemState;
  /** 0-1 while uploading */
  progress: number;
  conflict?: SameNameConflict;
}

export type ConflictChoice = 'new_version' | 'keep_both' | 'skip';

interface Callbacks {
  onUploaded: (document: DocumentSummary, item: UploadItem) => void;
  onUnchanged: (message: string, item: UploadItem) => void;
  onError: (message: string, item: UploadItem) => void;
  onUnauthorized: () => void;
}

let counter = 0;
const nextId = () => `upload-${Date.now()}-${(counter += 1)}`;

/**
 * Uploads files one at a time. A same-name conflict pauses the queue until the
 * user decides (new version / keep both / skip).
 */
export function useUploadQueue(callbacks: Callbacks) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const activeRef = useRef<string | null>(null);
  const controllersRef = useRef(new Map<string, AbortController>());

  const patch = useCallback((id: string, update: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...update } : item)));
  }, []);

  const drop = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const start = useCallback(
    async (item: UploadItem) => {
      activeRef.current = item.id;
      const controller = new AbortController();
      controllersRef.current.set(item.id, controller);
      patch(item.id, { state: 'uploading', progress: 0 });
      let lastReported = 0;
      // Release the queue before the state update that lets the pump pick the next item.
      const release = () => {
        controllersRef.current.delete(item.id);
        activeRef.current = null;
      };
      try {
        const result = await api.uploadDocument(item.file, {
          documentId: item.documentId,
          keepBoth: item.keepBoth,
          signal: controller.signal,
          onProgress: (fraction) => {
            if (fraction - lastReported >= 0.02 || fraction === 1) {
              lastReported = fraction;
              patch(item.id, { progress: fraction });
            }
          },
        });
        release();
        if (result.kind === 'accepted') {
          drop(item.id);
          callbacksRef.current.onUploaded(result.document, item);
        } else if (result.kind === 'same_name') {
          patch(item.id, { state: 'conflict', conflict: result.conflict, progress: 0 });
        } else {
          drop(item.id);
          callbacksRef.current.onUnchanged(result.message, item);
        }
      } catch (error) {
        release();
        drop(item.id);
        if (isAbortError(error)) return;
        if (isUnauthorized(error)) callbacksRef.current.onUnauthorized();
        else callbacksRef.current.onError(errorMessage(error, `Could not upload ${item.file.name}.`), item);
      }
    },
    [drop, patch],
  );

  // Pump: start the next waiting item when nothing is uploading or waiting for a decision.
  useEffect(() => {
    if (activeRef.current) return;
    if (items.some((item) => item.state === 'uploading' || item.state === 'conflict')) return;
    const next = items.find((item) => item.state === 'waiting');
    if (next) void start(next);
  }, [items, start]);

  /** Adds files to the queue. Invalid files are reported and skipped. */
  const enqueue = useCallback((files: Iterable<File>, options: { documentId?: string } = {}) => {
    const accepted: UploadItem[] = [];
    for (const file of files) {
      const problem = validateFile(file);
      if (problem) {
        callbacksRef.current.onError(problem, { id: nextId(), file, state: 'waiting', progress: 0 });
        continue;
      }
      accepted.push({ id: nextId(), file, documentId: options.documentId, state: 'waiting', progress: 0 });
    }
    if (accepted.length) setItems((current) => [...current, ...accepted]);
    return accepted.length;
  }, []);

  const resolveConflict = useCallback(
    (id: string, choice: ConflictChoice) => {
      setItems((current) =>
        current.flatMap((item) => {
          if (item.id !== id || item.state !== 'conflict') return [item];
          if (choice === 'skip') return [];
          const retry: UploadItem = {
            ...item,
            state: 'waiting',
            progress: 0,
            conflict: undefined,
            documentId: choice === 'new_version' ? item.conflict?.documentId : undefined,
            keepBoth: choice === 'keep_both',
          };
          return [retry];
        }),
      );
    },
    [],
  );

  const cancel = useCallback(
    (id: string) => {
      const controller = controllersRef.current.get(id);
      if (controller) controller.abort();
      else drop(id);
    },
    [drop],
  );

  const conflict = items.find((item) => item.state === 'conflict') ?? null;

  return { items, enqueue, resolveConflict, cancel, conflict };
}
