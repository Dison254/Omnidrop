'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import { Logo, ThemeButton } from './ui';
import { useApp } from '@/lib/store';

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const { adminQuery, setAdminQuery, db } = useApp();

  const orderCount = db.orders.length;

  const navItems = [
    { href: '/admin', icon: 'grid', label: 'Overview', badge: '' },
    { href: '/admin/orders', icon: 'doc', label: 'Orders', badge: String(orderCount) },
    { href: '/admin/inventory', icon: 'box', label: 'Inventory', badge: '1 Low', low: true },
    { href: '/admin/promos', icon: 'tag', label: 'Promo Codes', badge: '3' },
    { href: '/admin/riders', icon: 'users', label: 'Rider Management', badge: '4' },
    { href: '/admin/messages', icon: 'chat', label: 'Messages', badge: '2', low: true },
  ];

  const isActive = (href: string) =>
    href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);

  return (
    <div className="adm-v2-wrap">
      {/* Top Bar */}
      <header className="adm-v2-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
          <Link href="/admin"><Logo label="SparkDrop" rounded /></Link>
          <span className="adm-role-pill">Admin</span>
        </div>

        <div className="search">
          <Icon name="search" />
          <input
            placeholder="Search order #SD-4834, customer, or SKU..."
            value={adminQuery}
            onChange={(e) => setAdminQuery(e.target.value)}
            autoComplete="off"
            aria-label="Search orders, customers, or SKU"
          />
          <button type="button" className="search-filter-btn" aria-label="Filter">
            <Icon name="sliders" />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
          <ThemeButton showLabel />
          <Link href="/customer" className="adm-store-btn">
            <Icon name="bag" size={14} /> Storefront
          </Link>
        </div>
      </header>

      {/* Sidebar + Main */}
      <div className="adm-v2-body">
        <aside className="adm-v2-side" aria-label="Admin navigation">
          {navItems.map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? 'on' : ''}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
              {n.badge ? (
                <span className={`adm-nav-count${n.low ? ' low' : ''}`}>{n.badge}</span>
              ) : null}
            </Link>
          ))}

          <div className="adm-hub-foot">
            <small>Dispatch Hub</small>
            <b>Chuka Town Hub · Online</b>
            <span className="green">4 Riders Active</span>
          </div>
        </aside>

        <main className="adm-v2-main">{children}</main>
      </div>

      {/* Footer strip */}
      <footer className="adm-v2-footer">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, color: 'var(--text)' }}>
          <Icon name="bolt" size={14} /> SparkDrop Electronics · Admin
        </span>
        <nav>
          <Link href="/customer">Storefront</Link>
          <Link href="/customer/browse">Catalog</Link>
          <Link href="/admin/orders">Live Tracking</Link>
        </nav>
      </footer>
    </div>
  );
}
