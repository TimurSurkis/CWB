import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { eventForVisibility, visibilityHistory, type VisibilityVenue } from '../../../../lib/event-visibility';
import { photosOf } from '../../../../lib/event-types';
import { pl } from '../../../../lib/pl';
import { dateTimeLabel, eventDateRangeLabel, priceLabel } from '../../../../lib/presentation';
import { CalendarIcon, CheckIcon, ChevronLeftIcon, UserIcon } from '../../../ui/icons';
import AdminPlace from '../../[id]/admin-place';
import AdminPhoto from '../../[id]/admin-photo';
import Login from '../../login';
import { submitVisibility } from './visibility-action';
import VisibilityForm from './visibility-form';

function venueAddressLine(venue: VisibilityVenue): string | null {
  const street = [venue.street, venue.house].filter(Boolean).join(' ');
  const line = [street, venue.city].filter(Boolean).join(', ');
  return line || null;
}

export default async function EventVisibility({ params, searchParams }: PageProps<'/admin/wydarzenia/[id]'>) {
  const { id } = await params;
  if (!isId(id)) notFound();
  if (!await isAdmin()) return <Login target={`wydarzenia/${id}`} />;
  const { zgloszenie: reportId } = await searchParams;
  if (reportId !== undefined && (typeof reportId !== 'string' || !isId(reportId))) notFound();
  const event = await eventForVisibility(id, reportId ?? null);
  if (!event) notFound();
  const history = await visibilityHistory(id);
  const linkedReportUnavailable = Boolean(reportId && !event.report_id);
  const content = event.content;
  const title = content?.title ?? null;
  const photos = content
    ? photosOf(content).map(name => `/admin/wydarzenia/${id}/foto/${encodeURIComponent(name)}`)
    : [];
  const venue = event.venue;
  const address = venue ? venueAddressLine(venue) : null;
  const point = venue && venue.lat !== null && venue.lng !== null
    ? { lat: Number(venue.lat), lng: Number(venue.lng) }
    : null;
  const dateRange = eventDateRangeLabel(event.starts_at, event.ends_at);
  const warnings: string[] = [];
  if (!event.available) warnings.push(pl.visibility.unavailable);
  if (linkedReportUnavailable) warnings.push(pl.errors.stale);
  const outcome = event.hidden_at ? 'restore' : 'hide';
  const canChange = event.available && !linkedReportUnavailable;
  return (
    <div className="admin-detail">
      <header className="admin-detail-top">
        <Link href="/admin/wydarzenia" className="admin-detail-top__back">
          <ChevronLeftIcon size={19} /> {pl.eventView.back}
        </Link>
        <span className="admin-detail-top__type">{pl.visibility.title}</span>
      </header>
      <main className="admin-detail-main">
        <AdminPhoto photos={photos} label={title ?? pl.fields.photo} />
        {title && <h1 className="admin-detail-title">{title}</h1>}
        <div className="admin-detail-meta">
          <span className="admin-pill">{event.hidden_at ? pl.visibility.hidden : pl.visibility.visible}</span>
          {event.available && !event.hidden_at && (
            <Link href={`/wydarzenia/${id}`} className="admin-detail-public">{pl.mail.public}</Link>
          )}
        </div>
        <section className="admin-detail-dates">
          <span className="admin-detail-icon"><CalendarIcon size={20} /></span>
          <div className="admin-detail-dates__list">
            <p className="admin-detail-date admin-detail-date--current">{dateRange}</p>
          </div>
        </section>
        {venue && (
          <AdminPlace
            name={venue.venue}
            address={address}
            point={point}
          />
        )}
        {warnings.length > 0 && (
          <section className="admin-detail-warnings">
            {warnings.map(warning => <p key={warning} className="admin-warning">{warning}</p>)}
          </section>
        )}
        {content?.description && <p className="admin-detail-description">{content.description}</p>}
        {content && <p className="admin-detail-price">{pl.fields.price}: {priceLabel(content)}</p>}
        {content && (content.organizer || content.url) && (
          <section className="admin-detail-organizer">
            <span className="admin-detail-organizer__avatar"><UserIcon size={20} /></span>
            <div className="admin-detail-organizer__body">
              {content.organizer && (
                <p className="admin-detail-organizer__name">
                  {content.organizer}
                  {event.verified && <CheckIcon size={15} />}
                </p>
              )}
              <p className="admin-detail-organizer__label">{pl.adminDetail.organizerLabel}</p>
              {content.url && (
                <a className="admin-detail-organizer__url" href={content.url} target="_blank" rel="noreferrer">
                  {content.url}
                </a>
              )}
            </div>
          </section>
        )}
        {history.length > 0 && (
          <section className="admin-detail-history">
            <h2>{pl.visibility.history}</h2>
            <ul>
              {history.map(decision => (
                <li key={decision.id}>
                  <div className="admin-detail-history__top">
                    <span className="admin-detail-history__action">
                      {pl.visibility[`${decision.action}Decision`]}
                    </span>
                    <time dateTime={decision.decided_at.toISOString()}>{dateTimeLabel(decision.decided_at)}</time>
                  </div>
                  {decision.reason && <p className="admin-detail-history__reason">{decision.reason}</p>}
                  {decision.violation_revoked_at && (
                    <p className="admin-detail-history__note">{pl.visibility.revoked}</p>
                  )}
                  {decision.manual_violation && !decision.violation_revoked_at && (
                    <VisibilityForm action={submitVisibility.bind(null, id, null)} outcome="revoke" decisionId={decision.id} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {canChange && (
        <VisibilityForm
          action={submitVisibility.bind(null, id, event.report_id)}
          outcome={outcome}
          reportId={event.report_id}
        />
      )}
    </div>
  );
}
