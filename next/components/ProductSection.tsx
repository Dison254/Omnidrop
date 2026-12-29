'use client';

import { KeyboardEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import { Img, money0 } from './ui';
import { CatalogItem, useApp } from '@/lib/store';

export function ProductCard({ p }: { p: CatalogItem }) {
  const router = useRouter();
  const { addToCart, toast } = useApp();
  const open = () => router.push(`/customer/product/${p.id}`);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && e.target === e.currentTarget) open();
  };
  return (
    <article className="card pcard" onClick={open} onKeyDown={onKey} tabIndex={0} role="link" data-id={p.id}>
      <div className="imgbox">
        <Img src={p.img} alt={p.name} />
        <span className="badge">{p.badge}</span>
        {p.cat ? <span className="spec-pill">{p.cat}</span> : null}
      </div>
      <div className="pcard-body">
        <h4>{p.name}</h4>
        <p className="sub">{p.sub}</p>
        <div className="foot">
          <span className="price">
            {money0(p.price)}
            {p.old ? <s>{money0(p.old)}</s> : null}
          </span>
          <button
            className="plus"
            aria-label={`Add ${p.name} to cart`}
            disabled={!p.inStock}
            onClick={async (e) => {
              e.stopPropagation();
              const res = await addToCart(p.id, null, {
                name: p.name,
                sub: p.sub,
                img: p.img,
                price: p.price,
              });
              if (!res.ok) toast(res.error || 'Could not add to cart', true);
              else toast('Added to cart');
            }}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>
    </article>
  );
}

export default function ProductSection({ dealsOnly = false }: { dealsOnly?: boolean }) {
  const { query, catalog, categories, apiError } = useApp();
  const [cat, setCat] = useState('All');
  const q = query.trim().toLowerCase();
  const list = catalog.filter(
    (p) =>
      (cat === 'All' || p.cat === cat) &&
      (!dealsOnly || p.old) &&
      (!q || `${p.name} ${p.sub} ${p.cat}`.toLowerCase().includes(q)),
  );
  return (
    <>
      <div className="section-head" id="grid-anchor">
        <div>
          <h2>{dealsOnly ? 'Hot Deals' : 'Best Sellers'}</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
            Top-rated everyday gear and Chuka favorites
          </p>
        </div>
        <div className="pills">
          {categories.slice(0, 5).map((c) => (
            <button key={c.key} className={`pill${cat === c.key ? ' on' : ''}`} onClick={() => setCat(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {apiError && (
        <div className="card" style={{ padding: 16, marginBottom: 16, borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
          {apiError}
        </div>
      )}
      <div className="grid" data-testid="grid">
        {list.length ? list.map((p) => <ProductCard key={p.id} p={p} />) : <div className="empty">No products found.</div>}
      </div>
    </>
  );
}
