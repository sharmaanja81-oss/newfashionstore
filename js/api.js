/* ==========================================================================
   ANJALI CREATIVE COLLECTION - UNIFIED API CLIENT LAYER
   Connects to the Node.js SQLite Backend via REST API.
   Maintains full compatibility with existing frontend calls.
   ========================================================================== */

import {
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_COUPONS,
  INITIAL_SETTINGS,
  INITIAL_ORDERS,
  INITIAL_CUSTOMERS,
  INITIAL_REVIEWS
} from './seed-data.js';

// Configuration: USE_MOCK false connects to live Node server
export const USE_MOCK = false;

const KEYS = {
  CART: 'acc_cart',
  WISHLIST: 'acc_wishlist',
  ADMIN_SESSION: 'acc_admin_session',
  CUSTOMER_SESSION: 'acc_customer_session'
};

// --------------------------------------------------------------------------
// Helper: Unified fetch with JSON parsing and credentials
// --------------------------------------------------------------------------
async function apiFetch(endpoint, options = {}) {
  try {
    const fetchOptions = {
      credentials: 'include',
      ...options,
      headers: {
        'Accept': 'application/json',
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    };

    const res = await fetch(endpoint, fetchOptions);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        ok: false,
        success: false,
        error: data.error || `HTTP error ${res.status}`,
        status: res.status
      };
    }

    return {
      ok: true,
      success: true,
      data: data.data !== undefined ? data.data : data,
      ...data
    };
  } catch (err) {
    console.warn(`[API] Network error calling ${endpoint}:`, err);
    return {
      ok: false,
      success: false,
      error: 'Network connection error. Is the server running?'
    };
  }
}

// --------------------------------------------------------------------------
// 1. PRODUCTS API
// --------------------------------------------------------------------------

export async function getProducts(filters = {}) {
  const params = new URLSearchParams();
  if (filters.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters.search) params.set('search', filters.search);
  if (filters.q) params.set('q', filters.q);
  if (filters.minPrice !== undefined && filters.minPrice !== null) params.set('minPrice', filters.minPrice);
  if (filters.maxPrice !== undefined && filters.maxPrice !== null) params.set('maxPrice', filters.maxPrice);
  if (filters.size && filters.size !== 'all') params.set('size', filters.size);
  if (filters.color) params.set('color', filters.color);
  if (filters.featured) params.set('featured', 'true');
  if (filters.isSale) params.set('isSale', 'true');
  if (filters.isNew) params.set('isNew', 'true');
  if (filters.inStock) params.set('inStock', 'true');
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.page) params.set('page', filters.page);
  if (filters.limit) params.set('limit', filters.limit);

  const qs = params.toString();
  const url = `/api/products${qs ? `?${qs}` : ''}`;
  const res = await apiFetch(url);

  if (res.ok) {
    const list = Array.isArray(res.data) ? res.data : [];
    return {
      success: true,
      ok: true,
      data: list,
      total: res.total || list.length,
      page: res.page || 1,
      totalPages: res.totalPages || 1
    };
  }

  // Fallback if offline
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function getProduct(id) {
  const res = await apiFetch(`/api/products/${encodeURIComponent(id)}`);
  if (res.ok) {
    return { success: true, ok: true, data: res.data };
  }
  return { success: false, ok: false, error: res.error || 'Product not found', data: null };
}

export async function getHangingRackProducts() {
  const res = await apiFetch('/api/products/hanging-rack');
  if (res.ok) {
    return { success: true, ok: true, data: res.data };
  }
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function createProduct(productData) {
  const res = await apiFetch('/api/admin/products', {
    method: 'POST',
    body: JSON.stringify(productData)
  });
  return res;
}

export async function updateProduct(id, productData) {
  const res = await apiFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(productData)
  });
  return res;
}

export async function deleteProduct(id) {
  const res = await apiFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  return res;
}

// --------------------------------------------------------------------------
// 2. CATEGORIES API
// --------------------------------------------------------------------------

