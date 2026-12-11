import { notFound } from 'next/navigation';
import { localAdminEnabled } from '../../lib/access';

export default function AdminLayout({ children }) {
  if (!localAdminEnabled()) notFound();
  return children;
}
