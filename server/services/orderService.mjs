import crypto from 'node:crypto';
import { db, queryOne, queryAll, execute, transaction } from '../db.mjs';
import { validateCoupon, recordCouponUsage } from './couponService.mjs';
import { getPaymentProvider } from '../payments/index.mjs';
import { sendOrderConfirmationEmail, sendOrderStatusEmail } from './emailService.mjs';

/**
 * Generate unique order number e.g. AC-2026-000123
 */
function generateOrderNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `AC-${year}-${rand}`;
}

/**
 * Fetch settings for tax and shipping
 */
async function getStoreSettings() {
  const rows = await queryAll('SELECT key, value FROM settings');
  const settings = {
    enableGst: true,
    gstPercentage: 5,
    shippingFlatRate: 99,
    freeShippingThreshold: 999
  };

  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.value);
      if (r.key === 'currency_tax') {
        if (parsed.gstPercentage !== undefined) settings.gstPercentage = Number(parsed.gstPercentage);
        if (parsed.enableGst !== undefined) settings.enableGst = Boolean(parsed.enableGst);
      } else if (r.key === 'shipping') {
        if (parsed.shippingFlatRate !== undefined) settings.shippingFlatRate = Number(parsed.shippingFlatRate);
        if (parsed.freeShippingThreshold !== undefined) settings.freeShippingThreshold = Number(parsed.freeShippingThreshold);
      }
    } catch (e) {
      // ignore parse error
    }
  }
  return settings;
}

/**
 * Creates an order safely inside ONE atomic transaction
 */
