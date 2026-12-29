'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  AuthUser,
  BackendAddress,
  BackendProductSummary,
  adminApi,
  authApi,
  catalogApi,
  checkHealth,
  clearTokens,
  customerApi,
  resolveBearerToken,
  riderApi,
} from './api';
import { minorToKES, orderStatusLabel, orderStatusStep } from './format';
import { getSupabase } from './supabase';

/* ---------- types ---------- */
export type CatalogItem = {
  id: string;
  name: string;
  sub: string;
  cat: string;
  price: number; // KES shillings
  old: number | null;
  badge: string;
  rating: number;
  reviews: number;
  img: string;
  inStock: boolean;
  live: boolean;
};

export type CartItem = {
  key: string;
  id: string; // product id
  cartItemId?: string;
  variantId?: string;
  name: string;
  sub: string;
  img: string;
  qty: number;
  price: number; // KES shillings
  option: string | null;
};

export type CheckoutInput = {
  addressId?: string;
  paymentMethod?: 'mpesa' | 'cod';
  phone?: string;
  couponCode?: string;
};

export type CheckoutOutcome = {
  ok: boolean;
  orderId?: string;
  orderNumber?: string;
  paymentId?: string;
  total?: number;
  deliveryFee?: number;
  discount?: number;
  paymentMethod?: 'mpesa' | 'cod';
  mpesaMessage?: string;
  live?: boolean;
  error?: string;
};

export type ActiveOrder = { id: string; status: string; eta: number; step: number };
export type PastOrder = { id: string; title: string; meta: string; total: number; productId: string };
export type OrderStatus = 'Pending' | 'Ready' | 'In Transit' | 'Delivered';
export type AdminOrder = { id: string; customer: string; items: string; rider: string | null; status: OrderStatus; total: number };
export type Dispatch = {
  id: string; items: number; pay: number; pickup: string; pickupDist: string;
  dropoff: string; dropoffMeta: string; customer: string; contents: string[];
};
export type Delivery = { id: string; customer: string; address: string; note: string; contents: string[]; pay: number; distance: string };
export type Completed = { id: string; route: string; pay: number };

interface DB {
  cart: CartItem[];
  activeOrder: ActiveOrder | null;
  pastOrders: PastOrder[];
  orders: AdminOrder[];
  online: boolean;
  incoming: Dispatch | null;
  delivery: Delivery | null;
  completed: Completed[];
  balance: number;
  stats: { deliveries: number; earnings: number };
}

const mapBackendProduct = (p: BackendProductSummary): CatalogItem => {
  const priceKES = p.price_from ? minorToKES(p.price_from) : 0;
  const avail = Number(p.available ?? 0);
  return {
    id: p.id,
    name: p.name,
    sub: [p.brand, avail > 0 ? `${avail} in stock` : 'Out of stock'].filter(Boolean).join(' · '),
    cat: p.category || 'Electronics',
    price: priceKES,
    old: null,
    badge: avail > 0 ? (avail <= 3 ? 'LOW STOCK' : 'IN STOCK') : 'SOLD OUT',
    rating: p.rating ? Number(p.rating.toFixed(1)) : 0,
    reviews: p.review_count ?? 0,
    img: p.image || '',
    inStock: p.in_stock ?? avail > 0,
    live: true,
  };
};

const isUUID = (s?: string | null) =>
  !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

const emptyDB = (): DB => ({
  cart: [],
  activeOrder: null,
  pastOrders: [],
  orders: [],
  online: false,
  incoming: null,
  delivery: null,
  completed: [],
  balance: 0,
  stats: { deliveries: 0, earnings: 0 },
});

function mapAdminOrderStatus(status: string): OrderStatus {
  switch (status) {
    case 'delivered':
      return 'Delivered';
    case 'out_for_delivery':
    case 'rider_assigned':
      return 'In Transit';
    case 'ready_for_dispatch':
    case 'processing':
    case 'confirmed':
      return 'Ready';
    default:
      return 'Pending';
  }
}

