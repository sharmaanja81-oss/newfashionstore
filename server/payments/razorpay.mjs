import { queryOne } from '../db.mjs';

/**
 * Fetch Razorpay config from store settings
 */
async function getRazorpayConfig() {
  const row = await queryOne("SELECT value FROM settings WHERE key = 'payments'");
  if (row) {
    try {
      const data = JSON.parse(row.value);
      return {
        enabled: Boolean(data.enableRazorpay),
        keyId: data.razorpayKeyId || '',
        keySecret: data.razorpayKeySecret || ''
      };
    } catch (e) {
      // fall back
    }
  }
  return { enabled: false, keyId: '', keySecret: '' };
}

/**
 * Razorpay Payment Gateway Stub (Disabled by default)
 * Ready for future live credentials without rewriting order workflows.
 */
export async function createPayment({ order, amount, customer }) {
  const config = await getRazorpayConfig();

  if (!config.enabled || !config.keyId || !config.keySecret) {
    return {
      success: false,
      error: 'Razorpay online cards & netbanking is coming soon! Please pay using UPI or Cash on Delivery.'
    };
  }

  /*
   * TODO: Live Integration Steps when live keys are provided:
   * 1. Install or invoke Razorpay REST API:
   *    const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
   *    const res = await fetch('https://api.razorpay.com/v1/orders', {
   *      method: 'POST',
   *      headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/json' },
   *      body: JSON.stringify({
   *        amount: Math.round(amount * 100), // in paise
   *        currency: 'INR',
   *        receipt: order.orderNumber,
   *        notes: { orderId: order.id }
   *      })
   *    });
   *    const rzpOrder = await res.json();
   * 2. Return clientData: { razorpayOrderId: rzpOrder.id, keyId: config.keyId }
   */
  return {
    success: false,
    error: 'Razorpay gateway is currently in test/disabled mode.'
  };
}

export async function verifyPayment({ payment, details = {} }) {
  /*
   * TODO: Verify signature:
   * const crypto = await import('node:crypto');
   * const expected = crypto.createHmac('sha256', config.keySecret)
   *   .update(`${details.razorpay_order_id}|${details.razorpay_payment_id}`)
   *   .digest('hex');
   * if (expected === details.razorpay_signature) { return { success: true, status: 'paid' }; }
   */
  return {
    success: false,
    error: 'Razorpay verification not enabled'
  };
}

export async function handleWebhook({ headers, body }) {
  // Webhook returns 501 Not Implemented until enabled
  return {
    statusCode: 501,
    success: false,
    error: 'Razorpay Webhook receiver is not yet enabled.'
  };
}

export async function refundPayment({ payment, amount, reason }) {
  return {
    success: false,
    error: 'Razorpay refund API stub'
  };
}
