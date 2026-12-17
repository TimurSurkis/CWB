import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin, isId } from '../../../lib/access';
import { applicationForAdmin } from '../../../lib/applications';
import { pl } from '../../../lib/pl';
import { moderateEvent } from '../../actions';
import { Decision } from '../../forms';
import { EventDetails } from '../../event-details';
import PlaceMap from '../../dodaj/place-map';
import Login from '../login';

export const dynamic = 'force-dynamic';

export default async function Application({ params }: PageProps<'/admin/[id]'>) {
  const { id } = await params;
  if (!adminLoginEnabled() || !isId(id)) notFound();
  if (!await isAdmin()) return <Login target={id} />;
  const entry = await applicationForAdmin(id);
  if (!entry) notFound();
  return (
    <section className="panel narrow">
      <p className="admin-back"><Link href="/admin">← {pl.adminQueue.title}</Link></p>
      <h1>{entry.content?.title ?? pl.status[entry.status]}</h1>
      {entry.content && (
        <>
          <p className="badge">{pl.status[entry.status]}</p>
          <EventDetails event={entry} />
          <p>{pl.details.kind[entry.kind]} · {entry.lat.toFixed(5)}, {entry.lng.toFixed(5)}</p>
          <PlaceMap point={{ lng: entry.lng, lat: entry.lat }} readOnly surface="admin" />
          {entry.ended ? <p role="status">{pl.moderation.expired}</p> : <Decision action={moderateEvent.bind(null, id)} />}
        </>
      )}
      {entry.reason && <p>{pl.fields.reason}: {entry.reason}</p>}
      {entry.status === 'published' && <p><Link href={`/wydarzenia/${id}`}>{pl.mail.public}</Link></p>}
    </section>
  );
}
