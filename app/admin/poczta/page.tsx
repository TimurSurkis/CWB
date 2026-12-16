import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin } from '../../../lib/access';
import { db } from '../../../lib/db';
import { dateLabel } from '../../../lib/event-input';
import { pl } from '../../../lib/pl';
import Login from '../login';

export const dynamic = 'force-dynamic';

type MailJob = {
  id: string;
  recipient: string;
  kind: 'confirm' | 'manage' | 'published' | 'rejected' | 'expired' | 'blocked';
  sent_at: Date;
  details: {
    applicationId?: string; eventId?: string | null; token?: string; reason?: string; endsAt?: string | null;
  };
};

export default async function Inbox() {
  if (!adminLoginEnabled()) notFound();
  if (!await isAdmin()) return <Login target="poczta" />;
  const { rows } = await db.query<MailJob>(`
    SELECT id, recipient, kind, details, sent_at FROM mail_jobs
    WHERE sent_at IS NOT NULL AND (details ? 'applicationId' OR kind = 'blocked') ORDER BY sent_at DESC, id LIMIT 100
  `);
  return (
    <section className="narrow">
      <h1>{pl.inbox}</h1>
      <p>{pl.mail.local}</p>
      {rows.length ? <ul className="messages">{rows.map(message => (
        <li className="panel" key={message.id}>
          <p className="eyebrow">{dateLabel.format(message.sent_at)}</p>
          <h2>{pl.mail[message.kind]}</h2>
          <p>{pl.moderation.received}: {message.recipient}</p>
          {message.details.reason && message.kind !== 'published' && <p>{message.details.reason}</p>}
          {message.kind === 'blocked' && (
            <p>{message.details.endsAt
              ? `${pl.moderation.blockUntil}: ${dateLabel.format(new Date(message.details.endsAt))}.`
              : `${pl.moderation.permanentBlock}.`} {pl.mail.blockedHelp}</p>
          )}
          <div className="actions">
            {message.details.token && <a href={`/potwierdz/${message.details.token}`}>{pl.manage.confirmTitle}</a>}
            {message.kind === 'published' && <Link href={`/wydarzenia/${message.details.eventId ?? message.details.applicationId}`}>{pl.mail.public}</Link>}
            {message.details.applicationId && (
              <Link href={`/zarzadzaj/${message.details.eventId ?? message.details.applicationId}`}>{pl.manage.title}</Link>
            )}
          </div>
        </li>
      ))}</ul> : <p>{pl.moderation.noMail}</p>}
    </section>
  );
}
