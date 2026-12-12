# Anjali Creative Collection — Modern Fashion E-Commerce Store & Real Backend

A complete modern fashion e-commerce storefront, WooCommerce-style admin dashboard, and production-ready **Node.js + SQLite backend** built with zero frameworks, zero heavy dependencies, and zero build steps.

Inspired by the **Clothy** modern fashion aesthetic with rounded geometry (16–28px), Google Fonts ("Poppins" / "Plus Jakarta Sans"), Three.js 3D hero interactions, and an interactive pendulum-swinging **"Hanging Rack"** signature section.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js (>= 22.5, tested on v24.18) | Pure built-ins: `http`, `node:sqlite`, `crypto.scrypt`, `fs`, `node:test` |
| **Database** | SQLite via built-in `node:sqlite` (`DatabaseSync`) | Stored in `/data/store.db` with WAL mode & foreign keys enabled |
| **Migrations** | Versioned SQL scripts in `/server/migrations` | Auto-executed on server startup via `runMigrations()` |
| **Authentication** | `crypto.scrypt` password hashing + Session cookies | `httpOnly`, `SameSite=Lax` cookies with server-side session expiry & rate limiting |
| **Security** | CSRF validation, CSP headers, traversal guards | Image uploads checked via magic bytes (`image/jpeg`, `image/png`, `image/webp`) |
| **Frontend** | Vanilla HTML5, CSS3, ES Modules (Plain JS) | Zero build steps; Three.js r128 for 3D hero; CSS transforms for 3D card tilt & hanging rack |
| **Test Runner** | Native Node.js Test Runner (`node:test`) | 22 comprehensive automated smoke tests covering all business rules |

---

## 🎨 Brand & Color Palette

