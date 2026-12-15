import { Inter, Inter_Tight } from 'next/font/google';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { pl } from '../lib/pl';
import { localAdminEnabled } from '../lib/access';
import Chrome from './ui/chrome';
import type { Metadata, Viewport } from 'next';

const inter = Inter({ subsets: ['latin', 'latin-ext'], display: 'swap', variable: '--font-inter' });
const interTight = Inter_Tight({ subsets: ['latin', 'latin-ext'], display: 'swap', variable: '--font-tight' });

export const metadata: Metadata = { title: pl.site, description: pl.intro };

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pl" className={`${inter.variable} ${interTight.variable}`}>
      <body>
        <Chrome adminEnabled={localAdminEnabled()}>{children}</Chrome>
      </body>
    </html>
  );
}
