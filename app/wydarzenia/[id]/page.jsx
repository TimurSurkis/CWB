import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isId } from '../../../lib/access';
import { publicEvent } from '../../../lib/applications';
import { pl } from '../../../lib/pl';
import { EventDetails } from '../../event-details';

export const dynamic = 'force-dynamic';

export default async function Event({ params }) {
  const { id } = await params;
  const event = isId(id) ? await publicEvent(id) : null;
  if (!event) notFound();
  return (
    <article className="panel narrow">
      {event.cancelled_at && <p className="badge">{pl.details.cancelled}</p>}
      <h1>{event.content.title}</h1>
      {event.content.photo && (
        <img className="event-photo" src={`/foto/${event.content.photo}`} alt=""
          width="907" height="525" loading="lazy" />
      )}
      <EventDetails event={event} />
      <p><Link href={`/zarzadzaj/${id}`}>{pl.manage.title}</Link></p>
    </article>
  );
}
