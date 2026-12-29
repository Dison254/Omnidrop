'use client';

import { useState } from 'react';
import Icon from '@/components/Icon';
import { useApp } from '@/lib/store';

export default function AdminPromosPage() {
  const { toast } = useApp();
  const [promos, setPromos] = useState([
    { code: 'SPARK10', desc: '10% off orders over KSh 5,000', uses: '48 uses today', active: true },
    { code: 'CHUKA25', desc: 'KSh 2,500 off Study & Creator bundles', uses: '19 uses', active: true },
    { code: 'FREEDELIV', desc: 'Free Chuka local courier delivery', uses: '31 uses', active: false },
  ]);
  const [code, setCode] = useState('');
  const [desc, setDesc] = useState('');

  const addPromo = () => {
    if (!code.trim()) return;
    setPromos((p) => [
      { code: code.trim().toUpperCase(), desc: desc.trim() || 'Custom discount code', uses: '0 uses', active: true },
      ...p,
    ]);
    setCode('');
    setDesc('');
    toast('Promo code created');
  };

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Promo Codes</h1>
          <p>Reward loyal shoppers with welcoming discounts and seasonal bundles.</p>
        </div>
      </div>

      <div className="card panel" style={{ display: 'grid', gap: 12 }}>
        <h3>Create Promo Code</h3>
        <div className="np-grid-3">
          <input className="filter-input" placeholder="Code (e.g. WELCOME10)" value={code} onChange={(e) => setCode(e.target.value)} />
          <input className="filter-input" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <button type="button" className="btn" onClick={addPromo}>
            <Icon name="plus" size={15} /> Create Code
          </button>
        </div>
      </div>

      <div className="card panel">
        <h3>Active &amp; Paused Codes</h3>
        {promos.map((pr) => (
          <div className="promo-item" key={pr.code}>
            <div>
              <b>{pr.code}</b>
              <small>{pr.desc} · {pr.uses}</small>
            </div>
            <button
              type="button"
              className={`st-soft ${pr.active ? 'active' : 'paused'}`}
              onClick={() => {
                setPromos((list) => list.map((x) => (x.code === pr.code ? { ...x, active: !x.active } : x)));
                toast(`Updated ${pr.code}`);
              }}
            >
              {pr.active ? 'Active' : 'Paused'}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
