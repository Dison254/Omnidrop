'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { Img, money0 } from '@/components/ui';
import { BackendProductSummary, adminApi } from '@/lib/api';
import { minorToKES } from '@/lib/format';
import { useApp } from '@/lib/store';

type GroupFilter = 'All' | 'Laptops & Tablets' | 'Audio & Phones' | 'Power & Keyboards' | 'Low';

const GROUP_MATCH: Record<string, string[]> = {
  'Laptops & Tablets': ['Laptops', 'Tablets', 'Gaming'],
  'Audio & Phones': ['Audio', 'Phones', 'Smartphones'],
  'Power & Keyboards': ['Smart', 'Power', 'Power & GaN', 'Keyboards', 'Peripherals'],
};

export default function AdminInventory() {
  const { apiOnline, authUser, adminQuery, refreshFromApi, toast } = useApp();
  const [group, setGroup] = useState<GroupFilter>('All');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [liveItems, setLiveItems] = useState<BackendProductSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = authUser?.role === 'admin' && apiOnline;

  const loadLive = useCallback(async () => {
    if (!apiOnline) {
      setLoading(false);
      setError('Backend API is offline.');
      return;
    }
    if (!authUser || authUser.role !== 'admin') {
      setLoading(false);
      setError('Admin sign-in is required to view and manage inventory.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listProducts();
      setLiveItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  }, [apiOnline, authUser]);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  const items = useMemo(() => {
    const q = adminQuery.trim().toLowerCase();
    return liveItems
      .map((p) => {
        const stock = Number(p.available ?? 0);
        const maxStock = Math.max(25, stock);
        return {
          id: p.id,
          name: p.name,
          cat: p.category || 'Electronics',
          img: p.image || '',
          price: p.price_from ? minorToKES(p.price_from) : 0,
          stock,
          maxStock,
          sku: p.first_sku || p.slug.toUpperCase(),
          variantId: p.first_variant_id || null,
          low: stock <= 6,
        };
      })
      .filter((p) => {
        if (group === 'Low' && !p.low) return false;
        if (group !== 'All' && group !== 'Low') {
          const cats = GROUP_MATCH[group] || [];
          if (!cats.includes(p.cat)) return false;
        }
        if (q && !`${p.name} ${p.sku} ${p.cat}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [liveItems, group, adminQuery]);

  const adjust = async (p: (typeof items)[number], delta: number) => {
    if (!p.variantId || !isAdmin) {
      toast('No active variant or admin session found for this product.', true);
      return;
    }
    try {
      await adminApi.adjustStock(
        p.variantId,
        delta,
        delta > 0 ? 'stock_received' : 'stock_adjustment',
      );
      toast(`${p.name} stock updated (${delta > 0 ? `+${delta}` : delta})`);
      await Promise.all([loadLive(), refreshFromApi()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Stock update failed', true);
    }
  };

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Inventory &amp; Stock</h1>
          <p>{loading ? 'Loading inventory…' : `${liveItems.length} product(s) in PostgreSQL`}</p>
        </div>
        <Link href="/admin/inventory/new" className="btn">
          <Icon name="plus" size={16} /> Add Product
        </Link>
      </div>

      {error && (
        <div className="card panel" style={{ borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
          {error}
        </div>
      )}

      <div className="inv-bar">
        <div className="inv-pills">
          <button type="button" className={`inv-pill${group === 'All' ? ' on' : ''}`} onClick={() => setGroup('All')}>
            All ({liveItems.length})
          </button>
          <button type="button" className={`inv-pill${group === 'Laptops & Tablets' ? ' on' : ''}`} onClick={() => setGroup('Laptops & Tablets')}>
            Laptops &amp; Tablets
          </button>
          <button type="button" className={`inv-pill${group === 'Audio & Phones' ? ' on' : ''}`} onClick={() => setGroup('Audio & Phones')}>
            Audio &amp; Phones
          </button>
          <button type="button" className={`inv-pill${group === 'Power & Keyboards' ? ' on' : ''}`} onClick={() => setGroup('Power & Keyboards')}>
            Power &amp; Keyboards
          </button>
          <button type="button" className={`inv-pill${group === 'Low' ? ' on' : ''}`} onClick={() => setGroup('Low')}>
            <Icon name="sliders" /> Low Stock Only
          </button>
        </div>

        <div className="inv-view-toggle">
          <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
            <Icon name="list" /> List
          </button>
          <button type="button" className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}>
            <Icon name="grid" /> Grid
          </button>
        </div>
      </div>

      {view === 'list' ? (
        <div className="inv-table-card">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Product &amp; SKU</th>
                <th>Stock Health</th>
                <th>Unit / Value</th>
                <th style={{ textAlign: 'right' }}>Quick Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => {
                const pct = Math.min(100, Math.round((p.stock / p.maxStock) * 100));
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="inv-prod">
                        <div className="imgbox"><Img src={p.img} alt={p.name} /></div>
                        <div>
                          <b>{p.name}</b>
                          <div className="inv-meta">
                            <span>{p.sku}</span>
                            <span className="inv-cat-tag">{p.cat}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="inv-health">
                        <div className="inv-health-top">
                          <span>{p.stock} / {p.maxStock} units</span>
                          <span className={p.low ? 'inv-badge-low' : 'inv-badge-ok'}>
                            {p.low ? 'Low Stock' : 'Healthy'}
                          </span>
                        </div>
                        <div className="inv-bar-track">
                          <div className={`inv-bar-fill${p.low ? ' low' : ''}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="inv-val">
                        <b>{money0(p.price)}</b>
                        <small>{money0(p.price * p.stock)} total</small>
                      </div>
                    </td>
                    <td>
                      <div className="inv-actions">
                        <button type="button" className="inv-circle" aria-label={`Decrease ${p.name}`} onClick={() => adjust(p, -1)}>
                          −
                        </button>
                        <button
                          type="button"
                          className={`inv-circle${p.low ? ' primary' : ''}`}
                          aria-label={`Add 5 stock to ${p.name}`}
                          onClick={() => adjust(p, 5)}
                        >
                          +5
                        </button>
                        <Link href={`/customer/product/${p.id}`} className="inv-circle" aria-label={`View ${p.name}`}>
                          <Icon name="edit" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {items.length === 0 && !loading && (
            <div className="empty" style={{ padding: 36 }}>No inventory items found.</div>
          )}
        </div>
      ) : (
        <div className="inv-grid-cards">
          {items.map((p) => {
            const pct = Math.min(100, Math.round((p.stock / p.maxStock) * 100));
            return (
              <div className="inv-gcard" key={p.id}>
                <div className="inv-prod">
                  <div className="imgbox"><Img src={p.img} alt={p.name} /></div>
                  <div style={{ minWidth: 0 }}>
                    <b>{p.name}</b>
                    <div className="inv-meta">
                      <span>{p.sku}</span>
                      <span className="inv-cat-tag">{p.cat}</span>
                    </div>
                  </div>
                </div>
                <div className="inv-health" style={{ minWidth: 0 }}>
                  <div className="inv-health-top">
                    <span>{p.stock} / {p.maxStock} units</span>
                    <span className={p.low ? 'inv-badge-low' : 'inv-badge-ok'}>{p.low ? 'Low Stock' : 'Healthy'}</span>
                  </div>
                  <div className="inv-bar-track">
                    <div className={`inv-bar-fill${p.low ? ' low' : ''}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="inv-val">
                    <b>{money0(p.price)}</b>
                    <small>{money0(p.price * p.stock)} total</small>
                  </div>
                  <div className="inv-actions">
                    <button type="button" className="inv-circle" onClick={() => adjust(p, -1)}>−</button>
                    <button type="button" className={`inv-circle${p.low ? ' primary' : ''}`} onClick={() => adjust(p, 5)}>+5</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