export function adminKpis(orders: AdminOrder[]) {
  const totalRevenue = orders.reduce((n, o) => n + o.total, 0);
  const open = orders.filter((o) => o.status !== 'Delivered');
  const transit = orders.filter((o) => o.status === 'In Transit').length;
  return {
    revenue: totalRevenue,
    revenueDelta: '',
    activeDeliveries: open.length,
    transit,
    pickup: open.length - transit,
    avgDelivery: '—',
    onlineRiders: 0,
    totalRiders: 0,
  };
}

/* ---------- context ---------- */
type Result = { ok: boolean; value?: number | string; error?: string; code?: string };

interface AppCtx {
  db: DB;
  apiOnline: boolean;
  apiError: string | null;
  liveCatalog: boolean;
  catalog: CatalogItem[];
  categories: { key: string; label: string }[];
  addresses: BackendAddress[];
  authUser: AuthUser | null;
  login: (email: string, password: string) => Promise<Result>;
  register: (payload: { full_name: string; email: string; phone?: string; password: string }) => Promise<Result>;
  logout: () => Promise<void>;
  refreshFromApi: () => Promise<void>;
  refreshCart: () => Promise<void>;
  createAddress: (payload: { label: string; town: string; estate?: string; landmark?: string; county?: string }) => Promise<{ ok: boolean; id?: string; error?: string }>;
  quoteDelivery: (addressId: string) => Promise<{ delivery_fee: number; free: boolean } | null>;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  query: string;
  setQuery: (q: string) => void;
  adminQuery: string;
  setAdminQuery: (q: string) => void;
  toast: (msg: string, err?: boolean) => void;
  cartCount: number;
  cartSubtotal: number;
  addToCart: (
    productId: string,
    option?: string | null,
    meta?: { variantId?: string; name?: string; sub?: string; img?: string; price?: number; qty?: number },
  ) => Promise<Result>;
  changeQty: (key: string, delta: number) => Promise<void>;
  checkout: (input?: CheckoutInput) => Promise<CheckoutOutcome>;
  advanceOrder: () => void;
  setOnline: (v: boolean) => void;
  acceptDrop: () => Result;
  declineDrop: () => void;
  arrive: () => Result;
  cashOut: () => Result;
  assignOrder: (id: string, rider?: string) => void;
  dispatchNext: () => string | null;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(emptyDB);
  const ref = useRef<DB>(db);
  const update = (fn: (d: DB) => DB) => {
    ref.current = fn(ref.current);
    setDb(ref.current);
  };

