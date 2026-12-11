import { publisherSession } from '../../lib/access';
import { pl } from '../../lib/pl';
import EventForm from './event-form';

export const dynamic = 'force-dynamic';

export default async function AddEvent() {
  return (
    <section className="panel narrow">
      <h1>{pl.add}</h1>
      <EventForm signedIn={Boolean(await publisherSession())} />
    </section>
  );
}
