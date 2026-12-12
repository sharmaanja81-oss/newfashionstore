import crypto from 'node:crypto';
import { db, runMigrations, execute, queryOne, transaction } from './db.mjs';
import { hashPassword } from './auth.mjs';
import {
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_COUPONS,
  INITIAL_SETTINGS,
  INITIAL_ORDERS,
  INITIAL_CUSTOMERS,
  INITIAL_REVIEWS
} from '../js/seed-data.js';

export function seedDatabase() {
  console.log('🌱 Starting database seed for Anjali Creative Collection...');
  runMigrations();

  const now = new Date().toISOString();

  transaction(() => {
    // 1. SEED INITIAL ADMIN (ONLY if no admin exists)
    const existingAdmin = queryOne("SELECT id FROM users WHERE role = 'admin'");
    if (!existingAdmin) {
      console.log('👤 Seeding default admin account: admin@anjali.com (must_change_password=1)...');
      const { hash, salt } = hashPassword('admin123');
      const adminId = 'user-admin-root';
      execute(
        `INSERT INTO users (
          id, email, password_hash, salt, role, name, phone, must_change_password, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'admin', 'Store Admin', '+91 98765 43210', 1, ?, ?)`,
        [adminId, 'admin@anjali.com', hash, salt, now, now]
      );
    } else {
      console.log('ℹ️ Admin user already exists, skipping admin seed.');
    }

    // 2. SEED DEMO CUSTOMERS
    for (const cust of INITIAL_CUSTOMERS) {
      const existing = queryOne('SELECT id FROM users WHERE email = ?', [cust.email]);
      if (!existing) {
        const { hash, salt } = hashPassword('customer123');
        execute(
          `INSERT INTO users (id, email, password_hash, salt, role, name, phone, must_change_password, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'customer', ?, ?, 0, ?, ?)`,
          [cust.id, cust.email, hash, salt, cust.name, cust.phone, cust.joinedDate ? `${cust.joinedDate}T00:00:00.000Z` : now, now]
        );
      }
    }

    // 3. SEED CATEGORIES
    console.log(`📁 Seeding ${INITIAL_CATEGORIES.length} product categories...`);
    for (const cat of INITIAL_CATEGORIES) {
      execute(
        `INSERT INTO categories (id, name, slug, image, description, item_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET
           name = excluded.name,
           image = excluded.image,
           description = excluded.description,
           item_count = excluded.item_count`,
        [cat.id, cat.name, cat.slug, cat.image, cat.description, cat.itemCount || 0, now]
      );
    }

    // 4. SEED PRODUCTS
    console.log(`👗 Seeding ${INITIAL_PRODUCTS.length} curated products with variants & hanger visuals...`);
    for (const p of INITIAL_PRODUCTS) {
      const cat = queryOne('SELECT id FROM categories WHERE slug = ?', [p.category]);
      const catId = cat ? cat.id : null;
      const slug = p.id.replace(/^prod-/, '');

      execute(
        `INSERT INTO products (
          id, category_id, sku, name, slug, description, price, sale_price,
          stock, low_stock_threshold, rating, review_count, hanger_image,
          featured, is_new, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)
        ON CONFLICT(sku) DO UPDATE SET
          name = excluded.name,
          category_id = excluded.category_id,
          price = excluded.price,
          sale_price = excluded.sale_price,
          stock = excluded.stock,
          hanger_image = excluded.hanger_image,
          featured = excluded.featured,
          is_new = excluded.is_new,
          description = excluded.description,
          updated_at = excluded.updated_at`,
        [
          p.id,
          catId,
          p.sku,
          p.name,
          slug,
          p.description,
          p.price,
          p.salePrice || null,
          p.stock,
          p.lowStockThreshold || 5,
          p.rating || 5.0,
          p.reviewCount || 0,
          p.hangerImage || null,
          p.featured ? 1 : 0,
          p.isNew ? 1 : 0,
          now,
          now
        ]
      );

      // Clean & insert images
      execute('DELETE FROM product_images WHERE product_id = ?', [p.id]);
      if (Array.isArray(p.images)) {
        p.images.forEach((imgUrl, idx) => {
          execute(
            `INSERT INTO product_images (id, product_id, url, sort_order)
             VALUES (?, ?, ?, ?)`,
            [crypto.randomUUID(), p.id, imgUrl, idx]
          );
        });
      }

      // Clean & insert variants
      execute('DELETE FROM product_variants WHERE product_id = ?', [p.id]);
      const sizes = Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes : ['Standard'];
      const colors = Array.isArray(p.colors) && p.colors.length > 0 ? p.colors : [{ name: 'Default', hex: '#1E2A44' }];

      for (const col of colors) {
        const colName = typeof col === 'string' ? col : col.name;
        const colHex = typeof col === 'object' ? col.hex : '#1E2A44';
        const colImg = typeof col === 'object' ? col.image : (p.images ? p.images[0] : null);

        for (const s of sizes) {
          execute(
            `INSERT INTO product_variants (id, product_id, size, color_name, color_hex, sku, price, stock, image_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              p.id,
              s,
              colName,
              colHex,
              `${p.sku}-${s}-${colName}`.toUpperCase(),
              p.salePrice || p.price,
              p.stock,
              colImg
            ]
          );
        }
      }

      // Clean & insert tags
      execute('DELETE FROM product_tags WHERE product_id = ?', [p.id]);
      if (Array.isArray(p.tags)) {
        for (const t of p.tags) {
          const tagSlug = t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          let tag = queryOne('SELECT id FROM tags WHERE slug = ?', [tagSlug]);
          if (!tag) {
            const tagId = crypto.randomUUID();
            execute('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)', [tagId, t, tagSlug]);
            tag = { id: tagId };
          }
          execute('INSERT OR IGNORE INTO product_tags (product_id, tag_id) VALUES (?, ?)', [p.id, tag.id]);
        }
      }
    }

    // 5. SEED COUPONS
    console.log(`🎟️ Seeding ${INITIAL_COUPONS.length} active coupons...`);
    for (const c of INITIAL_COUPONS) {
      execute(
        `INSERT INTO coupons (
          id, code, description, type, value, min_order, max_discount,
          usage_limit, per_user_limit, used_count, expiry, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, ?)
        ON CONFLICT(code) DO UPDATE SET
          value = excluded.value,
          min_order = excluded.min_order,
          max_discount = excluded.max_discount,
          active = excluded.active`,
        [
          c.id,
          c.code,
          c.description || `${c.code} Coupon`,
          c.type,
          c.value,
          c.minOrder || 0,
          c.maxDiscount || null,
          c.usageLimit || 1000,
          c.usedCount || 0,
          c.expiry || '2030-12-31',
          now
        ]
      );
    }

    // 6. SEED REVIEWS
    console.log(`⭐ Seeding ${INITIAL_REVIEWS.length} customer reviews...`);
    for (const r of INITIAL_REVIEWS) {
      execute(
        `INSERT INTO reviews (id, product_id, author_name, rating, title, comment, approved, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          r.id,
          r.productId,
          r.author,
          r.rating,
          r.title || 'Verified Purchase',
          r.comment,
          r.approved ? 1 : 0,
          r.date ? `${r.date}T10:00:00.000Z` : now
        ]
      );
    }

    // 7. SEED STORE SETTINGS
    console.log('⚙️ Seeding store settings...');
    const settingsCategories = {
      general: {
        storeName: INITIAL_SETTINGS.storeName || 'Anjali Creative Collection',
        storeTagline: INITIAL_SETTINGS.storeTagline || 'Redefine Your Everyday Style',
        supportEmail: INITIAL_SETTINGS.supportEmail || 'care@anjalicreative.com',
        supportPhone: INITIAL_SETTINGS.supportPhone || '+91 98765 43210',
        address: INITIAL_SETTINGS.address
      },
      currency_tax: {
        currencySymbol: INITIAL_SETTINGS.currencySymbol || 'Rs.',
        currencyCode: INITIAL_SETTINGS.currencyCode || 'INR',
        enableGst: INITIAL_SETTINGS.enableGst !== undefined ? INITIAL_SETTINGS.enableGst : true,
        gstPercentage: INITIAL_SETTINGS.gstPercentage || 5
      },
      shipping: {
        shippingFlatRate: INITIAL_SETTINGS.shippingFlatRate || 99,
        freeShippingThreshold: INITIAL_SETTINGS.freeShippingThreshold || 999
      },
      payments: {
        enableUpi: INITIAL_SETTINGS.enableUpi !== undefined ? INITIAL_SETTINGS.enableUpi : true,
        upiId: INITIAL_SETTINGS.upiId || 'anjalicreative@upi',
        payeeName: 'Anjali Creative Collection',
        enableCod: INITIAL_SETTINGS.enableCod !== undefined ? INITIAL_SETTINGS.enableCod : true,
        enableRazorpay: Boolean(INITIAL_SETTINGS.enableRazorpay)
      },
      homepage: {
        announcementText: INITIAL_SETTINGS.announcementText || 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available',
        heroTitle: INITIAL_SETTINGS.heroTitle || 'Redefine Your Everyday Style',
        heroSubtitle: INITIAL_SETTINGS.heroSubtitle || 'Discover stylish, high-quality essentials made for comfort, confidence, and everyday wear. Anjali Creative Collection brings you outfits that fit your lifestyle effortlessly.',
        heroImage: INITIAL_SETTINGS.heroImage || 'assets/products/girl.jpg'
      }
    };

    for (const [key, val] of Object.entries(settingsCategories)) {
      execute(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [key, JSON.stringify(val)]
      );
    }

    // 8. SEED INITIAL DEMO ORDERS
    console.log(`🛍️ Seeding ${INITIAL_ORDERS.length} demo orders...`);
    for (const ord of INITIAL_ORDERS) {
      const existing = queryOne('SELECT id FROM orders WHERE id = ?', [ord.id]);
      if (!existing) {
        execute(
          `INSERT INTO orders (
            id, order_number, user_id, customer_name, customer_email, customer_phone,
            shipping_address, shipping_city, shipping_state, shipping_pincode,
            subtotal, discount, coupon_code, shipping, gst, total,
            payment_method, payment_status, transaction_id, status, notes,
            created_at, updated_at
          ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Initial seeded order', ?, ?)`,
          [
            ord.id,
            ord.id,
            ord.customer.name,
            ord.customer.email,
            ord.customer.phone,
            ord.customer.address,
            ord.customer.city,
            ord.customer.state,
            ord.customer.pincode,
            ord.subtotal,
            ord.discount || 0,
            ord.couponCode || null,
            ord.shipping,
            ord.gst,
            ord.total,
            ord.paymentMethod,
            ord.paymentStatus,
            ord.transactionId || null,
            ord.status,
            ord.createdAt || now,
            ord.createdAt || now
          ]
        );

        // Order items
        for (const item of ord.items) {
          execute(
            `INSERT INTO order_items (
              id, order_id, product_id, product_name, sku, unit_price, quantity,
              total_price, selected_size, selected_color, image_url
            ) VALUES (?, ?, ?, ?, 'AC-ITEM', ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              ord.id,
              item.id,
              item.name,
              item.price,
              item.quantity,
              item.price * item.quantity,
              item.selectedSize || 'M',
              item.selectedColor || 'Default',
              item.image
            ]
          );
        }

        // Order notes
        if (Array.isArray(ord.statusHistory)) {
          for (const sh of ord.statusHistory) {
            execute(
              `INSERT INTO order_notes (id, order_id, user_id, note, is_customer_visible, created_at)
               VALUES (?, ?, NULL, ?, 1, ?)`,
              [crypto.randomUUID(), ord.id, sh.note, sh.time || now]
            );
          }
        }
      }
    }
  });

  console.log('✅ Database seeded successfully!');
}

// Auto-run when executed directly via `node server/seed.mjs`
if (process.argv[1] && process.argv[1].endsWith('seed.mjs')) {
  seedDatabase();
}
