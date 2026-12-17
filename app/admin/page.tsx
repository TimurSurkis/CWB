import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin } from '../../lib/access';
import { adminShortCode, moderationHistory, moderationQueue } from '../../lib/admin-overview';
import { pl } from '../../lib/pl';
import { ChevronRightIcon } from '../ui/icons';
import Login from './login';

export const dynamic = 'force-dynamic';

const queueDate = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  timeZone: 'Europe/Warsaw',
});

export default async function Admin({ searchParams }: PageProps<'/admin'>) {
  if (!adminLoginEnabled()) notFound();
  if (!await isAdmin()) return <Login />;
  const { historia } = await searchParams;
  const showHistory = historia === '1';
  const items = showHistory ? await moderationHistory() : await moderationQueue();
  const count = items.length;

  return (
    <>
      <nav className="admin-tabs" aria-label={pl.adminQueue.title}>
        <Link href="/admin" className={showHistory ? '' : 'is-active'} aria-current={showHistory ? undefined : 'page'}>
          {pl.adminQueue.pending}
        </Link>
        <Link href="/admin?historia=1" className={showHistory ? 'is-active' : ''} aria-current={showHistory ? 'page' : undefined}>
          {pl.adminQueue.history}
        </Link>
      </nav>
      <section className="admin-queue">
        <div className="admin-title-row">
          <h1>{pl.adminQueue.title}</h1>
          <span className="admin-count" aria-label={`${count}`}>{count}</span>
        </div>
        {items.length ? (
          <ul className="admin-list">
            {showHistory ? (items as Awaited<ReturnType<typeof moderationHistory>>).map(item => (
              <li key={item.id}>
                <Link className="admin-card" href={`/admin/${item.id}`}>
                  <div className="admin-card__main">
                    <div className="admin-card__top">
                      <span className="admin-pill">{pl.status[item.status]}</span>
                      <span className="admin-code">{adminShortCode(item.id)}</span>
                    </div>
                    <h2>{item.title ?? pl.status[item.status]}</h2>
                    <p className="admin-card__meta">
                      <time className="admin-card__date" dateTime={new Date(item.decided_at).toISOString()}>
                        {queueDate.format(new Date(item.decided_at))}
                      </time>
                      {item.reason && <> · {item.reason}</>}
                    </p>
                  </div>
                  <div className="admin-card__foot">
                    <span className="admin-card__organizer">{item.organizer || item.venue || '—'}</span>
                    <span className="admin-card__check">
                      {pl.adminQueue.check} <ChevronRightIcon size={15} />
                    </span>
                  </div>
                </Link>
              </li>
            )) : (items as Awaited<ReturnType<typeof moderationQueue>>).map(item => {
              const badge = item.edit ? pl.adminQueue.edit
                : item.kind === 'prg' ? pl.adminQueue.new : pl.adminQueue.outside;
              return (
                <li key={item.id}>
                  <Link className="admin-card" href={`/admin/${item.id}`}>
                    <div className="admin-card__main">
                      <div className="admin-card__top">
                        <span className="admin-pill">{badge}</span>
                        <span className="admin-code">{adminShortCode(item.id)}</span>
                      </div>
                      <h2>{item.title ?? pl.status.pending}</h2>
                      <p className="admin-card__meta">
                        <time className="admin-card__date" dateTime={new Date(item.starts_at).toISOString()}>
                          {queueDate.format(new Date(item.starts_at))}
                        </time>
                        {item.venue && <> · {item.venue}</>}
                      </p>
                    </div>
                    <div className="admin-card__foot">
                      <span className="admin-card__organizer">{item.organizer || '—'}</span>
                      <span className="admin-card__check">
                        {pl.adminQueue.check} <ChevronRightIcon size={15} />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="admin-empty">{showHistory ? pl.adminQueue.emptyHistory : pl.moderation.empty}</p>
        )}
        <p className="admin-foot-link"><Link href="/admin/poczta">{pl.inbox}</Link></p>
      </section>
    </>
  );
}
