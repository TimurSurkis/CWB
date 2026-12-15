import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isId, publisherSession } from '../../../lib/access';
import { ownerEvent } from '../../../lib/applications';
import { pl } from '../../../lib/pl';
import { cancelEvent, sendLink, withdrawEdit, withdrawEvent } from '../../actions';
import { CancelEvent, SendLink, Withdraw } from '../../forms';

export const dynamic = 'force-dynamic';

export default async function Manage({ params, searchParams }: PageProps<'/zarzadzaj/[id]'>) {
  const { id } = await params;
  if (!isId(id)) notFound();
  const { wyslano: sent } = await searchParams;
  const publisher = await publisherSession();
  const entry = publisher && await ownerEvent(id, publisher);
  return (
    <section className="panel narrow">
      <h1>{pl.manage.title}</h1>
      {entry ? (
        entry.published ? (
          <>
            <p className="badge">{entry.cancelled_at ? pl.manage.cancelled : pl.status.published}</p>
            {entry.title && <p>{entry.title}</p>}
            {!entry.hidden_at && <p><Link href={`/wydarzenia/${entry.id}`}>{pl.mail.public}</Link></p>}
            {entry.edit_id ? (
              <>
                <p className="badge" role="status">{pl.manage.pendingEdit}</p>
                <Withdraw action={withdrawEdit.bind(null, entry.edit_id)} label={pl.manage.withdrawEdit} />
              </>
            ) : null}
            {entry.blocked && <p>{pl.errors.publisherBlocked}</p>}
            {entry.can_cancel && !entry.hidden_at && !entry.blocked && (
              <p>
                <Link href={`/zarzadzaj/${entry.id}/edytuj`}>
                  {entry.edit_id ? pl.manage.replaceEdit : pl.manage.edit}
                </Link>
              </p>
            )}
            {entry.can_cancel && <CancelEvent action={cancelEvent.bind(null, entry.id)} />}
          </>
        ) : (
          <>
            <p className="badge">{pl.status[entry.status]}</p>
            {entry.reason && <p>{entry.reason}</p>}
            {entry.status === 'pending' && !entry.ended && (
              <Withdraw action={withdrawEvent.bind(null, entry.application_id)} />
            )}
          </>
        )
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
