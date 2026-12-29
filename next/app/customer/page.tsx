'use client';

import Link from 'next/link';
import Icon from '@/components/Icon';
import ProductSection from '@/components/ProductSection';
import { useApp } from '@/lib/store';

const HOME_CATEGORIES = [
  { label: 'Laptops', icon: 'laptop', href: '/customer/browse' },
  { label: 'Audio', icon: 'headphones', href: '/customer/browse' },
  { label: 'Phones', icon: 'phone', href: '/customer/browse' },
  { label: 'Tablets', icon: 'tablet', href: '/customer/browse' },
  { label: 'Peripherals', icon: 'keyboard', href: '/customer/browse' },
  { label: 'Power', icon: 'plug', href: '/customer/browse' },
  { label: 'Smart Home', icon: 'sparkle', href: '/customer/browse' },
];

export default function CustomerHome() {
  const { addToCart, toast } = useApp();

  const addBundle = async () => {
    await addToCart('buds');
    await addToCart('gan');
    toast('Study & Creator Bundle added');
  };

  return (
    <>
      {/* Hero Section (volt_storefront_home.html layout + embedded studio images) */}
      <section className="home-hero" aria-labelledby="hero-heading">
        <div className="home-hero-copy">
          <span className="hero-kicker">
            <Icon name="sparkle" /> Welcome back! Student &amp; everyday tech deals are live
          </span>
          <h1 id="hero-heading">
            Your Everyday <span className="green">Electronics,</span> Delivered
          </h1>
          <p>
            Laptops, noise-cancelling audio, smartphones, and study desk essentials at your
            fingertips — genuine KES pricing with M-Pesa, Cash on Delivery &amp; fast Chuka delivery.
          </p>
          <div className="home-hero-actions">
            <a className="btn" href="#grid-anchor">
              Shop Best Sellers <Icon name="arrow" />
            </a>
            <Link className="btn ghost" href="/customer/browse">
              <Icon name="sliders" /> Filter Catalogue
            </Link>
          </div>
        </div>

        <div className="home-hero-visual" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="img-light"
            src="/images/volt/img-1.jpg"
            alt="Slim graphite laptop, matte black wireless headphones, and titanium smartphone on sage surface"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="img-dark"
            src="/images/volt/img-2.jpg"
            alt="Slim graphite laptop, matte black wireless headphones, and titanium smartphone on dark charcoal surface"
          />
        </div>
      </section>

      {/* Circular Category Strip */}
      <section className="home-cats-section" id="categories" aria-labelledby="categories-heading">
        <div className="home-cats-head">
          <h2 id="categories-heading">Shop by Category</h2>
          <Link href="/customer/browse" className="link">Browse all →</Link>
        </div>
        <div className="home-cats-grid">
          {HOME_CATEGORIES.map((c) => (
            <Link key={c.label} href={c.href} className="home-cat-card">
              <div className="home-cat-icon">
                <Icon name={c.icon} />
              </div>
              <span>{c.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Weekend & Campus Promo Banner */}
      <section className="home-bundle" id="student-deals" aria-labelledby="promo-heading">
        <div className="home-bundle-copy">
          <span className="badge" style={{ background: 'var(--badge-bg)', color: 'var(--badge-text)' }}>
            ★ WEEKEND &amp; CAMPUS SPECIAL
          </span>
          <h2 id="promo-heading">Up to 30% Off Study &amp; Creator Bundles</h2>
          <p>
            Pair any laptop with wireless ANC audio or a tablet stylus and unlock instant bundle
            pricing — with fast rider delivery across Chuka Town.
          </p>
          <button className="btn" onClick={addBundle}>
            Shop Now <Icon name="arrow" />
          </button>
        </div>

        <div className="home-bundle-visual" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="img-light" src="/images/bundle-light.jpg" alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="img-dark" src="/images/bundle-dark.jpg" alt="" />
        </div>
      </section>

      {/* Best Sellers Grid */}
      <ProductSection />

      {/* Trust & Benefit Bar */}
      <section className="home-trust" aria-label="SparkDrop guarantees">
        <div className="home-trust-card">
          <div className="home-trust-icon"><Icon name="truck" /></div>
          <div>
            <b>Fast Delivery</b>
            <small>Free in Chuka Town with live rider OTP</small>
          </div>
        </div>
        <div className="home-trust-card">
          <div className="home-trust-icon"><Icon name="tag" /></div>
          <div>
            <b>Best KES Prices</b>
            <small>Pay securely via M-Pesa or Cash on Delivery</small>
          </div>
        </div>
        <div className="home-trust-card">
          <div className="home-trust-icon"><Icon name="shield" /></div>
          <div>
            <b>2-Year Warranty</b>
            <small>Quality &amp; swaps you can trust</small>
          </div>
        </div>
      </section>
    </>
  );
}