  const [apiOnline, setApiOnline] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [liveCatalog, setLiveCatalog] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<{ key: string; label: string }[]>([
    { key: 'All', label: 'All Gear' },
  ]);
  const [addresses, setAddresses] = useState<BackendAddress[]>([]);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [query, setQuery] = useState('');
  const [adminQuery, setAdminQuery] = useState('');

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    if (t === 'light' || t === 'dark') setTheme(t);
  }, []);
  const toggleTheme = useCallback(() => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try { localStorage.setItem('vc-theme', next); } catch { /* ignore */ }
  }, []);

  const [toastState, setToastState] = useState({ msg: '', err: false, show: false });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((msg: string, err = false) => {
    setToastState({ msg, err, show: true });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastState((s) => ({ ...s, show: false })), 3200);
  }, []);

  const refreshCart = useCallback(async () => {
    const token = await resolveBearerToken();
    if (!token) return;
    const cartRes = await customerApi.getCart();
    update((d) => ({
      ...d,
      cart: (cartRes?.items || []).map((it) => ({
        key: it.variant_id,
        id: it.product_id,
        cartItemId: it.id,
        variantId: it.variant_id,
        name: it.name,
        sub: [it.sku, it.available > 0 ? `${it.available} left` : 'Out of stock'].filter(Boolean).join(' · '),
        img: it.image || '',
        qty: it.quantity,
        price: minorToKES(it.unit_price),
        option: Object.values(it.attributes || {}).join(' · ') || null,
      })),
    }));
  }, []);

  const refreshFromApi = useCallback(async () => {
    setApiError(null);
    const ok = await checkHealth();
    setApiOnline(ok);
    if (!ok) {
      setLiveCatalog(false);
      setApiError('Unable to reach backend API (/healthz). Ensure the Go server is running.');
      return;
    }

    // 1. Load live catalogue + categories
    const [prodRes, catRes] = await Promise.allSettled([
      catalogApi.listProducts({ per_page: 60 }),
      catalogApi.listCategories(),
    ]);
    if (prodRes.status === 'fulfilled') {
      setCatalog((prodRes.value?.items || []).map(mapBackendProduct));
      setLiveCatalog(true);
    } else {
      setLiveCatalog(false);
      setApiError(prodRes.reason instanceof Error ? prodRes.reason.message : 'Failed to load products');
    }
    if (catRes.status === 'fulfilled' && Array.isArray(catRes.value)) {
      setCategories([
        { key: 'All', label: 'All Gear' },
        ...catRes.value.map((cat) => ({ key: cat.name, label: cat.name })),
      ]);
    }

    // 2. Load authenticated user profile & role data
    const token = await resolveBearerToken();
    if (!token) {
      setAuthUser(null);
      return;
    }

    try {
      const me = await authApi.me();
      setAuthUser(me);

      if (me.role === 'customer') {
        const [cartRes, ordersRes, addrRes] = await Promise.allSettled([
          customerApi.getCart(),
          customerApi.listOrders(1, 20),
          customerApi.listAddresses(),
        ]);
        if (addrRes.status === 'fulfilled' && Array.isArray(addrRes.value)) {
          setAddresses(addrRes.value);
        }
        update((d) => {
          const next = { ...d };
          if (cartRes.status === 'fulfilled' && cartRes.value?.items) {
            next.cart = cartRes.value.items.map((it) => ({
              key: it.variant_id,
              id: it.product_id,
              cartItemId: it.id,
              variantId: it.variant_id,
              name: it.name,
              sub: [it.sku, it.available > 0 ? `${it.available} left` : 'Out of stock'].filter(Boolean).join(' · '),
              img: it.image || '',
              qty: it.quantity,
              price: minorToKES(it.unit_price),
              option: Object.values(it.attributes || {}).join(' · ') || null,
            }));
          }
          if (ordersRes.status === 'fulfilled' && ordersRes.value?.items?.length) {
            const [latest, ...rest] = ordersRes.value.items;
            next.activeOrder = {
              id: latest.order_number,
              status: orderStatusLabel(latest.order_status),
              eta: latest.order_status === 'delivered' ? 0 : 18,
              step: orderStatusStep(latest.order_status),
            };
            next.pastOrders = rest.map((o) => ({
              id: o.order_number,
              title: `${o.item_count || 1} item(s)`,
              meta: `${new Date(o.created_at).toLocaleDateString()} · ${orderStatusLabel(o.order_status)}`,
              total: minorToKES(o.total),
              productId: '',
            }));
          } else {
            next.activeOrder = null;
            next.pastOrders = [];
          }
          return next;
        });
      } else if (me.role === 'admin') {
        const ordersRes = await adminApi.listOrders(1, 50);
        update((d) => ({
          ...d,
          orders: (ordersRes?.items || []).map((o) => ({
            id: o.order_number,
            customer: o.customer?.name || 'Customer',
            items: `${o.payment_method.toUpperCase()} · ${o.payment_status}`,
            rider: null,
            status: mapAdminOrderStatus(o.order_status),
            total: minorToKES(o.total),
          })),
        }));
      } else if (me.role === 'rider') {
        const [meRes, earnRes] = await Promise.allSettled([riderApi.me(), riderApi.earnings()]);
        update((d) => {
          const next = { ...d };
          if (meRes.status === 'fulfilled' && meRes.value?.availability_status) {
            next.online = meRes.value.availability_status === 'available';
          }
          if (earnRes.status === 'fulfilled' && earnRes.value?.total !== undefined) {
            next.balance = minorToKES(earnRes.value.total);
          }
          return next;
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        setAuthUser(null);
      } else {
        setApiError(err instanceof Error ? err.message : 'Failed to load user profile');
      }
    }
  }, []);

  useEffect(() => {
    void refreshFromApi();
    const supabase = getSupabase();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        clearTokens();
        setAuthUser(null);
        setAddresses([]);
        setDb(emptyDB());
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void refreshFromApi();
      }
    });
    return () => {
      data?.subscription?.unsubscribe();
    };
  }, [refreshFromApi]);

  const login = useCallback(async (email: string, password: string): Promise<Result> => {
    try {
      const session = await authApi.login({ identifier: email, password });
      setAuthUser(session.user);
      setApiOnline(true);
      void refreshFromApi();
      return { ok: true, value: session.user.role };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign in';
      const code = err instanceof ApiError ? err.code : undefined;
      return { ok: false, error: message, code };
    }
  }, [refreshFromApi]);

  const register = useCallback(
    async (payload: { full_name: string; email: string; phone?: string; password: string }): Promise<Result> => {
      try {
        const res = await authApi.register(payload);
        setApiOnline(true);
        if (!res.verification_required && res.user?.id) {
          setAuthUser(res.user);
          void refreshFromApi();
          return { ok: true, value: 'signed_in' };
        }
        return { ok: true, value: 'verify_email' };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to create account';
        const code = err instanceof ApiError ? err.code : undefined;
        return { ok: false, error: message, code };
      }
    },
    [refreshFromApi],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAuthUser(null);
      setAddresses([]);
      setDb(emptyDB());
    }
  }, []);

  const createAddress = useCallback(
    async (payload: { label: string; town: string; estate?: string; landmark?: string; county?: string }) => {
      try {
        const res = await customerApi.createAddress({
          label: payload.label || 'Home',
          county: payload.county || 'Tharaka Nithi',
          town: payload.town,
          estate: payload.estate,
          landmark: payload.landmark,
          is_default: addresses.length === 0,
        });
        const list = await customerApi.listAddresses();
        setAddresses(list);
        return { ok: true, id: res.id };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Could not save address' };
      }
    },
    [addresses.length],
  );

  const quoteDelivery = useCallback(async (addressId: string) => {
    if (!authUser || !isUUID(addressId)) return null;
    try {
      return await customerApi.deliveryQuote(addressId);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not quote delivery fee', true);
      return null;
    }
  }, [authUser, toast]);

  /* ----- customer cart actions (no local demo fallback) ----- */
  const addToCart = useCallback(
    async (
      productId: string,
      _option?: string | null,
      meta?: { variantId?: string; name?: string; sub?: string; img?: string; price?: number; qty?: number },
    ): Promise<Result> => {
      if (!apiOnline) {
        return { ok: false, error: 'Backend API is offline. Start the Go server first.' };
      }
      if (!authUser) {
        return { ok: false, error: 'Please sign in to add items to your bag.' };
      }
      if (authUser.role !== 'customer') {
        return { ok: false, error: 'Sign in with a customer account to use the shopping bag.' };
      }
      if (!isUUID(productId)) {
        return { ok: false, error: 'Invalid product ID.' };
      }

      const qty = meta?.qty ?? 1;
      try {
        let variantId = meta?.variantId;
        if (!isUUID(variantId)) {
          const detail = await catalogApi.getProduct(productId);
          const firstAvailable = detail.variants.find((v) => v.available > 0) || detail.variants[0];
          variantId = firstAvailable?.id;
        }
        if (!variantId) {
          return { ok: false, error: 'No available variant found for this product.' };
        }
        await customerApi.addCartItem(variantId, qty);
        await refreshCart();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Could not add item to bag' };
      }
    },
    [apiOnline, authUser, refreshCart],
  );

  const changeQty = useCallback(
    async (key: string, delta: number) => {
      const item = ref.current.cart.find((i) => i.key === key);
      if (!item?.cartItemId) return;
      const nextQty = item.qty + delta;
      try {
        if (nextQty <= 0) await customerApi.removeCartItem(item.cartItemId);
        else await customerApi.updateCartItem(item.cartItemId, nextQty);
        await refreshCart();
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not update quantity', true);
      }
    },
    [refreshCart, toast],
  );

  const checkout = useCallback(
    async (input: CheckoutInput = {}): Promise<CheckoutOutcome> => {
      const cur = ref.current;
      if (!cur.cart.length) return { ok: false, error: 'Your bag is empty' };
      if (!apiOnline) return { ok: false, error: 'Backend API is offline. Start the Go server first.' };
      if (!authUser) return { ok: false, error: 'Please sign in to place an order.' };
      if (!input.addressId) return { ok: false, error: 'Please select or add a delivery address first.' };

      const paymentMethod = input.paymentMethod || 'mpesa';
      try {
        const idempotencyKey = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const order = await customerApi.createOrder(
          {
            address_id: input.addressId,
            payment_method: paymentMethod,
            coupon_code: input.couponCode?.trim() || undefined,
            phone: input.phone?.trim() || undefined,
          },
          idempotencyKey,
        );

        let mpesaMessage: string | undefined;
        let paymentId: string | undefined;
        if (paymentMethod === 'mpesa' && order?.id) {
          const stk = await customerApi.initiateMpesaStkPush(order.id, input.phone?.trim() || undefined);
          paymentId = stk?.payment_id;
          mpesaMessage = stk?.message || 'STK Push sent to your phone. Enter your M-Pesa PIN to complete.';
        }

        await refreshFromApi();
        return {
          ok: true,
          orderId: order.id,
          orderNumber: order.order_number,
          paymentId,
          total: minorToKES(order.total),
          deliveryFee: minorToKES(order.delivery_fee),
          discount: minorToKES(order.discount),
          paymentMethod,
          mpesaMessage,
          live: true,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Checkout failed' };
      }
    },
    [apiOnline, authUser, refreshFromApi],
  );

  const advanceOrder = useCallback(() => {}, []);

  const setOnline = useCallback((v: boolean) => {
    update((d) => ({ ...d, online: v }));
    if (authUser?.role === 'rider' && apiOnline) {
      riderApi.setAvailability(v ? 'available' : 'offline').catch((err) => {
        toast(err instanceof Error ? err.message : 'Could not update availability', true);
      });
    }
  }, [apiOnline, authUser, toast]);

  const acceptDrop = useCallback((): Result => ({ ok: false, error: 'Use live rider endpoints' }), []);
  const declineDrop = useCallback(() => {}, []);
  const arrive = useCallback((): Result => ({ ok: false, error: 'Use live rider endpoints' }), []);
  const cashOut = useCallback((): Result => ({ ok: false, error: 'Use live rider endpoints' }), []);
  const assignOrder = useCallback(() => {}, []);
  const dispatchNext = useCallback(() => null, []);

  const cartCount = db.cart.reduce((n, i) => n + i.qty, 0);
  const cartSubtotal = db.cart.reduce((n, i) => n + i.qty * i.price, 0);

  const value = useMemo<AppCtx>(
    () => ({
      db, apiOnline, apiError, liveCatalog, catalog, categories, addresses, authUser,
      login, register, logout, refreshFromApi, refreshCart, createAddress, quoteDelivery,
      theme, toggleTheme, query, setQuery, adminQuery, setAdminQuery, toast,
      cartCount, cartSubtotal, addToCart, changeQty, checkout, advanceOrder,
      setOnline, acceptDrop, declineDrop, arrive, cashOut, assignOrder, dispatchNext,
    }),
    [db, apiOnline, apiError, liveCatalog, catalog, categories, addresses, authUser,
      login, register, logout, refreshFromApi, refreshCart, createAddress, quoteDelivery,
      theme, toggleTheme, query, adminQuery, toast, cartCount, cartSubtotal, addToCart, changeQty,
      checkout, advanceOrder, setOnline, acceptDrop, declineDrop, arrive, cashOut, assignOrder, dispatchNext],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className={`toast${toastState.show ? ' show' : ''}${toastState.err ? ' err' : ''}`} role="status">
        {toastState.msg}
      </div>
    </Ctx.Provider>
  );
}