export async function getCategories() {
  const res = await apiFetch('/api/categories');
  if (res.ok) {
    return { success: true, ok: true, data: res.data };
  }
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function saveCategory(categoryData) {
  const res = await apiFetch('/api/admin/categories', {
    method: 'POST',
    body: JSON.stringify(categoryData)
  });
  return res;
}

export async function deleteCategory(id) {
  const res = await apiFetch(`/api/admin/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  return res;
}

// --------------------------------------------------------------------------
// 3. CART API (Local state with event triggers + server order verification)
// --------------------------------------------------------------------------

function getStoredCart() {
  try {
    const raw = localStorage.getItem(KEYS.CART);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function setStoredCart(cart) {
  try {
    localStorage.setItem(KEYS.CART, JSON.stringify(cart));
  } catch (e) {}
}

export async function getCart() {
  return { success: true, ok: true, data: getStoredCart() };
}

export async function addToCart(productId, quantity = 1, options = {}) {
  const cart = getStoredCart();
  const { data: product } = await getProduct(productId);
  if (!product) {
    return { success: false, ok: false, error: 'Product not found' };
  }

  const selectedSize = options.size || (product.sizes && product.sizes[0]) || 'Standard';
  const selectedColor = options.color || (product.colors && product.colors[0]?.name) || 'Default';
  const selectedImage = options.image || (product.colors && product.colors[0]?.image) || product.images[0];
  const unitPrice = product.salePrice || product.price;

  const existingIdx = cart.findIndex(
    (item) =>
      String(item.productId) === String(productId) &&
      item.selectedSize === selectedSize &&
      item.selectedColor === selectedColor
  );

  if (existingIdx !== -1) {
    cart[existingIdx].quantity += Number(quantity);
    if (cart[existingIdx].quantity > (product.stock || 99)) {
      cart[existingIdx].quantity = product.stock || 99;
    }
  } else {
    cart.push({
      id: 'item-' + Date.now().toString(36) + Math.random().toString(36).substr(2, 3),
      productId: product.id,
      name: product.name,
      category: product.category,
      price: unitPrice,
      originalPrice: product.price,
      selectedSize,
      selectedColor,
      image: selectedImage,
      quantity: Number(quantity),
      maxStock: product.stock
    });
  }

  setStoredCart(cart);
  window.dispatchEvent(new CustomEvent('acc:cart-updated', { detail: { cart } }));
  return { success: true, ok: true, data: cart };
}

export async function updateCartItem(cartItemId, quantity) {
  let cart = getStoredCart();
  const qty = Number(quantity);
  if (qty <= 0) {
    cart = cart.filter((item) => item.id !== cartItemId);
  } else {
    const item = cart.find((i) => i.id === cartItemId);
    if (item) item.quantity = qty;
  }

  setStoredCart(cart);
  window.dispatchEvent(new CustomEvent('acc:cart-updated', { detail: { cart } }));
  return { success: true, ok: true, data: cart };
}

export async function removeFromCart(cartItemId) {
  let cart = getStoredCart().filter((item) => item.id !== cartItemId);
  setStoredCart(cart);
  window.dispatchEvent(new CustomEvent('acc:cart-updated', { detail: { cart } }));
  return { success: true, ok: true, data: cart };
}

export async function clearCart() {
  setStoredCart([]);
  window.dispatchEvent(new CustomEvent('acc:cart-updated', { detail: { cart: [] } }));
  return { success: true, ok: true };
}

// --------------------------------------------------------------------------
// 4. WISHLIST API
// --------------------------------------------------------------------------

function getStoredWishlist() {
  try {
    const raw = localStorage.getItem(KEYS.WISHLIST);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export async function getWishlist() {
  return { success: true, ok: true, data: getStoredWishlist() };
}

export async function toggleWishlist(productId) {
  let wishlist = getStoredWishlist();
  const exists = wishlist.includes(productId);
  if (exists) {
    wishlist = wishlist.filter((id) => id !== productId);
  } else {
    wishlist.push(productId);
  }
  try {
    localStorage.setItem(KEYS.WISHLIST, JSON.stringify(wishlist));
  } catch (e) {}

  window.dispatchEvent(new CustomEvent('acc:wishlist-updated', { detail: { wishlist, productId, added: !exists } }));
  return { success: true, ok: true, added: !exists, data: wishlist };
}

export async function isInWishlist(productId) {
  return getStoredWishlist().includes(productId);
}

// --------------------------------------------------------------------------
// 5. COUPONS API
// --------------------------------------------------------------------------

export async function validateCoupon(code, cartTotal = 0, email = '') {
  const res = await apiFetch('/api/coupons/validate', {
    method: 'POST',
    body: JSON.stringify({ code, cartTotal, email })
  });

  if (res.ok) {
    return {
      valid: true,
      success: true,
      ok: true,
      coupon: res.data.coupon,
      discountAmount: res.data.discountAmount,
      message: `Coupon "${res.data.coupon.code}" applied! Saved Rs. ${res.data.discountAmount}`
    };
  }

  return {
    valid: false,
    success: false,
    ok: false,
    error: res.error || 'Invalid coupon',
    message: res.error || 'Invalid coupon'
  };
}

export async function getCoupons() {
  const res = await apiFetch('/api/admin/coupons');
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function saveCoupon(couponData) {
  const res = await apiFetch('/api/admin/coupons', {
    method: 'POST',
    body: JSON.stringify(couponData)
  });
  return res;
}

export async function deleteCoupon(id) {
  const res = await apiFetch(`/api/admin/coupons/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  return res;
}

// --------------------------------------------------------------------------
// 6. ORDERS API
// --------------------------------------------------------------------------

export async function createOrder(orderData) {
  const res = await apiFetch('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      customer: orderData.customer,
      items: orderData.items,
      couponCode: orderData.couponCode || '',
      paymentMethod: orderData.paymentMethod || 'UPI',
      transactionId: orderData.transactionId || ''
    })
  });

  if (res.ok) {
    await clearCart();
    return { success: true, ok: true, data: res.data };
  }

  return { success: false, ok: false, error: res.error };
}

