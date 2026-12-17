import { Inter, Inter_Tight } from 'next/font/google';
import { cookies } from 'next/headers';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { pl } from '../lib/pl';
import Chrome from './ui/chrome';
import type { Metadata, Viewport } from 'next';

const inter = Inter({ subsets: ['latin', 'latin-ext'], display: 'swap', variable: '--font-inter' });
const interTight = Inter_Tight({ subsets: ['latin', 'latin-ext'], display: 'swap', variable: '--font-tight' });

export const metadata: Metadata = { title: pl.site, description: pl.intro };

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };

export default async function Layout({ children }: LayoutProps<'/'>) {
  const store = await cookies();
  const theme = store.get('cwb_theme')?.value === 'dark' ? 'dark' : 'light';
  const adminTheme = store.get('cwb_admin_theme')?.value === 'light' ? 'light' : 'dark';
  return (
    <html
      lang="pl"
      className={`${inter.variable} ${interTight.variable}`}
      data-theme={theme}
      data-admin-theme={adminTheme}
    >
      <body>
        <Chrome>{children}</Chrome>
      </body>
    </html>
  );
}
