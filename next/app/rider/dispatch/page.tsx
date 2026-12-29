'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { money } from '@/components/ui';
import { useApp } from '@/lib/store';

export default function DispatchPage() {
  const router = useRouter();
  const { db, acceptDrop, declineDrop, toast } = useApp();
  const inc = db.incoming;
  const live = !!inc && db.online;
  const [secs, setSecs] = useState(42);

  // Countdown for the incoming dispatch; it auto-declines at 0.
  useEffect(() => {
    if (!live) return;
    setSecs(42);
    const t = setInterval(() => setSecs((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [live, inc?.id]);

  useEffect(() => {
    if (live && secs <= 0) {
      declineDrop();
      toast('Dispatch expired');
    }
  }, [secs, live, declineDrop, toast]);

  const accept = () => {
    const r = acceptDrop();
    if (!r.ok) return toast(r.error, true);
    toast('Drop accepted');
    router.push('/rider/active');
  };

  return (
    <>
      <div className="stats3">
        <div className="card stat"><small>Deliveries</small><b>{db.stats.deliveries}</b></div>
        <div className="card stat"><small>Earnings</small><b className="green">{money(db.stats.earnings)}</b></div>
        <div className="card stat"><small>Rating</small><b>4.96 ★</b></div>
      </div>

      <div className="h-row">
        <h3>Incoming Dispatch</h3>
        {live && (
          <small className="green" style={{ fontWeight: 800 }}>
            Expires 00:{String(Math.max(secs, 0)).padStart(2, '0')}
          </small>
        )}
      </div>

      {!db.online ? (
        <div className="card muted" style={{ padding: 22, textAlign: 'center', fontSize: 13 }}>
          You&apos;re offline. Go online to receive dispatches.
        </div>
      ) : inc ? (
        <div className="card dispatch">
          <div className="h-row">
            <small className="muted" style={{ fontWeight: 700 }}>#{inc.id} · {inc.items} items</small>
            <b className="green" style={{ fontSize: 18 }}>{money(inc.pay)}</b>
          </div>
          <div className="stop">
            <Icon name="bag" />
            <div><b>{inc.pickup}</b><small>Pickup · {inc.pickupDist}</small></div>
          </div>
          <div className="stop">
            <Icon name="pin" />
            <div><b>{inc.dropoff}</b><small>Dropoff · {inc.dropoffMeta}</small></div>
          </div>
          <div className="two">
            <button className="btn ghost" onClick={declineDrop}>Decline</button>
            <button className="btn" onClick={accept}>Accept Drop</button>
          </div>
        </div>
      ) : (
        <div className="card muted" style={{ padding: 22, textAlign: 'center', fontSize: 13 }}>
          No incoming dispatch right now. Hang tight!
        </div>
      )}

      <h3 style={{ margin: '6px 0 0', fontSize: 18 }}>Nearby Queue</h3>
      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12 }}>
        <span className="icon-btn" style={{ borderRadius: 12 }}><Icon name="box" /></span>
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 13 }}>Midtown Hub → 405 Pine St</b>
          <div className="muted" style={{ fontSize: 10 }}>1× AeroBook M3 · 3.1 km</div>
        </div>
        <b>$18.00</b>
      </div>
    </>
  );
}
