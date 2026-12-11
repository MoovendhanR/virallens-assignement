'use client';

import { useState, type FormEvent } from 'react';
import { ChevronsUpDown, LogOut, Trash2 } from 'lucide-react';
import type { User } from '@docchat/shared';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Menu } from '@/components/ui/Menu';
import { ThemeSegmented } from '@/components/ui/ThemeToggle';
import { ApiRequestError, api, errorMessage } from '@/lib/api';
import { initials } from '@/lib/format';

function DeleteAccountDialog({ open, onClose, onDeleted }: { open: boolean; onClose: () => void; onDeleted: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setPassword('');
    setError(null);
    onClose();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password) {
      setError('Enter your password to confirm.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(password);
      onDeleted();
    } catch (caught) {
      setBusy(false);
      if (caught instanceof ApiRequestError && (caught.status === 401 || caught.status === 403)) {
        setError(caught.message || 'That password is not correct.');
      } else {
        setError(errorMessage(caught));
      }
    }
  };

  return (
    <Dialog open={open} onClose={close} title="Delete your account?" description="This cannot be undone.">
      <form id="delete-account-form" onSubmit={submit} className="space-y-4 pb-2">
        <div className="rounded-lg border border-red-200 bg-red-50/70 p-3 text-[0.8125rem] leading-5 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          Everything is erased immediately and permanently:
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            <li>every document, version and uploaded file</li>
            <li>all extracted text and the search index</li>
            <li>every chat, question and answer</li>
            <li>your account and sign-in</li>
          </ul>
        </div>
        <Field
          label="Confirm with your password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          error={error}
          autoFocus
        />
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={busy}>
            Delete account and all data
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

interface Props {
  user: User;
  onSignOut: () => void;
  onAccountDeleted: () => void;
}

export function AccountMenu({ user, onSignOut, onAccountDeleted }: Props) {
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <Menu
        align="start"
        side="top"
        className="w-[16.5rem]"
        header={
          <div className="px-2.5 pt-1.5 pb-2">
            <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">{user.name}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
            <ThemeSegmented className="mt-3" />
            <div className="mt-2 h-px bg-zinc-100 dark:bg-zinc-800" />
          </div>
        }
        items={[
          { label: 'Sign out', icon: <LogOut />, onSelect: onSignOut },
          'separator',
          { label: 'Delete account', icon: <Trash2 />, danger: true, onSelect: () => setDeleteOpen(true) },
        ]}
        trigger={(props) => (
          <button
            {...props}
            type="button"
            className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-indigo-500/70 dark:hover:bg-zinc-800/70"
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-zinc-700 to-zinc-900 text-xs font-semibold text-white dark:from-zinc-600 dark:to-zinc-800">
              {initials(user.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.8125rem] font-medium text-zinc-900 dark:text-zinc-100">{user.name}</span>
              <span className="block truncate text-[0.6875rem] text-zinc-500">{user.email}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-zinc-400" />
          </button>
        )}
      />
      <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onDeleted={onAccountDeleted} />
    </>
  );
}
