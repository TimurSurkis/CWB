import Link from 'next/link';
import { publisherSession } from '../../lib/access';
import { pl } from '../../lib/pl';
import { ChevronLeftIcon } from '../ui/icons';
import EventForm from './event-form';

export const dynamic = 'force-dynamic';

export default async function AddEvent() {
  return (
    <>
      <header className="page-head">
        <Link href="/" className="icon-button" aria-label={pl.eventView.back}>
          <ChevronLeftIcon size={22} />
        </Link>
        <h1>{pl.addForm.title}</h1>
        <span className="page-head__spacer" aria-hidden="true" />
      </header>
      <div className="page-body">
        <EventForm signedIn={Boolean(await publisherSession())} />
      </div>
    </>
  );
}
