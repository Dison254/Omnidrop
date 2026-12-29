/**
 * Typed REST client for the centralized Go + Gin backend (/api/v1).
 *
 * Authentication is handled directly by Supabase Auth (@supabase/supabase-js).
 * The Supabase access token is attached as `Authorization: Bearer <token>` on
 * authenticated requests to the Go backend, which verifies it via JWKS.
 *
 * Envelope convention from backend/internal/httpx/httpx.go:
 * - Success: { "data": T }
 * - Error:   { "error": { "code": string, "message": string } }
 */

import { getSupabase, isSupabaseConfigured } from './supabase';

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1').replace(/\/+$/, '');
export const API_BASE_URL = RAW_API_URL.endsWith('/api/v1') ? RAW_API_URL : `${RAW_API_URL}/api/v1`;

const HEALTH_URL = API_BASE_URL.replace(/\/api\/v1$/, '') + '/healthz';

const ACCESS_TOKEN_KEY = 'sd-access-token';
const REFRESH_TOKEN_KEY = 'sd-refresh-token';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/* ---------- token storage ---------- */
export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setTokens(accessToken: string | null, refreshToken?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    else localStorage.removeItem(ACCESS_TOKEN_KEY);

    if (refreshToken !== undefined) {
      if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      else localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearTokens(): void {
  setTokens(null, null);
}

/* ---------- shared types ---------- */
export type UserRole = 'customer' | 'rider' | 'admin';

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  status?: string;
  phone_verified?: boolean;
}

export interface AuthTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

export interface AuthSession {
  tokens?: AuthTokens;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user: AuthUser;
}

function extractTokens(data: any): { access: string | null; refresh: string | null } {
  const src = data?.tokens ?? data;
  return {
    access: src?.access_token ?? null,
    refresh: src?.refresh_token ?? null,
  };
}

export interface BackendProductSummary {
  id: string;
  name: string;
  slug: string;
  brand?: string | null;
  category?: string | null;
  status: string;
  price_from?: number | null; // KES minor units (cents)
  in_stock?: boolean;
  available: number;
  rating?: number | null;
  review_count?: number;
  image?: string | null;
  first_variant_id?: string | null;
  first_sku?: string | null;
}

export interface BackendProductVariant {
  id: string;
  sku: string;
  attributes: Record<string, string>;
  price: number; // KES minor units (cents)
  available: number;
  in_stock?: boolean;
  is_active?: boolean;
}

export interface BackendProductDetail {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  specifications?: Record<string, string> | null;
  warranty_period_days?: number;
  return_period_days?: number;
  brand?: string | null;
  category?: string | null;
  status?: string;
  variants: BackendProductVariant[];
  images: { url: string; variant_id?: string | null }[];
  rating_distribution?: Record<string, number>;
}

export interface BackendCategory {
  id: string;
  parent_id?: string | null;
  name: string;
  slug: string;
  description?: string | null;
  image_url?: string | null;
}

export interface BackendCartItem {
  id: string;
  variant_id: string;
  product_id: string;
  name: string;
  sku: string;
  attributes: Record<string, string>;
  quantity: number;
  unit_price: number; // minor units
  line_total: number; // minor units
  image?: string | null;
  price_changed: boolean;
  available: number;
  unavailable: boolean;
}

export interface BackendCart {
  id: string;
  items: BackendCartItem[];
  subtotal: number; // minor units
}

export interface BackendAddress {
  id: string;
  label: string;
  county: string;
  town: string;
  estate?: string | null;
  street?: string | null;
  building?: string | null;
  landmark?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_default: boolean;
}

export interface BackendOrderSummary {
  id: string;
  order_number: string;
  order_status: string;
  payment_status: string;
  payment_method: 'mpesa' | 'cod';
  total: number; // minor units
  item_count?: number;
  created_at: string;
  customer?: { name: string; phone?: string | null };
  town?: string;
}

export interface AdminAnalyticsSummary {
  days: number;
  total_orders: number;
  pending_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  revenue: number; // minor units
  discounts_given: number;
  cost_of_goods: number;
  rider_commissions: number;
  refunds: number;
  estimated_profit: number;
  inventory_value: number;
  low_stock_variants: number;
  note?: string;
}

export interface BackendDeliveryRow {
  id: string;
  delivery_status: string;
  order_number: string;
  order_status: string;
  town: string;
  estate?: string;
  rider?: string;
  created_at: string;
}

export interface BackendLowStockVariant {
  id: string;
  product_id?: string;
  product_name?: string;
  sku?: string;
  available: number;
  low_stock_threshold?: number;
}

export interface BackendNotification {
  id: string;
  title: string;
  message: string;
  channel: string;
  status: string;
  created_at: string;
  read_at?: string | null;
}

export interface BackendPaged<T> {
  items: T[];
  page: number;
  per_page: number;
}

/* ---------- core HTTP helper ---------- */
interface RequestOpts extends RequestInit {
  auth?: boolean;
  retry?: boolean;
  idempotencyKey?: string;
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const supabase = getSupabase();
        if (supabase) {
          const { data, error } = await supabase.auth.refreshSession();
          if (!error && data?.session?.access_token) {
            setTokens(data.session.access_token, data.session.refresh_token ?? null);
            return true;
          }
          clearTokens();
          return false;
        }
        const refresh = getRefreshToken();
        if (!refresh) return false;
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (!res.ok) {
          clearTokens();
          return false;
        }
        const json = await res.json();
        const { access, refresh: nextRefresh } = extractTokens(json?.data);
        if (access) {
          setTokens(access, nextRefresh ?? refresh);
          return true;
        }
        clearTokens();
        return false;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function resolveBearerToken(): Promise<string | null> {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token ?? null;
      if (token) {
        setTokens(token, data.session?.refresh_token ?? null);
        return token;
      }
    } catch {
      // fall through to stored token
    }
  }
  return getAccessToken();
}

