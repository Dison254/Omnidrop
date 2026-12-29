'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { Avatar, ThemeButton } from './ui';
import { useApp } from '@/lib/store';
import { COURIER } from '@/lib/data';

const TABS = [
  { href: '/rider/dispatch', icon: 'truck', label: 'Dispatch' },
  { href: '/rider/active', icon: 'navigate', label: 'Active' },
  { href: '/rider/earnings', icon: 'cash', label: 'Earnings' },
  { href: '/rider/profile', icon: 'user', label: 'Profile' },
];

export default function RiderShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const { db, setOnline } = useApp();
  return (
    <div className="phone-stage">
      <div className="phone">
        <div className="rhead">
          <div className="who">
            <Avatar src={COURIER.avatar} initials="MV" size={42} />
            <div>
              <b>{COURIER.name}</b>
              <small>{COURIER.id}</small>
            </div>
          </div>
          <div className="right">
            <button className={`online${db.online ? '' : ' off'}`} onClick={() => setOnline(!db.online)} data-testid="online">
              <i />
              {db.online ? 'Online' : 'Offline'}
            </button>
            <ThemeButton />
          </div>
        </div>
        <div className="phone-body">{children}</div>
        <nav className="tabbar">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className={pathname.startsWith(t.href) ? 'on' : ''}>
              <Icon name={t.icon} />
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
