import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Temporal } from '@js-temporal/polyfill';
import { isId, publisherSession } from '../../../../lib/access';
import { editSource } from '../../../../lib/applications';
import { zone } from '../../../../lib/event-input';
import { photosOf } from '../../../../lib/event-types';
import { pl } from '../../../../lib/pl';
import { submitEdit } from '../../../actions';
import EventForm from '../../../dodaj/event-form';
import { ChevronLeftIcon } from '../../../ui/icons';
import ThemeToggle from '../../../ui/theme-toggle';

export const dynamic = 'force-dynamic';

function local(value: Date) {
  const zoned = Temporal.Instant.from(new Date(value).toISOString()).toZonedDateTimeISO(zone);
  const earlier = zoned.toPlainDateTime().toZonedDateTime(zone, { disambiguation: 'earlier' });
  return {
    date: zoned.toPlainDate().toString(), time: zoned.toPlainTime().toString().slice(0, 5),
    choice: zoned.equals(earlier) ? 'earlier' : 'later',
  };
}

export default async function EditEvent({ params }: PageProps<'/zarzadzaj/[id]/edytuj'>) {
  const { id } = await params;
  if (!isId(id)) notFound();
  const publisher = await publisherSession();
  const source = publisher && await editSource(id, publisher);
  if (!source) notFound();
  const starts = local(source.starts_at);
  const ends = local(source.ends_at);
  const content = source.content;
  const point = { lng: Number(source.lng), lat: Number(source.lat) };
  const initial = {
    fields: {
      title: content.title ?? '', description: content.description ?? '',
      organizer: content.organizer ?? '', category: content.category ?? '',
      url: content.url ?? '', amount: content.price === 'free' ? '0' : String(content.amount ?? ''),
      date: starts.date, time: starts.time, endDate: ends.date, endTime: ends.time,
      startsChoice: starts.choice, endsChoice: ends.choice,
    },
    hasEnd: true,
    photos: photosOf(content),
    place: {
      kind: source.kind,
      selected: source.kind === 'prg'
        ? { id: source.prg_id, street: source.street, house: source.house, postal: source.postal, ...point }
        : null,
      address: {
        venue: source.venue ?? '', street: source.street ?? '',
        house: source.house ?? '', postal: source.postal ?? '',
      },
      point,
    },
  };
  return (
    <>
      <header className="page-head">
        <Link href={`/zarzadzaj/${id}`} className="icon-button" aria-label={pl.eventView.back}>
          <ChevronLeftIcon size={22} />
        </Link>
        <h1>{pl.manage.editTitle}</h1>
        <ThemeToggle surface="public" />
      </header>
      <div className="page-body">
        <EventForm
          signedIn
          initial={initial}
          action={submitEdit.bind(null, id)}
          submitLabel={pl.manage.edit}
        />
      </div>
    </>
  );
}
