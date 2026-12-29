import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { palettes } from './theme';
import { CATEGORIES, COURIER, PAST_ORDERS, PRODUCTS, getProduct } from './data';
import {
  ApiError,
  adminApi,
  authApi,
  catalogApi,
  checkHealth,
  clearTokens,
  customerApi,
  getAccessToken,
  riderApi,
} from './api';
import { minorToKES, orderStatusLabel, orderStatusStep } from './format';

const Ctx = createContext(null);

export const useApp = () => useContext(Ctx);

const isUUID = (s) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

const seedToCartItem = (id, qty = 1, option = null, price) => {
  const p = getProduct(id);
  return {
    key: `${id}|${option || ''}`,
    id,
    name: p?.name || id,
    sub: p?.sub || '',
    img: p?.img || '',
    qty,
    price: price ?? (p ? p.price * 100 : 0),
    option,
  };
};

const demoCatalog = PRODUCTS.map((p) => ({
  ...p,
  price: p.price * 100,
  old: p.old ? p.old * 100 : null,
  inStock: true,
  live: false,
}));

const mapBackendProduct = (p) => {
  const avail = Number(p.available ?? 0);
  return {
    id: p.id,
    name: p.name,
    sub: [p.brand, avail > 0 ? `${avail} in stock` : 'Out of stock'].filter(Boolean).join(' · '),
    cat: p.category || 'Electronics',
    price: p.price_from ? minorToKES(p.price_from) : 0,
    old: null,
    badge: avail > 0 ? (avail <= 3 ? 'LOW STOCK' : 'IN STOCK') : 'SOLD OUT',
    rating: p.rating ? Number(p.rating.toFixed(1)) : 0,
    reviews: p.review_count ?? 0,
    img: p.image || '',
    inStock: p.in_stock ?? avail > 0,
    live: true,
  };
};

const INITIAL_CART = [
  seedToCartItem('buds', 1, null, 16900),
  seedToCartItem('gan', 1, null, 5900),
];

const INITIAL_ACTIVE_ORDER = {
  id: 'SD-4829',
  status: 'Out for Delivery',
  eta: 18,
  step: 1,
  courier: COURIER,
};

const INITIAL_INCOMING = {
  id: 'SD-4834',
  items: 2,
  pay: 250,
  pickup: 'SparkDrop Hub — Chuka Town',
  pickupDist: '0.6 km away',
  dropoff: 'Ndangani Estate, Gate B',
  dropoffMeta: '2.4 km · Est. 14 mins',
  customer: 'Jordan Njeri',
  contents: ['1× Apex X16 Pro', '1× Phone Case'],
};

const INITIAL_DELIVERY = {
  id: 'SD-4829',
  customer: 'Alex Mwangi',
  address: 'Lowland Estate, Chuka Town',
  note: 'Call on arrival · verify delivery OTP',
  contents: ['1× Pulse Pro Buds', '1× GaN 65W Bank'],
  pay: 250,
  distance: '1.6 km · 8 mins',
};

