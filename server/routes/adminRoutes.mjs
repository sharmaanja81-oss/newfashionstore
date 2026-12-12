import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.mjs';
import { db, queryOne, queryAll, execute, transaction } from '../db.mjs';
import { formatProduct } from './productRoutes.mjs';
import { formatOrder } from './orderRoutes.mjs';
import { updateOrderStatus } from '../services/orderService.mjs';
import { saveUploadedFile, deleteMediaByIdOrPath } from '../services/mediaService.mjs';
import { logAudit } from '../services/auditService.mjs';
import { hashPassword, verifyPassword, rateLimit } from '../auth.mjs';

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.error('Forbidden: Admin privilege required', 403);
  }
  next();
}

// Sync product variants (size x color) with the requested lists.
// Existing combinations keep their stock; removed ones are deleted; new ones are created.
async function syncVariants(productId, sku, basePrice, stock, sizes, colors, fallbackImage) {
  const sizeList = Array.isArray(sizes) && sizes.length > 0 ? sizes.map(String) : ['Standard'];
  const colorList =
    Array.isArray(colors) && colors.length > 0
      ? colors.map((c) => (typeof c === 'string' ? { name: c, hex: '#1E2A44' } : c))
      : [{ name: 'Default', hex: '#1E2A44' }];

  const existing = await queryAll('SELECT * FROM product_variants WHERE product_id = ?', [productId]);
  const wanted = new Set();

  for (const col of colorList) {
    for (const size of sizeList) {
      const key = `${size}||${col.name}`;
      wanted.add(key);
      const found = existing.find((v) => `${v.size}||${v.color_name}` === key);
      const img = col.image || (found && found.image_url) || fallbackImage || null;
      if (found) {
        await execute('UPDATE product_variants SET color_hex = ?, image_url = ?, price = ? WHERE id = ?', [
          col.hex || '#1E2A44',
          img,
          basePrice,
          found.id
        ]);
      } else {
        await execute(
          `INSERT INTO product_variants (id, product_id, size, color_name, color_hex, sku, price, stock, image_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            productId,
            size,
            col.name,
            col.hex || '#1E2A44',
            `${sku}-${size}-${col.name}`.toUpperCase(),
            basePrice,
            Number(stock) || 0,
            img
          ]
        );
      }
    }
  }
  for (const v of existing) {
    if (!wanted.has(`${v.size}||${v.color_name}`)) await execute('DELETE FROM product_variants WHERE id = ?', [v.id]);
  }
}

async function syncTags(productId, tags) {
  if (!Array.isArray(tags)) return;
  await execute('DELETE FROM product_tags WHERE product_id = ?', [productId]);
  for (const t of tags) {
    const name = String(t).trim();
    if (!name) continue;
    const tagSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    let tag = await queryOne('SELECT id FROM tags WHERE slug = ?', [tagSlug]);
    if (!tag) {
      const tagId = crypto.randomUUID();
      await execute('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)', [tagId, name, tagSlug]);
      tag = { id: tagId };
    }
    await execute('INSERT OR IGNORE INTO product_tags (product_id, tag_id) VALUES (?, ?)', [productId, tag.id]);
  }
}

export function registerAdminRoutes(router) {
  // --------------------------------------------------------------------------
  // 1. DASHBOARD OVERVIEW & STATS
  // --------------------------------------------------------------------------
  async function buildDashboard() {
    const revRow = await queryOne(
      "SELECT COALESCE(SUM(total), 0) as totalRevenue FROM orders WHERE status NOT IN ('cancelled', 'refunded')"
    );
    const totalRevenue = revRow ? revRow.totalRevenue : 0;

    const ordersRow = await queryOne('SELECT COUNT(*) as count FROM orders');
    const totalOrders = ordersRow ? ordersRow.count : 0;

    const custRow = await queryOne(
      "SELECT COUNT(*) as count FROM users WHERE role = 'customer'"
    );
    const totalCustomers = custRow ? custRow.count : 0;

    const lowStockRow = await queryOne(
      "SELECT COUNT(*) as count FROM products WHERE stock <= low_stock_threshold AND status = 'published'"
    );
    const lowStockCount = lowStockRow ? lowStockRow.count : 0;

    const statusRows = await queryAll('SELECT status, COUNT(*) as count FROM orders GROUP BY status');
    const ordersByStatus = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };
    for (const r of statusRows) {
      if (ordersByStatus[r.status] !== undefined) ordersByStatus[r.status] = r.count;
      else if (r.status === 'refunded') ordersByStatus.cancelled += r.count;
    }

    const recentOrders = await Promise.all((await queryAll('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8')).map(formatOrder));

    // Real 7-day revenue trend (+ previous 7 days for comparison), bucketed by server-local date
    const dayKey = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - 13);
    const trendRows = await queryAll(
      "SELECT created_at, total FROM orders WHERE status NOT IN ('cancelled', 'refunded') AND created_at >= ?",
      [new Date(start.getTime() - 24 * 3600 * 1000).toISOString()]
    );
    const buckets = {};
    for (let i = 0; i < 14; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      buckets[dayKey(d)] = { date: dayKey(d), label: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), revenue: 0, orders: 0 };
    }
    for (const r of trendRows) {
      const k = dayKey(new Date(r.created_at));
      if (buckets[k]) {
        buckets[k].revenue += r.total;
        buckets[k].orders += 1;
      }
    }
    const all14 = Object.values(buckets);
    const revenueTrend = all14.slice(7);
    const thisWeek = revenueTrend.reduce((s, d) => s + d.revenue, 0);
    const lastWeek = all14.slice(0, 7).reduce((s, d) => s + d.revenue, 0);
    const weekChange = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 1000) / 10 : null;

    const topProducts = (await queryAll(`
      SELECT p.id, p.name, p.sku, p.stock, p.price, p.sale_price,
             COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','refunded') THEN oi.quantity ELSE 0 END), 0) as sold_count
      FROM products p
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON o.id = oi.order_id
      GROUP BY p.id
      ORDER BY sold_count DESC, p.created_at DESC
      LIMIT 5
    `)).map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      stock: p.stock,
      price: p.sale_price || p.price,
      soldCount: p.sold_count
    }));

    return {
      totalRevenue,
      totalOrders,
      totalCustomers,
      lowStockCount,
      ordersByStatus,
      recentOrders,
      topProducts,
      revenueTrend,
      weekRevenue: thisWeek,
      weekChange
    };
  }

  router.get('/api/admin/dashboard', requireAdmin, async (req, res) => res.success(await buildDashboard()));
  router.get('/api/admin/stats', requireAdmin, async (req, res) => res.success(await buildDashboard()));

  // --------------------------------------------------------------------------
  // 2. PRODUCTS MANAGEMENT
  // --------------------------------------------------------------------------
  router.get('/api/admin/products', requireAdmin, async (req, res) => {
    const { search = '', category = '', limit = 100 } = req.query;

    let sql = `
      SELECT p.*, c.slug as category_slug 
      FROM products p 
      LEFT JOIN categories c ON p.category_id = c.id
      WHERE 1=1
    `;
    const params = [];

    if (category && category !== 'all') {
      sql += ' AND (c.slug = ? OR p.category_id = ?)';
      params.push(category, category);
    }

    if (search && search.trim()) {
      sql += ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.description LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term, term);
    }

    sql += ' ORDER BY p.created_at DESC LIMIT ?';
    params.push(Number(limit) || 100);

    const rows = await queryAll(sql, params);
    return res.success(await Promise.all(rows.map(formatProduct)));
  });

  router.get('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const p = await queryOne(
      `SELECT p.*, c.slug as category_slug 
       FROM products p 
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.id = ? OR p.slug = ?`,
      [req.params.id, req.params.id]
    );
    if (!p) return res.error('Product not found', 404);
    return res.success(await formatProduct(p));
  });

  router.post('/api/admin/products', requireAdmin, async (req, res) => {
    const {
      name,
      category,
      price,
      salePrice,
      sku,
      stock = 0,
      lowStockThreshold = 5,
      hangerImage = '',
      images = [],
      description = '',
      featured = false,
      isNew = false,
      sizes = [],
      colors = [],
      tags = []
    } = req.body || {};

    if (!name || price === undefined || price === null) {
      return res.error('Product name and price are required', 400);
    }

    const productId = req.body.id || `prod-${crypto.randomUUID().slice(0, 8)}`;
    const productSku = sku ? sku.trim() : `AC-${Math.floor(10000 + Math.random() * 90000)}`;
    const slug = (req.body.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')) + `-${Date.now().toString(36)}`;
    const now = new Date().toISOString();

    // Resolve category id
    let catId = null;
    if (category) {
      const cat = await queryOne('SELECT id FROM categories WHERE slug = ? OR id = ? OR name = ?', [category, category, category]);
      if (cat) catId = cat.id;
    }

    try {
      await transaction(async () => {
        await execute(
          `INSERT INTO products (
            id, category_id, sku, name, slug, description, price, sale_price,
            stock, low_stock_threshold, hanger_image, featured, is_new, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`,
          [
            productId,
            catId,
            productSku,
            name.trim(),
            slug,
            description,
            Number(price),
            salePrice ? Number(salePrice) : null,
            Number(stock),
            Number(lowStockThreshold),
            hangerImage ? hangerImage.trim() : null,
            featured ? 1 : 0,
            isNew ? 1 : 0,
            now,
            now
          ]
        );

        // Product Images
        const imgList = Array.isArray(images) && images.length > 0 ? images : ['assets/products/girl.jpg'];
        for (let idx = 0; idx < imgList.length; idx++) {
          const url = imgList[idx];
          if (url && url.trim()) {
            await execute(
              `INSERT INTO product_images (id, product_id, url, sort_order)
               VALUES (?, ?, ?, ?)`,
              [crypto.randomUUID(), productId, url.trim(), idx]
            );
          }
        }

        // Variants (Colors & Sizes)
        const sizeList = Array.isArray(sizes) && sizes.length > 0 ? sizes : ['Standard'];
        const colorList = Array.isArray(colors) && colors.length > 0 ? colors : [{ name: 'Default', hex: '#1E2A44' }];

        for (const col of colorList) {
          const colName = typeof col === 'string' ? col : col.name;
          const colHex = typeof col === 'object' ? col.hex : '#1E2A44';
          const colImg = typeof col === 'object' ? col.image : null;

          for (const s of sizeList) {
            await execute(
              `INSERT INTO product_variants (id, product_id, size, color_name, color_hex, sku, price, stock, image_url)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                crypto.randomUUID(),
                productId,
                s,
                colName,
                colHex,
                `${productSku}-${s}-${colName}`.toUpperCase(),
                salePrice ? Number(salePrice) : Number(price),
                Number(stock),
                colImg || imgList[0]
              ]
            );
          }
        }

        // Tags
        if (Array.isArray(tags)) {
          for (const t of tags) {
            const tagSlug = t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            let tag = await queryOne('SELECT id FROM tags WHERE slug = ?', [tagSlug]);
            if (!tag) {
              const tagId = crypto.randomUUID();
              await execute('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)', [tagId, t, tagSlug]);
              tag = { id: tagId };
            }
            await execute(
              'INSERT OR IGNORE INTO product_tags (product_id, tag_id) VALUES (?, ?)',
              [productId, tag.id]
            );
          }
        }
      });

      logAudit({
        userId: req.user.id,
        action: 'CREATE_PRODUCT',
        entityType: 'product',
        entityId: productId,
        details: { name, sku: productSku, price }
      });

      const created = await queryOne('SELECT * FROM products WHERE id = ?', [productId]);
      return res.success(await formatProduct(created), 201);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  router.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    const existing = await queryOne('SELECT * FROM products WHERE id = ?', [id]);
    if (!existing) return res.error('Product not found', 404);

    const {
      name = existing.name,
      category,
      price = existing.price,
      salePrice = existing.sale_price,
      sku = existing.sku,
      stock = existing.stock,
      lowStockThreshold = existing.low_stock_threshold,
      hangerImage = existing.hanger_image,
      images,
      description = existing.description,
      featured = existing.featured,
      isNew = existing.is_new,
      status = existing.status,
      sizes,
      colors,
      tags
    } = req.body || {};

    let catId = existing.category_id;
    if (category) {
      const cat = await queryOne('SELECT id FROM categories WHERE slug = ? OR id = ? OR name = ?', [category, category, category]);
      if (cat) catId = cat.id;
    }

    const now = new Date().toISOString();

    try {
      await transaction(async () => {
        await execute(
          `UPDATE products SET
            category_id = ?,
            sku = ?,
            name = ?,
            description = ?,
            price = ?,
            sale_price = ?,
            stock = ?,
            low_stock_threshold = ?,
            hanger_image = ?,
            featured = ?,
            is_new = ?,
            status = ?,
            updated_at = ?
           WHERE id = ?`,
          [
            catId,
            sku.trim(),
            name.trim(),
            description,
            Number(price),
            salePrice ? Number(salePrice) : null,
            Number(stock),
            Number(lowStockThreshold),
            hangerImage ? hangerImage.trim() : null,
            featured ? 1 : 0,
            isNew ? 1 : 0,
            status,
            now,
            id
          ]
        );

        // Update images if provided
        if (Array.isArray(images) && images.length > 0) {
          await execute('DELETE FROM product_images WHERE product_id = ?', [id]);
          for (let idx = 0; idx < images.length; idx++) {
            const url = images[idx];
            if (url && url.trim()) {
              await execute(
                `INSERT INTO product_images (id, product_id, url, sort_order)
                 VALUES (?, ?, ?, ?)`,
                [crypto.randomUUID(), id, url.trim(), idx]
              );
            }
          }
        }

        // Update sizes / colors (variants) and tags when provided
        if (Array.isArray(sizes) || Array.isArray(colors)) {
          const firstImg = await queryOne('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1', [id]);
          await syncVariants(
            id,
            sku.trim(),
            salePrice ? Number(salePrice) : Number(price),
            Number(stock),
            sizes,
            colors,
            firstImg ? firstImg.url : null
          );
        }
        if (Array.isArray(tags)) await syncTags(id, tags);
      });

      logAudit({
        userId: req.user.id,
        action: 'UPDATE_PRODUCT',
        entityType: 'product',
        entityId: id,
        details: { name, sku, price, stock }
      });

      const updated = await queryOne('SELECT * FROM products WHERE id = ?', [id]);
      return res.success(await formatProduct(updated));
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  router.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    const existing = await queryOne('SELECT name, sku FROM products WHERE id = ?', [id]);
    if (!existing) return res.error('Product not found', 404);

    await transaction(async () => {
      await execute('DELETE FROM product_images WHERE product_id = ?', [id]);
      await execute('DELETE FROM product_variants WHERE product_id = ?', [id]);
      await execute('DELETE FROM product_tags WHERE product_id = ?', [id]);
      await execute('DELETE FROM products WHERE id = ?', [id]);
    });

    logAudit({
      userId: req.user.id,
      action: 'DELETE_PRODUCT',
      entityType: 'product',
      entityId: id,
      details: { name: existing.name, sku: existing.sku }
    });

    return res.success({ message: 'Product deleted successfully', id });
  });

  // Duplicate Product
  router.post('/api/admin/products/:id/duplicate', requireAdmin, async (req, res) => {
    const p = await queryOne('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!p) return res.error('Source product not found', 404);

    const newId = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const newSku = `${p.sku}-COPY`;
    const newName = `${p.name} (Copy)`;
    const newSlug = `${p.slug}-copy-${Date.now().toString(36)}`;
    const now = new Date().toISOString();

    await transaction(async () => {
      await execute(
        `INSERT INTO products (
          id, category_id, sku, name, slug, description, price, sale_price,
          stock, low_stock_threshold, hanger_image, featured, is_new, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
        [
          newId,
          p.category_id,
          newSku,
          newName,
          newSlug,
          p.description,
          p.price,
          p.sale_price,
          p.stock,
          p.low_stock_threshold,
          p.hanger_image,
          0,
          1,
          now,
          now
        ]
      );

      // Copy images
      const images = await queryAll('SELECT url, sort_order FROM product_images WHERE product_id = ?', [p.id]);
      for (const img of images) {
        await execute(
          'INSERT INTO product_images (id, product_id, url, sort_order) VALUES (?, ?, ?, ?)',
          [crypto.randomUUID(), newId, img.url, img.sort_order]
        );
      }

      // Copy variants
      const variants = await queryAll('SELECT size, color_name, color_hex, price, stock, image_url FROM product_variants WHERE product_id = ?', [p.id]);
      for (const v of variants) {
        await execute(
          `INSERT INTO product_variants (id, product_id, size, color_name, color_hex, sku, price, stock, image_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), newId, v.size, v.color_name, v.color_hex, `${newSku}-${v.size}-${v.color_name}`, v.price, v.stock, v.image_url]
        );
      }
    });

    logAudit({
      userId: req.user.id,
      action: 'DUPLICATE_PRODUCT',
      entityType: 'product',
      entityId: newId,
      details: { originalId: p.id, newSku }
    });

    const copy = await queryOne('SELECT * FROM products WHERE id = ?', [newId]);
    return res.success(await formatProduct(copy), 201);
  });

  // Bulk Product Actions
  router.post('/api/admin/products/bulk', requireAdmin, async (req, res) => {
    const { action, ids = [] } = req.body || {};
    if (!action || !Array.isArray(ids) || ids.length === 0) {
      return res.error('Action and list of product IDs are required', 400);
    }

    await transaction(async () => {
      for (const id of ids) {
        if (action === 'delete') {
          await execute('DELETE FROM product_images WHERE product_id = ?', [id]);
          await execute('DELETE FROM product_variants WHERE product_id = ?', [id]);
          await execute('DELETE FROM product_tags WHERE product_id = ?', [id]);
          await execute('DELETE FROM products WHERE id = ?', [id]);
        } else if (action === 'publish') {
          await execute("UPDATE products SET status = 'published' WHERE id = ?", [id]);
        } else if (action === 'unpublish' || action === 'draft') {
          await execute("UPDATE products SET status = 'draft' WHERE id = ?", [id]);
        }
      }
    });

    logAudit({
      userId: req.user.id,
      action: `BULK_${action.toUpperCase()}`,
      entityType: 'product',
      details: { count: ids.length, ids }
    });

    return res.success({ message: `Bulk ${action} completed successfully`, count: ids.length });
  });

  // --------------------------------------------------------------------------
  // 3. CATEGORIES MANAGEMENT
  // --------------------------------------------------------------------------
  router.get('/api/admin/categories', requireAdmin, async (req, res) => {
    const categories = await queryAll(
      `SELECT c.*, COUNT(p.id) as real_count 
       FROM categories c 
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id ORDER BY c.name ASC`
    );
    const data = categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      image: c.image || 'assets/products/girl.jpg',
      itemCount: c.real_count || c.item_count || 0,
      description: c.description || ''
    }));
    return res.success(data);
  });

  router.post('/api/admin/categories', requireAdmin, async (req, res) => {
    const { name, slug, image, description } = req.body || {};
    if (!name) return res.error('Category name is required', 400);

    const cleanSlug = (slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim();
    const existing = await queryOne('SELECT id FROM categories WHERE slug = ?', [cleanSlug]);

    if (existing) {
      // Update
      await execute(
        'UPDATE categories SET name = ?, image = ?, description = ? WHERE id = ?',
        [name.trim(), image || null, description || null, existing.id]
      );
      logAudit({ userId: req.user.id, action: 'UPDATE_CATEGORY', entityId: existing.id, details: { name } });
      return res.success({ id: existing.id, name, slug: cleanSlug, image, description });
    }

    // Insert
    const newId = `cat-${cleanSlug}`;
    await execute(
      'INSERT INTO categories (id, name, slug, image, description, item_count, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      [newId, name.trim(), cleanSlug, image || null, description || null, new Date().toISOString()]
    );

    logAudit({ userId: req.user.id, action: 'CREATE_CATEGORY', entityId: newId, details: { name, slug: cleanSlug } });
    return res.success({ id: newId, name, slug: cleanSlug, image, description }, 201);
  });

  router.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    await execute('DELETE FROM categories WHERE id = ? OR slug = ?', [id, id]);
    logAudit({ userId: req.user.id, action: 'DELETE_CATEGORY', entityId: id });
    return res.success({ message: 'Category deleted successfully' });
  });

  // --------------------------------------------------------------------------
  // 4. ORDERS MANAGEMENT
  // --------------------------------------------------------------------------
  router.get('/api/admin/orders', requireAdmin, async (req, res) => {
    const { search = '', status = '', limit = 100 } = req.query;

    let sql = 'SELECT * FROM orders WHERE 1=1';
    const params = [];

    if (status && status !== 'all') {
      sql += ' AND status = ?';
      params.push(status);
    }

    if (search && search.trim()) {
      sql += ' AND (order_number LIKE ? OR customer_name LIKE ? OR customer_email LIKE ? OR customer_phone LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(Number(limit) || 100);

    const orders = await queryAll(sql, params);
    return res.success(await Promise.all(orders.map(formatOrder)));
  });

  router.get('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    const order = await queryOne('SELECT * FROM orders WHERE id = ? OR order_number = ?', [req.params.id, req.params.id]);
    if (!order) return res.error('Order not found', 404);
    return res.success(await formatOrder(order));
  });

  router.put('/api/admin/orders/:id/status', requireAdmin, async (req, res) => {
    const { status, note } = req.body || {};
    if (!status) return res.error('New status is required', 400);

    const order = await queryOne('SELECT id, order_number FROM orders WHERE id = ? OR order_number = ?', [req.params.id, req.params.id]);
    if (!order) return res.error('Order not found', 404);

    try {
      const updated = await updateOrderStatus({
        orderId: order.id,
        status,
        note: note || `Updated by admin (${req.user.email})`,
        userId: req.user.id
      });

      logAudit({
        userId: req.user.id,
        action: 'UPDATE_ORDER_STATUS',
        entityType: 'order',
        entityId: order.id,
        details: { status, orderNumber: order.order_number }
      });

      return res.success(await formatOrder(updated));
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  router.post('/api/admin/orders/:id/notes', requireAdmin, async (req, res) => {
    const { note, isCustomerVisible = false } = req.body || {};
    if (!note) return res.error('Note text is required', 400);

    const order = await queryOne('SELECT id FROM orders WHERE id = ? OR order_number = ?', [req.params.id, req.params.id]);
    if (!order) return res.error('Order not found', 404);

    const noteId = crypto.randomUUID();
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO order_notes (id, order_id, user_id, note, is_customer_visible, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [noteId, order.id, req.user.id, note.trim(), isCustomerVisible ? 1 : 0, now]
    );

    return res.success({ id: noteId, note: note.trim(), createdAt: now });
  });

  // --------------------------------------------------------------------------
  // 5. CUSTOMERS DIRECTORY
  // --------------------------------------------------------------------------
  router.get('/api/admin/customers', requireAdmin, async (req, res) => {
    // 1. Logged in users
    const users = await queryAll("SELECT * FROM users WHERE role = 'customer' ORDER BY created_at DESC");

    // Compute metrics for each user
    const customers = await Promise.all(users.map(async (u) => {
      const stats = await queryOne(
        `SELECT COUNT(*) as ordersCount, COALESCE(SUM(total), 0) as totalSpent 
         FROM orders WHERE user_id = ? OR customer_email = ?`,
        [u.id, u.email]
      );

      // Latest address from customer_addresses or orders
      const addr = await queryOne(
        `SELECT city, state FROM customer_addresses WHERE user_id = ? 
         UNION ALL 
         SELECT shipping_city as city, shipping_state as state FROM orders WHERE customer_email = ? 
         LIMIT 1`,
        [u.id, u.email]
      );

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone || 'N/A',
        city: addr ? addr.city : 'N/A',
        ordersCount: stats ? stats.ordersCount : 0,
        totalSpent: stats ? stats.totalSpent : 0,
        joinedDate: u.created_at ? new Date(u.created_at).toLocaleDateString() : 'Recent'
      };
    }));

    // 2. Also capture guest customers from orders who haven't registered
    const guestEmails = await queryAll(`
      SELECT customer_email, customer_name, customer_phone, shipping_city,
             COUNT(*) as ordersCount, SUM(total) as totalSpent, MIN(created_at) as joined
      FROM orders
      WHERE user_id IS NULL AND customer_email NOT IN (SELECT email FROM users)
      GROUP BY customer_email
    `);

    for (const g of guestEmails) {
      customers.push({
        id: `guest-${g.customer_email}`,
        name: g.customer_name,
        email: g.customer_email,
        phone: g.customer_phone || 'N/A',
        city: g.shipping_city || 'N/A',
        ordersCount: g.ordersCount,
        totalSpent: g.totalSpent,
        joinedDate: g.joined ? new Date(g.joined).toLocaleDateString() : 'Guest'
      });
    }

    return res.success(customers);
  });

  // --------------------------------------------------------------------------
  // 6. COUPONS MANAGEMENT
  // --------------------------------------------------------------------------
  router.get('/api/admin/coupons', requireAdmin, async (req, res) => {
    const coupons = await queryAll('SELECT * FROM coupons ORDER BY created_at DESC');
    return res.success(
      coupons.map((c) => ({
        id: c.id,
        code: c.code,
        type: c.type,
        value: c.value,
        minOrder: c.min_order,
        maxDiscount: c.max_discount,
        usageLimit: c.usage_limit,
        usedCount: c.used_count,
        expiry: c.expiry,
        active: Boolean(c.active)
      }))
    );
  });

  router.post('/api/admin/coupons', requireAdmin, async (req, res) => {
    const { code, type = 'percent', value, minOrder = 0, maxDiscount = null, usageLimit = null, expiry = null, active = true } = req.body || {};
    if (!code || value === undefined || value === null) {
      return res.error('Coupon code and discount value are required', 400);
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await queryOne('SELECT id FROM coupons WHERE code = ?', [cleanCode]);
    const now = new Date().toISOString();

    if (existing) {
      await execute(
        `UPDATE coupons SET
          type = ?, value = ?, min_order = ?, max_discount = ?, usage_limit = ?,
          expiry = ?, active = ?
         WHERE id = ?`,
        [type, Number(value), Number(minOrder), maxDiscount ? Number(maxDiscount) : null, usageLimit ? Number(usageLimit) : null, expiry || null, active ? 1 : 0, existing.id]
      );
      logAudit({ userId: req.user.id, action: 'UPDATE_COUPON', entityId: existing.id, details: { code: cleanCode, value } });
      return res.success({ id: existing.id, code: cleanCode, type, value, minOrder, active });
    }

    const newId = `coup-${crypto.randomUUID().slice(0, 8)}`;
    await execute(
      `INSERT INTO coupons (
        id, code, description, type, value, min_order, max_discount,
        usage_limit, per_user_limit, used_count, expiry, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`,
      [
        newId,
        cleanCode,
        `${cleanCode} promotion`,
        type,
        Number(value),
        Number(minOrder),
        maxDiscount ? Number(maxDiscount) : null,
        usageLimit ? Number(usageLimit) : null,
        expiry || null,
        active ? 1 : 0,
        now
      ]
    );

    logAudit({ userId: req.user.id, action: 'CREATE_COUPON', entityId: newId, details: { code: cleanCode, value } });
    return res.success({ id: newId, code: cleanCode, type, value, minOrder, active }, 201);
  });

  router.delete('/api/admin/coupons/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    await execute('DELETE FROM coupons WHERE id = ? OR code = ?', [id, id]);
    logAudit({ userId: req.user.id, action: 'DELETE_COUPON', entityId: id });
    return res.success({ message: 'Coupon deleted successfully' });
  });

  // --------------------------------------------------------------------------
  // 7. REVIEWS MODERATION
  // --------------------------------------------------------------------------
  router.get('/api/admin/reviews', requireAdmin, async (req, res) => {
    const reviews = await queryAll(`
      SELECT r.*, p.name as product_name 
      FROM reviews r
      LEFT JOIN products p ON p.id = r.product_id
      ORDER BY r.created_at DESC
    `);

    return res.success(
      reviews.map((r) => ({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        author: r.author_name,
        email: r.author_email,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        approved: Boolean(r.approved),
        date: new Date(r.created_at).toLocaleDateString()
      }))
    );
  });

  router.put('/api/admin/reviews/:id/moderate', requireAdmin, async (req, res) => {
    const { approved } = req.body || {};
    const id = req.params.id;

    await execute('UPDATE reviews SET approved = ? WHERE id = ?', [approved ? 1 : 0, id]);
    logAudit({ userId: req.user.id, action: 'MODERATE_REVIEW', entityId: id, details: { approved } });
    return res.success({ id, approved: Boolean(approved) });
  });

  router.delete('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    await execute('DELETE FROM reviews WHERE id = ?', [id]);
    logAudit({ userId: req.user.id, action: 'DELETE_REVIEW', entityId: id });
    return res.success({ message: 'Review deleted successfully' });
  });

  // --------------------------------------------------------------------------
  // 8. MEDIA LIBRARY & UPLOAD
  // --------------------------------------------------------------------------
  router.post('/api/admin/media/upload', requireAdmin, async (req, res) => {
    const file = req.body.file || req.body.image;
    if (!file || !file.data) {
      return res.error('No file uploaded or file field missing', 400);
    }

    try {
      const saved = await saveUploadedFile({
        buffer: file.data,
        originalName: file.filename || 'upload.jpg'
      });

      logAudit({
        userId: req.user.id,
        action: 'UPLOAD_MEDIA',
        entityId: saved.id,
        details: { filename: saved.filename, size: saved.size }
      });

      return res.success(saved, 201);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  // Unified image library: Cloudinary/DB uploads + local uploads + product photos + hanger images + brand assets
  router.get('/api/admin/media/library', requireAdmin, async (req, res) => {
    const root = config.rootDir;
    const items = [];

    // 1. Remote/Cloudinary images stored in media table
    const remoteRows = await queryAll("SELECT * FROM media WHERE path LIKE 'http%' ORDER BY created_at DESC");
    for (const m of remoteRows) {
      items.push({
        id: m.id,
        path: m.path,
        name: m.original_name || m.filename,
        source: 'Cloudinary',
        size: m.size || 0,
        mtime: m.created_at ? new Date(m.created_at).getTime() : 0,
        deletable: true
      });
    }

    const groups = [
      { dir: 'uploads', source: 'Uploaded' },
      { dir: 'assets/products', source: 'Product photos' },
      { dir: 'assets/hanger', source: 'Hanger images' },
      { dir: 'assets/brand', source: 'Brand' }
    ];
    for (const g of groups) {
      const abs = path.join(root, g.dir);
      if (!fs.existsSync(abs)) continue;
      for (const f of fs.readdirSync(abs)) {
        if (!/\.(jpe?g|png|webp|svg|gif)$/i.test(f)) continue;
        const st = fs.statSync(path.join(abs, f));
        items.push({ path: `${g.dir}/${f}`, name: f, source: g.source, size: st.size, mtime: st.mtimeMs, deletable: g.dir === 'uploads' });
      }
    }
    const rank = (src) => (src === 'Cloudinary' ? 0 : src === 'Uploaded' ? 1 : 2);
    items.sort((a, b) => rank(a.source) - rank(b.source) || b.mtime - a.mtime);
    return res.success(items);
  });

  router.get('/api/admin/media', requireAdmin, async (req, res) => {
    const rows = await queryAll('SELECT * FROM media ORDER BY created_at DESC');
    return res.success(rows);
  });

  router.delete('/api/admin/media/:id', requireAdmin, async (req, res) => {
    const id = req.params.id;
    await deleteMediaByIdOrPath(id);
    logAudit({ userId: req.user.id, action: 'DELETE_MEDIA', entityId: id });
    return res.success({ message: 'Media removed' });
  });

  // --------------------------------------------------------------------------
  // 9. HOMEPAGE EDITOR & SETTINGS
  // --------------------------------------------------------------------------
  router.get('/api/admin/homepage', requireAdmin, async (req, res) => {
    const row = await queryOne("SELECT value FROM settings WHERE key = 'homepage'");
    let val = {};
    if (row) {
      try { val = JSON.parse(row.value); } catch (e) { val = {}; }
    }
    return res.success(val);
  });

  router.put('/api/admin/homepage', requireAdmin, async (req, res) => {
    const data = req.body || {};
    const jsonStr = JSON.stringify(data);
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO settings (key, value) VALUES ('homepage', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [jsonStr]
    );

    logAudit({ userId: req.user.id, action: 'UPDATE_HOMEPAGE_CONTENT', details: data });
    return res.success(data);
  });

  // Generic Settings (Key/Value JSON)
  router.get('/api/admin/settings', requireAdmin, async (req, res) => {
    const rows = await queryAll('SELECT key, value FROM settings');
    const out = {};
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.value);
        Object.assign(out, parsed);
      } catch (e) {
        out[r.key] = r.value;
      }
    }
    return res.success(out);
  });

  router.put('/api/admin/settings', requireAdmin, async (req, res) => {
    const data = req.body || {};
    const now = new Date().toISOString();

    await transaction(async () => {
      // Group settings by tab category if provided
      const general = {};
      const currencyTax = {};
      const shipping = {};
      const payments = {};
      const homepage = {};

      for (const [k, v] of Object.entries(data)) {
        if (['storeName', 'storeTagline', 'supportEmail', 'supportPhone'].includes(k)) {
          general[k] = v;
        } else if (['currencySymbol', 'currencyCode', 'enableGst', 'gstPercentage'].includes(k)) {
          currencyTax[k] = v;
        } else if (['shippingFlatRate', 'freeShippingThreshold'].includes(k)) {
          shipping[k] = v;
        } else if (['enableUpi', 'upiId', 'payeeName', 'enableCod', 'enableRazorpay'].includes(k)) {
          payments[k] = v;
        } else if (['announcementText', 'heroTitle', 'heroSubtitle', 'heroImage'].includes(k)) {
          homepage[k] = v;
        } else {
          general[k] = v;
        }
      }

      const updates = [
        ['general', general],
        ['currency_tax', currencyTax],
        ['shipping', shipping],
        ['payments', payments],
        ['homepage', homepage]
      ];

      for (const [key, obj] of updates) {
        if (Object.keys(obj).length > 0) {
          const row = await queryOne('SELECT value FROM settings WHERE key = ?', [key]);
          let merged = obj;
          if (row) {
            try {
              merged = Object.assign(JSON.parse(row.value), obj);
            } catch (e) {}
          }
          await execute(
            `INSERT INTO settings (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [key, JSON.stringify(merged)]
          );
        }
      }
    });

    logAudit({ userId: req.user.id, action: 'UPDATE_SETTINGS', details: data });
    return res.success(data);
  });

  // --------------------------------------------------------------------------
  // 10. REPORTS & CSV EXPORT
  // --------------------------------------------------------------------------
  router.get('/api/admin/reports', requireAdmin, async (req, res) => {
    const { startDate, endDate } = req.query;

    let dateClause = '';
    const params = [];
    if (startDate) {
      dateClause += ' AND created_at >= ?';
      params.push(startDate);
    }
    if (endDate) {
      dateClause += ' AND created_at <= ?';
      params.push(endDate);
    }

    const salesByDay = await queryAll(
      `SELECT SUBSTR(created_at, 1, 10) as date, COUNT(*) as orders, SUM(total) as revenue 
       FROM orders WHERE status NOT IN ('cancelled', 'refunded') ${dateClause}
       GROUP BY SUBSTR(created_at, 1, 10) ORDER BY date ASC`,
      params
    );

    const salesByCategory = await queryAll(
      `SELECT c.name as category, COUNT(oi.id) as unitsSold, SUM(oi.total_price) as totalRevenue
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN categories c ON p.category_id = c.id
       JOIN orders o ON oi.order_id = o.id
       WHERE o.status NOT IN ('cancelled', 'refunded') ${dateClause}
       GROUP BY c.id ORDER BY totalRevenue DESC`,
      params
    );

    return res.success({ salesByDay, salesByCategory });
  });

  // --------------------------------------------------------------------------
  // 11. ADMIN PASSWORD MANAGEMENT & SECURITY
  // --------------------------------------------------------------------------
  router.post('/api/admin/change-password', requireAdmin, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.error('Current password and new password are required', 400);
    }

    if (newPassword.length < 6) {
      return res.error('New password must be at least 6 characters', 400);
    }

    const user = await queryOne('SELECT password_hash, salt FROM users WHERE id = ?', [req.user.id]);
    if (!user || !verifyPassword(currentPassword, user.password_hash, user.salt)) {
      return res.error('Incorrect current password', 400);
    }

    const { hash, salt } = hashPassword(newPassword);
    const now = new Date().toISOString();

    await execute(
      'UPDATE users SET password_hash = ?, salt = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      [hash, salt, now, req.user.id]
    );

    logAudit({ userId: req.user.id, action: 'ADMIN_CHANGE_PASSWORD' });
    return res.success({ message: 'Password updated successfully! First-time prompt cleared.' });
  });

  // Admin resets another user's password
  router.post('/api/admin/reset-password', requireAdmin, async (req, res) => {
    const { userId, newPassword } = req.body || {};
    if (!userId || !newPassword) {
      return res.error('User ID and new password are required', 400);
    }

    const targetUser = await queryOne('SELECT id, email FROM users WHERE id = ?', [userId]);
    if (!targetUser) return res.error('User not found', 404);

    const { hash, salt } = hashPassword(newPassword);
    const now = new Date().toISOString();

    await execute(
      'UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?',
      [hash, salt, now, userId]
    );

    logAudit({ userId: req.user.id, action: 'ADMIN_RESET_PASSWORD', entityId: userId, details: { targetEmail: targetUser.email } });
    return res.success({ message: `Password reset successfully for ${targetUser.email}` });
  });

  // --------------------------------------------------------------------------
  // 12. AUDIT LOGS & EMAIL OUTBOX
  // --------------------------------------------------------------------------
  router.get('/api/admin/audit-logs', requireAdmin, async (req, res) => {
    const logs = await queryAll(`
      SELECT a.*, u.email as user_email 
      FROM audit_log a 
      LEFT JOIN users u ON a.user_id = u.id 
      ORDER BY a.created_at DESC LIMIT 100
    `);
    return res.success(logs);
  });

  router.get('/api/admin/email-outbox', requireAdmin, async (req, res) => {
    const emails = await queryAll('SELECT * FROM email_outbox ORDER BY created_at DESC LIMIT 50');
    return res.success(emails);
  });
}
