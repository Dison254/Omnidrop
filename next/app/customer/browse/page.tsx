'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { ProductCard } from '@/components/ProductSection';
import { catalogApi } from '@/lib/api';
import { kesToMinor, minorToKES } from '@/lib/format';
import { CatalogItem, useApp } from '@/lib/store';

type SortKey = 'newest' | 'price_asc' | 'price_desc' | 'rating' | 'popular';
type PriceBand = 'any' | 'under15k' | '15k_60k' | 'over60k';

const CAT_ICON: Record<string, string> = {
  All: 'grid',
  Laptops: 'laptop',
  Audio: 'headphones',
  Phones: 'phone',
  Tablets: 'tablet',
  Peripherals: 'keyboard',
  Power: 'plug',
  Gaming: 'sparkle',
  Smart: 'sparkle',
};

const PRICE_BANDS: { key: PriceBand; label: string; min?: number; max?: number }[] = [
  { key: 'any', label: 'Any price' },
  { key: 'under15k', label: 'Under KSh 15,000', max: 15000 },
  { key: '15k_60k', label: 'KSh 15,000 – 60,000', min: 15000, max: 60000 },
  { key: 'over60k', label: 'KSh 60,000+', min: 60000 },
];

export default function BrowsePage() {
  const { query, setQuery, catalog, categories, apiOnline } = useApp();
  const [cat, setCat] = useState('All');
  const [brand, setBrand] = useState('');
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [priceBand, setPriceBand] = useState<PriceBand>('any');
  const [onSaleOnly, setOnSaleOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [localOnly, setLocalOnly] = useState(true);
  const [sort, setSort] = useState<SortKey>('newest');
  const [remoteItems, setRemoteItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const band = PRICE_BANDS.find((b) => b.key === priceBand) || PRICE_BANDS[0];

  useEffect(() => {
    if (!apiOnline) return;
    catalogApi
      .listBrands()
      .then((list) => {
        if (Array.isArray(list)) setBrands(list);
      })
      .catch(() => null);
  }, [apiOnline]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    catalogApi
      .listProducts({
        q: query.trim() || undefined,
        brand: brand || undefined,
        min_price: band.min !== undefined ? kesToMinor(band.min) : undefined,
        max_price: band.max !== undefined ? kesToMinor(band.max) : undefined,
        in_stock: inStockOnly || undefined,
        sort,
        per_page: 60,
      })
      .then((res) => {
        if (cancelled) return;
        const mapped: CatalogItem[] = (res?.items || []).map((p) => {
          const avail = Number(p.available ?? 0);
          return {
            id: p.id,
            name: p.name,
            sub: [p.brand, avail > 0 ? `${avail} in stock` : 'Out of stock'].filter(Boolean).join(' · '),
            cat: p.category || 'Electronics',
            price: p.price_from ? minorToKES(p.price_from) : 0,
            old: null,
            badge: avail > 0 ? (avail <= 3 ? 'LOW STOCK' : 'IN STOCK') : 'SOLD OUT',
            rating: p.rating ? Number(p.rating.toFixed(1)) : 0,
            reviews: p.review_count ?? 0,
            img: p.image || '',
            inStock: p.in_stock ?? avail > 0,
            live: true,
          };
        });
        setRemoteItems(mapped);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load products');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, brand, band.min, band.max, inStockOnly, sort]);

  const items = useMemo(() => {
    return remoteItems.filter((p) => {
      if (cat !== 'All' && p.cat !== cat) return false;
      if (inStockOnly && !p.inStock) return false;
      if (onSaleOnly && !p.old) return false;
      if (band.min !== undefined && p.price < band.min) return false;
      if (band.max !== undefined && p.price > band.max) return false;
      return true;
    });
  }, [remoteItems, cat, band.min, band.max, inStockOnly, onSaleOnly]);

  const reset = () => {
    setCat('All');
    setBrand('');
    setPriceBand('any');
    setOnSaleOnly(false);
    setInStockOnly(false);
    setLocalOnly(true);
    setSort('newest');
    setQuery('');
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/customer">Home</Link>
        <span>›</span>
        <b>Browse Electronics</b>
      </nav>

      <div className="browse-head">
        <div>
          <h1>Browse All Electronics</h1>
          <p>Filter by category, budget, or stock — all ready for fast Chuka delivery.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="muted" style={{ fontSize: 12, fontFamily: 'var(--font-mono)' }}>
            {loading ? 'Filtering…' : `Showing ${items.length} of ${catalog.length} products`}
          </span>
          <label htmlFor="sort-select" className="muted" style={{ fontSize: 12, fontWeight: 700 }}>Sort</label>
          <select
            id="sort-select"
            className="filter-select"
            style={{ width: 'auto', minWidth: 160, borderRadius: 999 }}
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            <option value="newest">Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="rating">Highest Rated</option>
            <option value="popular">Most Popular</option>
          </select>
        </div>
      </div>

      {/* Category pill strip */}
      <div className="browse-chips">
        {categories.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`b-chip${cat === c.key ? ' on' : ''}`}
            onClick={() => setCat(c.key)}
          >
            <Icon name={CAT_ICON[c.key] || 'grid'} />
            {c.label}
          </button>
        ))}
      </div>

      <div className="browse-layout">
        <aside className="card filter-panel">
          <h3>
            Filters
            <button type="button" className="link" onClick={reset}>Reset all</button>
          </h3>

          <div className="filter-group">
            <label>Price Range</label>
            {PRICE_BANDS.map((b) => (
              <label className="filter-radio" key={b.key}>
                <input
                  type="radio"
                  name="price-band"
                  checked={priceBand === b.key}
                  onChange={() => setPriceBand(b.key)}
                />
                {b.label}
              </label>
            ))}
          </div>

          <div className="filter-sep" />

          {brands.length > 0 && (
            <>
              <div className="filter-group">
                <label htmlFor="filter-brand">Brand</label>
                <select
                  id="filter-brand"
                  className="filter-select"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                >
                  <option value="">All Brands</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="filter-sep" />
            </>
          )}

          <div className="filter-group">
            <label>Deals &amp; Perks</label>
            <label className="filter-check">
              <input type="checkbox" checked={onSaleOnly} onChange={(e) => setOnSaleOnly(e.target.checked)} />
              On Sale Now
            </label>
            <label className="filter-check">
              <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
              In Stock Only
            </label>
            <label className="filter-check">
              <input type="checkbox" checked={localOnly} onChange={(e) => setLocalOnly(e.target.checked)} />
              Chuka Free Delivery
            </label>
          </div>

          <div className="filter-callout">
            <b><Icon name="tag" size={14} /> Hub Pricing</b>
            <span>Use code <strong>SPARK10</strong> at checkout for instant savings on eligible gear.</span>
          </div>
        </aside>

        <div>
          {error && (
            <div className="card" style={{ padding: 16, marginBottom: 16, borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
              {error}
            </div>
          )}
          <div className="grid">
            {items.length ? (
              items.map((p) => <ProductCard key={p.id} p={p} />)
            ) : (
              <div className="empty">No products match your filters. Try adjusting price or category.</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
