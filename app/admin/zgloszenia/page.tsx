import Link from 'next/link';
import { isAdmin } from '../../../lib/access';
import { adminShortCode } from '../../../lib/admin-overview';
import { pl } from '../../../lib/pl';
import { reportQueue } from '../../../lib/reports';
import { ChevronRightIcon } from '../../ui/icons';
import Login from '../login';

export default async function ReportQueue() {
  if (!await isAdmin()) return <Login target="zgloszenia" />;
  const reports = await reportQueue();
  return (
    <section className="admin-queue">
      <div className="admin-title-row">
        <h1>{pl.report.queue}</h1>
        <span className="admin-count">{reports.length}</span>
      </div>
      {reports.length ? (
        <ul className="admin-list">
          {reports.map(report => (
            <li key={report.id}>
              <Link className="admin-card" href={`/admin/zgloszenia/${report.id}`}>
                <div className="admin-card__main">
                  <div className="admin-card__top">
                    <span className="admin-pill">{pl.report.status[report.status]}</span>
                    <span className="admin-code">{adminShortCode(report.id)}</span>
                  </div>
                  <h2>{report.title ?? pl.report.queue}</h2>
                </div>
                <div className="admin-card__foot">
                  <span />
                  <span className="admin-card__check">
                    {pl.adminQueue.check} <ChevronRightIcon size={15} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="admin-empty">{pl.report.empty}</p>}
    </section>
  );
}