export function AppProvider({ children }) {
  const [mode, setMode] = useState('dark');
  const [role, setRole] = useState('customer'); // 'customer' (default) | 'rider' | 'admin' | 'auth'
  const [apiOnline, setApiOnline] = useState(false);
  const [liveCatalog, setLiveCatalog] = useState(false);
  const [catalog, setCatalog] = useState(demoCatalog);
  const [categories, setCategories] = useState(CATEGORIES);
  const [addresses, setAddresses] = useState([]);
  const [authUser, setAuthUser] = useState(null);

  // ---- customer ----
  const [cart, setCart] = useState(INITIAL_CART);
  const [favorites, setFavorites] = useState([]);
  const [activeOrder, setActiveOrder] = useState(INITIAL_ACTIVE_ORDER);
  const [pastOrders, setPastOrders] = useState(PAST_ORDERS);

  // ---- rider ----
  const [online, setOnlineState] = useState(true);
  const [incoming, setIncoming] = useState(INITIAL_INCOMING);
  const [delivery, setDelivery] = useState(INITIAL_DELIVERY);
  const [completed, setCompleted] = useState([
    { id: 'SD-4828', route: 'Chuka Hub → Slaughter Rd · 2.1 km', pay: 250 },
    { id: 'SD-4827', route: 'Chuka Hub → Kaanwa · 1.4 km', pay: 200 },
  ]);
  const [balance, setBalance] = useState(4850);
  const [stats, setStats] = useState({ deliveries: 9, earnings: 2150 });

  const c = palettes[mode];
  const toggleMode = useCallback(() => setMode((m) => (m === 'dark' ? 'light' : 'dark')), []);

  const refreshCart = useCallback(async () => {
    if (!getAccessToken()) return;
    try {
      const cartRes = await customerApi.getCart();
      setCart(
        (cartRes?.items || []).map((it) => ({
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
        }))
      );
    } catch {
      // keep current cart on transient error
    }
  }, []);

  const refreshFromApi = useCallback(async () => {
    const ok = await checkHealth();
    setApiOnline(ok);
    if (!ok) {
      setLiveCatalog(false);
      return;
    }

    const [prodRes, catRes] = await Promise.allSettled([
      catalogApi.listProducts({ per_page: 60 }),
      catalogApi.listCategories(),
    ]);
    if (prodRes.status === 'fulfilled' && prodRes.value?.items?.length) {
      setCatalog(prodRes.value.items.map(mapBackendProduct));
      setLiveCatalog(true);
    }
    if (catRes.status === 'fulfilled' && Array.isArray(catRes.value) && catRes.value.length) {
      setCategories(
        catRes.value.map((cat) => ({
          key: cat.name,
          label: cat.name,
          icon: 'hardware-chip-outline',
        }))
      );
    }

    if (!getAccessToken()) return;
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
        if (cartRes.status === 'fulfilled' && cartRes.value?.items) {
          setCart(
            cartRes.value.items.map((it) => ({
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
            }))
          );
        }
        if (ordersRes.status === 'fulfilled' && ordersRes.value?.items?.length) {
          const [latest, ...rest] = ordersRes.value.items;
          setActiveOrder({
            id: latest.order_number,
            status: orderStatusLabel(latest.order_status),
            eta: latest.order_status === 'delivered' ? 0 : 18,
            step: orderStatusStep(latest.order_status),
            courier: COURIER,
          });
          setPastOrders(
            rest.map((o) => ({
              id: o.order_number,
              title: `${o.item_count || 1} item(s)`,
              meta: `${new Date(o.created_at).toLocaleDateString()} · ${orderStatusLabel(o.order_status)}`,
              total: minorToKES(o.total),
              productId: 'buds',
            }))
          );
        }
      } else if (me.role === 'rider') {
        const [meRes, earnRes] = await Promise.allSettled([riderApi.me(), riderApi.earnings()]);
        if (meRes.status === 'fulfilled' && meRes.value?.availability_status) {
          setOnlineState(meRes.value.availability_status === 'available');
        }
        if (earnRes.status === 'fulfilled' && earnRes.value?.total !== undefined) {
          setBalance(minorToKES(earnRes.value.total));
        }
      } else if (me.role === 'admin') {
        adminApi.analytics(30).catch(() => null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        setAuthUser(null);
      }
    }
  }, []);

  useEffect(() => {
    refreshFromApi();
  }, [refreshFromApi]);

  const login = useCallback(
    async (email, password) => {
      try {
        const session = await authApi.login({ identifier: email, password });
        setAuthUser(session.user);
        setApiOnline(true);
        if (session.user?.role === 'admin' || session.user?.role === 'rider' || session.user?.role === 'customer') {
          setRole(session.user.role);
        }
        refreshFromApi();
        return { ok: true, user: session.user };
      } catch (err) {
        return { ok: false, error: err?.message || 'Unable to sign in' };
      }
    },
    [refreshFromApi]
  );

  const register = useCallback(async (payload) => {
    try {
      await authApi.register(payload);
      setApiOnline(true);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to register' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      clearTokens();
    }
    setAuthUser(null);
    setAddresses([]);
    setRole('auth');
  }, []);

  const createAddress = useCallback(
    async (payload) => {
      try {
        const res = await customerApi.createAddress({
          label: payload.label || 'Home',
          county: payload.county || 'Tharaka Nithi',
          town: payload.town,
          estate: payload.estate || '',
          landmark: payload.landmark || '',
          is_default: addresses.length === 0,
        });
        const list = await customerApi.listAddresses();
        setAddresses(list);
        return { ok: true, id: res.id };
      } catch (err) {
        return { ok: false, error: err?.message || 'Could not save address' };
      }
    },
    [addresses.length]
  );

  const quoteDelivery = useCallback(
    async (addressId) => {
      if (!authUser || !isUUID(addressId)) return null;
      try {
        return await customerApi.deliveryQuote(addressId);
      } catch {
        return null;
      }
    },
    [authUser]
  );

  const setOnline = useCallback(
    (v) => {
      setOnlineState(v);
      if (authUser?.role === 'rider' && apiOnline) {
        riderApi.setAvailability(v ? 'available' : 'offline').catch(() => null);
      }
    },
    [apiOnline, authUser]
  );

  const addToCart = useCallback(
    async (product, option, price, variantId) => {
      if (authUser?.role === 'customer' && apiOnline && isUUID(product.id)) {
        try {
          let vid = variantId;
          if (!isUUID(vid)) {
            const detail = await catalogApi.getProduct(product.id);
            const firstAvail = detail.variants.find((v) => v.available > 0) || detail.variants[0];
            vid = firstAvail?.id;
          }
          if (!vid) return { ok: false, error: 'No available variant found' };
          await customerApi.addCartItem(vid, 1);
          await refreshCart();
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err?.message || 'Could not add item to cart' };
        }
      }

      const key = `${variantId || product.id}|${option || ''}`;
      setCart((prev) => {
        const found = prev.find((i) => i.key === key);
        if (found) return prev.map((i) => (i.key === key ? { ...i, qty: i.qty + 1 } : i));
        return [
          ...prev,
          {
            key,
            id: product.id,
            variantId,
            name: product.name,
            sub: product.sub || '',
            img: product.img || '',
            qty: 1,
            price: price ?? product.price,
            option: option || null,
          },
        ];
      });
      return { ok: true };
    },
    [apiOnline, authUser, refreshCart]
  );

  const changeQty = useCallback(
    async (key, delta) => {
      const item = cart.find((i) => i.key === key);
      if (!item) return;
      const nextQty = item.qty + delta;

      if (authUser?.role === 'customer' && apiOnline && isUUID(item.cartItemId)) {
        try {
          if (nextQty <= 0) await customerApi.removeCartItem(item.cartItemId);
          else await customerApi.updateCartItem(item.cartItemId, nextQty);
          await refreshCart();
          return;
        } catch {
          return;
        }
      }

      setCart((prev) =>
        prev
          .map((i) => (i.key === key ? { ...i, qty: i.qty + delta } : i))
          .filter((i) => i.qty > 0)
      );
    },
    [apiOnline, authUser, cart, refreshCart]
  );

  const toggleFavorite = useCallback((id) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const cartCount = cart.reduce((n, i) => n + i.qty, 0);
  const cartTotal = cart.reduce((n, i) => n + i.qty * i.price, 0);

  const placeOrder = useCallback(
    async (input = {}) => {
      const paymentMethod = input.paymentMethod || 'mpesa';
      const hasSyncedItems = cart.some((i) => isUUID(i.cartItemId));

      if (authUser?.role === 'customer' && apiOnline && hasSyncedItems) {
        if (!input.addressId) {
          return { ok: false, error: 'Please select or add a delivery address first.' };
        }
        try {
          const idemKey = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          const order = await customerApi.createOrder(
            {
              address_id: input.addressId,
              payment_method: paymentMethod,
              coupon_code: input.couponCode?.trim() || undefined,
              phone: input.phone?.trim() || undefined,
            },
            idemKey
          );

          let mpesaMessage;
          if (paymentMethod === 'mpesa' && order?.id) {
            try {
              const stk = await customerApi.initiateMpesaStkPush(order.id, input.phone?.trim() || undefined);
              mpesaMessage = stk?.message || 'STK Push sent. Enter your M-Pesa PIN to pay.';
            } catch (stkErr) {
              mpesaMessage = stkErr?.message || 'Order created; retry M-Pesa payment from Orders.';
            }
          }

          await refreshFromApi();
          return {
            ok: true,
            orderNumber: order.order_number,
            total: minorToKES(order.total),
            mpesaMessage,
            live: true,
          };
        } catch (err) {
          return { ok: false, error: err?.message || 'Checkout failed' };
        }
      }

      const num = 4835 + pastOrders.length;
      const orderNumber = `SD-${num}`;
      setActiveOrder({ id: orderNumber, status: 'Pending Confirmation', eta: 42, step: 0, courier: COURIER });
      setCart([]);
      return {
        ok: true,
        orderNumber,
        total: cartTotal,
        mpesaMessage: paymentMethod === 'mpesa' ? 'Demo mode: sign in with live backend for real M-Pesa.' : undefined,
        live: false,
      };
    },
    [apiOnline, authUser, cart, cartTotal, pastOrders.length, refreshFromApi]
  );

  const advanceOrder = useCallback(() => {
    setActiveOrder((o) => {
      if (!o) return o;
      if (o.step === 0) return { ...o, step: 1, status: 'Out for Delivery', eta: 18 };
      if (o.step === 1) return { ...o, step: 2, status: 'Delivered', eta: 0 };
      return o;
    });
  }, []);

  const acceptDrop = useCallback(() => {
    if (delivery) return false;
    setDelivery({
      id: incoming.id,
      customer: incoming.customer,
      address: incoming.dropoff,
      note: 'Call on arrival · verify delivery OTP',
      contents: incoming.contents,
      pay: incoming.pay,
      distance: incoming.dropoffMeta.split(' · ')[0] + ' · 14 mins',
    });
    setIncoming(null);
    return true;
  }, [delivery, incoming]);

  const declineDrop = useCallback(() => setIncoming(null), []);

  const completeDelivery = useCallback(() => {
    if (!delivery) return;
    setCompleted((prev) => [
      { id: delivery.id, route: `Chuka Hub → ${delivery.address}`, pay: delivery.pay },
      ...prev,
    ]);
    setBalance((b) => b + delivery.pay);
    setStats((s) => ({ deliveries: s.deliveries + 1, earnings: s.earnings + delivery.pay }));
    setDelivery(null);
  }, [delivery]);

  const cashOut = useCallback(() => setBalance(0), []);

  const value = useMemo(
    () => ({
      c, mode, toggleMode, role, setRole,
      apiOnline, liveCatalog, catalog, categories, addresses, authUser,
      login, register, logout, refreshFromApi, refreshCart, createAddress, quoteDelivery,
      cart, cartCount, cartTotal, addToCart, changeQty, favorites, toggleFavorite,
      activeOrder, pastOrders, placeOrder, advanceOrder,
      online, setOnline, incoming, delivery, completed, balance, stats,
      acceptDrop, declineDrop, completeDelivery, cashOut,
      getProduct,
    }),
    [c, mode, toggleMode, role, apiOnline, liveCatalog, catalog, categories, addresses, authUser,
      login, register, logout, refreshFromApi, refreshCart, createAddress, quoteDelivery,
      cart, cartCount, cartTotal, addToCart, changeQty, favorites, toggleFavorite,
      activeOrder, pastOrders, placeOrder, advanceOrder, online, setOnline, incoming,
      delivery, completed, balance, stats, acceptDrop, declineDrop, completeDelivery, cashOut]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