export async function apiRequest<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  const { auth = false, retry = true, idempotencyKey, headers: rawHeaders, ...rest } = opts;
  const headers = new Headers(rawHeaders);
  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (auth && !headers.has('Authorization')) {
    const token = await resolveBearerToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...rest, headers });

  if (res.status === 401 && auth && retry && (await tryRefreshToken())) {
    return apiRequest<T>(path, { ...opts, retry: false });
  }

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const code = json?.error?.code || 'request_failed';
    const message = json?.error?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }

  return (json?.data !== undefined ? json.data : json) as T;
}

/* ---------- health ---------- */
export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(HEALTH_URL, { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

/* ---------- auth & profile (Supabase Auth + Go /auth/sync) ---------- */
export const authApi = {
  syncProfile: (payload: { full_name?: string; phone?: string }, accessToken?: string) =>
    apiRequest<AuthUser>('/auth/sync', {
      method: 'POST',
      auth: true,
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      body: JSON.stringify(payload),
    }),
  register: async (payload: { full_name: string; email: string; phone?: string; password: string }) => {
    const supabase = getSupabase();
    if (!supabase) {
      throw new ApiError(
        503,
        'supabase_not_configured',
        'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in next/.env.local',
      );
    }
    const emailRedirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;
    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: payload.full_name.trim(),
          ...(payload.phone ? { phone: payload.phone.trim() } : {}),
        },
      },
    });
    if (error) {
      throw new ApiError(400, error.name || 'signup_failed', error.message);
    }
    const token = data.session?.access_token;
    if (token) {
      setTokens(token, data.session?.refresh_token ?? null);
      const user = await authApi.syncProfile(
        { full_name: payload.full_name.trim(), phone: payload.phone?.trim() || undefined },
        token,
      );
      return { user, verification_required: false };
    }
    return {
      user: {
        id: data.user?.id || '',
        full_name: payload.full_name.trim(),
        email: payload.email.trim(),
        phone: payload.phone?.trim() || null,
        role: 'customer' as UserRole,
      },
      verification_required: true,
    };
  },
  login: async (payload: { identifier?: string; email?: string; password: string }) => {
    const email = (payload.email ?? payload.identifier ?? '').trim();
    const supabase = getSupabase();
    if (!supabase) {
      throw new ApiError(
        503,
        'supabase_not_configured',
        'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in next/.env.local',
      );
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: payload.password,
    });
    if (error || !data.session?.access_token) {
      const rawMsg = error?.message || 'Incorrect email or password';
      const unconfirmed = /email not confirmed/i.test(rawMsg);
      throw new ApiError(
        401,
        unconfirmed ? 'email_not_confirmed' : error?.name || 'invalid_credentials',
        unconfirmed
          ? 'Please verify your email address before signing in. Check your inbox or resend the verification link below.'
          : rawMsg,
      );
    }
    const token = data.session.access_token;
    setTokens(token, data.session.refresh_token ?? null);

    // Sync/load canonical role & profile from Go backend public.users
    const meta = (data.user?.user_metadata || {}) as Record<string, any>;
    const user = await authApi.syncProfile(
      {
        full_name: typeof meta.full_name === 'string' ? meta.full_name : undefined,
        phone: typeof meta.phone === 'string' ? meta.phone : undefined,
      },
      token,
    );
    return {
      tokens: {
        access_token: token,
        refresh_token: data.session.refresh_token,
        expires_in: data.session.expires_in,
      },
      access_token: token,
      refresh_token: data.session.refresh_token,
      user,
    } as AuthSession;
  },
  logout: async () => {
    const supabase = getSupabase();
    try {
      if (supabase) await supabase.auth.signOut();
    } finally {
      clearTokens();
    }
  },
  resendVerificationEmail: async (email: string) => {
    const supabase = getSupabase();
    if (!supabase) {
      throw new ApiError(
        503,
        'supabase_not_configured',
        'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in next/.env.local',
      );
    }
    const emailRedirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo },
    });
    if (error) {
      throw new ApiError(400, error.name || 'resend_failed', error.message);
    }
    return { sent: true };
  },
  verifyPhone: (payload: { phone: string; code: string }) =>
    apiRequest('/auth/verify-phone', { method: 'POST', body: JSON.stringify(payload) }),
  resendCode: (payload: { phone: string }) =>
    apiRequest('/auth/resend-code', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPassword: async (payload: { email: string }) => {
    const supabase = getSupabase();
    if (supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(payload.email.trim());
      if (error) throw new ApiError(400, error.name || 'recover_failed', error.message);
      return { sent: true };
    }
    return apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify(payload) });
  },
  me: () => apiRequest<AuthUser>('/me', { auth: true }),
  updateProfile: (payload: { full_name: string; email?: string; phone?: string }) =>
    apiRequest('/me', { method: 'PUT', auth: true, body: JSON.stringify(payload) }),
  isSupabaseConfigured,
};

