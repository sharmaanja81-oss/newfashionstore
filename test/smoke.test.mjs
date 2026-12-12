import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { router } from '../server/index.mjs';
import { queryOne, queryAll, execute } from '../server/db.mjs';
import { hashPassword, verifyPassword } from '../server/auth.mjs';
import { seedDatabase } from '../server/seed.mjs';

class MockReq extends EventEmitter {
  constructor(method, url, headers = {}, body = null) {
    super();
    this.method = method.toUpperCase();
    this.url = url;
    this.headers = { host: 'localhost:8080', ...headers };
    this.socket = { remoteAddress: '127.0.0.1' };
    process.nextTick(() => {
      if (body) {
        if (typeof body === 'string') this.emit('data', Buffer.from(body));
        else if (Buffer.isBuffer(body)) this.emit('data', body);
      }
      this.emit('end');
    });
  }
}

class MockRes extends EventEmitter {
  constructor(resolve) {
    super();
    this.resolve = resolve;
    this.headers = {};
    this.statusCode = 200;
    this.bodyChunks = [];
  }
  setHeader(name, val) { this.headers[name.toLowerCase()] = val; }
  getHeader(name) { return this.headers[name.toLowerCase()]; }
  writeHead(code, headers = {}) {
    this.statusCode = code;
    for (const [k, v] of Object.entries(headers)) this.setHeader(k, v);
  }
  write(chunk) { if (chunk) this.bodyChunks.push(Buffer.from(chunk)); }
  end(chunk) {
    if (chunk) this.bodyChunks.push(Buffer.from(chunk));
    const buf = Buffer.concat(this.bodyChunks);
    const raw = buf.toString('utf8');
    let data = raw;
    try { data = JSON.parse(raw); } catch (e) {}
    this.resolve({
      status: this.statusCode,
      headers: this.headers,
      data,
      setCookie: this.headers['set-cookie']
    });
  }
}

function request(method, url, options = {}, cookies = '') {
  return new Promise((resolve) => {
    const headers = {
      'accept': 'application/json',
      ...(cookies ? { 'cookie': cookies } : {}),
      ...(options.headers || {})
    };

    let body = options.body;
    if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(body);
    }

    const req = new MockReq(method, url, headers, body);
    const res = new MockRes(resolve);
    router.handle(req, res);
  });
}

