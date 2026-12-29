'use client';

import { FormEvent, ReactNode, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import Icon from './Icon';
import { Logo, ThemeButton } from './ui';
import { useApp } from '@/lib/store';

const HEADER_NAV = [
  { href: '/customer', label: 'Home' },
  { href: '/customer/browse', label: 'Categories' },
  { href: '/customer/deals', label: 'Deals' },
  { href: '/customer#grid-anchor', label: 'Best Sellers' },
];

const MOBILE_NAV = [
  { href: '/customer', label: 'Shop', tab: 'Home', icon: 'home' },
  { href: '/customer/deals', label: 'Deals', tab: 'Deals', icon: 'tag' },
  { href: '/customer/orders', label: 'Orders', tab: 'Orders', icon: 'truck' },
  { href: '/customer/cart', label: 'Cart', tab: 'Cart', icon: 'cart' },
  { href: '/customer/account', label: 'Account', tab: 'Account', icon: 'user' },
];

export default function CustomerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { query, setQuery, cartCount, apiOnline, authUser, toast } = useApp();
  const [alertEmail, setAlertEmail] = useState('');

  const isActive = (href: string) => {
    if (href.includes('#')) return false;
    return href === '/customer'
      ? pathname === '/customer' || pathname.startsWith('/customer/product')
      : pathname.startsWith(href);
  };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    router.push('/customer/browse');
  };

  const submitAlert = (e: FormEvent) => {
    e.preventDefault();
    if (!alertEmail.trim()) return;
    toast(`Subscribed ${alertEmail.trim()} to drop alerts`);
    setAlertEmail('');
  };

  return (
    <>
      <header className="top top-v2">
        <Link href="/customer"><Logo label="SparkDrop" rounded /></Link>

        <nav className="nav nav-v2" aria-label="Primary">
          {HEADER_NAV.map((n) => (
            <Link key={n.label} href={n.href} className={isActive(n.href) ? 'on' : ''}>
              {n.label}
            </Link>
          ))}
        </nav>

        <form className="search search-v2" onSubmit={submitSearch}>
          <Icon name="search" />
          <input
            placeholder="Search laptops, headphones, chargers..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            aria-label="Search products"
          />
          <button
            type="button"
            className="search-filter-btn"
            aria-label="Open filters"
            title="Filter catalogue"
            onClick={() => router.push('/customer/browse')}
          >
            <Icon name="sliders" />
          </button>
        </form>

        <div className="top-actions">
          <ThemeButton showLabel />
          <Link
            className="icon-btn bell-btn"
            href="/customer/orders"
            aria-label="Notifications"
            title={apiOnline ? 'Live order updates' : 'Order updates'}
          >
            <Icon name="bell" />
            <span className="bell-dot" />
          </Link>
          <Link className="bag-pill" href="/customer/cart" aria-label="Shopping Bag">
            <Icon name="bag" size={16} />
            <span>Bag</span>
            <span className="bag-count" data-testid="cartdot">{cartCount}</span>
          </Link>
        </div>
      </header>

      <main className="page">{children}</main>

      <footer className="site-footer footer-v2">
        <div className="footer-inner">
          <div className="footer-grid footer-grid-v2">
            <div className="footer-col">
              <Logo label="SparkDrop" />
              <p>
                Genuine laptops, studio audio, smartphones, and GaN power essentials.
                Dispatched fast by contracted riders from our Chuka Town hub.
              </p>
              <span className="hub-status-pill">
                <Icon name="truck" size={13} />
                Chuka Town Hub · Free Delivery Online
              </span>
            </div>

            <div className="footer-col">
              <h4>Shop</h4>
              <ul>
                <li><Link href="/customer/browse">Browse Catalog</Link></li>
                <li><Link href="/customer#grid-anchor">Best Sellers</Link></li>
                <li><Link href="/customer/deals">Deals</Link></li>
                <li><Link href="/customer/browse">Accessories &amp; Power</Link></li>
                <li><Link href="/customer/deals">Study Bundles</Link></li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>Customer Care</h4>
              <ul>
                <li><Link href="/customer/orders">Track Order</Link></li>
                <li><Link href="/customer/cart">Shopping Bag</Link></li>
                <li><Link href="/customer/account">OEM Warranty</Link></li>
                <li><Link href="/customer/account">Returns &amp; Repairs</Link></li>
                <li>
                  <Link href={authUser ? '/customer/account' : '/auth'}>
                    {authUser ? 'My Account' : 'Sign In / Register'}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="footer-col">
              <h4>Drop Alerts</h4>
              <p style={{ marginTop: 0, marginBottom: 12 }}>
                Get restock alerts and verified promo codes — use <b>SPARK10</b> at checkout for 10% off.
              </p>
              <form className="alert-form" onSubmit={submitAlert}>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  aria-label="Email for drop alerts"
                />
                <button type="submit" className="btn sm">Subscribe</button>
              </form>
            </div>
          </div>

          <div className="footer-bottom">
            <div className="footer-legal">
              <span>© {new Date().getFullYear()} SparkDrop Electronics · Chuka, Kenya</span>
              <Link href="/customer/account">Privacy Policy</Link>
              <Link href="/customer/account">Terms of Service</Link>
            </div>
            <div className="pay-badges" style={{ marginTop: 0 }}>
              <span className="pay-badge"><Icon name="phone" size={13} /> M-Pesa</span>
              <span className="pay-badge"><Icon name="cash" size={13} /> Cash on Delivery</span>
            </div>
          </div>
        </div>
      </footer>

      <nav className="mobile-tabs" aria-label="Main">
        {MOBILE_NAV.map((n) => (
          <Link key={n.href} href={n.href} className={isActive(n.href) ? 'on' : ''}>
            <Icon name={n.icon} />
            {n.tab}
            {n.tab === 'Cart' && cartCount > 0 && <span className="tdot">{cartCount}</span>}
          </Link>
        ))}
      </nav>
    </>
  );
}