/* ---------- public catalog ---------- */
export const catalogApi = {
  listProducts: (params?: {
    q?: string;
    category?: string;
    brand?: string;
    min_price?: number;
    max_price?: number;
    in_stock?: boolean;
    sort?: 'newest' | 'price_asc' | 'price_desc' | 'rating' | 'popular';
    page?: number;
    per_page?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
      });
    }
    const qs = sp.toString();
    return apiRequest<BackendPaged<BackendProductSummary>>(`/products${qs ? `?${qs}` : ''}`);
  },
  getProduct: (id: string) => apiRequest<BackendProductDetail>(`/products/${encodeURIComponent(id)}`),
  listCategories: () => apiRequest<BackendCategory[]>('/categories'),
  listBrands: () => apiRequest<{ id: string; name: string; logo_url?: string | null }[]>('/brands'),
};

/* ---------- customer ---------- */
export const customerApi = {
  getCart: () => apiRequest<BackendCart>('/cart', { auth: true }),
  clearCart: () => apiRequest<BackendCart>('/cart', { method: 'DELETE', auth: true }),
  addCartItem: (variant_id: string, quantity = 1) =>
    apiRequest('/cart/items', { method: 'POST', auth: true, body: JSON.stringify({ variant_id, quantity }) }),
  updateCartItem: (itemId: string, quantity: number) =>
    apiRequest(`/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'PUT',
      auth: true,
      body: JSON.stringify({ quantity }),
    }),
  removeCartItem: (itemId: string) =>
    apiRequest(`/cart/items/${encodeURIComponent(itemId)}`, { method: 'DELETE', auth: true }),

  getWishlist: () => apiRequest<any[]>('/wishlist', { auth: true }),
  addWishlistItem: (product_id: string) =>
    apiRequest('/wishlist/items', { method: 'POST', auth: true, body: JSON.stringify({ product_id }) }),
  removeWishlistItem: (id: string) =>
    apiRequest(`/wishlist/items/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
  moveWishlistToCart: (id: string, variant_id: string) =>
    apiRequest(`/wishlist/items/${encodeURIComponent(id)}/move-to-cart`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ variant_id }),
    }),

  listAddresses: () => apiRequest<BackendAddress[]>('/addresses', { auth: true }),
  createAddress: (payload: Omit<BackendAddress, 'id'>) =>
    apiRequest<{ id: string }>('/addresses', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  deleteAddress: (id: string) =>
    apiRequest(`/addresses/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),

  deliveryQuote: (addressId: string) =>
    apiRequest<{ delivery_fee: number; free: boolean }>(
      `/delivery/quote?address_id=${encodeURIComponent(addressId)}`,
      { auth: true },
    ),

  createOrder: (
    payload: { address_id: string; payment_method: 'mpesa' | 'cod'; coupon_code?: string; phone?: string },
    idempotencyKey?: string,
  ) =>
    apiRequest<any>('/orders', {
      method: 'POST',
      auth: true,
      idempotencyKey,
      body: JSON.stringify(payload),
    }),
  listOrders: (page = 1, per_page = 20) =>
    apiRequest<BackendPaged<BackendOrderSummary>>(`/orders?page=${page}&per_page=${per_page}`, { auth: true }),
  getOrder: (id: string) => apiRequest<any>(`/orders/${encodeURIComponent(id)}`, { auth: true }),
  cancelOrder: (id: string, reason: string) =>
    apiRequest(`/orders/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ reason }),
    }),
  getOrderTracking: (id: string) =>
    apiRequest<any>(`/orders/${encodeURIComponent(id)}/tracking`, { auth: true }),

  initiateMpesaStkPush: (order_id: string, phone?: string) =>
    apiRequest<{ payment_id: string; status: string; message: string }>('/payments/mpesa/stk-push', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ order_id, phone }),
    }),
  getPayment: (id: string) => apiRequest<any>(`/payments/${encodeURIComponent(id)}`, { auth: true }),

  listNotifications: () => apiRequest<BackendNotification[]>('/notifications', { auth: true }),
  markNotificationRead: (id: string) =>
    apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', auth: true }),
};

