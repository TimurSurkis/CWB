import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin } from '../../lib/access';
import { moderationHistory, moderationQueue } from '../../lib/admin-overview';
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
  const history = showHistory ? await moderationHistory() : [];
  const queue = showHistory ? [] : await moderationQueue();
  const count = history.length + queue.length;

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
          <h1>{showHistory ? pl.adminQueue.historyTitle : pl.adminQueue.title}</h1>
          <span className="admin-count" aria-label={`${count}`}>{count}</span>
        </div>
        {showHistory ? (
          history.length ? (
            <ul className="admin-history">
              {history.map(item => (
                <li key={item.id} className="admin-history__item">
                  <Link className="admin-history__link" href={`/admin/${item.id}`}>
                    <div className="admin-history__main">
                      <div className="admin-history__top">
                        <span className={`admin-history__status is-${item.status}`}>
                          {item.status === 'expired' ? pl.adminQueue.closed : pl.status[item.status]}
                        </span>
                        <time className="admin-history__date" dateTime={new Date(item.decided_at).toISOString()}>
                          {queueDate.format(new Date(item.decided_at))}
                        </time>
                      </div>
                      {item.title && <h2 className="admin-history__title">{item.title}</h2>}
                      {item.organizer && <p className="admin-history__organizer">{item.organizer}</p>}
                      {item.status !== 'published' && item.reason && (
                        <p className="admin-history__reason">{item.reason}</p>
                      )}
                    </div>
                    <ChevronRightIcon size={17} className="admin-history__arrow" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="admin-empty">{pl.adminQueue.emptyHistory}</p>
        ) : queue.length ? (
          <ul className="admin-list">
            {queue.map(item => (
              <li key={item.id}>
                <Link className="queue-card" href={`/admin/${item.id}`}>
                  <div className="queue-card__body">
                    <div className="queue-card__badges">
                      <span className="admin-pill">{item.edit ? pl.adminQueue.edit : pl.adminQueue.new}</span>
                      {item.kind !== 'prg' && (
                        <span className="queue-card__verify">{pl.adminQueue.verifyAddress}</span>
                      )}
                    </div>
                    <h2 className="queue-card__title">{item.title ?? pl.status.pending}</h2>
                    <p className="queue-card__date">
                      <time dateTime={new Date(item.starts_at).toISOString()}>
                        {queueDate.format(new Date(item.starts_at))}
                      </time>
                    </p>
                    {item.organizer && <p className="queue-card__organizer">{item.organizer}</p>}
                  </div>
                  <ChevronRightIcon size={17} className="queue-card__arrow" />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="admin-empty">{pl.moderation.empty}</p>}
        <p className="admin-foot-link"><Link href="/admin/poczta">{pl.inbox}</Link></p>
      </section>
    </>
  );
}
