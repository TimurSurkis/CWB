import { notFound } from 'next/navigation';
import { localAdminEnabled } from '../../lib/access';

export default function AdminLayout({ children }: LayoutProps<'/admin'>) {
  if (!localAdminEnabled()) notFound();
  return children;
}
