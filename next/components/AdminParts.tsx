'use client';

import { useState } from 'react';
import { Avatar, Img, money } from './ui';
import { LOW_STOCK, RIDERS, getProduct } from '@/lib/data';
import { adminKpis, useApp } from '@/lib/store';

const stClass = (s: string) => ({ 'In Transit': 'transit', Pending: 'pending', Ready: 'ready' } as Record<string, string>)[s] || '';

export function OrdersPanel() {
  const { db, adminQuery, assignOrder, toast } = useApp();
  const [filter, setFilter] = useState('All');
  const q = adminQuery.trim().toLowerCase();
  const rows = db.orders
    .filter((o) => filter === 'All' || o.status === filter)
    .filter((o) => !q || `${o.id} ${o.customer} ${o.rider || ''} ${o.items}`.toLowerCase().includes(q));

  return (
    <div className="card panel" data-testid="queue">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h3>Live Order Queue</h3>
        <div className="pills">
          {['All', 'In Transit', 'Ready', 'Pending'].map((f) => (
            <button key={f} className={`pill${filter === f ? ' on' : ''}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
      </div>
      <table className="resp">
        <thead>
          <tr><th>Order</th><th>Customer</th><th>Items</th><th>Rider</th><th>Status</th><th>Total</th><th>Action</th></tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td><span className="id">#{o.id}</span></td>
              <td><b>{o.customer}</b></td>
              <td className="muted">{o.items}</td>
              <td>{o.rider || 'Unassigned'}</td>
              <td><span className={`st ${stClass(o.status)}`}>{o.status}</span></td>
              <td><b>{money(o.total)}</b></td>
              <td>
                {o.status === 'Pending' ? (
                  <button className="btn sm" onClick={() => { assignOrder(o.id); toast(`#${o.id} assigned to Elena Rostova`); }}>Assign</button>
                ) : (
                  <button className="link" onClick={() => toast(`Order ${o.id} · ${o.status}`)}>
                    {o.status === 'In Transit' ? 'Track' : 'View'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <div className="empty">No orders found.</div>}
    </div>
  );
}

export function RidersPanel() {
  const k = adminKpis(useApp().db.orders);
  return (
    <div className="card panel">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <h3>Active Riders</h3>
        <small className="green" style={{ fontWeight: 800 }}>{k.onlineRiders} Online</small>
      </div>
      {RIDERS.map((r) => (
        <div className="mini" key={r.name}>
          <Avatar src={r.avatar} initials={r.initials} size={34} />
          <div className="grow"><b>{r.name}</b><small>{r.note}</small></div>
          <small className="green" style={{ fontWeight: 800 }}>{r.rating.toFixed(2)} ★</small>
        </div>
      ))}
    </div>
  );
}

export function StockPanel() {
  return (
    <div className="card panel">
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <h3>Low Stock Alerts</h3>
        <small className="danger" style={{ fontWeight: 800 }}>{LOW_STOCK.length} SKUs</small>
      </div>
      {LOW_STOCK.map((l) => (
        <div className="mini" key={l.name}>
          <div className="imgbox"><Img src={getProduct(l.productId)?.img} /></div>
          <div className="grow"><b>{l.name}</b><small>{l.hub}</small></div>
          <small className="danger" style={{ fontWeight: 800 }}>{l.left} left</small>
        </div>
      ))}
    </div>
  );
}
