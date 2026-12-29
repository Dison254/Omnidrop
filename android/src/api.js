// REST client for the centralized Go + Gin backend (/api/v1).
// Mirrors next/lib/api.ts and backend/internal/router/router.go.

import { API_BASE_URL, HEALTH_URL } from './config';

let accessToken = null;
let refreshToken = null;
let refreshPromise = null;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function setTokens(access, refresh) {
  accessToken = access || null;
  if (refresh !== undefined) refreshToken = refresh || null;
}

export function clearTokens() {
  accessToken = null;
  refreshToken = null;
}

export function getAccessToken() {
  return accessToken;
}

function extractTokens(data) {
  const src = data?.tokens ?? data;
  return {
    access: src?.access_token ?? null,
    refresh: src?.refresh_token ?? null,
  };
}

async function tryRefresh() {
  if (!refreshToken) return false;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!res.ok) {
          clearTokens();
          return false;
        }
        const json = await res.json();
        const { access, refresh: nextRefresh } = extractTokens(json?.data);
        if (access) {
          setTokens(access, nextRefresh ?? refreshToken);
          return true;
        }
        clearTokens();
        return false;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest(path, opts = {}) {
  const { auth = false, retry = true, idempotencyKey, headers: rawHeaders = {}, ...rest } = opts;
  const headers = { ...rawHeaders };
  if (rest.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...rest, headers });
  if (res.status === 401 && auth && retry && (await tryRefresh())) {
    return apiRequest(path, { ...opts, retry: false });
  }

  const text = await res.text();
  let json = null;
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

  return json?.data !== undefined ? json.data : json;
}

export async function checkHealth() {
  try {
    const res = await fetch(HEALTH_URL);
    return res.ok;
  } catch {
    return false;
  }
}

export const authApi = {
  register: (payload) =>
    apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: async (payload) => {
    const identifier = String(payload?.identifier ?? payload?.email ?? '').trim();
    const session = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password: payload?.password }),
    });
    const { access, refresh } = extractTokens(session);
    if (access) {
      setTokens(access, refresh);
    }
    return session;
  },
  logout: async () => {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } finally {
      clearTokens();
    }
  },
  me: () => apiRequest('/me', { auth: true }),
  updateProfile: (payload) =>
    apiRequest('/me', { method: 'PUT', auth: true, body: JSON.stringify(payload) }),
};

export const catalogApi = {
  listProducts: (params = {}) => {
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    return apiRequest(`/products${qs ? `?${qs}` : ''}`);
  },
  getProduct: (id) => apiRequest(`/products/${encodeURIComponent(id)}`),
  listCategories: () => apiRequest('/categories'),
  listBrands: () => apiRequest('/brands'),
};

export const customerApi = {
  getCart: () => apiRequest('/cart', { auth: true }),
  addCartItem: (variant_id, quantity = 1) =>
    apiRequest('/cart/items', { method: 'POST', auth: true, body: JSON.stringify({ variant_id, quantity }) }),
  updateCartItem: (itemId, quantity) =>
    apiRequest(`/cart/items/${encodeURIComponent(itemId)}`, { method: 'PUT', auth: true, body: JSON.stringify({ quantity }) }),
  removeCartItem: (itemId) =>
    apiRequest(`/cart/items/${encodeURIComponent(itemId)}`, { method: 'DELETE', auth: true }),
  listAddresses: () => apiRequest('/addresses', { auth: true }),
  createAddress: (payload) =>
    apiRequest('/addresses', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  deliveryQuote: (addressId) =>
    apiRequest(`/delivery/quote?address_id=${encodeURIComponent(addressId)}`, { auth: true }),
  createOrder: (payload, idempotencyKey) =>
    apiRequest('/orders', { method: 'POST', auth: true, idempotencyKey, body: JSON.stringify(payload) }),
  listOrders: (page = 1, per_page = 20) =>
    apiRequest(`/orders?page=${page}&per_page=${per_page}`, { auth: true }),
  getOrder: (id) => apiRequest(`/orders/${encodeURIComponent(id)}`, { auth: true }),
  getOrderTracking: (id) => apiRequest(`/orders/${encodeURIComponent(id)}/tracking`, { auth: true }),
  initiateMpesaStkPush: (order_id, phone) =>
    apiRequest('/payments/mpesa/stk-push', { method: 'POST', auth: true, body: JSON.stringify({ order_id, phone }) }),
  listNotifications: () => apiRequest('/notifications', { auth: true }),
};

export const riderApi = {
  register: (payload) =>
    apiRequest('/rider/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => apiRequest('/rider/me', { auth: true }),
  setAvailability: (status) =>
    apiRequest('/rider/availability', { method: 'PUT', auth: true, body: JSON.stringify({ status }) }),
  listDeliveries: () => apiRequest('/rider/deliveries', { auth: true }),
  acceptDelivery: (id) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/accept`, { method: 'POST', auth: true }),
  rejectDelivery: (id, reason = '') =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ reason }),
    }),
  dispatchDelivery: (id) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/dispatch`, { method: 'POST', auth: true }),
  sendLocation: (id, latitude, longitude) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/location`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ latitude, longitude }),
    }),
  recordCod: (id, amount_collected) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/cod`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ amount_collected }),
    }),
  verifyOtp: (id, otp) =>
    apiRequest(`/rider/deliveries/${encodeURIComponent(id)}/verify-otp`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ otp }),
    }),
  earnings: () => apiRequest('/rider/earnings', { auth: true }),
};

