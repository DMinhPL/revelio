'use client';

import { useActionState } from 'react';
import { login } from '@/core/actions/auth';

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="login-form flex flex-col gap-4">
      <input type="hidden" name="next" value={next ?? ''} />
      <label className="login-form__email field">
        Email
        <input className="input" type="email" name="email" autoComplete="username" required />
      </label>
      <label className="login-form__password field">
        Password
        <input
          className="input"
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </label>
      {state && !state.ok && (
        <p className="login-form__error text-[13px] text-danger" role="alert">
          {state.error}
        </p>
      )}
      <button className="login-form__submit btn btn-primary mt-2 h-11" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
