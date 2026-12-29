'use client';

import { useState } from 'react';
import Icon from './Icon';
import { useApp } from '@/lib/store';
import { formatKES } from '@/lib/format';

export const money = (n: number, d = 0) => formatKES(n, d > 0);
export const money0 = (n: number) => formatKES(n, false);

/** Plain <img> that quietly disappears if the photo can't be loaded. */
export function Img({ src, alt = '' }: { src?: string | null; alt?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}

export function Avatar({ src, initials, size = 32 }: { src?: string | null; initials: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {initials}
      <Img src={src} />
    </span>
  );
}

export function ThemeButton({ showLabel = false }: { showLabel?: boolean }) {
  const { theme, toggleTheme } = useApp();
  if (showLabel) {
    return (
      <button
        className="theme-pill"
        onClick={toggleTheme}
        title="Toggle theme"
        aria-label="Toggle theme"
        data-testid="theme"
      >
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
        <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
      </button>
    );
  }
  return (
    <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme" data-testid="theme">
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

export function Logo({ label = 'SparkDrop', rounded = false }: { label?: string; rounded?: boolean }) {
  return (
    <span className={`logo${rounded ? ' logo-round' : ''}`}>
      <i><Icon name="bolt" /></i>{label}
    </span>
  );
}
