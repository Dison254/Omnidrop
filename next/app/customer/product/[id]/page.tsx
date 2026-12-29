'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import Icon from '@/components/Icon';
import { ProductCard } from '@/components/ProductSection';
import { Img, money } from '@/components/ui';
import { BackendProductDetail, catalogApi, reviewsApi } from '@/lib/api';
import { minorToKES } from '@/lib/format';
import { useApp } from '@/lib/store';

const COLOUR_MAP: Record<string, string> = {
  black: '#111111',
  white: '#f5f5f5',
  blue: '#2563eb',
  silver: '#cbd5e1',
  grey: '#6b7280',
  gray: '#6b7280',
  gold: '#d4af37',
  green: '#16a34a',
  red: '#dc2626',
  titanium: '#8e8d8a',
  obsidian: '#1a1c1a',
  graphite: '#3a3d3b',
  purple: '#7c3aed',
};

const isColorKey = (k: string) => /colou?r|finish/i.test(k);

interface ReviewPayload {
  average_rating: number;
  total_reviews: number;
  distribution: Record<string, number>;
  items: { id: string; rating: number; comment: string; author: string; created_at: string }[];
}

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const { catalog, addToCart, toast } = useApp();

  const [live, setLive] = useState<BackendProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [selectedAttrs, setSelectedAttrs] = useState<Record<string, string>>({});
  const [pickedVariantId, setPickedVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [reviews, setReviews] = useState<ReviewPayload | null>(null);

  useEffect(() => {
    setImgIdx(0);
    setLightbox(false);
    setSelectedAttrs({});
    setPickedVariantId(null);
    setQty(1);
    setReviews(null);
    setError(null);

    if (!id) {
      setLoading(false);
      setError('Missing product ID.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    catalogApi
      .getProduct(id)
      .then((detail) => {
        if (!cancelled) setLive(detail);
      })
      .catch((err) => {
        if (!cancelled) {
          setLive(null);
          setError(err instanceof Error ? err.message : 'Failed to load product');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    reviewsApi
      .listForProduct(id)
      .then((r) => {
        if (!cancelled) setReviews(r);
      })
      .catch(() => null);

    return () => {
      cancelled = true;
    };
  }, [id]);

  const images = useMemo(() => (live?.images?.length ? live.images.map((i) => i.url) : []), [live]);
  const recommendations = useMemo(() => catalog.filter((p) => p.id !== id).slice(0, 3), [catalog, id]);

  const attrGroups = useMemo(() => {
    if (!live?.variants?.length) return [] as { key: string; values: string[] }[];
    const map = new Map<string, Set<string>>();
    live.variants.forEach((v) => {
      Object.entries(v.attributes || {}).forEach(([k, val]) => {
        if (!val) return;
        if (!map.has(k)) map.set(k, new Set());
        map.get(k)!.add(String(val));
      });
    });
    return Array.from(map.entries()).map(([key, set]) => ({ key, values: Array.from(set) }));
  }, [live]);

  const selected = useMemo(() => {
    if (!live?.variants?.length) return null;
    if (pickedVariantId) {
      const exact = live.variants.find((v) => v.id === pickedVariantId);
      if (exact) return exact;
    }
    const entries = Object.entries(selectedAttrs);
    if (entries.length) {
      const match = live.variants.find((v) =>
        entries.every(([k, val]) => String(v.attributes?.[k] ?? '') === val),
      );
      if (match) return match;
    }
    return live.variants.find((v) => v.available > 0) || live.variants[0];
  }, [live, pickedVariantId, selectedAttrs]);

  const activeImg = images[imgIdx] || images[0] || '';
  const prevImg = () => setImgIdx((i) => (images.length ? (i - 1 + images.length) % images.length : 0));
  const nextImg = () => setImgIdx((i) => (images.length ? (i + 1) % images.length : 0));

  if (loading) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <p className="muted" style={{ margin: 0 }}>Loading product details…</p>
      </div>
    );
  }

  if (error || !live) {
    return (
      <div className="card" style={{ padding: 28, display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0 }}>Could not load product</h2>
        <p className="danger" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
          {error || 'Product not found.'}
        </p>
        <Link className="btn" href="/customer/browse" style={{ justifySelf: 'start' }}>Back to shop</Link>
      </div>
    );
  }

  const category = live.category || 'Electronics';
  const warrantyDays = live.warranty_period_days ?? 365;
  const returnDays = live.return_period_days ?? 7;
  const unitPrice = selected ? minorToKES(selected.price) : 0;
  const badgeText = selected && selected.available > 0 ? 'IN STOCK' : 'OUT OF STOCK';
  const specBadge = selected?.sku || category;
  const avgRating = reviews?.average_rating ?? 0;
  const totalReviews = reviews?.total_reviews ?? 0;

  const specEntries: [string, string][] = [
    ['Brand', live.brand || '—'],
    ['Category', category],
    ...Object.entries(live.specifications || {}).map(([k, v]) => [k, String(v)] as [string, string]),
    ['Warranty', `${warrantyDays} days`],
    ['Return Period', `${returnDays} days`],
  ];
  const half = Math.ceil(specEntries.length / 2);
  const leftSpecs = specEntries.slice(0, half);
  const rightSpecs = specEntries.slice(half);

  const inBox = [
    { icon: 'box', title: live.name, sub: 'Sealed OEM unit' },
    { icon: 'plug', title: 'Power Adapter', sub: 'Fast USB-C charging' },
    { icon: 'bolt', title: 'USB-C Cable', sub: 'Braided sync & charge' },
    { icon: 'shield', title: 'Warranty Guide', sub: `${warrantyDays}-day coverage` },
  ];

  const onSelectAttr = (key: string, val: string) => {
    const next = { ...selectedAttrs, [key]: val };
    setSelectedAttrs(next);
    setPickedVariantId(null);
    const match = live.variants.find((v) =>
      Object.entries(next).every(([k, vVal]) => String(v.attributes?.[k] ?? '') === vVal),
    );
    if (match) {
      setPickedVariantId(match.id);
      const varImgIdx = live.images?.findIndex((im) => im.variant_id === match.id) ?? -1;
      if (varImgIdx >= 0) setImgIdx(varImgIdx);
    }
  };

  const onAdd = async () => {
    if (!selected) return;
    setAdding(true);
    try {
      const label = Object.values(selected.attributes || {}).filter(Boolean).join(' · ') || selected.sku;
      const res = await addToCart(live.id, label, {
        variantId: selected.id,
        name: live.name,
        sub: `${selected.sku} · ${selected.available} left`,
        img: activeImg,
        price: unitPrice,
        qty,
      });
      if (!res.ok) toast(res.error || 'Could not add to bag', true);
      else toast(`Added ${qty}× ${live.name} to bag`);
    } finally {
      setAdding(false);
    }
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/customer">Home</Link>
        <span>›</span>
        <Link href="/customer/browse">{category}</Link>
        <span>›</span>
        <b>{live.name}</b>
      </nav>

      <div className="pdp-v2">
        <div className="gallery-wrap">
          <div className="pdp-gallery-card" onClick={() => activeImg && setLightbox(true)}>
            <div className="pdp-gal-top">
              <span className="badge" style={{ background: 'var(--badge-bg)', color: 'var(--badge-text)' }}>{badgeText}</span>
              <span className="gal-counter">{specBadge}</span>
            </div>
            <Img src={activeImg} alt={live.name} />
            <div className="pdp-gal-bot">
              <div className="gal-arrows">
                <button type="button" className="gal-arrow" onClick={(e) => { e.stopPropagation(); prevImg(); }} aria-label="Previous image">‹</button>
                <button type="button" className="gal-arrow" onClick={(e) => { e.stopPropagation(); nextImg(); }} aria-label="Next image">›</button>
              </div>
              <span className="gal-counter">{imgIdx + 1} / {Math.max(images.length, 1)} · View</span>
            </div>
          </div>

          {images.length > 1 && (
            <div className="gallery-thumbs">
              {images.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  className={`thumb${idx === imgIdx ? ' on' : ''}`}
                  onClick={() => setImgIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                >
                  <Img src={url} alt={`${live.name} ${idx + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="pdp-info-meta">
            <span className="cat-tag">{category}</span>
            <span>★ {avgRating ? avgRating.toFixed(1) : 'New'} ({totalReviews} reviews)</span>
            <span className="green">In stock · Fast Chuka delivery</span>
          </div>

          <h1 className="pdp-title">{live.name}</h1>
          {live.description && <p className="pdp-lead">{live.description}</p>}

          <div className="pdp-price-box">
            <span className="price">{money(unitPrice)}</span>
          </div>

          {attrGroups.map((g) => (
            <div key={g.key}>
              <div className="pdp-picker-head">
                <b style={{ textTransform: 'capitalize' }}>{g.key}</b>
                <span>{String(selected?.attributes?.[g.key] ?? '')}</span>
              </div>
              <div className="swatch-row">
                {g.values.map((val) => {
                  const active = String(selected?.attributes?.[g.key] ?? '') === val;
                  const hex = isColorKey(g.key)
                    ? COLOUR_MAP[val.toLowerCase()] || COLOUR_MAP[val.split(' ').pop()!.toLowerCase()]
                    : undefined;
                  return (
                    <button
                      key={val}
                      type="button"
                      className={`swatch${active ? ' on' : ''}`}
                      onClick={() => onSelectAttr(g.key, val)}
                    >
                      {hex && <i style={{ background: hex }} />}
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="pdp-buy-row">
            <div className="stepper" style={{ height: 46 }}>
              <button type="button" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
              <span>{qty}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQty((q) => Math.min(20, q + 1))}>+</button>
            </div>
            <button className="btn" onClick={onAdd} disabled={adding || !selected || selected.available <= 0}>
              <Icon name="bag" size={16} />
              {adding ? 'Adding…' : `Add to Bag — ${money(unitPrice * qty)}`}
            </button>
          </div>

          <div className="pdp-perks">
            <span><Icon name="truck" /> Free Chuka delivery</span>
            <span><Icon name="box" /> {returnDays}-day returns</span>
            <span><Icon name="shield" /> {warrantyDays}-day warranty</span>
          </div>
        </div>
      </div>

      <section className="pdp-section">
        <h2>Technical Specifications</h2>
        <div className="specs-grid-2">
          <div className="spec-panel">
            {leftSpecs.map(([k, v]) => (
              <div className="spec-row" key={k}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
          {rightSpecs.length > 0 && (
            <div className="spec-panel">
              {rightSpecs.map(([k, v]) => (
                <div className="spec-row" key={k}><span>{k}</span><b>{v}</b></div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="pdp-section">
        <h2>What&apos;s in the Box</h2>
        <div className="box-grid">
          {inBox.map((b) => (
            <div className="box-item" key={b.title}>
              <div className="box-item-ic"><Icon name={b.icon} /></div>
              <div>
                <b>{b.title}</b>
                <small>{b.sub}</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="pdp-section">
        <div className="reviews-head">
          <h2>Customer Reviews</h2>
          <span className="chip">
            ★ {avgRating ? avgRating.toFixed(1) : 'New'} · {totalReviews} verified review{totalReviews === 1 ? '' : 's'}
          </span>
        </div>
        <div className="reviews-3">
          {reviews?.items?.length ? (
            reviews.items.slice(0, 6).map((r) => (
              <article className="rev-card" key={r.id}>
                <div className="rev-top">
                  <span className="green">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                  <span className="muted">{new Date(r.created_at).toLocaleDateString()}</span>
                </div>
                <b>{r.author}</b>
                <p>{r.comment || 'Verified purchase rating.'}</p>
                <div className="rev-foot"><span>Verified Buyer</span></div>
              </article>
            ))
          ) : (
            <div className="rev-card" style={{ gridColumn: '1 / -1' }}>
              <p>No customer reviews yet. Verified buyers can leave a review after delivery.</p>
            </div>
          )}
        </div>
      </section>

      {recommendations.length > 0 && (
        <section className="pdp-section">
          <div className="reviews-head">
            <h2>Complete Your Setup</h2>
            <Link href="/customer/browse" className="link">Browse all →</Link>
          </div>
          <div className="grid">
            {recommendations.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}

      {lightbox && activeImg && (
        <div className="lightbox" onClick={() => setLightbox(false)} role="dialog" aria-label="Full image preview">
          <button type="button" className="lb-close" onClick={() => setLightbox(false)} aria-label="Close">×</button>
          {images.length > 1 && (
            <>
              <button type="button" className="lb-btn prev" onClick={(e) => { e.stopPropagation(); prevImg(); }} aria-label="Previous image">‹</button>
              <button type="button" className="lb-btn next" onClick={(e) => { e.stopPropagation(); nextImg(); }} aria-label="Next image">›</button>
            </>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={activeImg} alt={live.name} onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
}
