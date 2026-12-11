import Link from 'next/link';
import { publicEvents } from '../lib/applications';
import { dateLabel } from '../lib/event-input';
import { pl } from '../lib/pl';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const events = await publicEvents();
  return (
    <>
      <section className="hero">
        <p className="eyebrow">{pl.site}</p>
        <h1>{pl.upcoming}</h1>
        <p>{pl.intro}</p>
        <Link className="button" href="/dodaj">{pl.add}</Link>
      </section>
      <h2>{pl.details.upcoming}</h2>
      {events.length ? (
        <ul className="cards">
          {events.map(event => (
            <li className="panel card" key={event.id}>
              <div className="card-cover">
                {event.content.photo
                  ? <img src={`/foto/${event.content.photo}`} alt="" width="907" height="525" loading="lazy" />
                  : <p className="card-fallback"><strong>{event.content.title}</strong>
                      <time dateTime={event.starts_at.toISOString()}>{dateLabel.format(event.starts_at)}</time></p>}
                {event.ongoing && <p className="badge">{pl.details.ongoing}</p>}
              </div>
              <div className="card-body">
                <p className="eyebrow">{dateLabel.format(event.starts_at)}</p>
                <h3><Link href={`/wydarzenia/${event.id}`}>{event.content.title}</Link></h3>
                <p>{event.venue ?? [event.street, event.house].filter(Boolean).join(' ')}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="panel">{pl.empty}</p>}
    </>
  );
}
