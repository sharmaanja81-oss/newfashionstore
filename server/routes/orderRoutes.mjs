import { queryOne, queryAll } from '../db.mjs';
import { createOrder, updateOrderStatus } from '../services/orderService.mjs';
import { rateLimit } from '../auth.mjs';

export async function formatOrder(order) {
  if (!order) return null;
  const items = (await queryAll('SELECT * FROM order_items WHERE order_id = ?', [order.id])).map((i) => ({
    id: i.id,
    productId: i.product_id,
    name: i.product_name,
    sku: i.sku,
    price: i.unit_price,
    quantity: i.quantity,
    total: i.total_price,
    selectedSize: i.selected_size,
    selectedColor: i.selected_color,
    image: i.image_url
  }));

  const notes = await queryAll(
    'SELECT note, is_customer_visible, created_at FROM order_notes WHERE order_id = ? ORDER BY created_at ASC',
    [order.id]
  );

  return {
    id: order.id,
    orderNumber: order.order_number,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    customer: {
      name: order.customer_name,
      email: order.customer_email,
      phone: order.customer_phone,
      address: order.shipping_address,
      city: order.shipping_city,
      state: order.shipping_state,
      pincode: order.shipping_pincode
    },
    items,
    subtotal: order.subtotal,
    discount: order.discount,
    couponCode: order.coupon_code || '',
    shipping: order.shipping,
    gst: order.gst,
    total: order.total,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    transactionId: order.transaction_id || '',
    status: order.status,
    statusHistory: notes.map((n) => ({
      status: order.status,
      time: n.created_at,
      note: n.note
    }))
  };
}

export function registerOrderRoutes(router) {
  // POST /api/orders (Place new order — requires authenticated customer/user)
  router.post('/api/orders', async (req, res) => {
    if (!req.user) {
      return res.error('Authentication required. Please sign in to place an order.', 401);
    }

    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    if (!rateLimit(`checkout:${ip}`, 20, 60)) {
      return res.error('Too many checkout requests. Please wait a moment.', 429);
    }

    const { customer, items, couponCode, paymentMethod, transactionId } = req.body || {};

    try {
      const order = await createOrder({
        userId: req.user.id,
        customer,
        items,
        couponCode,
        paymentMethod: paymentMethod || 'UPI',
        transactionId: transactionId || ''
      });
      return res.success(order);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  // GET /api/orders/my-orders (Customer's own orders)
  router.get('/api/orders/my-orders', async (req, res) => {
    if (!req.user) {
      return res.error('Unauthorized', 401);
    }
    const orders = await queryAll(
      `SELECT * FROM orders 
       WHERE user_id = ? OR customer_email = ? 
       ORDER BY created_at DESC`,
      [req.user.id, req.user.email]
    );
    return res.success(await Promise.all(orders.map(formatOrder)));
  });

  // GET /api/orders/:orderNumber (Order lookup & tracking)
  router.get('/api/orders/:orderNumber', async (req, res) => {
    const param = req.params.orderNumber;
    const phone = req.query.phone ? req.query.phone.trim() : null;

    let order = await queryOne(
      'SELECT * FROM orders WHERE order_number = ? OR id = ?',
      [param, param]
    );

    if (!order) {
      return res.error('Order not found', 404);
    }

    if (phone) {
      const cleanReqPhone = phone.replace(/\D/g, '');
      const cleanOrderPhone = (order.customer_phone || '').replace(/\D/g, '');
      if (cleanReqPhone && cleanOrderPhone && !cleanOrderPhone.endsWith(cleanReqPhone)) {
        return res.error('Phone number does not match order record', 403);
      }
    }

    return res.success(await formatOrder(order));
  });

  // POST /api/orders/:id/cancel (Customer cancels pending/processing order)
  router.post('/api/orders/:id/cancel', async (req, res) => {
    if (!req.user) {
      return res.error('Unauthorized', 401);
    }

    const order = await queryOne(
      'SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND (user_id = ? OR LOWER(customer_email) = LOWER(?))',
      [req.params.id, req.params.id, req.user.id, req.user.email]
    );
    if (!order) {
      return res.error('Order not found', 404);
    }
    if (!['pending', 'processing'].includes(order.status)) {
      return res.error(`Order cannot be cancelled once it is ${order.status}`, 400);
    }

    try {
      const updated = await updateOrderStatus({
        orderId: order.id,
        status: 'cancelled',
        note: (req.body && req.body.reason) || 'Cancelled by customer',
        userId: req.user.id
      });
      return res.success(updated);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  // POST /api/orders/:id/return (Customer requests return for delivered order)
  router.post('/api/orders/:id/return', async (req, res) => {
    if (!req.user) {
      return res.error('Unauthorized', 401);
    }

    const order = await queryOne(
      'SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND (user_id = ? OR LOWER(customer_email) = LOWER(?))',
      [req.params.id, req.params.id, req.user.id, req.user.email]
    );
    if (!order) {
      return res.error('Order not found', 404);
    }
    if (order.status !== 'delivered') {
      return res.error('Return can only be requested for delivered orders', 400);
    }

    try {
      const updated = await updateOrderStatus({
        orderId: order.id,
        status: 'return_requested',
        note: (req.body && req.body.reason) || 'Return requested by customer',
        userId: req.user.id
      });
      return res.success(updated);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });
}
