'use client';

import { useActionState } from 'react';
import { pl } from '../lib/pl';

export function Feedback({ error }) {
  return error ? <p className="error" role="alert">{pl.errors[error]}</p> : null;
}

export function AdminLogin({ action }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <label>{pl.moderation.password}<input type="password" name="password" required autoComplete="current-password" /></label>
      <Feedback error={state.error} />
      <button disabled={pending}>{pl.moderation.signIn}</button>
    </form>
  );
}

export function SendLink({ action }) {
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

export function Withdraw({ action }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <Feedback error={state.error} />
      <button className="secondary" disabled={pending}>{pl.manage.withdraw}</button>
    </form>
  );
}

export function Decision({ action }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <label>{pl.fields.reason}<textarea name="reason" maxLength={500} rows={3} /></label>
      <Feedback error={state.error} />
      {Object.entries(state.errors ?? {}).map(([field, error]) => (
        <p key={field} className="error" role="alert">{pl.fields[field] ?? pl.form.place}: {pl.errors[error]}</p>
      ))}
      <div className="actions">
        <button name="outcome" value="published" disabled={pending}>{pl.moderation.approve}</button>
        <button className="secondary" name="outcome" value="rejected" disabled={pending}>{pl.moderation.reject}</button>
      </div>
    </form>
  );
}
