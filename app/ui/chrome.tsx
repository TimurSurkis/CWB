'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { pl } from '../../lib/pl';
import { BookmarkIcon, HomeIcon, PlusIcon } from './icons';
import type { ReactNode } from 'react';

function BottomNav({ pathname }: { pathname: string }) {
  return (
    <nav className="bottom-nav" aria-label="Nawigacja główna">
      <Link href="/" className={pathname === '/' ? 'is-active' : ''}>
        <span className="bottom-nav__icon"><HomeIcon size={26} /></span>
        <span>{pl.nav.discover}</span>
      </Link>
      <Link href="/zapisane" className={pathname === '/zapisane' ? 'is-active' : ''}>
        <span className="bottom-nav__icon"><BookmarkIcon size={25} /></span>
        <span>{pl.nav.saved}</span>
      </Link>
      <Link href="/dodaj" className={pathname === '/dodaj' ? 'is-active' : ''}>
        <span className="bottom-nav__icon"><PlusIcon size={28} /></span>
        <span>{pl.nav.add}</span>
      </Link>
    </nav>
  );
}

export default function Chrome({ adminEnabled, children }: { adminEnabled: boolean; children: ReactNode }) {
  const pathname = usePathname();

  if (pathname.startsWith('/admin')) {
    return (
      <>
        <header className="top">
          <div className="container navigation">
            <Link href="/" className="brand">{pl.site}</Link>
            <nav aria-label={pl.site}>
              <Link href="/admin">{pl.admin}</Link>
              <Link href="/admin/poczta">{pl.inbox}</Link>
              <Link href="/admin/publikujacy">{pl.moderation.publishers}</Link>
              <Link href="/admin/zgloszenia">{pl.report.queue}</Link>
              <Link href="/admin/wydarzenia">{pl.visibility.title}</Link>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
        {adminEnabled && <footer className="container">{pl.local}</footer>}
      </>
    );
  }

  const withNav = pathname === '/' || pathname === '/zapisane' || pathname === '/dodaj';
  return (
    <div className={`app${withNav ? ' has-nav' : ''}`}>
      {children}
      {withNav && <BottomNav pathname={pathname} />}
    </div>
  );
}
