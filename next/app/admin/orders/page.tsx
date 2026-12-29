'use client';

import { useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { money } from '@/components/ui';
import { useApp } from '@/lib/store';

export default function AdminOrders() {
  const { db, adminQuery, assignOrder, toast } = useApp();
  const [filter, setFilter] = useState<'All' | 'In Transit' | 'Ready' | 'Pending' | 'Delivered'>('All');

  const q = adminQuery.trim().toLowerCase();
  const totalToday = db.orders.length;
  const inTransit = db.orders.filter((o) => o.status === 'In Transit').length;
  const ready = db.orders.filter((o) => o.status === 'Ready' || o.status === 'Pending').length;
  const delivered = db.orders.filter((o) => o.status === 'Delivered').length;

  const rows = db.orders
    .filter((o) => {
      if (filter === 'All') return true;
      if (filter === 'Ready') return o.status === 'Ready' || o.status === 'Pending';
      return o.status === filter;
    })
    .filter((o) => !q || `${o.id} ${o.customer} ${o.rider || ''} ${o.items}`.toLowerCase().includes(q));

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Orders Management</h1>
          <p>Assign riders, verify M-Pesa payments, and track deliveries across Chuka.</p>
        </div>
        <Link href="/admin/riders" className="btn">
          <Icon name="users" size={16} /> Manage Riders
        </Link>
      </div>

      {/* Summary KPIs */}
      <div className="adm-kpis-4">
        <div className="adm-kpi-card">
          <small>Total Today</small>
          <b>{totalToday}</b>
        </div>
        <div className="adm-kpi-card">
          <small>In Transit</small>
          <b className="green">{inTransit}</b>
        </div>
        <div className="adm-kpi-card">
          <small>Ready to Dispatch</small>
          <b>{ready}</b>
        </div>
        <div className="adm-kpi-card">
          <small>Delivered</small>
          <b>{delivered}</b>
        </div>
      </div>

      {/* Orders Table */}
      <div className="card panel" data-testid="queue">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h3>All Hub Orders</h3>
          <div className="pills">
            {(['All', 'In Transit', 'Ready', 'Delivered'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`pill${filter === f ? ' on' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'Ready' ? 'Packed' : f}
              </button>
            ))}
          </div>
        </div>

        <table className="resp">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Rider</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Total</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o, idx) => (
              <tr key={o.id}>
                <td><span className="id" style={{ fontFamily: 'var(--font-mono)' }}>#{o.id}</span></td>
                <td>
                  <b>{o.customer}</b>
                  <div className="muted" style={{ fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    +254 712 00{idx} 45{idx}
                  </div>
                </td>
                <td>{o.rider || <span className="muted">Unassigned</span>}</td>
                <td>{idx % 3 === 1 ? 'Cash on Delivery' : 'M-Pesa'}</td>
                <td>
                  <span
                    className={`st-soft ${
                      o.status === 'In Transit' || o.status === 'Delivered' ? 'active' : 'paused'
                    }`}
                  >
                    {o.status === 'Pending' || o.status === 'Ready' ? 'Packed' : o.status}
                  </span>
                </td>
                <td><b className="price" style={{ fontSize: 13 }}>{money(o.total)}</b></td>
                <td>
                  {o.status === 'Pending' || o.status === 'Ready' ? (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        assignOrder(o.id);
                        toast(`#${o.id} dispatched to Elena Wanjiku`);
                      }}
                    >
                      Dispatch
                    </button>
                  ) : o.status === 'In Transit' ? (
                    <button
                      type="button"
                      className="link"
                      onClick={() => toast(`Tracking live delivery #${o.id}`)}
                    >
                      Track
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="muted"
                      style={{ fontSize: 12, fontWeight: 700 }}
                      onClick={() => toast(`Receipt opened for #${o.id}`)}
                    >
                      Receipt
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="empty">No orders match your filter.</div>}
      </div>
    </>
  );
}
