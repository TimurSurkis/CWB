import Link from 'next/link';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { pl } from '../lib/pl';
import { localAdminEnabled } from '../lib/access';

export const metadata = { title: pl.site };

export default function Layout({ children }) {
  return (
    <html lang="pl">
      <body>
        <header className="top">
          <div className="container navigation">
            <Link href="/" className="brand">{pl.site}</Link>
            <nav aria-label={pl.site}>
              <Link href="/dodaj">{pl.add}</Link>
              {localAdminEnabled() && <Link href="/admin">{pl.admin}</Link>}
              {localAdminEnabled() && <Link href="/admin/poczta">{pl.inbox}</Link>}
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
        {localAdminEnabled() && <footer className="container">{pl.local}</footer>}
      </body>
    </html>
  );
}
