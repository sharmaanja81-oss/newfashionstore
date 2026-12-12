import crypto from 'node:crypto';
import { execute } from '../db.mjs';

/**
 * Queue an email in email_outbox table
 */
export async function queueEmail({ to, subject, html, text = '', metadata = {} }) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await execute(
    `INSERT INTO email_outbox (id, to_email, subject, body_html, body_text, status, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
    [id, to, subject, html, text, JSON.stringify(metadata), createdAt]
  );

  return { id, status: 'queued' };
}

/**
 * Send order confirmation template
 */
export function sendOrderConfirmationEmail(order) {
  const subject = `Order Confirmed: ${order.orderNumber} - Anjali Creative Collection`;
  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #1E2A44; margin-top: 0;">Thank You for Your Order, ${order.customerName}!</h2>
      <p style="color: #5B6579;">We are getting your handmade fashion essentials prepared for delivery.</p>
      <div style="background: #F4F6F9; padding: 16px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; font-weight: bold; color: #1E2A44;">Order ID: ${order.orderNumber}</p>
        <p style="margin: 4px 0 0; color: #5B6579;">Payment: ${order.paymentMethod} (${order.paymentStatus})</p>
      </div>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
        <thead>
          <tr style="border-bottom: 2px solid #e2e8f0; text-align: left;">
            <th style="padding: 8px 0;">Item</th>
            <th style="padding: 8px 0; text-align: center;">Qty</th>
            <th style="padding: 8px 0; text-align: right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${order.items.map(item => `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="padding: 8px 0;">${item.name} (${item.selectedSize || 'Standard'})</td>
              <td style="padding: 8px 0; text-align: center;">${item.quantity}</td>
              <td style="padding: 8px 0; text-align: right;">Rs. ${item.totalPrice}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <div style="text-align: right; border-top: 2px solid #e2e8f0; padding-top: 12px; color: #1E2A44;">
        <p style="margin: 4px 0;">Subtotal: Rs. ${order.subtotal}</p>
        ${order.discount ? `<p style="margin: 4px 0; color: #138A3E;">Discount: -Rs. ${order.discount}</p>` : ''}
        <p style="margin: 4px 0;">Shipping: Rs. ${order.shipping}</p>
        <p style="margin: 4px 0;">GST: Rs. ${order.gst}</p>
        <h3 style="margin: 8px 0; color: #138A3E;">Total: Rs. ${order.total}</h3>
      </div>
      <p style="color: #5B6579; font-size: 13px; margin-top: 24px;">Anjali Creative Collection • Hauz Khas, New Delhi 110016</p>
    </div>
  `;

  return queueEmail({
    to: order.customerEmail,
    subject,
    html,
    text: `Order ${order.orderNumber} placed successfully. Total: Rs. ${order.total}`,
    metadata: { orderId: order.id, orderNumber: order.orderNumber }
  });
}

/**
 * Send order status update email
 */
export function sendOrderStatusEmail(order, newStatus, note = '') {
  const subject = `Order Update: ${order.orderNumber} is now ${newStatus.toUpperCase()}`;
  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #1E2A44; margin-top: 0;">Your Order Status has Been Updated!</h2>
      <p style="color: #5B6579;">Hello ${order.customer_name || order.customerName},</p>
      <p>Your order <strong>${order.order_number || order.orderNumber}</strong> status is now: <span style="background: #CFE5BB; color: #1E2A44; padding: 4px 10px; border-radius: 12px; font-weight: bold;">${newStatus.toUpperCase()}</span></p>
      ${note ? `<p style="background: #F4F6F9; padding: 12px; border-radius: 6px; color: #5B6579;">${note}</p>` : ''}
      <p style="margin-top: 24px;"><a href="${order.trackingUrl || '#'}" style="background: #1E2A44; color: #ffffff; padding: 10px 20px; text-decoration: none; border-radius: 20px; font-weight: bold;">View Order Details &rarr;</a></p>
    </div>
  `;

  return queueEmail({
    to: order.customer_email || order.customerEmail,
    subject,
    html,
    text: `Your order ${order.order_number || order.orderNumber} is now ${newStatus}.`,
    metadata: { orderId: order.id, newStatus }
  });
}