test('Full Backend Smoke Test Suite', async (t) => {
  // 1. Setup: Seed DB
  await t.test('Setup: Seed Database', async () => {
    await seedDatabase({ force: true });
    // Ensure admin demo account password is reset to admin123 with must_change_password=1 for test isolation
    const { hash, salt } = hashPassword('admin123');
    await execute("UPDATE users SET password_hash = ?, salt = ?, must_change_password = 1 WHERE email = 'admin@anjali.com'", [hash, salt]);

    const admin = await queryOne("SELECT email, role, must_change_password FROM users WHERE role = 'admin'");
    assert.ok(admin, 'Admin must exist in DB');
    assert.strictEqual(admin.email, 'admin@anjali.com');
  });

  let adminCookie = '';
  let customerCookie = '';

  // 2. Authentication & Security
  await t.test('Auth: Reject invalid admin login', async () => {
    const res = await request('POST', '/api/auth/login', {
      body: { email: 'admin@anjali.com', password: 'wrongpassword' }
    });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.data.ok, false);
    assert.match(res.data.error, /invalid/i);
  });

  await t.test('Auth: Admin login succeeds with demo credentials', async () => {
    const res = await request('POST', '/api/auth/login', {
      body: { email: 'admin@anjali.com', password: 'admin123' }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.user.role, 'admin');
    assert.strictEqual(res.data.data.user.mustChangePassword, true);
    assert.ok(res.setCookie, 'Should set session cookie');
    adminCookie = res.setCookie.split(';')[0];
  });

  await t.test('Security: Block unauthenticated access to /api/admin/dashboard', async () => {
    const res = await request('GET', '/api/admin/dashboard');
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.ok, false);
  });

  await t.test('Auth: Register new customer', async () => {
    const email = `test-${Date.now()}@example.com`;
    const res = await request('POST', '/api/auth/register', {
      body: {
        name: 'Test Customer',
        email,
        password: 'password123',
        phone: '+91 99999 88888'
      }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.user.role, 'customer');
    customerCookie = res.setCookie.split(';')[0];
  });

  await t.test('Security: Block customer from admin endpoints', async () => {
    const res = await request('GET', '/api/admin/dashboard', {}, customerCookie);
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.ok, false);
  });

  // 3. Products & Catalog API
  await t.test('Catalog: GET /api/categories returns 7 categories', async () => {
    const res = await request('GET', '/api/categories');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.ok(Array.isArray(res.data.data));
    assert.strictEqual(res.data.data.length, 7);
  });

  await t.test('Catalog: GET /api/products returns catalog with filters', async () => {
    const res = await request('GET', '/api/products?category=kurti');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.ok(Array.isArray(res.data.data));
    assert.ok(res.data.data.length > 0);
    assert.ok(res.data.data.every((p) => p.category === 'kurti'));
  });

  await t.test('Catalog: GET /api/products/hanging-rack returns 3D rack products', async () => {
    const res = await request('GET', '/api/products/hanging-rack');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.ok(Array.isArray(res.data.data));
    assert.ok(res.data.data.length > 0);
    assert.ok(res.data.data.some((p) => p.hangerImage && p.hangerImage.includes('.svg')));
  });

  // 4. Coupons Validation
  await t.test('Coupons: Validate WELCOME10 coupon calculates 10% discount', async () => {
    const res = await request('POST', '/api/coupons/validate', {
      body: { code: 'WELCOME10', cartTotal: 2000 }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.discountAmount, 200);
  });

  await t.test('Coupons: Reject coupon when cart total below minimum order', async () => {
    const res = await request('POST', '/api/coupons/validate', {
      body: { code: 'FLAT200', cartTotal: 500 }
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.ok, false);
    assert.match(res.data.error, /minimum order/i);
  });

  // 5. Orders: Require Login, Server-Side Calculation & Atomic Stock Verification
  await t.test('Security: Block unauthenticated order placement', async () => {
    const res = await request('POST', '/api/orders', {
      body: {
        customer: {
          name: 'Guest User',
          email: 'guest@example.com',
          phone: '+91 91234 56789',
          address: '42 Lotus Lane',
          city: 'Delhi',
          state: 'Delhi',
          pincode: '110001'
        },
        items: [{ id: 'prod-kurti-1', quantity: 1 }],
        paymentMethod: 'COD'
      }
    });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.data.ok, false);
  });

  let createdOrderId = '';
  await t.test('Orders: Client price tampering is IGNORED; server recalculates true price', async () => {
    const testProd = await queryOne('SELECT id, price, sale_price, stock FROM products WHERE id = ?', ['prod-kurti-1']);
    const trueUnitPrice = testProd.sale_price !== null && testProd.sale_price !== undefined ? testProd.sale_price : testProd.price;
    const initialStock = testProd.stock;

    // Client price tampering attempt: Client sends unit price = Rs. 1
    const customerEmail = `priya-${Date.now()}@example.com`;
    const res = await request('POST', '/api/orders', {
      body: {
        customer: {
          name: 'Priya Verma',
          email: customerEmail,
          phone: '+91 91234 56789',
          address: '42 Lotus Lane',
          city: 'Delhi',
          state: 'Delhi',
          pincode: '110001'
        },
        items: [
          {
            id: 'prod-kurti-1',
            quantity: 2,
            price: 1 // Tampered price
          }
        ],
        couponCode: 'WELCOME10',
        paymentMethod: 'COD'
      }
    }, customerCookie);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);

    const order = res.data.data;
    createdOrderId = order.id;

    // Server subtotal MUST be true price * 2, NOT 2 * 1!
    const expectedSubtotal = trueUnitPrice * 2;
    assert.strictEqual(order.subtotal, expectedSubtotal, 'Subtotal must be calculated from database price');

    // Expected discount: 10% of expectedSubtotal
    const expectedDiscount = Math.round((expectedSubtotal * 10) / 100);
    assert.strictEqual(order.discount, expectedDiscount);

    // Verify stock was decremented in database
    const updatedProd = await queryOne('SELECT stock FROM products WHERE id = ?', ['prod-kurti-1']);
    assert.strictEqual(updatedProd.stock, initialStock - 2, 'Stock must be atomically decremented');
  });

  // 6. Orders: Automatic Stock Restoration on Cancel
  await t.test('Orders: Updating status to cancelled restores product stock in database', async () => {
    const prodBefore = await queryOne('SELECT stock FROM products WHERE id = ?', ['prod-kurti-1']);

    const res = await request('PUT', `/api/admin/orders/${createdOrderId}/status`, {
      body: { status: 'cancelled', note: 'Customer requested cancellation' }
    }, adminCookie);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.status, 'cancelled');

    // Verify stock was restored by 2!
    const prodAfter = await queryOne('SELECT stock FROM products WHERE id = ?', ['prod-kurti-1']);
    assert.strictEqual(prodAfter.stock, prodBefore.stock + 2, 'Stock must be automatically restored upon order cancellation');
  });

  await t.test('Orders: Reject invalid transition from cancelled back to delivered', async () => {
    const res = await request('PUT', `/api/admin/orders/${createdOrderId}/status`, {
      body: { status: 'delivered', note: 'Should not succeed' }
    }, adminCookie);
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.ok, false);
  });

  // 6b. UPI duplicate UTR detection
  await t.test('Payments: Reject duplicate UPI transaction UTR', async () => {
    const duplicateUtr = `UPI-DUPLICATE-UTR-${Date.now()}`;
    // First order with this UTR succeeds
    const firstRes = await request('POST', '/api/orders', {
      body: {
        customer: { name: 'Kavita', email: `kavita-${Date.now()}@example.com`, phone: '+91 98888 77777', address: 'Delhi', city: 'Delhi', state: 'Delhi', pincode: '110001' },
        items: [{ id: 'prod-kurti-1', quantity: 1 }],
        paymentMethod: 'UPI',
        transactionId: duplicateUtr
      }
    }, customerCookie);
    assert.strictEqual(firstRes.status, 200);

    // Second order with identical UTR must be rejected
    const secondRes = await request('POST', '/api/orders', {
      body: {
        customer: { name: 'Kavita 2', email: `kavita2-${Date.now()}@example.com`, phone: '+91 98888 77777', address: 'Delhi', city: 'Delhi', state: 'Delhi', pincode: '110001' },
        items: [{ id: 'prod-kurti-1', quantity: 1 }],
        paymentMethod: 'UPI',
        transactionId: duplicateUtr
      }
    }, customerCookie);
    assert.strictEqual(secondRes.status, 400);
    assert.strictEqual(secondRes.data.ok, false);
    assert.match(secondRes.data.error, /already been used/i);
  });

  // 6c. Order Tracking
  await t.test('Tracking: GET /api/orders/:orderNumber with phone succeeds', async () => {
    const res = await request('GET', `/api/orders/${createdOrderId}?phone=9123456789`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.id, createdOrderId);
  });

  // 7. Media Upload: Magic bytes check
  await t.test('Media: Upload valid JPEG image with magic bytes', async () => {
    const validJpeg = Buffer.from([
      0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
      0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43,
      0x00, 0x03, 0x02, 0x02, 0x02, 0x02, 0x02, 0x03, 0x02, 0x02, 0x02, 0x03,
      0xFF, 0xD9
    ]);

    const boundary = '----WebKitFormBoundaryTest123';
    const multipartBody = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test-upload.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      validJpeg,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);

    const res = await request('POST', '/api/admin/media/upload', {
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`
      },
      body: multipartBody
    }, adminCookie);

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.ok, true);
    assert.ok(res.data.data.url.startsWith('uploads/'));

    // Verify file exists on disk
    const fullPath = path.join(process.cwd(), res.data.data.url);
    assert.ok(fs.existsSync(fullPath), 'Uploaded file must exist in /uploads');
  });

  await t.test('Media: Reject fake image with invalid magic bytes (executable spoofing)', async () => {
    const fakeFile = Buffer.from('MZ...fake-exe-content-not-an-image');
    const boundary = '----WebKitFormBoundaryTest456';
    const multipartBody = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evil.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      fakeFile,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);

    const res = await request('POST', '/api/admin/media/upload', {
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`
      },
      body: multipartBody
    }, adminCookie);

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.ok, false);
    assert.match(res.data.error, /invalid image format/i);
  });

  // 8. Admin CRUD: Create, duplicate and delete product
  let newProdId = '';
  await t.test('Admin: Create new product', async () => {
    const res = await request('POST', '/api/admin/products', {
      body: {
        name: 'Smoke Test Linen Blazer',
        category: 'mens-wear',
        price: 3499,
        salePrice: 2999,
        sku: `AC-TEST-${Date.now()}`,
        stock: 20,
        images: ['assets/products/mens-wear-1.jpg'],
        hangerImage: 'assets/hanger/hanger-jacket-1.svg',
        featured: true
      }
    }, adminCookie);

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.ok, true);
    assert.strictEqual(res.data.data.name, 'Smoke Test Linen Blazer');
    newProdId = res.data.data.id;
  });

  await t.test('Admin: Duplicate product', async () => {
    const res = await request('POST', `/api/admin/products/${newProdId}/duplicate`, {}, adminCookie);
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.ok, true);
    assert.match(res.data.data.name, /\(Copy\)/);
  });

  // 9. Admin Change Password: clears must_change_password
  await t.test('Admin: Change password clears must_change_password flag', async () => {
    const res = await request('POST', '/api/admin/change-password', {
      body: {
        currentPassword: 'admin123',
        newPassword: 'newAdminPassword2026!'
      }
    }, adminCookie);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);

    const admin = await queryOne('SELECT must_change_password FROM users WHERE role = ?', ['admin']);
    assert.strictEqual(admin.must_change_password, 0, 'must_change_password must be set to 0');
  });

  // 10. Audit Log check
  await t.test('Audit Log: Entries recorded for admin actions', async () => {
    const res = await request('GET', '/api/admin/audit-logs', {}, adminCookie);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.ok, true);
    assert.ok(Array.isArray(res.data.data));
    assert.ok(res.data.data.length > 0);
  });

  // 11. Cleanup: Restore demo credentials so the UI login is always accessible
  await t.test('Cleanup: Restore demo credentials', async () => {
    const { hash, salt } = hashPassword('admin123');
    await execute("UPDATE users SET password_hash = ?, salt = ?, must_change_password = 0 WHERE email = 'admin@anjali.com'", [hash, salt]);
    const admin = await queryOne('SELECT email, password_hash, salt FROM users WHERE email = ?', ['admin@anjali.com']);
    assert.strictEqual(verifyPassword('admin123', admin.password_hash, admin.salt), true, 'Demo password must be restored');
  });
});
