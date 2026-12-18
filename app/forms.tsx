'use client';

import { useActionState } from 'react';
import { pl } from '../lib/pl';
import type { ErrorCode, FormAction } from '../lib/event-types';

export function Feedback({ error }: { error?: ErrorCode }) {
  return error ? <p className="error" role="alert">{pl.errors[error]}</p> : null;
}

export function AdminLogin({ action }: { action: FormAction }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <label>{pl.moderation.password}<input type="password" name="password" required autoComplete="current-password" /></label>
      <Feedback error={state.error} />
      <button disabled={pending}>{pl.moderation.signIn}</button>
    </form>
  );
}

export function SendLink({ action }: { action: FormAction }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <label>{pl.fields.email}<input type="email" name="email" required autoComplete="email" /></label>
      <Feedback error={state.error} />
      {state.sent && <p role="status">{pl.manage.sent}</p>}
      <button disabled={pending}>{pl.manage.send}</button>
    </form>
  );
}

export function Withdraw({ action, label = pl.manage.withdraw }: { action: FormAction; label?: string }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <Feedback error={state.error} />
      <button className="secondary" disabled={pending}>{label}</button>
    </form>
  );
}

export function CancelEvent({ action }: { action: FormAction }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <details>
      <summary>{pl.manage.cancel}</summary>
      <form action={submit}>
        <p>{pl.manage.cancelHelp}</p>
        <Feedback error={state.error} />
        <button className="secondary" disabled={pending}>{pl.manage.confirmCancel}</button>
      </form>
    </details>
  );
}
