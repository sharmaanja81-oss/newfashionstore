import { queryOne } from '../db.mjs';

/**
 * Fetch store UPI settings
 */
async function getUpiSettings() {
  const row = await queryOne("SELECT value FROM settings WHERE key = 'payments'");
  if (row) {
    try {
      const data = JSON.parse(row.value);
      return {
        upiId: data.upiId || 'anjalicreative@upi',
        payeeName: data.payeeName || 'Anjali Creative Collection'
      };
    } catch (e) {
      // fall back
    }
  }
  return {
    upiId: 'anjalicreative@upi',
    payeeName: 'Anjali Creative Collection'
  };
}

/**
 * Manual UPI Provider with UTR Tracking
 */
export async function createPayment({ order, amount, details = {} }) {
  const { upiId, payeeName } = await getUpiSettings();
  const transactionId = details.transactionId ? details.transactionId.trim().toUpperCase() : '';

  if (transactionId) {
    // Check for duplicate UTR
    const existing = await queryOne(
      'SELECT id, order_id FROM payments WHERE transaction_id = ?',
      [transactionId]
    );
    if (existing && existing.order_id !== order.id) {
      return {
        success: false,
        error: 'This UPI Reference ID (UTR) has already been submitted for another order.'
      };
    }
  }

  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Order ' + order.orderNumber)}`;

  return {
    success: true,
    provider: 'upi',
    method: 'UPI',
    amount,
    currency: 'INR',
    paymentStatus: transactionId ? 'awaiting_verification' : 'pending',
    orderStatus: 'pending',
    transactionId: transactionId || null,
    clientData: {
      upiId,
      payeeName,
      upiUri,
      qrNote: 'Scan with GPay, PhonePe, Paytm, or BHIM'
    }
  };
}

export async function verifyPayment({ payment, transactionId }) {
  const cleanId = (transactionId || payment.transaction_id || '').trim().toUpperCase();
  if (!cleanId || cleanId.length < 6) {
    return {
      success: false,
      error: 'Invalid UPI Transaction Reference ID (UTR).'
    };
  }

  // Check duplicate
  const existing = await queryOne(
    'SELECT id, order_id FROM payments WHERE transaction_id = ? AND id != ?',
    [cleanId, payment.id]
  );
  if (existing) {
    return {
      success: false,
      error: 'This UPI Reference ID has already been verified for another transaction.'
    };
  }

  return {
    success: true,
    status: 'paid',
    transactionId: cleanId
  };
}

export async function handleWebhook() {
  return { success: false, error: 'Webhooks not applicable for manual UPI' };
}

export async function refundPayment({ payment, reason }) {
  return {
    success: true,
    status: 'refunded',
    reason
  };
}
