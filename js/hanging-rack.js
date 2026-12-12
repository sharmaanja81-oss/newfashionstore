/* ==========================================================================
   ANJALI CREATIVE COLLECTION - SIGNATURE HANGING RACK ENGINE
   Physics-based pendulum swinging on a 3D rope/rail.
   Full support for Plan A (cutout hanger) + Plan B (wooden hanger boutique card fallback).
   ========================================================================== */

import { getHangingRackProducts } from './api.js';


// ---------------------------------------------------------------------------
// Auto-normalise hanger photos: crop the empty transparent / white margins so
// the hook always touches the rail and every garment is scaled in the same
// fixed box (no matter what size or padding the uploaded photo has).
// ---------------------------------------------------------------------------
function normalizeHangerImage(img) {
  try {
    const MAX = 700;
    const sc = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * sc));
    const h = Math.max(1, Math.round(img.naturalHeight * sc));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;

    // Does the picture have a transparent background?
    let transparent = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) transparent++;
    const hasAlpha = transparent / (w * h) > 0.02;

    const isContent = (i) => hasAlpha
      ? d[i + 3] > 24
      : d[i + 3] > 24 && !(d[i] > 244 && d[i + 1] > 244 && d[i + 2] > 244); // white-background JPG

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (isContent((y * w + x) * 4)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return; // nothing detected, keep original
    const cw = maxX - minX + 1, ch = maxY - minY + 1;
    const out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    const octx = out.getContext('2d');
    octx.drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
    // use the original full resolution when possible for crispness
    const k = 1 / sc;
    if (k > 1) {
      const fw = Math.round(cw * k), fh = Math.round(ch * k);
      const big = document.createElement('canvas');
      big.width = fw; big.height = fh;
      big.getContext('2d').drawImage(img, minX * k, minY * k, fw, fh, 0, 0, fw, fh);
      img.src = big.toDataURL('image/png');
    } else {
      img.src = out.toDataURL('image/png');
    }
  } catch (e) {
    /* cross-origin image: leave as is */
  } finally {
    img.classList.add('hanger-ready');
  }
}

function setupHangerImage(img) {
  if (!img || img.dataset.normalized) return;
  const run = () => {
    if (img.dataset.normalized) return;
    img.dataset.normalized = '1';
    normalizeHangerImage(img);
  };
  if (img.complete && img.naturalWidth) run();
  else img.addEventListener('load', run, { once: true });
  setTimeout(() => img.classList.add('hanger-ready'), 2500); // never stay hidden
}

