'use client';

import { money } from '@/components/ui';
import { WEEK_EARNINGS } from '@/lib/data';
import { useApp } from '@/lib/store';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function EarningsPage() {
  const { db, cashOut, toast } = useApp();
  const max = Math.max(...WEEK_EARNINGS);

  const handleCash = () => {
    if (!window.confirm('Transfer your balance to Chase •••• 8810?')) return;
    const amount = db.balance;
    const r = cashOut();
    if (!r.ok) return toast(r.error, true);
    toast(`${money(amount)} cashed out`);
  };

  return (
    <>
      <div className="card" style={{ padding: 16 }}>
        <div className="h-row">
          <small className="muted">Weekly Balance</small>
          <small className="green" style={{ fontWeight: 800 }}>+12% vs last week</small>
        </div>
        <div style={{ fontSize: 38, fontWeight: 800, margin: '8px 0 12px' }} data-testid="balance">{money(db.balance)}</div>
        <button className="btn block" onClick={handleCash}>Cash Out {money(db.balance)}</button>
      </div>

      <div className="card" style={{ padding: 16 }}>
        <b style={{ fontSize: 13 }}>This Week</b>
        <div className="bars">
          {WEEK_EARNINGS.map((v, i) => (
            <div key={i}>
              <i
                style={{
                  height: `${(v / max) * 100}%`,
                  ...(i >= 4 ? { background: i === 6 ? 'var(--green-soft)' : 'var(--green)' } : {}),
                }}
              />
              <span>{DAYS[i]}</span>
            </div>
          ))}
        </div>
      </div>

      <h3 style={{ margin: '4px 0 0', fontSize: 18 }}>Completed Today</h3>
      {db.completed.map((o) => (
        <div className="card done" key={o.id}>
          <div>
            <b style={{ fontSize: 12 }}>#{o.id}</b>
            <small>{o.route}</small>
          </div>
          <b className="green" style={{ fontSize: 16 }}>+{money(o.pay)}</b>
        </div>
      ))}
    </>
  );
}
