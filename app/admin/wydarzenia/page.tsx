import Link from 'next/link';
import { isAdmin } from '../../../lib/access';
import { adminShortCode } from '../../../lib/admin-overview';
import { eventsForVisibility } from '../../../lib/event-visibility';
import { pl } from '../../../lib/pl';
import { ChevronRightIcon } from '../../ui/icons';
import Login from '../login';

export default async function EventVisibilityList() {
  if (!await isAdmin()) return <Login target="wydarzenia" />;
  const events = await eventsForVisibility();
  return (
    <section className="admin-queue">
      <div className="admin-title-row">
        <h1>{pl.visibility.title}</h1>
        <span className="admin-count">{events.length}</span>
      </div>
      {events.length ? (
        <ul className="admin-list">
          {events.map(event => (
            <li key={event.id}>
              <Link className="admin-card" href={`/admin/wydarzenia/${event.id}`}>
                <div className="admin-card__main">
                  <div className="admin-card__top">
                    <span className="admin-pill">{event.hidden_at ? pl.visibility.hidden : pl.visibility.visible}</span>
                    <span className="admin-code">{adminShortCode(event.id)}</span>
                  </div>
                  <h2>{event.title}</h2>
                </div>
                <div className="admin-card__foot">
                  <span />
                  <span className="admin-card__check">
                    {pl.adminQueue.check} <ChevronRightIcon size={15} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="admin-empty">{pl.visibility.empty}</p>}
    </section>
  );
}
