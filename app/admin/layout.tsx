import { notFound } from 'next/navigation';
import { adminLoginEnabled } from '../../lib/access';

export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  if (!adminLoginEnabled()) notFound();
  return children;
}
