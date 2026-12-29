'use client';

import Link from 'next/link';
import Icon from '@/components/Icon';
import { useApp } from '@/lib/store';

const ROWS = [
  ['bank', 'Payout Account', 'Chase •••• 8810'],
  ['map', 'Delivery Zone', 'Downtown & Midtown Hubs'],
  ['shield', 'Rider Safety & SOS', 'Emergency dispatch line'],
];

export default function RiderProfilePage() {
  const { toast } = useApp();
  return (
    <>
      <div className="card" style={{ padding: 16 }}>
        <div className="h-row">
          <h3>Courier Profile</h3>
          <span className="chip" style={{ color: 'var(--text)', borderColor: 'var(--border)' }}>1,240 Drops</span>
        </div>
        <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, marginTop: 12, background: 'var(--bg)' }}>
          <span className="icon-btn" style={{ width: 38, height: 38 }}><Icon name="truck" /></span>
          <div>
            <b style={{ fontSize: 13 }}>NIU NQi GT E-Bike</b>
            <div className="muted" style={{ fontSize: 10 }}>Insulated Tech Case · Verified</div>
          </div>
        </div>
      </div>
      {ROWS.map(([icon, title, sub]) => (
        <button key={title} className="card row-link" onClick={() => toast(`${title} is a placeholder in the demo`)}>
          <Icon name={icon} />
          <span className="grow"><b>{title}</b><small>{sub}</small></span>
          <Icon name="chev" />
        </button>
      ))}
      <Link href="/" className="btn ghost block danger" style={{ marginTop: 10 }}>Sign Out</Link>
    </>
  );
}
