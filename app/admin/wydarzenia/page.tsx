import Link from 'next/link';
import { isAdmin } from '../../../lib/access';
import { eventsForVisibility } from '../../../lib/event-visibility';
import { pl } from '../../../lib/pl';
import Login from '../login';

export default async function EventVisibilityList() {
  if (!await isAdmin()) return <Login target="wydarzenia" />;
  const events = await eventsForVisibility();
  return (
    <section className="panel narrow">
      <h1>{pl.visibility.title}</h1>
      {events.length ? <ul>
        {events.map(event => (
          <li key={event.id}>
            <Link href={`/admin/wydarzenia/${event.id}`}>{event.title}</Link>
            {' · '}{event.hidden_at ? pl.visibility.hidden : pl.visibility.visible}
          </li>
        ))}
      </ul> : <p>{pl.visibility.empty}</p>}
    </section>
  );
}
