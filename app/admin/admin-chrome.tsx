'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { pl } from '../../lib/pl';
import { CalendarIcon, FlagIcon, QueueIcon, SearchIcon, UsersIcon } from '../ui/icons';
import ThemeToggle from '../ui/theme-toggle';
import type { ReactNode } from 'react';

type Counts = { pending: number; reports: number };

function Header() {
  return (
    <header className="admin-head">
      <Link href="/" className="admin-logo" aria-label={pl.site}>
        <span />
      </Link>
      <div className="admin-head__tools">
        <ThemeToggle surface="admin" />
        <span className="admin-head__icon" aria-hidden="true"><SearchIcon size={20} /></span>
      </div>
    </header>
  );
}

function Badge({ value, alert }: { value: number; alert?: boolean }) {
  if (value <= 0) return null;
  return <span className={`admin-nav__badge${alert ? ' is-alert' : ''}`}>{value > 99 ? '99+' : value}</span>;
}

export default function AdminChrome({
  signedIn, counts, children,
}: { signedIn: boolean; counts: Counts; children: ReactNode }) {
  const pathname = usePathname();
  const queueActive = pathname === '/admin' || pathname === '/admin/poczta'
    || pathname.startsWith('/admin/powiadomienia')
    || /^\/admin\/[a-f0-9-]{36}$/i.test(pathname);
  const reportsActive = pathname.startsWith('/admin/zgloszenia');
  const eventsActive = pathname.startsWith('/admin/wydarzenia');
  const publishersActive = pathname.startsWith('/admin/publikujacy');
  const detail = /^\/admin\/[a-f0-9-]{36}$/i.test(pathname)
    || /^\/admin\/wydarzenia\/[a-f0-9-]{36}$/i.test(pathname);

  if (detail) {
    return (
      <div className="admin-app admin-app--detail">
        <div className="admin-view">{children}</div>
      </div>
    );
  }

  return (
    <div className="admin-app">
      <Header />
      <div className="admin-view">{children}</div>
      {signedIn && (
        <nav className="admin-nav" aria-label={pl.admin}>
          <Link href="/admin" className={queueActive ? 'is-active' : ''}>
            <span className="admin-nav__icon">
              <QueueIcon size={23} />
              <Badge value={counts.pending} />
            </span>
            <span>{pl.adminNav.queue}</span>
          </Link>
          <Link href="/admin/zgloszenia" className={reportsActive ? 'is-active' : ''}>
            <span className="admin-nav__icon">
              <FlagIcon size={23} />
              <Badge value={counts.reports} alert />
            </span>
            <span>{pl.adminNav.reports}</span>
          </Link>
          <Link href="/admin/wydarzenia" className={eventsActive ? 'is-active' : ''}>
            <span className="admin-nav__icon">
              <CalendarIcon size={23} />
            </span>
            <span>{pl.adminNav.events}</span>
          </Link>
          <Link href="/admin/publikujacy" className={publishersActive ? 'is-active' : ''}>
            <span className="admin-nav__icon">
              <UsersIcon size={23} />
            </span>
            <span>{pl.adminNav.publishers}</span>
          </Link>
        </nav>
      )}
    </div>
  );
}
