'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { Img, money } from '@/components/ui';
import { minorToKES } from '@/lib/format';
import { useApp } from '@/lib/store';

export default function CartPage() {
  const router = useRouter();
  const {
    db,
    authUser,
    apiOnline,
    addresses,
    catalog,
    cartCount,
    cartSubtotal,
    addToCart,
    changeQty,
    checkout,
    createAddress,
    quoteDelivery,
    toast,
  } = useApp();

  const [selectedAddrId, setSelectedAddrId] = useState<string>('');
  const [deliverySpeed, setDeliverySpeed] = useState<'courier' | 'pickup'>('courier');
  const [deliveryFee, setDeliveryFee] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'mpesa' | 'cod'>('mpesa');
  const [mpesaPhone, setMpesaPhone] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [streetInput, setStreetInput] = useState<string>('');
  const [couponCode, setCouponCode] = useState<string>('');
  const [couponApplied, setCouponApplied] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);

  const [showAddAddr, setShowAddAddr] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrTown, setAddrTown] = useState('Chuka');
  const [addrEstate, setAddrEstate] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');

  useEffect(() => {
    if (authUser?.phone && !mpesaPhone) setMpesaPhone(authUser.phone);
    if (authUser?.full_name && !fullName) setFullName(authUser.full_name);
  }, [authUser, mpesaPhone, fullName]);

  useEffect(() => {
    if (addresses.length && !selectedAddrId) {
      const def = addresses.find((a) => a.is_default) || addresses[0];
      setSelectedAddrId(def.id);
      setStreetInput([def.estate, def.town].filter(Boolean).join(', '));
    }
  }, [addresses, selectedAddrId]);

  useEffect(() => {
    if (deliverySpeed === 'pickup' || !selectedAddrId) {
      setDeliveryFee(0);
      return;
    }
    let cancelled = false;
    quoteDelivery(selectedAddrId).then((q) => {
      if (!cancelled && q) setDeliveryFee(minorToKES(q.delivery_fee));
    });
    return () => {
      cancelled = true;
    };
  }, [deliverySpeed, quoteDelivery, selectedAddrId]);

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!addrTown.trim()) return;
    const res = await createAddress({
      label: addrLabel.trim() || 'Home',
      town: addrTown.trim(),
      estate: addrEstate.trim() || undefined,
      landmark: addrLandmark.trim() || undefined,
      county: 'Tharaka Nithi',
    });
    if (!res.ok) {
      toast(res.error || 'Could not save address', true);
      return;
    }
    if (res.id) setSelectedAddrId(res.id);
    setStreetInput([addrEstate.trim(), addrTown.trim()].filter(Boolean).join(', '));
    setShowAddAddr(false);
    setAddrEstate('');
    setAddrLandmark('');
    toast('Address saved');
  };

  const applyPromo = () => {
    if (!couponCode.trim()) return;
    setCouponApplied(true);
    toast(`Promo code ${couponCode.trim().toUpperCase()} will be applied at checkout`);
  };

  const pay = async () => {
    setBusy(true);
    try {
      const r = await checkout({
        addressId: selectedAddrId || undefined,
        paymentMethod,
        phone: mpesaPhone.trim() || undefined,
        couponCode: couponCode.trim() || undefined,
      });
      if (!r.ok) return toast(r.error || 'Checkout failed', true);
      if (r.mpesaMessage) {
        toast(`Order ${r.orderNumber} placed · ${r.mpesaMessage}`);
      } else {
        toast(`Order ${r.orderNumber} placed — ${money(r.total ?? 0)}`);
      }
      if (r.live && r.paymentId && r.orderId) {
        router.push(`/customer/orders?pay=${encodeURIComponent(r.paymentId)}&order=${encodeURIComponent(r.orderId)}`);
      } else {
        router.push('/customer/orders');
      }
    } finally {
      setBusy(false);
    }
  };

  const grandTotal = cartSubtotal + deliveryFee;
  const inCartIds = new Set(db.cart.map((i) => i.id));
  const cartRecs = catalog.filter((p) => !inCartIds.has(p.id) && p.inStock).slice(0, 4);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/customer">Home</Link>
        <span>›</span>
        <b>Shopping Bag &amp; Checkout</b>
      </nav>

      <div className="cart-layout">
        <div>
          <h1 className="page-title" style={{ marginBottom: 14 }}>
            Items in Your Bag <small className="green" style={{ fontSize: 13 }}>{cartCount} {cartCount === 1 ? 'item' : 'items'}</small>
          </h1>

          {/* Grouped Bag Card */}
          <div className="bag-card">
            {db.cart.map((i) => (
              <div className="bag-row" key={i.key}>
                <div className="imgbox"><Img src={i.img} alt={i.name} /></div>
                <div className="bag-row-mid">
                  <b>{i.name}</b>
                  <small>{i.option ? `${i.option} · ` : ''}{i.sub}</small>
                  <div className="stepper" style={{ justifySelf: 'start', marginTop: 4 }}>
                    <button aria-label="Decrease" onClick={() => changeQty(i.key, -1)}>−</button>
                    <span>{i.qty}</span>
                    <button aria-label="Increase" onClick={() => changeQty(i.key, 1)}>+</button>
                  </div>
                </div>
                <div className="bag-row-right">
                  <button
                    type="button"
                    className="bag-remove"
                    aria-label={`Remove ${i.name}`}
                    onClick={() => changeQty(i.key, -i.qty)}
                  >
                    ×
                  </button>
                  <span className="price" style={{ fontSize: 16 }}>{money(i.price * i.qty)}</span>
                </div>
              </div>
            ))}
            {db.cart.length === 0 && (
              <div className="empty" style={{ padding: 36 }}>
                Your bag is empty. <Link className="link" href="/customer/browse">Browse gear →</Link>
              </div>
            )}
          </div>

          {/* Delivery Speed */}
          <div className="bag-sec-title">Delivery Speed</div>
          <div className="bag-2up">
            <button
              type="button"
              className={`sel-card${deliverySpeed === 'courier' ? ' on' : ''}`}
              onClick={() => setDeliverySpeed('courier')}
            >
              <div>
                <b><Icon name="bolt" size={14} /> Chuka Local Courier</b>
                <small>Fast rider drop with OTP verification</small>
              </div>
              <span className="sel-tag">{deliveryFee === 0 ? 'FREE' : money(deliveryFee)}</span>
            </button>
            <button
              type="button"
              className={`sel-card${deliverySpeed === 'pickup' ? ' on' : ''}`}
              onClick={() => setDeliverySpeed('pickup')}
            >
              <div>
                <b><Icon name="box" size={14} /> Chuka Hub Pickup</b>
                <small>Ready same day at town hub</small>
              </div>
              <span className="sel-tag">FREE</span>
            </button>
          </div>

          {/* Delivery Address & Payment */}
          <div className="bag-addr-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 15 }}>Delivery Address &amp; Payment</b>
              {authUser && (
                <button type="button" className="link" onClick={() => setShowAddAddr((v) => !v)}>
                  {showAddAddr ? 'Close' : '+ Add address'}
                </button>
              )}
            </div>

            {authUser && addresses.length > 0 && (
              <div className="pills" style={{ borderRadius: 12 }}>
                {addresses.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`pill${selectedAddrId === a.id ? ' on' : ''}`}
                    onClick={() => {
                      setSelectedAddrId(a.id);
                      setStreetInput([a.estate, a.town].filter(Boolean).join(', '));
                    }}
                  >
                    {a.label} · {a.town}
                  </button>
                ))}
              </div>
            )}

            {showAddAddr && (
              <form onSubmit={handleSaveAddress} style={{ display: 'grid', gap: 8 }}>
                <div className="bag-2up">
                  <input className="filter-input" placeholder="Label (Home/Office)" value={addrLabel} onChange={(e) => setAddrLabel(e.target.value)} />
                  <input className="filter-input" placeholder="Town" required value={addrTown} onChange={(e) => setAddrTown(e.target.value)} />
                </div>
                <input className="filter-input" placeholder="Estate / Area (e.g. Ndangani)" value={addrEstate} onChange={(e) => setAddrEstate(e.target.value)} />
                <input className="filter-input" placeholder="Landmark / Directions" value={addrLandmark} onChange={(e) => setAddrLandmark(e.target.value)} />
                <button className="btn sm" type="submit" style={{ justifySelf: 'start' }}>Save Address</button>
              </form>
            )}

            <div className="bag-2up">
              <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
                Full Name
                <input
                  className="filter-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Mwangi"
                />
              </label>
              <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
                Estate / Town
                <input
                  className="filter-input"
                  value={streetInput}
                  onChange={(e) => setStreetInput(e.target.value)}
                  placeholder="Ndangani, Chuka Town"
                />
              </label>
            </div>

            <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
              Phone Number (Delivery &amp; M-Pesa)
              <input
                type="tel"
                required
                className="filter-input"
                placeholder="e.g. 0712345678 or 254712345678"
                value={mpesaPhone}
                onChange={(e) => setMpesaPhone(e.target.value)}
              />
            </label>

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                <b>Payment Method</b>
                <span className="muted">M-Pesa &amp; Pay on Delivery available</span>
              </div>
              <div className="bag-2up">
                <button
                  type="button"
                  className={`sel-card${paymentMethod === 'mpesa' ? ' on' : ''}`}
                  onClick={() => setPaymentMethod('mpesa')}
                >
                  <div>
                    <b><Icon name="phone" size={14} /> Mobile Payment</b>
                    <small>Instant M-Pesa STK prompt</small>
                  </div>
                  <span className="badge" style={{ background: 'var(--green)', color: 'var(--on-green)' }}>Default</span>
                </button>
                <button
                  type="button"
                  className={`sel-card${paymentMethod === 'cod' ? ' on' : ''}`}
                  onClick={() => setPaymentMethod('cod')}
                >
                  <div>
                    <b><Icon name="cash" size={14} /> Pay on Delivery</b>
                    <small>Cash or M-Pesa at door</small>
                  </div>
                </button>
                <div className="sel-card disabled">
                  <div><b><Icon name="card" size={14} /> Card Payment</b></div>
                  <span className="muted" style={{ fontSize: 11 }}>Unavailable</span>
                </div>
                <div className="sel-card disabled">
                  <div><b><Icon name="clock" size={14} /> 0% Split Pay</b></div>
                  <span className="muted" style={{ fontSize: 11 }}>Unavailable</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Order Summary */}
        <aside className="card summary" style={{ display: 'grid', gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 22 }}>Order Summary</h3>

          <div className="promo-box">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
              <Icon name="tag" size={13} /> Promo Code
            </span>
            <div className="promo-row">
              <input
                placeholder="SPARK10"
                value={couponCode}
                onChange={(e) => { setCouponCode(e.target.value); setCouponApplied(false); }}
              />
              <button type="button" className="promo-apply" onClick={applyPromo}>
                {couponApplied ? 'Applied' : 'Apply'}
              </button>
            </div>
          </div>

          <div className="r" style={{ marginBottom: 0 }}>
            <span className="muted">Subtotal</span>
            <b data-testid="subtotal">{money(cartSubtotal)}</b>
          </div>
          <div className="r" style={{ marginBottom: 0 }}>
            <span className="muted">Delivery ({deliverySpeed === 'pickup' ? 'Hub Pickup' : 'Chuka Courier'})</span>
            <b className={deliveryFee === 0 ? 'green' : ''}>{deliveryFee === 0 ? 'Free' : money(deliveryFee)}</b>
          </div>
          <div className="r tot" style={{ marginBottom: 0 }}>
            <span>Total</span>
            <span className="price" data-testid="total" style={{ fontSize: 26 }}>{money(grandTotal)}</span>
          </div>

          <button className="btn block" onClick={pay} disabled={!cartCount || busy} style={{ height: 48 }}>
            {busy ? 'Processing…' : `Place Order — ${money(grandTotal)}`}
            <Icon name="arrow" />
          </button>

          <small className="muted" style={{ textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icon name="shield" size={14} /> OEM Warranty &amp; Easy Returns
          </small>

          {!authUser && apiOnline && (
            <Link href="/auth" className="link" style={{ textAlign: 'center', fontSize: 12 }}>
              Sign in for live M-Pesa &amp; order tracking →
            </Link>
          )}
        </aside>

        {/* Cart Recommendations */}
        {cartRecs.length > 0 && (
          <section className="pdp-section" style={{ gridColumn: '1 / -1', marginTop: 12 }}>
            <h2>Recommended For You</h2>
            <div className="rec-grid">
              {cartRecs.map((p) => (
                <div className="card rec-card" key={p.id}>
                  <Link href={`/customer/product/${p.id}`} className="imgbox">
                    <Img src={p.img} alt={p.name} />
                  </Link>
                  <b style={{ fontSize: 13 }}>{p.name}</b>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                    <span className="price green" style={{ fontSize: 13 }}>{money(p.price)}</span>
                    <button
                      className="btn sm"
                      onClick={async () => {
                        const res = await addToCart(p.id, null, { name: p.name, sub: p.sub, img: p.img, price: p.price });
                        if (!res.ok) toast(res.error || 'Could not add', true);
                        else toast(`${p.name} added to bag`);
                      }}
                    >
                      + Add
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
