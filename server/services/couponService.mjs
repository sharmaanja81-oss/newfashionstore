import crypto from 'node:crypto';
import { queryOne, execute } from '../db.mjs';

/**
 * Validates a coupon code and calculates the discount amount
 */
export async function validateCoupon({ code, cartTotal = 0, email = '', userId = null }) {
  if (!code || !code.trim()) {
    return { valid: false, error: 'Please enter a coupon code' };
  }

  const cleanCode = code.trim().toUpperCase();
  const coupon = await queryOne('SELECT * FROM coupons WHERE code = ?', [cleanCode]);

  if (!coupon) {
    return { valid: false, error: 'Invalid coupon code' };
  }

  if (!coupon.active) {
    return { valid: false, error: 'This coupon is no longer active' };
  }

  // Check Expiry
  if (coupon.expiry) {
    const expiryDate = new Date(coupon.expiry);
    // End of day
    expiryDate.setHours(23, 59, 59, 999);
    if (new Date() > expiryDate) {
      return { valid: false, error: 'This coupon has expired' };
    }
  }

  // Check Minimum Order Amount
  if (coupon.min_order && cartTotal < coupon.min_order) {
    return {
      valid: false,
      error: `Coupon requires a minimum order of Rs. ${coupon.min_order}`
    };
  }

  // Check Global Usage Limit
  if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
    return { valid: false, error: 'Coupon usage limit has been reached' };
  }

  // Check Per-User Usage Limit
  if (email || userId) {
    const userUsage = await queryOne(
      `SELECT COUNT(*) as count FROM coupon_usage 
       WHERE coupon_id = ? AND (email = ? OR (user_id IS NOT NULL AND user_id = ?))`,
      [coupon.id, email || '', userId || '']
    );
    if (userUsage && userUsage.count >= (coupon.per_user_limit || 1)) {
      return {
        valid: false,
        error: 'You have already utilized this coupon code'
      };
    }
  }

  // Calculate Discount Amount
  let discountAmount = 0;
  if (coupon.type === 'percent') {
    discountAmount = Math.round((cartTotal * coupon.value) / 100);
    if (coupon.max_discount && discountAmount > coupon.max_discount) {
      discountAmount = coupon.max_discount;
    }
  } else if (coupon.type === 'flat') {
    discountAmount = Math.min(coupon.value, cartTotal);
  } else if (coupon.type === 'shipping') {
    discountAmount = 99; // Standard flat shipping
  }

  return {
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      description: coupon.description
    },
    discountAmount,
    message: `Coupon "${coupon.code}" applied! You save Rs. ${discountAmount}`
  };
}

/**
 * Record usage of a coupon
 */
export async function recordCouponUsage({ couponId, orderId, userId, email, discountAmount }) {
  await execute(
    `INSERT INTO coupon_usage (id, coupon_id, order_id, user_id, email, discount_amount, used_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      couponId,
      orderId,
      userId || null,
      email,
      discountAmount,
      new Date().toISOString()
    ]
  );

  await execute('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', [couponId]);
}
