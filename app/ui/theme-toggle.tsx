'use client';

import { useEffect, useState } from 'react';
import { pl } from '../../lib/pl';
import { MoonIcon, SunIcon } from './icons';

type Surface = 'public' | 'admin';
type Theme = 'light' | 'dark';

const settings: Record<Surface, { cookie: string; attr: 'theme' | 'adminTheme'; fallback: Theme }> = {
  public: { cookie: 'cwb_theme', attr: 'theme', fallback: 'light' },
  admin: { cookie: 'cwb_admin_theme', attr: 'adminTheme', fallback: 'dark' },
};

export default function ThemeToggle({ surface, className }: { surface: Surface; className?: string }) {
  const { cookie, attr, fallback } = settings[surface];
  const [theme, setTheme] = useState<Theme>(fallback);

  useEffect(() => {
    const current = document.documentElement.dataset[attr];
    if (current === 'dark' || current === 'light') setTheme(current);
  }, [attr]);

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset[attr] = next;
    document.cookie = `${cookie}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    setTheme(next);
  }

  const label = theme === 'dark' ? pl.theme.toLight : pl.theme.toDark;
  const classes = surface === 'admin'
    ? `admin-head__icon${className ? ` ${className}` : ''}`
    : `icon-button${className ? ` ${className}` : ''}`;

  return (
    <button type="button" className={classes} aria-label={label} title={label} onClick={toggle}>
      {theme === 'dark' ? <SunIcon size={20} /> : <MoonIcon size={19} />}
    </button>
  );
}
