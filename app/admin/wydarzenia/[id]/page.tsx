import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { eventForVisibility, visibilityHistory } from '../../../../lib/event-visibility';
import { pl } from '../../../../lib/pl';
import Login from '../../login';
import { submitVisibility } from './visibility-action';
import VisibilityForm from './visibility-form';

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
  const outcome = event.hidden_at ? 'restore' : 'hide';
  return (
    <section className="panel narrow">
      <p className="admin-back"><Link href="/admin/wydarzenia">← {pl.visibility.title}</Link></p>
      <h1>{event.title}</h1>
      <p className="badge">{event.hidden_at ? pl.visibility.hidden : pl.visibility.visible}</p>
      {event.available && !event.hidden_at && <p><Link href={`/wydarzenia/${id}`}>{pl.mail.public}</Link></p>}
      {!event.available && <p>{pl.visibility.unavailable}</p>}
      {linkedReportUnavailable && <p role="status">{pl.errors.stale}</p>}
      {event.available && !linkedReportUnavailable && (
        <VisibilityForm action={submitVisibility.bind(null, id, event.report_id)} outcome={outcome} reportId={event.report_id} />
      )}
      {history.length > 0 && (
        <section>
          <h2>{pl.visibility.history}</h2>
          <ul>{history.map(decision => (
            <li key={decision.id}>
              {pl.visibility[`${decision.action}Decision`]}
              {decision.reason && ` · ${decision.reason}`}
              {decision.violation_revoked_at && ` · ${pl.visibility.revoked}`}
              {decision.manual_violation && !decision.violation_revoked_at && (
                <VisibilityForm action={submitVisibility.bind(null, id, null)} outcome="revoke" decisionId={decision.id} />
              )}
            </li>
          ))}</ul>
        </section>
      )}
    </section>
  );
}
