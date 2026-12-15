import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isId } from '../../../lib/access';
import { publicEvent } from '../../../lib/applications';
import { presentEvent } from '../../../lib/presentation';
import { pl } from '../../../lib/pl';
import { CalendarIcon, CheckIcon, MapPinIcon } from '../../ui/icons';
import { EventSaveBar, EventTop } from '../../ui/event-actions';
import { reportEvent } from './report-action';
import ReportForm from './report-form';

export const dynamic = 'force-dynamic';

export default async function Event({ params }: PageProps<'/wydarzenia/[id]'>) {
  const { id } = await params;
  const row = isId(id) ? await publicEvent(id) : null;
  if (!row) notFound();
  const event = presentEvent(row, new Date());

  return (
    <article className="event-page">
      <EventTop id={event.id} title={event.title} />

      <figure className="event-hero">
        {event.photo ? (
          <img src={`/foto/${event.photo}`} alt="" width="907" height="525" />
        ) : (
          <div className="event-hero__fallback">
            <span>{event.dayNumber}</span>
            <span>{event.monthLabel}</span>
          </div>
        )}
      </figure>

      <div className="event-body">
        <div className="event-tags">
          <span className="tag tag--soft">{event.priceLabel}</span>
          {event.categoryLabel && <span className="tag tag--outline">{event.categoryLabel}</span>}
          {event.cancelled && <span className="tag tag--outline">Odwołane</span>}
        </div>

        <h1>{event.title}</h1>

        <div className="event-info">
          <div className="event-info__row">
            <span className="event-info__icon"><CalendarIcon size={20} /></span>
            <div>
              <strong>{event.timeLabel}</strong>
              <span>{pl.eventView.localTime}</span>
            </div>
          </div>
          {(event.venue || event.addressLine) && (
            <div className="event-info__row">
              <span className="event-info__icon"><MapPinIcon size={20} /></span>
              <div>
                <strong>{event.venue ?? event.city}</strong>
                <span>{event.addressLine || event.city}</span>
              </div>
            </div>
          )}
        </div>

        <section className="event-description">
          <h2>{pl.eventView.description}</h2>
          <p>{event.description}</p>
        </section>

        <dl className="event-details">
          {event.organizer && (
            <div>
              <dt>{pl.eventView.organizer}</dt>
              <dd>
                {event.organizer}
                {event.verified && (
                  <div className="publisher-verification">
                    <details>
                      <summary aria-label={pl.moderation.verifiedPublisher}><CheckIcon size={16} /></summary>
                    </details>
                    <span aria-hidden="true">{pl.moderation.verifiedPublisher}</span>
                  </div>
                )}
              </dd>
            </div>
          )}
          <div><dt>{pl.fields.price}</dt><dd>{event.priceLabel}</dd></div>
          {event.url && (
            <div>
              <dt>Strona</dt>
              <dd><a href={event.url} rel="noreferrer">Strona organizatora</a></dd>
            </div>
          )}
        </dl>

        <p className="event-manage"><Link href={`/zarzadzaj/${event.id}`}>{pl.manage.title}</Link></p>
        <ReportForm eventId={id} action={reportEvent.bind(null, id, row.version_id)} />
      </div>

      <EventSaveBar id={event.id} />
    </article>
  );
}
