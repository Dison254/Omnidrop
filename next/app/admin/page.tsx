'use client';

import { useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { Img, money0 } from '@/components/ui';
import { adminKpis, useApp } from '@/lib/store';

const INITIAL_PROMOS = [
  { code: 'SPARK10', desc: '10% Off · 48 uses today', active: true },
  { code: 'CHUKA25', desc: 'KSh 2,500 Off Bundles · 19 uses', active: true },
  { code: 'FREEDELIV', desc: 'Free Chuka Courier · 31 uses', active: false },
];

export default function AdminOverview() {
  const { db, catalog, toast } = useApp();
  const k = adminKpis(db.orders);
  const [stockCounts, setStockCounts] = useState<Record<string, number>>(() => ({
    buds: 18,
    apex: 24,
    gan: 4,
  }));
  const [promos, setPromos] = useState(INITIAL_PROMOS);

  const stockItems = catalog.slice(0, 3).map((p, idx) => ({
    ...p,
    stock: stockCounts[p.id] ?? (idx === 2 ? 4 : idx === 0 ? 18 : 24),
  }));

  const bumpStock = (id: string, name: string) => {
    setStockCounts((s) => ({ ...s, [id]: (s[id] ?? 4) + 5 }));
    toast(`Added +5 stock to ${name}`);
  };

  const togglePromo = (code: string) => {
    setPromos((list) =>
      list.map((p) => (p.code === code ? { ...p, active: !p.active } : p)),
    );
    toast(`Updated ${code} status`);
  };

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Store Operations</h1>
          <p>Welcome back! Here&apos;s what&apos;s happening today at Chuka Town Hub.</p>
        </div>
        <Link href="/admin/inventory/new" className="btn">
          <Icon name="plus" size={16} /> Add Product
        </Link>
      </div>

      {/* 4 KPI cards */}
      <div className="adm-kpis-4">
        <div className="adm-kpi-card">
          <small>Today&apos;s Revenue</small>
          <b>{money0(k.revenue)}</b>
          <span className="green">{k.revenueDelta} vs yesterday</span>
        </div>
        <div className="adm-kpi-card">
          <small>Active Orders</small>
          <b>{k.activeDeliveries}</b>
          <span>{k.transit} out for delivery · {k.pickup} ready</span>
        </div>
        <div className="adm-kpi-card">
          <small>M-Pesa Payment Share</small>
          <b>82%</b>
          <span>18% Cash on Delivery</span>
        </div>
        <div className="adm-kpi-card">
          <small>Low Stock Alerts</small>
          <b>{stockItems.filter((i) => i.stock <= 6).length} low</b>
          <span>Check Chuka Hub inventory</span>
        </div>
      </div>

      {/* Middle 2-col grid */}
      <div className="adm-mid-grid">
        <div className="card panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Inventory &amp; Stock</h3>
            <Link href="/admin/inventory" className="link">View Catalog</Link>
          </div>
          <div style={{ marginTop: 8 }}>
            {stockItems.map((p) => (
              <div className="adm-stock-row" key={p.id}>
                <div className="imgbox"><Img src={p.img} alt={p.name} /></div>
                <div className="grow">
                  <b>{p.name}</b>
                  <small>
                    {money0(p.price)} ·{' '}
                    <span className={p.stock <= 6 ? 'danger' : ''}>
                      {p.stock} {p.stock <= 6 ? 'low stock' : 'in stock'}
                    </span>
                  </small>
                </div>
                <button
                  type="button"
                  className={`stock-btn${p.stock <= 6 ? ' warn' : ''}`}
                  onClick={() => bumpStock(p.id, p.name)}
                >
                  +5 Stock
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="card panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Promo Codes</h3>
            <Link href="/admin/promos" className="link">Manage</Link>
          </div>
          {promos.map((pr) => (
            <button
              key={pr.code}
              type="button"
              className="promo-item"
              style={{ width: '100%', textAlign: 'left' }}
              onClick={() => togglePromo(pr.code)}
            >
              <div>
                <b>{pr.code}</b>
                <small>{pr.desc}</small>
              </div>
              <span className={`st-soft ${pr.active ? 'active' : 'paused'}`}>
                {pr.active ? 'Active' : 'Paused'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Recent Activities */}
      <div className="card panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h3>Recent Activities</h3>
          <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Live Hub Feed</span>
        </div>

        <div className="act-row">
          <div className="act-ic ok"><Icon name="truck" /></div>
          <div className="grow">
            <b>Rider Marcus Kamau picked up Order #SD-4829</b>
            <small>Chuka Local Courier · En route to Lowland Estate</small>
          </div>
          <small className="muted">12 min ago</small>
        </div>

        <div className="act-row">
          <div className="act-ic ok"><Icon name="phone" /></div>
          <div className="grow">
            <b>M-Pesa payment verified for Jordan Njeri</b>
            <small>Promo SPARK10 applied · Ref #MP-90412</small>
          </div>
          <small className="muted">28 min ago</small>
        </div>

        <div className="act-row">
          <div className="act-ic"><Icon name="chat" /></div>
          <div className="grow">
            <b>New customer message from Faith W.</b>
            <small>&ldquo;Can the rider call when arriving at the Ndangani gate?&rdquo;</small>
          </div>
          <Link href="/admin/messages" className="link">Reply</Link>
        </div>

        <div className="act-row">
          <div className="act-ic"><Icon name="box" /></div>
          <div className="grow">
            <b>GaN 65W Bank dropped to 4 units</b>
            <small>Below 10-unit threshold at Chuka Town Hub</small>
          </div>
          <Link href="/admin/inventory" className="link">Restock</Link>
        </div>
      </div>
    </>
  );
}
