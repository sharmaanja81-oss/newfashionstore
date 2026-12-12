import crypto from 'node:crypto';
import { queryOne, queryAll, execute } from '../db.mjs';
import { queueEmail } from '../services/emailService.mjs';

function getSettingValue(key, fallback = {}) {
  const row = queryOne('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch (e) {
    return row.value;
  }
}

export function registerStoreRoutes(router) {
  // GET /api/settings/public
  router.get('/api/settings/public', async (req, res) => {
    const general = getSettingValue('general', {
      storeName: 'Anjali Creative Collection',
      storeTagline: 'Redefine Your Everyday Style',
      supportEmail: 'care@anjalicreative.com',
      supportPhone: '+91 98765 43210'
    });
    const currencyTax = getSettingValue('currency_tax', {
      currencySymbol: 'Rs.',
      currencyCode: 'INR',
      enableGst: true,
      gstPercentage: 5
    });
    const shipping = getSettingValue('shipping', {
      shippingFlatRate: 99,
      freeShippingThreshold: 999
    });
    const payments = getSettingValue('payments', {
      enableUpi: true,
      upiId: 'anjalicreative@upi',
      payeeName: 'Anjali Creative Collection',
      enableCod: true,
      enableRazorpay: false
    });
    const homepage = getSettingValue('homepage', {
      announcementText: 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available'
    });

    return res.success({
      storeName: general.storeName || 'Anjali Creative Collection',
      storeTagline: general.storeTagline || 'Redefine Your Everyday Style',
      supportEmail: general.supportEmail || 'care@anjalicreative.com',
      supportPhone: general.supportPhone || '+91 98765 43210',
      currencySymbol: currencyTax.currencySymbol || 'Rs.',
      currencyCode: currencyTax.currencyCode || 'INR',
      enableGst: currencyTax.enableGst !== undefined ? currencyTax.enableGst : true,
      gstPercentage: currencyTax.gstPercentage || 5,
      shippingFlatRate: shipping.shippingFlatRate || 99,
      freeShippingThreshold: shipping.freeShippingThreshold || 999,
      enableUpi: payments.enableUpi !== undefined ? payments.enableUpi : true,
      upiId: payments.upiId || 'anjalicreative@upi',
      payeeName: payments.payeeName || 'Anjali Creative Collection',
      enableCod: payments.enableCod !== undefined ? payments.enableCod : true,
      enableRazorpay: Boolean(payments.enableRazorpay),
      announcementText: homepage.announcementText || 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available'
    });
  });

  // GET /api/homepage
  router.get('/api/homepage', async (req, res) => {
    const hp = getSettingValue('homepage', {
      heroTitle: 'Redefine Your Everyday Style',
      heroSubtitle: 'Discover stylish, high-quality essentials made for comfort, confidence, and everyday wear. Anjali Creative Collection brings you outfits that fit your lifestyle effortlessly.',
      heroImage: 'assets/products/girl.jpg',
      announcementText: 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available'
    });
    return res.success(hp);
  });

  // POST /api/newsletter
  router.post('/api/newsletter', async (req, res) => {
    const { email } = req.body || {};
    if (!email || !email.includes('@')) {
      return res.error('Please provide a valid email address', 400);
    }
    const cleanEmail = email.trim().toLowerCase();
    queueEmail({
      to: cleanEmail,
      subject: 'Welcome to Anjali Creative Collection',
      html: `<h2>Welcome to the inner circle!</h2><p>Use code <strong>WELCOME10</strong> for 10% off your first purchase.</p>`,
      text: 'Welcome! Use code WELCOME10 for 10% off.'
    });
    return res.success({ message: 'Subscribed successfully! Check your inbox for your welcome discount.' });
  });

  // POST /api/contact
  router.post('/api/contact', async (req, res) => {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !message) {
      return res.error('Name, email, and message are required', 400);
    }
    queueEmail({
      to: 'care@anjalicreative.com',
      subject: `[Contact Form] ${subject || 'Inquiry'} from ${name}`,
      html: `<p><strong>From:</strong> ${name} (${email})</p><p><strong>Message:</strong></p><p>${message}</p>`,
      text: `From: ${name} (${email})\nMessage: ${message}`
    });
    return res.success({ message: 'Thank you! Your message has been received. Our team will contact you within 24 hours.' });
  });

  // ------------------------------------------------------------------------
  // Cart API for Logged-In Users & Guest Merge
  // ------------------------------------------------------------------------

  // Helper to get or create cart
  function getOrCreateUserCart(userId) {
    let cart = queryOne('SELECT * FROM carts WHERE user_id = ?', [userId]);
    if (!cart) {
      const cartId = crypto.randomUUID();
      const now = new Date().toISOString();
      execute('INSERT INTO carts (id, user_id, updated_at) VALUES (?, ?, ?)', [cartId, userId, now]);
      cart = { id: cartId, user_id: userId, updated_at: now };
    }
    return cart;
  }

  // GET /api/cart
  router.get('/api/cart', async (req, res) => {
    if (!req.user) {
      return res.success({ items: [] });
    }
    const cart = getOrCreateUserCart(req.user.id);
    const items = queryAll(
      `SELECT ci.id, ci.product_id as productId, ci.quantity, ci.size as selectedSize, ci.color as selectedColor,
              p.name, p.price, p.sale_price as salePrice, p.stock as maxStock,
              COALESCE((SELECT url FROM product_images WHERE product_id = p.id LIMIT 1), 'assets/products/girl.jpg') as image
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       WHERE ci.cart_id = ?`,
      [cart.id]
    ).map((i) => ({
      ...i,
      price: i.salePrice !== null && i.salePrice !== undefined ? i.salePrice : i.price
    }));

    return res.success({ items });
  });

  // POST /api/cart/sync (Merge guest localStorage cart items into server cart on login)
  router.post('/api/cart/sync', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const { items = [] } = req.body || {};
    const cart = getOrCreateUserCart(req.user.id);

    for (const item of items) {
      const productId = item.productId || item.id;
      const qty = parseInt(item.quantity, 10) || 1;
      const size = item.selectedSize || 'Standard';
      const color = item.selectedColor || 'Default';

      const existing = queryOne(
        'SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ? AND size = ? AND color = ?',
        [cart.id, productId, size, color]
      );

      if (existing) {
        execute('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?', [qty, existing.id]);
      } else {
        execute(
          'INSERT INTO cart_items (id, cart_id, product_id, quantity, size, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [crypto.randomUUID(), cart.id, productId, qty, size, color, new Date().toISOString()]
        );
      }
    }

    return res.success({ message: 'Cart synchronized' });
  });

  // POST /api/cart/items
  router.post('/api/cart/items', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const { productId, quantity = 1, size = 'Standard', color = 'Default' } = req.body || {};
    if (!productId) return res.error('Product ID required', 400);

    const cart = getOrCreateUserCart(req.user.id);
    const qty = Math.max(1, parseInt(quantity, 10) || 1);

    const existing = queryOne(
      'SELECT id FROM cart_items WHERE cart_id = ? AND product_id = ? AND size = ? AND color = ?',
      [cart.id, productId, size, color]
    );

    if (existing) {
      execute('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?', [qty, existing.id]);
    } else {
      execute(
        'INSERT INTO cart_items (id, cart_id, product_id, quantity, size, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [crypto.randomUUID(), cart.id, productId, qty, size, color, new Date().toISOString()]
      );
    }
    return res.success({ message: 'Added to cart' });
  });

  // PATCH /api/cart/items/:id
  router.patch('/api/cart/items/:id', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const { quantity } = req.body || {};
    const qty = parseInt(quantity, 10);
    const cart = getOrCreateUserCart(req.user.id);

    if (qty <= 0) {
      execute('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [req.params.id, cart.id]);
    } else {
      execute('UPDATE cart_items SET quantity = ? WHERE id = ? AND cart_id = ?', [qty, req.params.id, cart.id]);
    }
    return res.success({ message: 'Cart updated' });
  });

  // DELETE /api/cart/items/:id
  router.delete('/api/cart/items/:id', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const cart = getOrCreateUserCart(req.user.id);
    execute('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [req.params.id, cart.id]);
    return res.success({ message: 'Item removed from cart' });
  });

  // DELETE /api/cart
  router.delete('/api/cart', async (req, res) => {
    if (!req.user) return res.error('Unauthorized', 401);
    const cart = getOrCreateUserCart(req.user.id);
    execute('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
    return res.success({ message: 'Cart cleared' });
  });
}
