'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { money } from '@/components/ui';
import { BackendOrderSummary, customerApi } from '@/lib/api';
import { minorToKES, orderStatusLabel, paymentMethodLabel } from '@/lib/format';
import { useApp } from '@/lib/store';

function OrdersContent() {
  const params = useSearchParams();
  const payParam = params?.get('pay') || '';
  const orderParam = params?.get('order') || '';

  const { authUser, apiOnline, refreshFromApi, toast } = useApp();
  const [liveOrders, setLiveOrders] = useState<BackendOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payState, setPayState] = useState<{
    id: string;
    orderId: string;
    status: string;
    receipt?: string | null;
    failure_reason?: string | null;
  } | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadLiveOrders = useCallback(async () => {
    if (!authUser) {
      setLiveOrders([]);
      setLoading(false);
      return;
    }
    if (!apiOnline) {
      setLoading(false);
      setError('Backend API is offline.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await customerApi.listOrders(1, 20);
      setLiveOrders(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [apiOnline, authUser]);

  useEffect(() => {
    void loadLiveOrders();
  }, [loadLiveOrders]);

  useEffect(() => {
    if (!payParam || !authUser || !apiOnline) return;
    let cancelled = false;
    let ticks = 0;

    const poll = async () => {
      try {
        const p = await customerApi.getPayment(payParam);
        if (cancelled) return;
        setPayState({
          id: p.id,
          orderId: p.order_id || orderParam,
          status: p.status,
          receipt: p.receipt,
          failure_reason: p.failure_reason,
        });
        if (p.status === 'paid') {
          toast(`M-Pesa payment confirmed (${p.receipt || 'Paid'})`);
          void loadLiveOrders();
          void refreshFromApi();
          return;
        }
        if (p.status === 'failed' || p.status === 'cancelled') {
          void loadLiveOrders();
          return;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to check payment status');
        }
      }
      ticks += 1;
      if (!cancelled && ticks < 20) {
        setTimeout(poll, 3000);
      }
    };

    void poll();
    return () => {
      cancelled = true;
    };
  }, [apiOnline, authUser, loadLiveOrders, orderParam, payParam, refreshFromApi, toast]);

  const retryMpesa = async (orderId: string) => {
    setRetryingId(orderId);
    try {
      const stk = await customerApi.initiateMpesaStkPush(orderId, authUser?.phone || undefined);
      toast(stk.message || 'STK Push sent to your phone');
      setPayState({ id: stk.payment_id, orderId, status: 'pending' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send STK Push', true);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <>
      <h1 className="page-title">
        Orders {liveOrders[0] ? <small className="green" style={{ fontSize: 12 }}>#{liveOrders[0].order_number}</small> : null}
      </h1>

      {payState && (
        <div
          className="card"
          style={{
            padding: 18,
            marginBottom: 18,
            borderColor:
              payState.status === 'paid'
                ? 'var(--green)'
                : payState.status === 'failed'
                  ? 'var(--danger)'
                  : 'var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'grid', gap: 4 }}>
            <b style={{ fontSize: 15 }}>
              {payState.status === 'paid'
                ? `M-Pesa Payment Confirmed · Receipt ${payState.receipt || ''}`
                : payState.status === 'failed'
                  ? 'M-Pesa Payment Not Completed'
                  : 'Waiting for M-Pesa PIN on your phone…'}
            </b>
            <small className="muted">
              {payState.status === 'paid'
                ? 'Your order is confirmed and recorded.'
                : payState.status === 'failed'
                  ? payState.failure_reason || 'The M-Pesa prompt was cancelled or timed out.'
                  : 'Check your phone for the Safaricom M-Pesa prompt. This updates automatically.'}
            </small>
          </div>
          {payState.status !== 'paid' && (
            <button
              type="button"
              className="btn sm"
              disabled={retryingId === payState.orderId}
              onClick={() => retryMpesa(payState.orderId)}
            >
              {retryingId === payState.orderId ? 'Sending…' : 'Resend M-Pesa Prompt'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="card" style={{ padding: 16, marginBottom: 16, borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
          {error}
        </div>
      )}

      {!authUser ? (
        <div className="card" style={{ padding: 28, textAlign: 'center' }}>
          <p className="muted" style={{ margin: '0 0 12px' }}>Sign in to view your orders and M-Pesa payment status.</p>
          <Link href="/auth" className="btn sm">Sign In</Link>
        </div>
      ) : loading ? (
        <div className="card" style={{ padding: 28 }}>Loading your orders…</div>
      ) : liveOrders.length === 0 ? (
        <div className="card" style={{ padding: 28, textAlign: 'center' }}>
          <p className="muted" style={{ margin: '0 0 12px' }}>You haven&apos;t placed any orders yet.</p>
          <Link href="/customer/browse" className="btn sm">Browse Electronics</Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {liveOrders.map((o) => {
            const unpaidMpesa = o.payment_method === 'mpesa' && o.payment_status !== 'paid' && o.order_status !== 'cancelled';
            return (
              <div className="card" key={o.id} style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <b style={{ fontFamily: 'var(--font-mono)', fontSize: 15 }}>#{o.order_number}</b>
                    <span className="chip">{orderStatusLabel(o.order_status)}</span>
                    <span className={`st-soft ${o.payment_status === 'paid' ? 'active' : 'paused'}`}>
                      {paymentMethodLabel(o.payment_method)} · {o.payment_status}
                    </span>
                  </div>
                  <small className="muted">
                    {new Date(o.created_at).toLocaleString()} · {o.item_count || 1} item(s)
                  </small>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <b className="price" style={{ fontSize: 16 }}>{money(minorToKES(o.total))}</b>
                  {unpaidMpesa && (
                    <button
                      type="button"
                      className="btn sm"
                      disabled={retryingId === o.id}
                      onClick={() => retryMpesa(o.id)}
                    >
                      {retryingId === o.id ? 'Sending…' : 'Pay with M-Pesa'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<div className="card" style={{ padding: 24 }}>Loading orders…</div>}>
      <OrdersContent />
    </Suspense>
  );
}
