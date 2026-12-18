import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { photosOf } from '../../../../lib/event-types';
import { pl } from '../../../../lib/pl';
import { reportForAdmin } from '../../../../lib/reports';
import { EventDetails } from '../../../event-details';
import Login from '../../login';
import ReportDecision from './decision-form';
import { submitReportDecision } from './decision';

export default async function ReportDetail({ params }: PageProps<'/admin/zgloszenia/[id]'>) {
  const { id } = await params;
  if (!isId(id)) notFound();
  if (!await isAdmin()) return <Login target={`zgloszenia/${id}`} />;
  const report = await reportForAdmin(id);
  if (!report) notFound();
  return (
    <section className="panel narrow">
      <p className="admin-back"><Link href="/admin/zgloszenia">← {pl.report.queue}</Link></p>
      <h1>{report.content?.title ?? pl.report.queue}</h1>
      <p className="badge">{pl.report.status[report.status]}</p>
      {report.reason && <p>{pl.report.reason}: {pl.report.reasons[report.reason]}</p>}
      {report.comment && <p className="description">{report.comment}</p>}
      {report.content && (
        <section>
          <h2>{pl.report.version}</h2>
          {report.content && photosOf(report.content).length > 0 && (
            <img src={`/admin/zgloszenia/${id}/foto`} alt={pl.fields.photo} />
          )}
          <EventDetails event={report} />
        </section>
      )}
      {report.decisions.length > 0 && (
        <section>
          <h2>{pl.report.history}</h2>
          <ol>{report.decisions.map((outcome, index) => <li key={index}>{pl.report.status[outcome]}</li>)}</ol>
        </section>
      )}
      {report.event_id && <p>{pl.report.violations}: {report.violation_count}</p>}
      {report.status === 'confirmed' && report.can_hide && (
        <p><Link href={`/admin/wydarzenia/${report.event_id}?zgloszenie=${id}`}>{pl.visibility.hideFromReport}</Link></p>
      )}
      {(report.status === 'confirmed' || (report.status === 'pending' && report.reviewable)) && (
        <ReportDecision action={submitReportDecision.bind(null, id)} reopen={report.status === 'confirmed'} />
      )}
    </section>
  );
}
