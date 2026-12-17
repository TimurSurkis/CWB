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

export default function Chrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname.startsWith('/admin')) return <>{children}</>;

  const withNav = pathname === '/' || pathname === '/zapisane' || pathname === '/dodaj';
  return (
    <div className={`app${withNav ? ' has-nav' : ''}`}>
      {children}
      {withNav && <BottomNav pathname={pathname} />}
    </div>
  );
}
