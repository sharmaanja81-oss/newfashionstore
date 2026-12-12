import crypto from 'node:crypto';

/**
 * Cash on Delivery (COD) Provider
 */
export async function createPayment({ order, amount }) {
  const transactionId = 'COD-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  return {
    success: true,
    provider: 'cod',
    method: 'COD',
    amount,
    currency: 'INR',
    paymentStatus: 'pending',
    orderStatus: 'processing',
    transactionId,
    clientData: {
      message: 'Pay in cash or UPI when your parcel is delivered.'
    }
  };
}

export async function verifyPayment({ payment }) {
  return {
    success: true,
    status: payment.status || 'paid'
  };
}

export async function handleWebhook() {
  return { success: false, error: 'Webhooks not applicable for COD' };
}

export async function refundPayment({ payment, reason }) {
  return {
    success: true,
    status: 'refunded',
    reason
  };
}