export async function createOrder({
  userId = null,
  customer,
  items,
  couponCode = '',
  paymentMethod = 'UPI',
  transactionId = ''
}) {
  if (!items || !Array.isArray(items) || items.length === 0) {
    throw new Error('Order must contain at least one item');
  }

  if (!customer || !customer.name || !customer.email || !customer.phone || !customer.address) {
    throw new Error('Customer full name, email, phone, and delivery address are required');
  }

  const settings = await getStoreSettings();

  // 1. Recalculate everything from DB (NEVER trust client prices!)
  let recalculatedSubtotal = 0;
  const verifiedItems = [];

  for (const item of items) {
    const productId = item.productId || item.id;
    const qty = parseInt(item.quantity, 10) || 1;
    if (qty <= 0) continue;

    const product = await queryOne(
      'SELECT id, name, sku, price, sale_price, stock, status FROM products WHERE id = ?',
      [productId]
    );

    if (!product || product.status !== 'published') {
      throw new Error(`Product "${item.name || productId}" is not available`);
    }

    // Check stock
    if (product.stock < qty) {
      throw new Error(`Insufficient stock for "${product.name}". Available: ${product.stock}`);
    }

    // If variant specified, check variant stock & pricing if applicable
    let unitPrice = product.sale_price !== null && product.sale_price !== undefined ? product.sale_price : product.price;
    let itemSku = product.sku;

    if (item.selectedColor || item.selectedSize) {
      const variant = await queryOne(
        `SELECT id, price, stock, sku FROM product_variants 
         WHERE product_id = ? AND (color_name = ? OR ? IS NULL) AND (size = ? OR ? IS NULL)`,
        [product.id, item.selectedColor || null, item.selectedColor || null, item.selectedSize || null, item.selectedSize || null]
      );
      if (variant) {
        if (variant.price) unitPrice = variant.price;
        if (variant.sku) itemSku = variant.sku;
        if (variant.stock < qty && variant.stock > 0) {
          throw new Error(`Insufficient stock for variant ${item.selectedColor} ${item.selectedSize}`);
        }
      }
    }

    const itemTotal = unitPrice * qty;
    recalculatedSubtotal += itemTotal;

    verifiedItems.push({
      productId: product.id,
      name: product.name,
      sku: itemSku,
      unitPrice,
      quantity: qty,
      totalPrice: itemTotal,
      selectedSize: item.selectedSize || 'Standard',
      selectedColor: item.selectedColor || 'Default',
      image: item.image || 'assets/products/girl.jpg'
    });
  }

  if (verifiedItems.length === 0) {
    throw new Error('No valid items found in order');
  }

  // 2. Validate Coupon & Recalculate Discount
  let discountAmount = 0;
  let validCouponObj = null;

  if (couponCode && couponCode.trim()) {
    const couponRes = await validateCoupon({
      code: couponCode,
      cartTotal: recalculatedSubtotal,
      email: customer.email,
      userId
    });

    if (couponRes.valid) {
      discountAmount = couponRes.discountAmount;
      validCouponObj = couponRes.coupon;
    } else {
      throw new Error(couponRes.error || 'Invalid coupon code');
    }
  }

  // 3. Recalculate Shipping
  let shipping = recalculatedSubtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFlatRate;
  if (validCouponObj && validCouponObj.type === 'shipping') {
    shipping = 0;
  }

  // 4. Recalculate GST
  const taxableAmount = Math.max(0, recalculatedSubtotal - discountAmount);
  const gst = settings.enableGst ? Math.round(taxableAmount * (settings.gstPercentage / 100)) : 0;

  // 5. Total
  const finalTotal = Math.max(0, taxableAmount + shipping + gst);

  const orderId = crypto.randomUUID();
  const orderNumber = generateOrderNumber();
  const now = new Date().toISOString();

  // 6. Execute atomic creation inside ONE SQLite transaction
  return transaction(async () => {
    // A. Deduct stock for each item
    for (const item of verifiedItems) {
      await execute('UPDATE products SET stock = stock - ? WHERE id = ?', [item.quantity, item.productId]);
      // Update variant stock if variant matches
      await execute(
        `UPDATE product_variants SET stock = MAX(0, stock - ?) 
         WHERE product_id = ? AND (color_name = ? OR ? IS NULL) AND (size = ? OR ? IS NULL)`,
        [item.quantity, item.productId, item.selectedColor, item.selectedColor, item.selectedSize, item.selectedSize]
      );
    }

    // B. Payment Provider Dispatch & Duplicate UTR Check
    if (transactionId && transactionId.trim()) {
      const cleanTx = transactionId.trim().toUpperCase();
      const existingTx = await queryOne(
        'SELECT id FROM payments WHERE UPPER(transaction_id) = ?',
        [cleanTx]
      );
      if (existingTx) {
        throw new Error('This transaction reference ID (UTR) has already been used for another order');
      }
    }

    const provider = getPaymentProvider(paymentMethod);
    let paymentStatus = 'pending';
    let orderStatus = 'pending';

    if (paymentMethod === 'COD') {
      orderStatus = 'processing';
      paymentStatus = 'pending';
    } else if (paymentMethod === 'UPI') {
      orderStatus = 'pending';
      paymentStatus = transactionId ? 'awaiting_verification' : 'pending';
    }

    // C. Insert Order
    await execute(
      `INSERT INTO orders (
        id, order_number, user_id, customer_name, customer_email, customer_phone,
        shipping_address, shipping_city, shipping_state, shipping_pincode,
        subtotal, discount, coupon_code, shipping, gst, total,
        payment_method, payment_status, transaction_id, status, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        orderNumber,
        userId || null,
        customer.name,
        customer.email,
        customer.phone,
        customer.address,
        customer.city,
        customer.state,
        customer.pincode,
        recalculatedSubtotal,
        discountAmount,
        validCouponObj ? validCouponObj.code : (couponCode || null),
        shipping,
        gst,
        finalTotal,
        paymentMethod,
        paymentStatus,
        transactionId || null,
        orderStatus,
        `Order created via ${paymentMethod}`,
        now,
        now
      ]
    );

    // D. Insert Order Items
    for (const item of verifiedItems) {
      await execute(
        `INSERT INTO order_items (
          id, order_id, product_id, product_name, sku,
          unit_price, quantity, total_price, selected_size, selected_color, image_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          orderId,
          item.productId,
          item.name,
          item.sku,
          item.unitPrice,
          item.quantity,
          item.totalPrice,
          item.selectedSize,
          item.selectedColor,
          item.image
        ]
      );
    }

    // E. Insert Initial Note
    await execute(
      `INSERT INTO order_notes (id, order_id, user_id, note, is_customer_visible, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        orderId,
        userId || null,
        `Order placed via ${paymentMethod} (${paymentStatus}). Total payable: Rs. ${finalTotal}`,
        1,
        now
      ]
    );

    // F. Insert Payment Record
    await execute(
      `INSERT INTO payments (
        id, order_id, provider, method, amount, currency, status, transaction_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        orderId,
        paymentMethod.toLowerCase(),
        paymentMethod,
        finalTotal,
        paymentStatus,
        transactionId || null,
        now,
        now
      ]
    );

    // G. Record Coupon Usage
    if (validCouponObj) {
      await recordCouponUsage({
        couponId: validCouponObj.id,
        orderId,
        userId,
        email: customer.email,
        discountAmount
      });
    }

    // H. Queue Order Confirmation Email
    sendOrderConfirmationEmail({
      id: orderId,
      orderNumber,
      customerName: customer.name,
      customerEmail: customer.email,
      items: verifiedItems,
      subtotal: recalculatedSubtotal,
      discount: discountAmount,
      shipping,
      gst,
      total: finalTotal,
      paymentMethod,
      paymentStatus
    });

    return {
      id: orderId,
      orderNumber,
      customer,
      items: verifiedItems,
      subtotal: recalculatedSubtotal,
      discount: discountAmount,
      shipping,
      gst,
      total: finalTotal,
      paymentMethod,
      paymentStatus,
      status: orderStatus,
      createdAt: now
    };
  });
}

