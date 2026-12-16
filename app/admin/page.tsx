import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin } from '../../lib/access';
import { db } from '../../lib/db';
import { pl } from '../../lib/pl';
import Login from './login';

export const dynamic = 'force-dynamic';

export default async function Admin() {
  if (!adminLoginEnabled()) notFound();
  if (!await isAdmin()) return <Login />;
  const { rows } = await db.query<{ id: string; title: string | null }>(`
    SELECT id, content->>'title' AS title FROM applications WHERE status = 'pending'
    ORDER BY created_at, id
  `);
  return (
    <section className="panel narrow">
      <h1>{pl.admin}</h1>
      {rows.length ? <ul>{rows.map(row => <li key={row.id}><Link href={`/admin/${row.id}`}>{row.title}</Link></li>)}</ul> :
        <p>{pl.moderation.empty}</p>}
      <p><Link href="/admin/poczta">{pl.inbox}</Link></p>
    </section>
  );
}