export async function getOrders(filters = {}) {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);

  const qs = params.toString();
  const url = `/api/admin/orders${qs ? `?${qs}` : ''}`;
  const res = await apiFetch(url);

  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function getOrder(id) {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`);
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error };
}

export async function getMyOrders() {
  const res = await apiFetch('/api/orders/my-orders');
  if (res.ok) return { success: true, ok: true, data: Array.isArray(res.data) ? res.data : [] };
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function getMyOrder(id) {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(id)}`);
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error };
}

export async function cancelMyOrder(id, reason = '') {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error };
}

export async function returnMyOrder(id, reason = '') {
  const res = await apiFetch(`/api/orders/${encodeURIComponent(id)}/return`, {
    method: 'POST',
    body: JSON.stringify({ reason })
  });
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error };
}

export async function updateOrderStatus(orderId, status, note = '') {
  const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, note })
  });
  return res;
}

export async function trackOrder(orderNumber, phone = '') {
  const qs = phone ? `?phone=${encodeURIComponent(phone)}` : '';
  const res = await apiFetch(`/api/orders/${encodeURIComponent(orderNumber)}${qs}`);
  return res;
}

// --------------------------------------------------------------------------
// 7. CUSTOMERS API
// --------------------------------------------------------------------------

export async function getCustomers() {
  const res = await apiFetch('/api/admin/customers');
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error, data: [] };
}

// --------------------------------------------------------------------------
// 8. REVIEWS API
// --------------------------------------------------------------------------

export async function getReviews(productId) {
  if (productId) {
    const res = await apiFetch(`/api/products/${encodeURIComponent(productId)}/reviews`);
    if (res.ok) return { success: true, ok: true, data: res.data };
    return { success: false, ok: false, error: res.error, data: [] };
  }

  const res = await apiFetch('/api/admin/reviews');
  if (res.ok) return { success: true, ok: true, data: res.data };
  return { success: false, ok: false, error: res.error, data: [] };
}

export async function addReview(reviewData) {
  const prodId = reviewData.productId;
  const res = await apiFetch(`/api/products/${encodeURIComponent(prodId)}/reviews`, {
    method: 'POST',
    body: JSON.stringify(reviewData)
  });
  return res;
}

