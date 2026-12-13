/* ==========================================================================
   ANJALI CREATIVE COLLECTION - SHARED UI COMPONENTS & LAYOUT CONTROLLER
   Announcement bar, Header, Mini-Cart Drawer, 3D Product Cards, Toast System
   ========================================================================== */

import {
  getSettings,
  getCart,
  addToCart,
  updateCartItem,
  removeFromCart,
  getWishlist,
  toggleWishlist,
  isInWishlist
} from './api.js';

/* --------------------------------------------------------------------------
   ANNOUNCEMENT BAR COMPONENT
   -------------------------------------------------------------------------- */
export async function renderAnnouncementBar(containerId = 'announcement-bar-container') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { data: settings } = await getSettings();
  const text = settings.announcementText || 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available';

  container.innerHTML = `
    <div class="announcement-bar" role="region" aria-label="Store Announcement">
      <div class="marquee-track">
        <div class="marquee-item"><span>${text}</span><span class="divider">•</span></div>
        <div class="marquee-item"><span>${text}</span><span class="divider">•</span></div>
        <div class="marquee-item"><span>${text}</span><span class="divider">•</span></div>
        <div class="marquee-item"><span>${text}</span><span class="divider">•</span></div>
      </div>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   NAVBAR & HEADER COMPONENT
   -------------------------------------------------------------------------- */
export async function renderHeader(activePage = 'home', containerId = 'site-header-container') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { data: cart } = await getCart();
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const { data: wishlist } = await getWishlist();
  const wishlistCount = wishlist.length;

  container.innerHTML = `
    <header class="site-header" id="site-header">
      <div class="container">
        <div class="header-inner">
          <!-- Brand Logo -->
          <a href="index.html" class="brand-logo" aria-label="Anjali Creative Collection Home">
            <img src="assets/brand/logo.svg" alt="Anjali Creative Collection" width="200" height="42" />
          </a>

          <!-- Main Navigation -->
          <nav aria-label="Main Navigation">
            <ul class="nav-menu" id="nav-menu">
              <li><a href="index.html" class="nav-link ${activePage === 'home' ? 'active' : ''}">Home</a></li>
              <li><a href="shop.html" class="nav-link ${activePage === 'shop' ? 'active' : ''}">Shop</a></li>
              <li><a href="about.html" class="nav-link ${activePage === 'about' ? 'active' : ''}">About</a></li>
              <li><a href="blog.html" class="nav-link ${activePage === 'blog' ? 'active' : ''}">Blog</a></li>
              <li><a href="contact.html" class="nav-link ${activePage === 'contact' ? 'active' : ''}">Contact</a></li>
            </ul>
          </nav>

          <!-- Header Actions -->
          <div class="header-actions">
            <!-- Search Icon / Trigger -->
            <a href="shop.html" class="action-btn" title="Search Products" aria-label="Search">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            </a>

            <!-- Wishlist -->
            <a href="account.html#wishlist" class="action-btn" title="Wishlist" aria-label="Wishlist">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
              <span class="action-badge" id="header-wishlist-count" style="${wishlistCount > 0 ? '' : 'display:none;'}">${wishlistCount}</span>
            </a>

            <!-- Account / Login -->
            <a href="account.html" class="action-btn" title="My Account" aria-label="Account">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
            </a>

            <!-- Cart Trigger Button -->
            <button class="action-btn" id="open-cart-btn" title="Shopping Cart" aria-label="Shopping Cart">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
              <span class="action-badge" id="header-cart-count">${cartCount}</span>
            </button>

            <!-- Hamburger Button (Mobile) -->
            <button class="hamburger-btn" id="hamburger-btn" aria-label="Toggle navigation menu" aria-expanded="false">
              <span></span>
              <span></span>
              <span></span>
            </button>
          </div>
        </div>
      </div>
    </header>
  `;

  // Attach Header scroll shadow
  const header = document.getElementById('site-header');
  window.addEventListener('scroll', () => {
    if (window.scrollY > 20) {
      header.classList.add('header-scrolled');
    } else {
      header.classList.remove('header-scrolled');
    }
  }, { passive: true });

  // Attach Hamburger menu toggle
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const navMenu = document.getElementById('nav-menu');
  if (hamburgerBtn && navMenu) {
    hamburgerBtn.addEventListener('click', () => {
      const isOpen = navMenu.classList.toggle('mobile-open');
      hamburgerBtn.setAttribute('aria-expanded', isOpen);
    });
  }

  // Attach Cart Drawer Open Trigger
  const cartBtn = document.getElementById('open-cart-btn');
  if (cartBtn) {
    cartBtn.addEventListener('click', openCartDrawer);
  }

  // Listen to Cart and Wishlist updates
  window.addEventListener('acc:cart-updated', (e) => {
    const newCart = e.detail.cart;
    const count = newCart.reduce((sum, item) => sum + item.quantity, 0);
    const badge = document.getElementById('header-cart-count');
    if (badge) {
      badge.textContent = count;
      badge.classList.remove('badge-bounce');
      void badge.offsetWidth;
      badge.classList.add('badge-bounce');
    }
    renderCartDrawerItems(newCart);
  });

  window.addEventListener('acc:wishlist-updated', (e) => {
    const count = e.detail.wishlist.length;
    const badge = document.getElementById('header-wishlist-count');
    if (badge) {
      badge.textContent = count;
      badge.style.display = count > 0 ? 'flex' : 'none';
      badge.classList.remove('badge-bounce');
      void badge.offsetWidth;
      badge.classList.add('badge-bounce');
    }
  });
}

/* --------------------------------------------------------------------------
   MINI-CART DRAWER COMPONENT
   -------------------------------------------------------------------------- */
export function initCartDrawer() {
  let drawerRoot = document.getElementById('cart-drawer-root');
  if (!drawerRoot) {
    drawerRoot = document.createElement('div');
    drawerRoot.id = 'cart-drawer-root';
    document.body.appendChild(drawerRoot);
  }

  drawerRoot.innerHTML = `
    <div class="cart-drawer-overlay" id="cart-drawer-overlay">
      <div class="cart-drawer" role="dialog" aria-modal="true" aria-label="Shopping Bag">
        <div class="cart-drawer-header">
          <div class="cart-drawer-title">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
            Your Shopping Bag
          </div>
          <button class="action-btn" id="close-cart-btn" aria-label="Close cart">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>

        <div class="cart-drawer-body" id="cart-drawer-items">
          <!-- Populated dynamically -->
        </div>

        <div class="cart-drawer-footer" id="cart-drawer-footer">
          <div class="drawer-subtotal">
            <span>Subtotal:</span>
            <span id="drawer-subtotal-val">Rs. 0</span>
          </div>
          <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 16px;">Taxes and shipping calculated at checkout.</p>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <a href="checkout.html" class="btn btn-primary" style="width: 100%;">Proceed to Checkout &rarr;</a>
            <a href="cart.html" class="btn btn-outline" style="width: 100%;">View Full Cart</a>
          </div>
        </div>
      </div>
    </div>
  `;

  const overlay = document.getElementById('cart-drawer-overlay');
  const closeBtn = document.getElementById('close-cart-btn');

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeCartDrawer();
  });

  if (closeBtn) closeBtn.addEventListener('click', closeCartDrawer);

  // Initial populate
  getCart().then(({ data }) => renderCartDrawerItems(data));
}

export function openCartDrawer() {
  const overlay = document.getElementById('cart-drawer-overlay');
  if (overlay) overlay.classList.add('active');
  document.body.style.overflow = 'hidden';
}

export function closeCartDrawer() {
  const overlay = document.getElementById('cart-drawer-overlay');
  if (overlay) overlay.classList.remove('active');
  document.body.style.overflow = '';
}

function renderCartDrawerItems(cart) {
  const body = document.getElementById('cart-drawer-items');
  const footer = document.getElementById('cart-drawer-footer');
  const subtotalEl = document.getElementById('drawer-subtotal-val');
  if (!body) return;

  if (!cart || cart.length === 0) {
    body.innerHTML = `
      <div style="text-align: center; padding: 60px 10px;">
        <div style="width: 70px; height: 70px; border-radius: 50%; background: var(--mint); display: flex; align-items: center; justify-content: center; margin: 0 auto 20px;">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--navy)" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path></svg>
        </div>
        <h4 style="margin-bottom: 8px;">Your bag is empty</h4>
        <p style="margin-bottom: 24px;">Discover pieces from our latest fashion collections.</p>
        <a href="shop.html" class="btn btn-primary btn-sm" onclick="closeCartDrawer()">Shop Now</a>
      </div>
    `;
    if (footer) footer.style.display = 'none';
    return;
  }

  if (footer) footer.style.display = 'block';

  let subtotal = 0;
  body.innerHTML = '';

  cart.forEach((item) => {
    const itemTotal = item.price * item.quantity;
    subtotal += itemTotal;

    const row = document.createElement('div');
    row.className = 'cart-item-row';
    row.innerHTML = `
      <img src="${item.image}" alt="${item.name}" class="cart-item-thumb" />
      <div class="cart-item-meta">
        <a href="product.html?id=${item.productId}" class="cart-item-title">${item.name}</a>
        <span class="cart-item-variants">Size: ${item.selectedSize} | Color: ${item.selectedColor}</span>
        <span class="cart-item-price">Rs. ${item.price}</span>
        <div class="qty-stepper" style="margin-top: 6px;">
          <button class="qty-btn btn-dec" data-id="${item.id}" aria-label="Decrease quantity">-</button>
          <span class="qty-val">${item.quantity}</span>
          <button class="qty-btn btn-inc" data-id="${item.id}" aria-label="Increase quantity">+</button>
        </div>
      </div>
      <button class="btn-remove-item" data-id="${item.id}" title="Remove item" aria-label="Remove item">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
      </button>
    `;

    // Hook buttons
    row.querySelector('.btn-dec').addEventListener('click', () => {
      updateCartItem(item.id, item.quantity - 1);
    });
    row.querySelector('.btn-inc').addEventListener('click', () => {
      updateCartItem(item.id, item.quantity + 1);
    });
    row.querySelector('.btn-remove-item').addEventListener('click', () => {
      removeFromCart(item.id);
    });

    body.appendChild(row);
  });

  if (subtotalEl) {
    subtotalEl.textContent = `Rs. ${subtotal}`;
  }
}

/* --------------------------------------------------------------------------
   3D TILT PRODUCT CARD COMPONENT
   -------------------------------------------------------------------------- */
export function createProductCard(product) {
  const card = document.createElement('div');
  card.className = 'product-card tilt-card reveal-on-scroll';
  card.dataset.productId = product.id;

  const discountPercent = product.salePrice && product.salePrice < product.price
    ? Math.round(((product.price - product.salePrice) / product.price) * 100)
    : 0;

  const starsHtml = '★'.repeat(Math.round(product.rating || 5)) + '☆'.repeat(5 - Math.round(product.rating || 5));

  // Build Badges
  let badgeHtml = '';
  if (discountPercent > 0) {
    badgeHtml += `<span class="badge badge-sale">-${discountPercent}%</span>`;
  }
  if (product.isNew) {
    badgeHtml += `<span class="badge badge-new">NEW</span>`;
  }

  // Color Swatches
  let swatchesHtml = '';
  if (product.colors && product.colors.length > 1) {
    swatchesHtml = `
      <div class="card-swatches">
        ${product.colors.map(c => `<span class="swatch-dot" style="background-color: ${c.hex};" title="${c.name}"></span>`).join('')}
      </div>
    `;
  }

  card.innerHTML = `
    <div class="card-media-wrapper tilt-layer-media">
      <div class="card-badge-container tilt-layer-badge">
        ${badgeHtml}
      </div>
      <button class="btn-wishlist tilt-layer-badge" aria-label="Add to wishlist" data-id="${product.id}">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
      </button>
      <a href="product.html?id=${product.id}">
        <img src="${product.images[0]}" alt="${product.name}" class="card-image" loading="lazy" />
      </a>
      <button class="quick-add-btn tilt-layer-button" data-id="${product.id}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        Quick Add
      </button>
    </div>

    <div class="card-content">
      <span class="card-category">${product.category.replace('-', ' ')}</span>
      <h3 class="card-title">
        <a href="product.html?id=${product.id}">${product.name}</a>
      </h3>
      <div class="card-rating">
        <span class="stars">${starsHtml}</span>
        <span class="rating-count">(${product.reviewCount || 12})</span>
      </div>
      <div class="card-pricing">
        <span class="price-current">Rs. ${product.salePrice || product.price}</span>
        ${product.salePrice && product.salePrice < product.price ? `<span class="price-original">Rs. ${product.price}</span>` : ''}
      </div>
      ${swatchesHtml}
    </div>
  `;

  // Attach 3D Tilt Dynamics on Mouse Move
  attachTiltEffect(card);

  // Wishlist toggle
  const wishlistBtn = card.querySelector('.btn-wishlist');
  isInWishlist(product.id).then(active => {
    if (active) wishlistBtn.classList.add('active');
  });

  wishlistBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const { added } = await toggleWishlist(product.id);
    wishlistBtn.classList.toggle('active', added);
    showToast(added ? 'Saved to your wishlist' : 'Removed from wishlist', 'info');
  });

  // Quick Add Button
  const quickAddBtn = card.querySelector('.quick-add-btn');
  quickAddBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await addToCart(product.id, 1, {
      size: product.sizes ? product.sizes[0] : 'Standard',
      color: product.colors ? product.colors[0].name : 'Default',
      image: product.images[0]
    });
    showToast(`Added "${product.name}" to cart!`, 'success');
  });

  return card;
}

/**
 * Attaches smooth 3D mouse parallax tilt to a card element
 */
function attachTiltEffect(card) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let bounds;

  function onMouseEnter() {
    bounds = card.getBoundingClientRect();
  }

  function onMouseMove(e) {
    if (!bounds) bounds = card.getBoundingClientRect();
    const mouseX = e.clientX - bounds.left;
    const mouseY = e.clientY - bounds.top;

    const xPct = (mouseX / bounds.width - 0.5) * 2;
    const yPct = (mouseY / bounds.height - 0.5) * 2;

    const maxTilt = 12; // degrees
    const rotateX = -yPct * maxTilt;
    const rotateY = xPct * maxTilt;

    card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(10px)`;
  }

  function onMouseLeave() {
    card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateZ(0px)';
  }

  card.addEventListener('mouseenter', onMouseEnter);
  card.addEventListener('mousemove', onMouseMove, { passive: true });
  card.addEventListener('mouseleave', onMouseLeave);
}

