import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin, isId } from '../../../lib/access';
import { applicationDetail } from '../../../lib/admin-application-detail';
import { photosOf } from '../../../lib/event-types';
import { pl } from '../../../lib/pl';
import { eventDateRangeLabel, priceLabel } from '../../../lib/presentation';
import { moderateEvent } from '../../actions';
import { CalendarIcon, CheckIcon, ChevronLeftIcon, UserIcon } from '../../ui/icons';
import AdminPlace from './admin-place';
import AdminPhoto from './admin-photo';
import AdminDecisionForm from './admin-decision-form';
import Login from '../login';
import type { AdminVenue } from '../../../lib/admin-application-detail';

export const dynamic = 'force-dynamic';

function venueAddressLine(venue: AdminVenue): string | null {
  const street = [venue.street, venue.house].filter(Boolean).join(' ');
  const line = [street, venue.city].filter(Boolean).join(', ');
  return line || null;
}

export default async function Application({ params }: PageProps<'/admin/[id]'>) {
  const { id } = await params;
  if (!adminLoginEnabled() || !isId(id)) notFound();
  if (!await isAdmin()) return <Login target={id} />;
  const detail = await applicationDetail(id);
  if (!detail) notFound();
  const display = detail.display;
  const content = display?.content ?? null;
  const title = content?.title ?? null;
  const description = content?.description ?? null;
  const organizer = content?.organizer ?? null;
  const url = content?.url ?? null;
  const venue = display?.venue ?? null;
  const address = venue ? venueAddressLine(venue) : null;
  const photos = content ? photosOf(content) : [];
  const photoUrls = photos.map(name => `/admin/${id}/foto/${encodeURIComponent(name)}`);
  const old = detail.old;
  const hasDiff = Boolean(old && display && content);
  const oldAddress = old && old.venue ? venueAddressLine(old.venue) : null;
  const oldUrl = old?.content.url ?? null;
  const dateRange = display ? eventDateRangeLabel(display.starts_at, display.ends_at) : null;
  const oldDateRange = old ? eventDateRangeLabel(old.starts_at, old.ends_at) : null;
  const dateChanged = Boolean(
    old && display &&
    (old.starts_at.toISOString() !== display.starts_at.toISOString() ||
      old.ends_at.toISOString() !== display.ends_at.toISOString()),
  );
  const titleChanged = Boolean(hasDiff && old && old.content.title !== title);
  const descriptionChanged = Boolean(hasDiff && old && old.content.description !== description);
  const organizerChanged = Boolean(hasDiff && old && old.content.organizer !== organizer);
  const urlChanged = Boolean(hasDiff && old && oldUrl !== url);
  const warnings: string[] = [];
  if (detail.manualCheck) warnings.push(pl.adminQueue.verifyAddress);
  if (detail.outside) warnings.push(pl.adminQueue.outside);
  if (detail.ended) warnings.push(pl.moderation.expired);
  if (detail.reason) warnings.push(detail.reason);
  const seenWarnings = new Set<string>();
  const uniqueWarnings = warnings.filter(warning => {
    if (seenWarnings.has(warning)) return false;
    seenWarnings.add(warning);
    return true;
  });
  const canDecide = detail.status === 'pending' && !detail.ended;
  return (
    <div className="admin-detail">
      <header className="admin-detail-top">
        <Link href="/admin" className="admin-detail-top__back">
          <ChevronLeftIcon size={19} /> {pl.eventView.back}
        </Link>
        <span className="admin-detail-top__type">{detail.isEdit ? pl.adminQueue.edit : pl.adminQueue.new}</span>
      </header>
      <main className="admin-detail-main">
        {display && content ? (
          <>
            <AdminPhoto photos={photoUrls} label={title ?? pl.fields.photo} />
            {title && (
              <h1 className="admin-detail-title">
                {titleChanged && old
                  ? <><span className="diff-old">{old.content.title}</span> <span className="diff-new">{title}</span></>
                  : title}
              </h1>
            )}
            {dateRange && (
              <section className="admin-detail-dates">
                <span className="admin-detail-icon"><CalendarIcon size={20} /></span>
                <div className="admin-detail-dates__list">
                  {dateChanged && old && oldDateRange && (
                    <p className="admin-detail-date">
                      <span className="diff-old">{oldDateRange}</span>
                    </p>
                  )}
                  <p className="admin-detail-date admin-detail-date--current">{dateRange}</p>
                </div>
              </section>
            )}
            {venue && (
              <AdminPlace
                name={venue.venue}
                address={address}
                oldAddress={oldAddress}
                point={{ lat: venue.lat, lng: venue.lng }}
              />
            )}
            {uniqueWarnings.length > 0 && (
              <section className="admin-detail-warnings">
                {uniqueWarnings.map(warning => <p key={warning} className="admin-warning">{warning}</p>)}
              </section>
            )}
            {description && (
              <p className="admin-detail-description">
                {descriptionChanged && old
                  ? <><span className="diff-old">{old.content.description}</span> <span className="diff-desc-new">{description}</span></>
                  : description}
              </p>
            )}
            <p className="admin-detail-price">{pl.fields.price}: {priceLabel(content)}</p>
            {(organizer || url) && (
              <section className="admin-detail-organizer">
                <span className="admin-detail-organizer__avatar"><UserIcon size={20} /></span>
                <div className="admin-detail-organizer__body">
                  {organizer && (
                    <p className="admin-detail-organizer__name">
                      {organizerChanged && old
                        ? <><span className="diff-old">{old.content.organizer}</span> <span className="diff-new">{organizer}</span></>
                        : organizer}
                      {detail.organizerVerified && <CheckIcon size={15} />}
                    </p>
                  )}
                  <p className="admin-detail-organizer__label">{pl.adminDetail.organizerLabel}</p>
                  {url && (
                    <a className="admin-detail-organizer__url" href={url} target="_blank" rel="noreferrer">
                      {urlChanged && old && oldUrl
                        ? <><span className="diff-old">{oldUrl}</span> <span className="diff-new">{url}</span></>
                        : url}
                    </a>
                  )}
                </div>
              </section>
            )}
          </>
        ) : (
          <div>
            <h1 className="admin-detail-title">{pl.status[detail.status]}</h1>
            {detail.reason && <p className="admin-detail-reason">{detail.reason}</p>}
          </div>
        )}
      </main>
      <AdminDecisionForm action={moderateEvent.bind(null, id)} canDecide={canDecide} />
    </div>
  );
}