export const adminApi = {
  analytics: (days = 30) => apiRequest(`/admin/analytics/summary?days=${days}`, { auth: true }),
  listOrders: (page = 1, per_page = 50) =>
    apiRequest(`/admin/orders?page=${page}&per_page=${per_page}`, { auth: true }),
  updateOrderStatus: (id, status, notes = '') =>
    apiRequest(`/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ status, notes }),
    }),
  listDeliveries: (status = '') =>
    apiRequest(`/admin/deliveries${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
  assignDelivery: (deliveryId, rider_id) =>
    apiRequest(`/admin/deliveries/${encodeURIComponent(deliveryId)}/assign`, {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ rider_id }),
    }),
  listRiders: () => apiRequest('/admin/riders', { auth: true }),
  lowStock: () => apiRequest('/admin/inventory/low-stock', { auth: true }),
  listReviews: (status = '') =>
    apiRequest(`/admin/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
  moderateReview: (id, status) =>
    apiRequest(`/admin/reviews/${encodeURIComponent(id)}/moderate`, {
      method: 'POST', auth: true, body: JSON.stringify({ status }),
    }),
  listAfterSales: (status = '') =>
    apiRequest(`/admin/after-sales${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
  decideAfterSales: (id, status, admin_notes = '') =>
    apiRequest(`/admin/after-sales/${encodeURIComponent(id)}/decision`, {
      method: 'POST', auth: true, body: JSON.stringify({ status, admin_notes }),
    }),
  resolveAfterSales: (id, status, admin_notes = '') =>
    apiRequest(`/admin/after-sales/${encodeURIComponent(id)}/resolve`, {
      method: 'POST', auth: true, body: JSON.stringify({ status, admin_notes }),
    }),
  listCoupons: () => apiRequest('/admin/coupons', { auth: true }),
  createCoupon: (payload) =>
    apiRequest('/admin/coupons', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  listSupportConversations: (status = '') =>
    apiRequest(`/admin/support/conversations${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true }),
};

export const reviewsApi = {
  listForProduct: (productId) => apiRequest(`/products/${encodeURIComponent(productId)}/reviews`),
  create: (payload) => apiRequest('/reviews', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  update: (id, payload) => apiRequest(`/reviews/${encodeURIComponent(id)}`, { method: 'PUT', auth: true, body: JSON.stringify(payload) }),
  remove: (id) => apiRequest(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true }),
};

export const afterSalesApi = {
  create: (payload) => apiRequest('/after-sales', { method: 'POST', auth: true, body: JSON.stringify(payload) }),
  list: () => apiRequest('/after-sales', { auth: true }),
  get: (id) => apiRequest(`/after-sales/${encodeURIComponent(id)}`, { auth: true }),
  listWarranties: () => apiRequest('/warranties', { auth: true }),
};

export const couponsApi = {
  validate: (code) => apiRequest(`/coupons/validate?code=${encodeURIComponent(code)}`, { auth: true }),
};

export const supportApi = {
  createConversation: () => apiRequest('/support/conversations', { method: 'POST', auth: true }),
  listConversations: () => apiRequest('/support/conversations', { auth: true }),
  listMessages: (id) => apiRequest(`/support/conversations/${encodeURIComponent(id)}/messages`, { auth: true }),
  sendMessage: (id, message) =>
    apiRequest(`/support/conversations/${encodeURIComponent(id)}/messages`, {
      method: 'POST', auth: true, body: JSON.stringify({ message }),
    }),
};
