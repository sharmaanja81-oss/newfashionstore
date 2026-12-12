/* ==========================================================================
   ANJALI CREATIVE COLLECTION - PAYMENT PROCESSING MODULE
   Isolated payment handler for UPI, COD and future Razorpay gateway integration.
   ========================================================================== */

import { getSettings } from './api.js';

/**
 * Handles UPI payment flow
 * Generates UPI payment URI and provides QR string placeholder
 */
export async function processUpiPayment({ amount, orderId, transactionId }) {
  const { data: settings } = await getSettings();
  const upiId = settings.upiId || 'anjalicreative@upi';
  const payeeName = encodeURIComponent(settings.storeName || 'Anjali Creative');
  const note = encodeURIComponent(`Order ${orderId}`);
  
  // Standard NPCI UPI URI Scheme
  const upiUri = `upi://pay?pa=${upiId}&pn=${payeeName}&am=${amount}&cu=INR&tn=${note}`;

  if (!transactionId || transactionId.trim().length < 6) {
    return {
      success: false,
      error: 'Please enter a valid UPI Reference / Transaction ID (UTR, 6-16 characters)'
    };
  }

  return {
    success: true,
    method: 'UPI',
    paymentStatus: 'Paid',
    upiId,
    upiUri,
    transactionId: transactionId.trim().toUpperCase(),
    paidAt: new Date().toISOString()
  };
}

/**
 * Handles Cash on Delivery flow
 */
export async function processCodPayment({ amount, orderId }) {
  const { data: settings } = await getSettings();
  if (!settings.enableCod) {
    return {
      success: false,
      error: 'Cash on Delivery is currently disabled'
    };
  }

  return {
    success: true,
    method: 'COD',
    paymentStatus: 'Pending on Delivery',
    transactionId: 'COD-' + Math.floor(100000 + Math.random() * 900000),
    paidAt: null
  };
}

/**
 * Future Razorpay Integration Hook
 * Ready to drop-in Razorpay Checkout script when keys are provided
 */
export async function processRazorpayPayment({ amount, orderId, customer }) {
  const { data: settings } = await getSettings();
  
  if (!settings.enableRazorpay || !settings.razorpayKeyId) {
    return {
      success: false,
      error: 'Razorpay / Online Cards is coming soon! Please pay using UPI or Cash on Delivery.'
    };
  }

  /* 
   * When backend is ready:
   * 1. Call your server: const { orderId: rzpOrderId } = await fetch('/api/razorpay/create-order', { ... })
   * 2. Initialize new window.Razorpay({ key: settings.razorpayKeyId, amount: amount * 100, order_id: rzpOrderId, ... })
   * 3. rzp.open()
   */
  return new Promise((resolve) => {
    // Placeholder simulation
    setTimeout(() => {
      resolve({
        success: false,
        error: 'Razorpay gateway integration requires live API credentials.'
      });
    }, 400);
  });
}

/**
 * Unified payment dispatcher
 */
export async function processPayment({ method, amount, orderId, transactionId, customer }) {
  switch (method) {
    case 'UPI':
      return await processUpiPayment({ amount, orderId, transactionId });
    case 'COD':
      return await processCodPayment({ amount, orderId });
    case 'RAZORPAY':
      return await processRazorpayPayment({ amount, orderId, customer });
    default:
      return { success: false, error: 'Unknown payment method selected' };
  }
}