/* --------------------------------------------------------------------------
   TOAST NOTIFICATION ENGINE
   -------------------------------------------------------------------------- */
export function showToast(message, type = 'success', duration = 3000) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let icon = '✓';
  if (type === 'error') icon = '✕';
  if (type === 'info') icon = 'ℹ';

  toast.innerHTML = `
    <span style="font-weight: 800; font-size: 1.1rem;">${icon}</span>
    <span style="flex: 1;">${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px) scale(0.95)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

/* --------------------------------------------------------------------------
   SCROLL REVEAL OBSERVER
   -------------------------------------------------------------------------- */
export function initScrollReveal() {
  const elements = document.querySelectorAll('.reveal-on-scroll');
  if (!elements.length) return;

  // Immediately reveal elements that are already within or near the viewport
  elements.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight + 100) {
      el.classList.add('is-revealed');
    }
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }
    });
  }, {
    rootMargin: '0px 0px -20px 0px',
    threshold: 0.05
  });

  elements.forEach((el) => observer.observe(el));
}

/* --------------------------------------------------------------------------
   FOOTER COMPONENT
   -------------------------------------------------------------------------- */
export function renderFooter(containerId = 'site-footer-container') {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <!-- Col 1: Brand Info -->
          <div class="footer-col">
            <img src="assets/brand/logo.svg" alt="Anjali Creative Collection" width="220" style="filter: brightness(0) invert(1); margin-bottom: 20px;" />
            <p>Modern fashion essentials crafted for everyday elegance, pure comfort, and timeless beauty. Thoughtfully designed in New Delhi.</p>
            <div class="footer-socials">
              <a href="#" class="social-icon-btn" aria-label="Instagram"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg></a>
              <a href="#" class="social-icon-btn" aria-label="Facebook"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg></a>
              <a href="#" class="social-icon-btn" aria-label="Pinterest"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0z"></path><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line></svg></a>
            </div>
          </div>

          <!-- Col 2: Shop Links -->
          <div class="footer-col">
            <h4>Shop Collections</h4>
            <ul class="footer-links">
              <li><a href="shop.html?category=kurti">Kurtis & Ethnic</a></li>
              <li><a href="shop.html?category=western-wear">Western Wear</a></li>
              <li><a href="shop.html?category=mens-wear">Men's Wardrobe</a></li>
              <li><a href="shop.html?category=shoes">Footwear & Mules</a></li>
              <li><a href="shop.html?category=accessories">Bags & Jewelry</a></li>
            </ul>
          </div>

          <!-- Col 3: Customer Care -->
          <div class="footer-col">
            <h4>Customer Care</h4>
            <ul class="footer-links">
              <li><a href="contact.html">Track Your Order</a></li>
              <li><a href="contact.html">Shipping & Returns</a></li>
              <li><a href="contact.html">Size Guide</a></li>
              <li><a href="contact.html">Help & FAQs</a></li>
            </ul>
          </div>

          <!-- Col 4: Newsletter -->
          <div class="footer-col">
            <h4>Stay in the Circle</h4>
            <p>Get 10% off your first purchase plus insider access to seasonal launches.</p>
            <form onsubmit="event.preventDefault(); window.ACC_TOAST('Thank you for subscribing!', 'success');" style="display: flex; gap: 8px;">
              <input type="email" placeholder="Your email address" required style="padding: 10px 16px; border-radius: var(--radius-pill); border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.1); color: #fff; outline: none; width: 100%;" />
              <button type="submit" class="btn btn-mint btn-sm" style="white-space: nowrap;">Join</button>
            </form>
          </div>
        </div>

        <div class="footer-bottom">
          <div>&copy; 2026 Anjali Creative Collection. All rights reserved.</div>
          <div>Built with modern Vanilla HTML5, CSS & ES Modules • Frontend Only</div>
        </div>
      </div>
    </footer>
  `;

  if (!window.__accN8nChatLoaded && !document.querySelector('link[href*="@n8n/chat"]')) {
    window.__accN8nChatLoaded = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/@n8n/chat/dist/style.css';
    document.head.appendChild(link);

    import('https://cdn.jsdelivr.net/npm/@n8n/chat/dist/chat.bundle.es.js')
      .then(({ createChat }) => {
        createChat({
          webhookUrl: 'https://anjalifirst.app.n8n.cloud/webhook/83f7a4bb-4f11-4c2a-a51b-0cd499b10082/chat'
        });
      })
      .catch(() => {});
  }
}

// Global hook for inline handlers if needed
window.ACC_TOAST = showToast;
