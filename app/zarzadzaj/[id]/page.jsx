import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isId, publisherSession } from '../../../lib/access';
import { ownerApplication } from '../../../lib/applications';
import { pl } from '../../../lib/pl';
import { sendLink, withdrawEvent } from '../../actions';
import { SendLink, Withdraw } from '../../forms';

export const dynamic = 'force-dynamic';

export default async function Manage({ params, searchParams }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  const { wyslano: sent } = await searchParams;
  const publisher = await publisherSession();
  const entry = publisher && await ownerApplication(id, publisher);
  return (
    <section className="panel narrow">
      <h1>{pl.manage.title}</h1>
      {entry ? (
        <>
          <p className="badge">{pl.status[entry.status]}</p>
          {entry.reason && entry.status !== 'published' && <p>{entry.reason}</p>}
          {entry.status === 'pending' && !entry.ended && <Withdraw action={withdrawEvent.bind(null, id)} />}
          {entry.status === 'published' && <p><Link href={`/wydarzenia/${id}`}>{pl.mail.public}</Link></p>}
        </>
      ) : (
        <>
          {sent === '1' && <p className="badge" role="status">{pl.manage.submitted}</p>}
          <p>{pl.manage.request}</p>
          <SendLink action={sendLink.bind(null, id)} />
        </>
      )}
    </section>
  );
}
