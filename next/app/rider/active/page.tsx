'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { useApp } from '@/lib/store';

function RouteMap() {
  return (
    <svg viewBox="0 0 340 150" preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <line key={`v${i}`} x1={i * 48} y1="0" x2={i * 48} y2="150" stroke="var(--border)" />)}
      {[0, 1, 2, 3].map((i) => <line key={`h${i}`} x1="0" y1={i * 50} x2="340" y2={i * 50} stroke="var(--border)" />)}
      <polyline points="62,125 62,82 168,82 168,48 250,48" fill="none" stroke="var(--green)" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="62" cy="125" r="7" fill="var(--green)" />
      <circle cx="250" cy="48" r="7" fill="var(--green)" stroke="var(--bg)" strokeWidth="2" />
    </svg>
  );
}

export default function ActivePage() {
  const router = useRouter();
  const { db, arrive, toast } = useApp();
  const d = db.delivery;
  const [checked, setChecked] = useState<boolean[]>([]);

  useEffect(() => setChecked([]), [d?.id]);

  if (!d) {
    return (
      <div className="card" style={{ padding: '34px 20px', textAlign: 'center' }}>
        <div className="green" style={{ width: 44, margin: '0 auto 10px' }}><Icon name="check" /></div>
        <p className="muted">No active delivery. Accept a drop from the Dispatch tab.</p>
        <Link className="btn" href="/rider/dispatch">Go to Dispatch</Link>
      </div>
    );
  }

  const allChecked = d.contents.every((_, i) => checked[i]);

  const markArrived = () => {
    if (!allChecked) return toast('Tick all package contents first', true);
    const r = arrive();
    if (!r.ok) return toast(r.error, true);
    toast('Delivery complete — earnings added');
    router.push('/rider/earnings');
  };

  return (
    <>
      <div className="card map">
        <RouteMap />
        <span className="chip"><Icon name="navigate" size={12} /> {d.distance}</span>
      </div>

      <div className="card" style={{ padding: 16 }}>
        <div className="h-row">
          <div>
            <small className="green" style={{ fontWeight: 800 }}>ORDER #{d.id}</small>
            <h3 style={{ fontSize: 22, marginTop: 2 }}>{d.customer}</h3>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="icon-btn" aria-label="Message customer" onClick={() => toast(`Chat with ${d.customer}`)}><Icon name="chat" /></button>
            <button
              className="icon-btn"
              aria-label="Call customer"
              style={{ background: 'var(--green)', color: 'var(--on-green)', borderColor: 'var(--green)' }}
              onClick={() => toast(`Calling ${d.customer}…`)}
            >
              <Icon name="call" />
            </button>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 12, marginTop: 14, background: 'var(--bg)' }}>
          <span className="green" style={{ width: 20 }}><Icon name="pin" /></span>
          <div>
            <b style={{ fontSize: 13 }}>{d.address}</b>
            <div className="muted" style={{ fontSize: 10 }}>Note: {d.note}</div>
          </div>
        </div>

        <p className="muted" style={{ fontSize: 11, fontWeight: 600, margin: '14px 0 8px' }}>Package Contents (Sealed OEM)</p>
        <div className="card pkg">
          {d.contents.map((line, i) => (
            <label key={line}>
              {line}
              <input
                type="checkbox"
                checked={!!checked[i]}
                onChange={(e) => setChecked((prev) => { const n = [...prev]; n[i] = e.target.checked; return n; })}
              />
            </label>
          ))}
        </div>

        <button className="btn block" style={{ marginTop: 16 }} onClick={markArrived}>Mark Arrived at Dropoff</button>
      </div>
    </>
  );
}
