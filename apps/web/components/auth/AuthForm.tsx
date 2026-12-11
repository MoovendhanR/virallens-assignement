'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { LIMITS } from '@docchat/shared';
import { ApiRequestError, api, errorMessage, isRecord } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';

type Mode = 'login' | 'signup';
type FieldName = 'name' | 'email' | 'password';
type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(mode: Mode, values: Record<FieldName, string>): FieldErrors {
  const errors: FieldErrors = {};
  if (mode === 'signup' && !values.name.trim()) errors.name = 'Enter your name.';
  if (!values.email.trim()) errors.email = 'Enter your email address.';
  else if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address, like name@example.com.';
  if (!values.password) errors.password = 'Enter your password.';
  else if (mode === 'signup' && values.password.length < LIMITS.passwordMinChars)
    errors.password = `Use at least ${LIMITS.passwordMinChars} characters.`;
  return errors;
}

/** Pulls per-field messages out of a validation error body, whatever shape the server used. */
function fieldErrorsFrom(error: unknown): FieldErrors {
  if (!(error instanceof ApiRequestError) || !isRecord(error.body)) return {};
  const details = error.body.details;
  const out: FieldErrors = {};
  const assign = (field: unknown, message: unknown) => {
    if ((field === 'name' || field === 'email' || field === 'password') && typeof message === 'string' && !out[field]) {
      out[field] = message;
    }
  };
  if (Array.isArray(details)) {
    for (const issue of details) {
      if (isRecord(issue) && Array.isArray(issue.path)) assign(issue.path[0], issue.message);
    }
  } else if (isRecord(details) && isRecord(details.fieldErrors)) {
    for (const [field, messages] of Object.entries(details.fieldErrors)) {
      if (Array.isArray(messages)) assign(field, messages[0]);
    }
  }
  return out;
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<FieldName, string>>({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);

  // Already signed in: go straight to the app.
  useEffect(() => {
    const controller = new AbortController();
    api
      .me(controller.signal)
      .then(() => router.replace('/app'))
      .catch(() => undefined);
    return () => controller.abort();
  }, [router]);

  const update = (field: FieldName) => (event: ChangeEvent<HTMLInputElement>) => {
    const next = { ...values, [field]: event.target.value };
    setValues(next);
    if (touched) setErrors(validate(mode, next));
    setFormError(null);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    const found = validate(mode, values);
    setErrors(found);
    if (Object.keys(found).length) {
      const first = (['name', 'email', 'password'] as const).find((field) => found[field]);
      if (first) document.getElementById(`auth-${first}`)?.focus();
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      if (mode === 'signup') {
        await api.signup({ name: values.name.trim(), email: values.email.trim().toLowerCase(), password: values.password });
      } else {
        await api.login({ email: values.email.trim().toLowerCase(), password: values.password });
      }
      router.replace('/app');
    } catch (error) {
      const fieldErrors = fieldErrorsFrom(error);
      setErrors(fieldErrors);
      if (error instanceof ApiRequestError && error.status === 401 && mode === 'login') {
        setFormError(error.message || 'That email and password do not match an account.');
      } else if (error instanceof ApiRequestError && error.status === 409 && mode === 'signup') {
        setFormError(error.message || 'An account with this email already exists. Try logging in instead.');
      } else if (!Object.keys(fieldErrors).length) {
        setFormError(errorMessage(error));
      }
      setSubmitting(false);
    }
  };

  const isSignup = mode === 'signup';

  return (
    <div className="w-full">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {isSignup ? 'Your documents stay private to this account.' : 'Log in to ask questions about your documents.'}
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-4">
        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{formError}</span>
          </div>
        ) : null}

        {isSignup ? (
          <Field
            id="auth-name"
            label="Name"
            autoComplete="name"
            value={values.name}
            onChange={update('name')}
            error={errors.name}
            maxLength={80}
            autoFocus
          />
        ) : null}
        <Field
          id="auth-email"
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={values.email}
          onChange={update('email')}
          error={errors.email}
          maxLength={200}
          autoFocus={!isSignup}
        />
        <div className="relative">
          <Field
            id="auth-password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            value={values.password}
            onChange={update('password')}
            error={errors.password}
            hint={isSignup ? `At least ${LIMITS.passwordMinChars} characters.` : undefined}
            maxLength={200}
            className="[&_input]:pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="absolute top-[1.875rem] right-1.5 inline-flex size-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:text-zinc-700 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:text-zinc-200"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {isSignup ? 'Create account' : 'Log in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
        {isSignup ? 'Already have an account? ' : 'New to DocChat? '}
        <Link
          href={isSignup ? '/login' : '/signup'}
          className="rounded font-medium text-indigo-600 hover:text-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:text-indigo-400"
        >
          {isSignup ? 'Log in' : 'Create an account'}
        </Link>
      </p>
    </div>
  );
}
