'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { Avatar } from '@/components/ui';
import { useApp } from '@/lib/store';

const ROWS = [
  ['pin', 'Saved Addresses', 'Chuka Town · Free delivery zone'],
  ['card', 'Payment Methods', 'M-Pesa STK Push · Cash on Delivery'],
  ['shield', 'Device Warranties', 'Active OEM & store plans'],
  ['headset', 'Customer Support', 'In-app chat, phone & WhatsApp'],
];

export default function AccountPage() {
  const router = useRouter();
  const { toast, authUser, logout } = useApp();

  const handleSignOut = async () => {
    await logout();
    toast('Signed out');
    router.push('/auth');
  };

  return (
    <div className="account">
      <h1 className="page-title" style={{ margin: 0 }}>Account</h1>
      <div className="card prof">
        <Avatar initials={authUser ? authUser.full_name.slice(0, 2).toUpperCase() : 'SD'} size={56} />
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 18 }}>{authUser ? authUser.full_name : 'Guest Customer'}</b>
          <div className="muted" style={{ fontSize: 12 }}>
            {authUser ? authUser.email : 'Sign in to sync your cart, orders and M-Pesa payments'}
          </div>
        </div>
        <span className="chip">{authUser ? authUser.role : 'guest'}</span>
      </div>

      {authUser && authUser.role === 'admin' && (
        <Link href="/admin" className="card row-link">
          <Icon name="gauge" />
          <span className="grow"><b>Admin Dashboard</b><small>Manage orders, inventory &amp; riders</small></span>
          <Icon name="chev" />
        </Link>
      )}
      {authUser && authUser.role === 'rider' && (
        <Link href="/rider/dispatch" className="card row-link">
          <Icon name="truck" />
          <span className="grow"><b>Rider Dispatch</b><small>View deliveries &amp; earnings</small></span>
          <Icon name="chev" />
        </Link>
      )}

      {ROWS.map(([icon, title, sub]) => (
        <button key={title} className="card row-link" onClick={() => toast(`${title} coming soon`)}>
          <Icon name={icon} />
          <span className="grow"><b>{title}</b><small>{sub}</small></span>
          <Icon name="chev" />
        </button>
      ))}

      {authUser ? (
        <button onClick={handleSignOut} className="btn ghost block danger" style={{ marginTop: 12 }}>
          Sign Out
        </button>
      ) : (
        <Link href="/auth" className="btn block" style={{ marginTop: 12 }}>
          Sign In / Register
        </Link>
      )}
    </div>
  );
}
