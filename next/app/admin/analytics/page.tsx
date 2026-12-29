import { WEEK_EARNINGS } from '@/lib/data';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function AdminAnalytics() {
  const max = Math.max(...WEEK_EARNINGS);
  return (
    <div className="card panel">
      <h3>Revenue — last 7 days</h3>
      <div className="bars adm-bars">
        {WEEK_EARNINGS.map((v, i) => (
          <div key={i}>
            <i style={{ height: `${(v / max) * 100}%`, ...(i >= 4 ? { background: 'var(--green)' } : {}) }} />
            <span>{DAYS[i]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
