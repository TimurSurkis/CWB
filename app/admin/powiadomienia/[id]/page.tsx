import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { db } from '../../../../lib/db';
import { pl } from '../../../../lib/pl';
import Login from '../../login';

export default async function ApplicationNotification({ params }: PageProps<'/admin/powiadomienia/[id]'>) {
  const { id } = await params;
  if (!isId(id)) notFound();
  if (!await isAdmin()) return <Login target={`powiadomienia/${id}`} />;
  const { rows: [application] } = await db.query<{
    replaced_by: string | null; reason: string | null; latest: string | null;
  }>(`
    SELECT a.replaced_by, d.reason, (
      SELECT newer.id FROM applications newer
      WHERE newer.event_id = a.event_id AND newer.created_at > a.created_at
      ORDER BY newer.created_at DESC, newer.id DESC LIMIT 1
    ) AS latest
    FROM applications a LEFT JOIN moderation_decisions d ON d.application_id = a.id
    WHERE a.id = $1 AND a.status <> 'draft'
  `, [id]);
  if (!application) notFound();
  if (!application.replaced_by) redirect(`/admin/${id}`);
  return (
    <section className="panel narrow">
      <h1>{pl.moderation.replaced}</h1>
      {application.reason && application.reason !== pl.moderation.replaced && <p>{application.reason}</p>}
      <p><Link href={`/admin/${application.latest ?? application.replaced_by}`}>{pl.telegram.latest}</Link></p>
    </section>
  );
}
