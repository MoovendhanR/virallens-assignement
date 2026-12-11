'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { Conversation } from '@docchat/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

interface Props {
  conversations: Conversation[] | null;
  activeId: string | null;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function groupLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= startOfToday) return 'Today';
  if (time >= startOfToday - 86_400_000) return 'Yesterday';
  if (time >= startOfToday - 7 * 86_400_000) return 'Previous 7 days';
  if (time >= startOfToday - 30 * 86_400_000) return 'Previous 30 days';
  return 'Older';
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (title: string | null) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(title);
  };

  return (
    <input
      ref={ref}
      value={value}
      maxLength={120}
      aria-label="Chat title"
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(value);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
      className="h-8 w-full rounded-md border border-indigo-400 bg-white px-2 text-[0.8125rem] text-zinc-900 ring-3 ring-indigo-500/15 outline-none dark:bg-zinc-900 dark:text-zinc-100"
    />
  );
}

export function ConversationList({ conversations, activeId, onSelect, onRename, onDelete }: Props) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  if (conversations === null) {
    return (
      <div className="space-y-2 px-2 py-1" aria-busy="true" aria-label="Loading chats">
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3.5 w-3/5" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return <p className="px-2 py-1 text-xs leading-5 text-zinc-500">Your chats will appear here.</p>;
  }

  const now = new Date();
  const groups: Array<{ label: string; items: Conversation[] }> = [];
  for (const conversation of conversations) {
    const label = groupLabel(conversation.updatedAt, now);
    const group = groups[groups.length - 1];
    if (group && group.label === label) group.items.push(conversation);
    else groups.push({ label, items: [conversation] });
  }

  return (
    <>
      <div className="space-y-3">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-1 text-[0.6875rem] font-medium text-zinc-400 dark:text-zinc-500">{group.label}</p>
            <ul className="space-y-px">
              {group.items.map((conversation) => {
                const active = conversation.id === activeId;
                const title = conversation.title.trim() || 'New chat';
                return (
                  <li key={conversation.id} className="group/item relative">
                    {renamingId === conversation.id ? (
                      <RenameInput
                        initial={title}
                        onDone={(next) => {
                          setRenamingId(null);
                          const trimmed = next?.trim();
                          if (trimmed && trimmed !== conversation.title) void onRename(conversation.id, trimmed);
                        }}
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelect(conversation.id)}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex h-8 w-full items-center rounded-md pr-8 pl-2 text-left text-[0.8125rem] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70',
                            active
                              ? 'bg-zinc-200/70 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50'
                              : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100',
                          )}
                        >
                          <span className="truncate">{title}</span>
                        </button>
                        <div
                          className={cn(
                            'absolute top-1/2 right-1 -translate-y-1/2 transition-opacity',
                            'opacity-100 lg:opacity-0 lg:group-focus-within/item:opacity-100 lg:group-hover/item:opacity-100',
                            active && 'lg:opacity-100',
                          )}
                        >
                          <Menu
                            align="end"
                            trigger={(props) => (
                              <button
                                {...props}
                                type="button"
                                aria-label={`Options for ${title}`}
                                className="inline-flex size-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-zinc-200 hover:text-zinc-700 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                              >
                                <MoreHorizontal className="size-4" />
                              </button>
                            )}
                            items={[
                              { label: 'Rename', icon: <Pencil />, onSelect: () => setRenamingId(conversation.id) },
                              { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(conversation) },
                            ]}
                          />
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this chat?"
        description={
          <>
            <strong className="font-medium text-zinc-900 dark:text-zinc-100">{deleting?.title.trim() || 'New chat'}</strong> and all its
            questions and answers will be permanently deleted. Your documents are not affected.
          </>
        }
        confirmLabel="Delete chat"
        danger
        onConfirm={async () => {
          if (deleting) await onDelete(deleting.id);
        }}
      />
    </>
  );
}