/* ---------- rider ---------- */
export const riderApi = {
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    vehicle_type: string;
  }) => apiRequest('/rider/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => apiRequest<any>('/rider/me', { auth: true }),
  setAvailability: (status: 'available' | 'busy' | 'offline') =>
    apiRequest('/rider/availability', { method: 'PUT', auth: true, body: JSON.stringify({ status }) }),
  listDeliveries: () => apiRequest<any[]>('/rider/deliveries', { auth: true }),
  acceptDelivery: (id: string) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/accept`, { method: 'POST', auth: true }),
  rejectDelivery: (id: string, reason?: string) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ reason: reason || '' }),
    }),
  dispatchDelivery: (id: string) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/dispatch`, { method: 'POST', auth: true }),
  sendLocation: (id: string, latitude: number, longitude: number) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/location`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ latitude, longitude }),
    }),
  recordCod: (id: string, amount_collected: number) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/cod`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ amount_collected }),
    }),
  verifyOtp: (id: string, otp: string) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/verify-otp`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ otp }),
    }),
  earnings: () => apiRequest<any>('/rider/earnings', { auth: true }),
};

/* ---------- admin ---------- */
export const adminApi = {
  analytics: (days = 30) =>
    apiRequest<AdminAnalyticsSummary>(`/admin/analytics/summary?days=${days}`, { auth: true }),
  listOrders: (page = 1, per_page = 50) =>
    apiRequest<BackendPaged<BackendOrderSummary>>(
      `/admin/orders?page=${page}&per_page=${per_page}`,
      { auth: true },
    ),
  getOrder: (id: string) => apiRequest<any>(`/admin/orders/${encodeURIComponent(id)}`, { auth: true }),
  updateOrderStatus: (
    id: string,
    status: 'confirmed' | 'processing' | 'ready_for_dispatch' | 'cancelled',
    notes = '',
  ) =>
    apiRequest(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status, notes }),
    }),
  listProducts: () => apiRequest<BackendPaged<BackendProductSummary>>('/admin/products?per_page=60', { auth: true }),
  createProduct: (payload: {
    category_id?: string;
    category_name?: string;
    brand_id?: string;
    brand_name?: string;
    name: string;
    slug?: string;
    description?: string;
    specifications?: Record<string, string>;
    warranty_period_days?: number;
    return_period_days?: number;
    status?: 'draft' | 'published';
    image_urls?: string[];
    variant?: {
      sku: string;
      attributes?: Record<string, string>;
      price: number; // minor units (KES cents)
      cost_price?: number; // minor units (KES cents)
      stock_quantity?: number;
      low_stock_threshold?: number;
    };
  }) =>
    apiRequest<{ id: string; slug: string; status: string; variant_id?: string }>('/admin/products', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    }),
  archiveProduct: (id: string) =>
    apiRequest(`/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
  addProductImage: (id: string, payload: { image_url: string; variant_id?: string; display_order?: number }) =>
    apiRequest(`/admin/products/${encodeURIComponent(id)}/images`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    }),
  createVariant: (
    productId: string,
    payload: {
      sku: string;
      attributes?: Record<string, string>;
      price: number;
      cost_price?: number;
      stock_quantity?: number;
      low_stock_threshold?: number;
    },
  ) =>
    apiRequest<{ id: string }>(`/admin/products/${encodeURIComponent(productId)}/variants`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    }),
  adjustStock: (
    variantId: string,
    delta: number,
    kind: 'stock_received' | 'stock_adjustment' | 'stock_returned',
  ) =>
    apiRequest(`/admin/variants/${encodeURIComponent(variantId)}/stock`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ delta, kind }),
    }),
  createCategory: (payload: { name: string; slug: string; parent_id?: string }) =>
    apiRequest<{ id: string }>('/admin/categories', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  createBrand: (payload: { name: string }) =>
    apiRequest<{ id: string }>('/admin/brands', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  lowStock: () => apiRequest<BackendLowStockVariant[]>('/admin/inventory/low-stock', { auth: true }),
  listDeliveries: (status = '') =>
    apiRequest<BackendDeliveryRow[]>(
      `/admin/deliveries${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { auth: true },
    ),
  deliverySuggestions: (deliveryId: string) =>
    apiRequest<any[]>(`/admin/deliveries/${encodeURIComponent(deliveryId)}/suggestions`, { auth: true }),
  assignDelivery: (deliveryId: string, rider_id: string) =>
    apiRequest(`/admin/deliveries/${encodeURIComponent(deliveryId)}/assign`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ rider_id }),
    }),
  listRiders: () => apiRequest<any[]>('/admin/riders', { auth: true }),
  approveRider: (id: string, status: 'approved' | 'rejected') =>
    apiRequest(`/admin/riders/${encodeURIComponent(id)}/approval`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status }),
    }),
  listZones: () => apiRequest<any[]>('/admin/delivery-zones', { auth: true }),
  listPayments: () => apiRequest<any[]>('/admin/payments', { auth: true }),
  reconcilePayment: (id: string, payload: { receipt?: string; status?: string }) =>
    apiRequest(`/admin/payments/${encodeURIComponent(id)}/reconcile`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify(payload),
    }),
  listUsers: () => apiRequest<AuthUser[]>('/admin/users', { auth: true }),
  listReviews: (status = '') =>
    apiRequest<any[]>(`/admin/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
  moderateReview: (id: string, status: 'visible' | 'hidden') =>
    apiRequest(`/admin/reviews/${encodeURIComponent(id)}/moderate`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status }),
    }),
  listAfterSales: (status = '') =>
    apiRequest<any[]>(`/admin/after-sales${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
  decideAfterSales: (
    id: string,
    status: 'under_review' | 'approved' | 'rejected' | 'awaiting_collection' | 'processing',
    admin_notes = '',
  ) =>
    apiRequest(`/admin/after-sales/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status, admin_notes }),
    }),
  resolveAfterSales: (id: string, status: 'resolved' | 'closed', admin_notes = '') =>
    apiRequest(`/admin/after-sales/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status, admin_notes }),
    }),
  listCoupons: () => apiRequest<any[]>('/admin/coupons', { auth: true }),
  createCoupon: (payload: {
    code: string;
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    minimum_order_amount?: number;
    maximum_discount?: number | null;
    usage_limit?: number | null;
    starts_at?: string | null;
    expires_at?: string | null;
    is_active?: boolean;
  }) => apiRequest('/admin/coupons', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  deactivateCoupon: (id: string) =>
    apiRequest(`/admin/coupons/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
  listSupportConversations: (status = '') =>
    apiRequest<any[]>(
      `/admin/support/conversations${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { auth: true },
    ),
  assignSupportConversation: (id: string) =>
    apiRequest(`/admin/support/conversations/${encodeURIComponent(id)}/assign`, {
      method: 'POST',
      auth: true,
    }),
};

/* ---------- reviews, after-sales, coupons, support (PRD modules 11-14) ---------- */
export const reviewsApi = {
  listForProduct: (productId: string) =>
    apiRequest<{
      average_rating: number;
      total_reviews: number;
      distribution: Record<string, number>;
      items: any[];
    }>(`/products/${encodeURIComponent(productId)}/reviews`),
  create: (payload: { order_item_id: string; rating: number; comment?: string }) =>
    apiRequest('/reviews', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  update: (id: string, payload: { rating: number; comment?: string }) =>
    apiRequest(`/reviews/${encodeURIComponent(id)}`, { method: 'PUT', auth: true, body: JSON.stringify(payload) }),
  remove: (id: string) =>
    apiRequest(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
};

export const afterSalesApi = {
  create: (payload: {
    order_item_id: string;
    request_type: 'return' | 'replacement' | 'refund' | 'warranty' | 'repair';
    reason: string;
    description?: string;
    attachments?: string[];
  }) => apiRequest('/after-sales', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  list: () => apiRequest<any[]>('/after-sales', { auth: true }),
  get: (id: string) => apiRequest<any>(`/after-sales/${encodeURIComponent(id)}`, { auth: true }),
  listWarranties: () => apiRequest<any[]>('/warranties', { auth: true }),
};

export const couponsApi = {
  validate: (code: string) =>
    apiRequest<any>(`/coupons/validate?code=${encodeURIComponent(code)}`, { auth: true }),
};

export const supportApi = {
  createConversation: () =>
    apiRequest<any>('/support/conversations', { method: 'POST', auth: true }),
  listConversations: () => apiRequest<any[]>('/support/conversations', { auth: true }),
  listMessages: (conversationId: string) =>
    apiRequest<any[]>(`/support/conversations/${encodeURIComponent(conversationId)}/messages`, {
      auth: true,
    }),
  sendMessage: (conversationId: string, message: string) =>
    apiRequest(`/support/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ message }),
    }),
};
