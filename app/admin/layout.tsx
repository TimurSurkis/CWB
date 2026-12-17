import { notFound } from 'next/navigation';
import { adminLoginEnabled, isAdmin } from '../../lib/access';
import { adminCounts } from '../../lib/admin-overview';
import AdminChrome from './admin-chrome';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  if (!adminLoginEnabled()) notFound();
  const signedIn = await isAdmin();
  const counts = signedIn ? await adminCounts() : { pending: 0, reports: 0 };
  return <AdminChrome signedIn={signedIn} counts={counts}>{children}</AdminChrome>;
}