export async function moderateReview(reviewId, approved = true) {
  const res = await apiFetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`, {
    method: 'PUT',
    body: JSON.stringify({ approved })
  });
  return res;
}

export async function deleteReview(reviewId) {
  const res = await apiFetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'DELETE'
  });
  return res;
}

// --------------------------------------------------------------------------
// 9. SETTINGS API
// --------------------------------------------------------------------------

export async function getSettings() {
  // First try admin settings if available, otherwise public settings
  const adminRes = await apiFetch('/api/admin/settings');
  if (adminRes.ok) return { success: true, ok: true, data: adminRes.data };

  const pubRes = await apiFetch('/api/settings/public');
  if (pubRes.ok) return { success: true, ok: true, data: pubRes.data };

  return { success: false, ok: false, data: INITIAL_SETTINGS };
}

export async function saveSettings(newSettings) {
  const res = await apiFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(newSettings)
  });
  if (res.ok) {
    window.dispatchEvent(new CustomEvent('acc:settings-updated', { detail: { settings: newSettings } }));
  }
  return res;
}

// --------------------------------------------------------------------------
// 10. AUTH & ADMIN SESSION
// --------------------------------------------------------------------------

export async function getCurrentUser() {
  const res = await apiFetch('/api/auth/me');
  if (res.ok && res.data && res.data.user) {
    localStorage.setItem(KEYS.CUSTOMER_SESSION, JSON.stringify(res.data.user));
    return res.data.user;
  }
  localStorage.removeItem(KEYS.CUSTOMER_SESSION);
  return null;
}

export async function loginUser(email, password) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
  if (res.ok && res.data && res.data.user) {
    localStorage.setItem(KEYS.CUSTOMER_SESSION, JSON.stringify(res.data.user));
    return { success: true, ok: true, data: res.data.user };
  }
  return { success: false, ok: false, error: res.error || 'Invalid email or password' };
}

export async function registerUser({ name, email, password, phone = '' }) {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password, phone })
  });
  if (res.ok && res.data && res.data.user) {
    localStorage.setItem(KEYS.CUSTOMER_SESSION, JSON.stringify(res.data.user));
    return { success: true, ok: true, data: res.data.user };
  }
  return { success: false, ok: false, error: res.error || 'Registration failed' };
}

export async function logoutUser() {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  localStorage.removeItem(KEYS.CUSTOMER_SESSION);
  localStorage.removeItem(KEYS.ADMIN_SESSION);
  return { success: true, ok: true };
}

export async function adminLogin(email, password) {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });

  if (res.ok && res.data && res.data.user && res.data.user.role === 'admin') {
    localStorage.setItem(KEYS.ADMIN_SESSION, JSON.stringify(res.data.user));
    return { success: true, ok: true, data: res.data.user };
  } else if (res.ok) {
    return { success: false, ok: false, error: 'Access denied: Admin credentials required' };
  }

  return { success: false, ok: false, error: res.error || 'Login failed' };
}

export async function adminLogout() {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  localStorage.removeItem(KEYS.ADMIN_SESSION);
  return { success: true, ok: true };
}

export async function getAdminSession() {
  const res = await apiFetch('/api/auth/me');
  if (res.ok && res.data && res.data.role === 'admin') {
    localStorage.setItem(KEYS.ADMIN_SESSION, JSON.stringify(res.data));
    return res.data;
  }
  localStorage.removeItem(KEYS.ADMIN_SESSION);
  return null;
}

export async function adminChangePassword(currentPassword, newPassword) {
  const res = await apiFetch('/api/admin/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword })
  });
  return res;
}

export async function getDashboardStats() {
  const res = await apiFetch('/api/admin/dashboard');
  if (res.ok) {
    return { success: true, ok: true, data: res.data };
  }
  return { success: false, ok: false, error: res.error };
}

// --------------------------------------------------------------------------
// 11. MEDIA UPLOAD
// --------------------------------------------------------------------------

export async function uploadMedia(file) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await apiFetch('/api/admin/media/upload', {
    method: 'POST',
    body: formData
  });
  return res;
}

// --------------------------------------------------------------------------
// 12. STOREFRONT EXTRAS (Newsletter & Contact)
// --------------------------------------------------------------------------

export async function subscribeNewsletter(email) {
  return apiFetch('/api/newsletter', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function submitContact(data) {
  return apiFetch('/api/contact', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

// --------------------------------------------------------------------------
// Global Exposure for Non-Module Scripts
// --------------------------------------------------------------------------
if (typeof window !== 'undefined') {
  window.ACC_API = {
    getProducts,
    getProduct,
    getHangingRackProducts,
    getCategories,
    getCart,
    addToCart,
    updateCartItem,
    removeFromCart,
    clearCart,
    validateCoupon,
    createOrder,
    getOrders,
    getOrder,
    trackOrder,
    getSettings,
    getDashboardStats,
    uploadMedia
  };
}
