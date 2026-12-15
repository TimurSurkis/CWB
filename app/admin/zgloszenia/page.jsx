import Link from 'next/link';
import { isAdmin } from '../../../lib/access';
import { pl } from '../../../lib/pl';
import { reportQueue } from '../../../lib/reports';
import Login from '../login';

export default async function ReportQueue() {
  if (!await isAdmin()) return <Login target="zgloszenia" />;
  const reports = await reportQueue();
  return (
    <section className="panel narrow">
      <h1>{pl.report.queue}</h1>
      {reports.length ? <ul>
        {reports.map(report => (
          <li key={report.id}>
            <Link href={`/admin/zgloszenia/${report.id}`}>{report.title ?? report.id}</Link>
            {' · '}{pl.report.status[report.status]}
          </li>
        ))}
      </ul> : <p>{pl.report.empty}</p>}
    </section>
  );
}