/**
 * Updates order status and automatically restores stock on cancel/refund
 */
const ALLOWED_STATUS_TRANSITIONS = {
  pending: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
  processing: ['processing', 'shipped', 'delivered', 'cancelled'],
  shipped: ['shipped', 'delivered'],
  delivered: ['delivered', 'return_requested', 'returned', 'refunded'],
  return_requested: ['return_requested', 'returned', 'refunded', 'delivered'],
  returned: ['returned', 'refunded'],
  cancelled: ['cancelled'],
  refunded: ['refunded']
};

export async function updateOrderStatus({ orderId, status, note = '', userId = null }) {
  const validStatuses = ['pending', 'processing', 'shipped', 'delivered', 'return_requested', 'returned', 'cancelled', 'refunded'];
  if (!validStatuses.includes(status)) {
    throw new Error(`Invalid order status: ${status}`);
  }

  const order = await queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) {
    throw new Error('Order not found');
  }

  const prevStatus = order.status;
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[prevStatus] || [prevStatus];
  if (!allowedNext.includes(status)) {
    throw new Error(`Cannot change order status from "${prevStatus}" to "${status}"`);
  }

  const now = new Date().toISOString();

  return transaction(async () => {
    // If transitioning to cancelled, returned, or refunded from an active status: restore stock!
    if (['cancelled', 'returned', 'refunded'].includes(status) && !['cancelled', 'returned', 'refunded'].includes(prevStatus)) {
      const items = await queryAll('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [orderId]);
      for (const item of items) {
        if (item.product_id) {
          await execute('UPDATE products SET stock = stock + ? WHERE id = ?', [item.quantity, item.product_id]);
        }
      }
    }

    // If delivered and was COD, mark payment as paid
    if (status === 'delivered' && order.payment_method === 'COD') {
      await execute("UPDATE orders SET payment_status = 'paid' WHERE id = ?", [orderId]);
      await execute("UPDATE payments SET status = 'paid', updated_at = ? WHERE order_id = ?", [now, orderId]);
    }

    // Update order
    await execute('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [status, now, orderId]);

    // Insert note
    const noteText = note || `Status changed from ${prevStatus} to ${status}`;
    await execute(
      `INSERT INTO order_notes (id, order_id, user_id, note, is_customer_visible, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), orderId, userId, noteText, 1, now]
    );

    // Send status update email
    sendOrderStatusEmail(order, status, noteText);

    return queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
  });
}