All colors are centralized as CSS custom properties in [`css/tokens.css`](file:///c:/Users/Anjali%20kumari/Downloads/ecommerce%20fashion/css/tokens.css):

- `--navy`: `#1E2A44` (Headings, primary buttons, top announcement bar, footer)
- `--green`: `#138A3E` (Accent, price highlight, success badges)
- `--mint`: `#CFE5BB` (Soft circles/blobs behind products, highlight chips)
- `--blush`: `#F0A9A1` (Secondary accent, sale badge, warm hover)
- `--lavender`: `#D9D3FA` (Page background gradient, soft tinted sections)
- `--white`: `#FFFFFF` (Surface cards, dialogs)
- `--text-muted`: `#5B6579` (Secondary text, descriptions, captions)

---

## 🚀 Getting Started

### 1. Environment Configuration
Copy the provided `.env.example` file to `.env`:
```bash
cp .env.example .env
```
Default configuration values:
```ini
PORT=8080
SESSION_SECRET=anjali_creative_super_secret_session_key_2026
STORE_URL=http://localhost:8080
NODE_ENV=development
```

### 2. Seed Database
Initialize SQLite database `/data/store.db` with 7 categories, 36 products (with color/size variants & hanger SVGs), active coupons, demo reviews, and store settings:
```bash
npm run seed
```

### 3. Start Server
Launch the REST API server and static storefront:
```bash
npm start
```
Or directly:
```bash
node server.mjs
```

### 4. Run Automated Test Suite
Run the 22 automated smoke tests verifying authentication, catalog filtering, coupon discounts, server-side price recalculation, atomic transactions, stock deduction/restoration, and security boundaries:
```bash
npm test
```

---

## 🌐 Live URLs & Demo Accounts

Once the server is running on `http://localhost:8080`:

| Page | URL | Description |
| :--- | :--- | :--- |
| **Storefront Home** | [http://localhost:8080/](http://localhost:8080/) | Announcement bar, 3D Three.js hero, signature Hanging Rack, categories |
| **Shop Catalog** | [http://localhost:8080/shop.html](http://localhost:8080/shop.html) | Search, category filters, price slider, size/color filters, 3D cards |
| **Product Detail** | [http://localhost:8080/product.html?id=prod-men-var-shirt](http://localhost:8080/product.html?id=prod-men-var-shirt) | 4-color variable shirt, size selector, dynamic gallery, review submission |
| **Shopping Cart** | [http://localhost:8080/cart.html](http://localhost:8080/cart.html) | Quantity updates, live price totals, coupon input, free shipping progress |
| **Checkout** | [http://localhost:8080/checkout.html](http://localhost:8080/checkout.html) | COD & UPI payment, server-side stock verification, address input |
| **Order Tracking** | [http://localhost:8080/account.html](http://localhost:8080/account.html) | Customer portal: my orders, tracking status, address book, wishlist |
| **Admin Portal** | [http://localhost:8080/admin/](http://localhost:8080/admin/) | Complete store management dashboard (KPIs, products, orders, media, coupons) |

### Demo Accounts:
- **Admin Portal Demo:**
  - Email: `admin@anjali.com`
  - Default Password: `admin123`
  - *Note:* The admin account has `must_change_password = 1` set on initial seed. Upon first login, a prompt requires setting a new secure password before accessing the store management dashboard.
- **Customer Demo:**
  - Email: `pooja.sharma@example.com`
  - Password: `customer123`

---

## 🪝 Hanging Rack Architecture (Plan A & Plan B)

The **"Hanging Rack"** on the home page features realistic pendulum swing physics (swaying smoothly with mouse hover, touch interaction, and page scroll):
1. **Plan A (Cutout Garment Visual):** Garments with a dedicated SVG or PNG in `assets/hanger/` render suspended from metallic hooks.
2. **Plan B (Automatic Fallback Tag):** Garments without a custom hanger graphic automatically fallback to an artisanal wooden hanger holding the primary product photograph in a boutique tag frame.

To change or assign a hanger image via Admin:
1. Navigate to **Admin > Products & Inventory > Edit**.
2. Update the **Hanging Rack Image** field (e.g., `assets/hanger/hanger-shirt-1.svg` or `/uploads/...`).
3. Click **Save Product**. The home page Hanging Rack updates instantly.

---

## 🛡️ Business Rules & Security

- **Server-Side Price Authority:** Client-submitted prices, discounts, or subtotals are strictly ignored. On checkout (`POST /api/orders`), the server re-fetches products from SQLite, verifies stock availability, and recalculates subtotal, coupon discount, GST (5%), and shipping (free over Rs. 999, else Rs. 99).
- **Atomic Stock Control:** Order creation executes inside an atomic SQLite transaction (`BEGIN IMMEDIATE`). If an order is cancelled or refunded via Admin (`PUT /api/admin/orders/:id/status`), inventory is automatically restored.
- **Duplicate UTR Prevention:** Manual UPI payments validate transaction reference IDs (UTR) against past orders to reject duplicate submissions.
- **Magic Bytes Verification:** Uploaded files (`POST /api/admin/media/upload`) are validated by examining file signatures (JPEG: `FF D8 FF`, PNG: `89 50 4E 47`, WebP: `RIFF...WEBP`, SVG: `<svg`) up to 5 MB.
- **Rate Limiting:** In-memory sliding rate limiting on sensitive endpoints (Login: 10 req/min; Checkout: 20 req/min).

---

## 💳 Payment Gateway Extensions (Razorpay)

The payment architecture in `/server/payments/` uses a modular dispatcher:
- `cod.mjs`: Cash on delivery with order status `processing` and payment status `pending`.
- `upi.mjs`: Instant UPI URI string generation and manual UTR verification.
- `razorpay.mjs`: Prepared stub for Razorpay Orders API & webhook HMAC signature verification. To enable:
  1. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to `.env`.
  2. In `admin/index.html` (Settings > Payments), toggle `enableRazorpay` to `true`.
  3. Uncomment the API exchange in `server/payments/razorpay.mjs`.