export async function renderHangingRack(containerId = 'hanging-rack-container') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { data: products } = await getHangingRackProducts();
  if (!products || products.length === 0) return;

  // Render Section Structure
  container.innerHTML = `
    <div class="container">
      <div class="section-header section-header-centered">
        <div>
          <span class="pill-badge">Boutique Signature</span>
          <h2 class="section-title" style="margin-top: 12px;">The <span class="highlight-chip">Hanging Rack</span></h2>
          <p class="section-desc">Hand-picked wardrobe essentials suspended on our boutique rail. Hover or tap to sway, click any piece to shop.</p>
        </div>
      </div>
    </div>

    <div class="rack-rail-container">
      <!-- 3D Metallic Rail and Wall Brackets -->
      <div class="rack-wall-mount-left"></div>
      <div class="rack-rail-bar"></div>
      <div class="rack-wall-mount-right"></div>

      <!-- Navigation Arrows -->
      <button class="rack-nav-btn rack-nav-prev" aria-label="Previous items" id="rack-prev-btn">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
      </button>
      <button class="rack-nav-btn rack-nav-next" aria-label="Next items" id="rack-next-btn">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
      </button>

      <!-- Scrollable Track for Hangers -->
      <div class="rack-track-wrapper" id="rack-track-wrapper">
        <div class="rack-track" id="rack-items-track">
          <!-- Dynamically populated -->
        </div>
      </div>
    </div>
  `;

  const track = document.getElementById('rack-items-track');
  const trackWrapper = document.getElementById('rack-track-wrapper');

  // Generate Hanger Units (Plan A or Plan B)
  products.forEach((product, index) => {
    const unit = document.createElement('div');
    unit.className = 'hanger-unit idle-float';
    unit.style.animationDelay = `${(index % 4) * 0.4}s`;
    unit.dataset.productId = product.id;

    const displayPrice = product.salePrice ? `Rs. ${product.salePrice}` : `Rs. ${product.price}`;

    if (product.hangerImage && product.hangerImage.trim() !== '') {
      // PLAN A: Direct Garment Cutout on Hanger (hook is integrated in the SVG)
      unit.innerHTML = `
        <div class="hanger-garment-wrapper" style="margin-top: -24px;">
          <img src="${product.hangerImage}" 
               alt="${product.name} on hanger" 
               class="hanger-garment-img" 
               onerror="this.parentElement.innerHTML = getPlanBFallbackHtml('${product.images[0]}');" />
          <div class="hanger-tag-pill">
            <div class="hanger-tag-title">${product.name}</div>
            <div class="hanger-tag-price">${displayPrice}</div>
          </div>
        </div>
      `;
    } else {
      // PLAN B: Automatic Fallback - 3D Wooden Hanger + Suspension Cords + Suspended Product Card
      unit.innerHTML = `
        <div class="hanger-hook">
          <svg viewBox="0 0 24 38" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M 12 36 L 12 20 C 12 12 21 8 21 4 C 21 1.5 17 0.5 12 3 C 8 5 8 10 8 11" 
                  stroke="#475569" stroke-width="3.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="hanger-fallback-assembly">
          <!-- 3D Wooden Hanger Bar -->
          <svg class="wooden-hanger-bar" viewBox="0 0 180 34" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="woodGrad-${product.id}" x1="0" y1="0" x2="180" y2="34" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#C68B59" />
                <stop offset="50%" stop-color="#E5B287" />
                <stop offset="100%" stop-color="#A76E3E" />
              </linearGradient>
            </defs>
            <path d="M 10 32 C 55 18 75 10 90 10 C 105 10 125 18 170 32 C 172 33 175 31 173 28 C 168 18 125 4 92 4 L 88 4 C 55 4 12 18 7 28 C 5 31 8 33 10 32 Z" 
                  fill="url(#woodGrad-${product.id})" stroke="#8C5528" stroke-width="1.2"/>
            <rect x="25" y="30" width="130" height="4" rx="2" fill="#8C5528"/>
          </svg>

          <!-- Suspension Cords -->
          <div class="suspension-cords">
            <div class="cord-line"></div>
            <div class="cord-line"></div>
          </div>

          <!-- Suspended Boutique Product Tag/Card -->
          <div class="suspended-product-card">
            <div class="suspended-thumb-wrap">
              <img src="${product.images[0]}" alt="${product.name}" loading="lazy"/>
            </div>
            <div class="hanger-tag-title">${product.name}</div>
            <div class="hanger-tag-price">${displayPrice}</div>
          </div>
        </div>
      `;
    }

    // Make every hanger photo the same size + hook touching the rail
    setupHangerImage(unit.querySelector('.hanger-garment-img'));

    // Interactive Pendulum Physics on Click / Hover
    unit.addEventListener('mouseenter', () => {
      unit.classList.remove('idle-float');
      unit.classList.remove('swinging');
      void unit.offsetWidth; // Trigger reflow to restart animation
      unit.classList.add('swinging');
    });

    unit.addEventListener('mouseleave', () => {
      setTimeout(() => {
        unit.classList.remove('swinging');
        unit.classList.add('idle-float');
      }, 1800);
    });

    unit.addEventListener('click', (e) => {
      // Swings vigorously on click and navigates to product.html
      unit.classList.remove('idle-float');
      unit.classList.add('swinging');
      setTimeout(() => {
        window.location.href = `product.html?id=${product.id}`;
      }, 350);
    });

    track.appendChild(unit);
  });

  // Scroll controls
  const prevBtn = document.getElementById('rack-prev-btn');
  const nextBtn = document.getElementById('rack-next-btn');

  if (prevBtn && nextBtn && trackWrapper) {
    prevBtn.addEventListener('click', () => {
      trackWrapper.scrollBy({ left: -320, behavior: 'smooth' });
    });
    nextBtn.addEventListener('click', () => {
      trackWrapper.scrollBy({ left: 320, behavior: 'smooth' });
    });
  }

  // Scroll Physics: Pendulum swings when the user scrolls the page
  let lastScrollY = window.scrollY;
  let scrollTimeout;

  window.addEventListener('scroll', () => {
    const currentScrollY = window.scrollY;
    const delta = currentScrollY - lastScrollY;
    lastScrollY = currentScrollY;

    if (Math.abs(delta) > 12) {
      const units = track.querySelectorAll('.hanger-unit');
      const tiltAngle = Math.max(-5, Math.min(5, delta * 0.15));
      units.forEach((u, i) => {
        u.style.transform = `rotate(${tiltAngle * (i % 2 === 0 ? 1 : 0.8)}deg)`;
      });

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        units.forEach((u) => {
          u.style.transform = '';
        });
      }, 300);
    }
  }, { passive: true });
}

// Fallback HTML generator helper for Plan B when image fails
window.getPlanBFallbackHtml = function(imgSrc) {
  return `
    <div class="hanger-fallback-assembly">
      <div class="suspension-cords" style="margin-top: 10px;">
        <div class="cord-line"></div>
        <div class="cord-line"></div>
      </div>
      <div class="suspended-product-card">
        <div class="suspended-thumb-wrap">
          <img src="${imgSrc}" alt="Product" />
        </div>
      </div>
    </div>
  `;
};
