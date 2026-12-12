/* ==========================================================================
   ANJALI CREATIVE COLLECTION - ADMIN-EDITABLE SITE CONTENT (public side)
   Loads page content saved from Admin > Homepage Editor and applies it.
   Text supports  *word*  (highlight chip)  and line breaks.
   ========================================================================== */

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Escape + *chip* + newline -> <br>
export function fmt(text) {
  return esc(text)
    .replace(/\*([^*\n]+)\*/g, '<span class="highlight-chip">$1</span>')
    .replace(/\n/g, '<br />');
}

// Only allow relative paths or http(s) links
export function safeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^(https?:)?\/\//i.test(u) || /^[\w./#?=&%-]+$/.test(u) || u.startsWith('mailto:') || u.startsWith('tel:')) return u;
  return '';
}

let _cache = null;
export async function getSiteContent(page) {
  try {
    if (!_cache) {
      const r = await fetch('/api/site-content', { credentials: 'include' });
      const j = await r.json();
      _cache = j.data || {};
    }
    return page ? _cache[page] || null : _cache;
  } catch (e) {
    return null; // network problem: pages keep their built-in HTML
  }
}

const $ = (sel, root = document) => root.querySelector(sel);

function setHeader(section, c) {
  if (!section || !c) return;
  const badge = $('.pill-badge', section); if (badge) badge.textContent = c.badge || '';
  const title = $('.section-title', section); if (title) title.innerHTML = fmt(c.title);
  const desc = $('.section-desc', section); if (desc) desc.textContent = c.desc || '';
}

function hideIf(el, visible) { if (el && visible === false) el.style.display = 'none'; }

// ---------------------------------------------------------------- HOME ----
export function applyHomeContent(c) {
  if (!c) return;
  const h = c.hero || {};
  const tag = $('.hero-tag span'); if (tag) tag.textContent = h.tag || '';
  const title = $('.hero-title'); if (title) title.innerHTML = fmt(h.title);
  const desc = $('.hero-desc'); if (desc) desc.textContent = h.subtitle || '';
  const btns = document.querySelectorAll('.hero-buttons a');
  if (btns[0]) { btns[0].textContent = h.primaryBtnText || ''; btns[0].href = safeUrl(h.primaryBtnLink) || 'shop.html'; }
  if (btns[1]) { btns[1].textContent = h.secondaryBtnText || ''; btns[1].href = safeUrl(h.secondaryBtnLink) || 'shop.html'; }
  const img = $('#hero-model-img'); if (img && h.image) img.src = h.image;
  const p1 = $('.hero-pill-1 span:last-child'); if (p1) p1.textContent = h.pill1Text || '';
  const p2 = document.querySelectorAll('.hero-pill-2 span');
  if (p2[0]) p2[0].textContent = h.pill2Rating || '';
  if (p2[1]) p2[1].textContent = h.pill2Text || '';
  const trusted = $('.trusted-by');
  if (trusted) {
    hideIf(trusted, h.showTrusted);
    const lbl = $('.trusted-label', trusted); if (lbl) lbl.textContent = h.trustedLabel || '';
    const logos = $('.trusted-logos', trusted);
    if (logos) logos.innerHTML = (h.trustedBrands || []).map((b) => `<div class="trusted-logo-item"><span style="color: var(--navy); font-weight: 800;">${esc(b)}</span></div>`).join('');
  }

  const cat = $('#categories-section');
  setHeader(cat, c.categories); hideIf(cat, c.categories && c.categories.visible);
  const catBtn = cat && $('.section-header > a.btn', cat); if (catBtn && c.categories) catBtn.textContent = c.categories.buttonText || '';

  const na = $('#new-arrivals-section');
  setHeader(na, c.arrivals); hideIf(na, c.arrivals && c.arrivals.visible);
  const naBtn = na && $('.btn.btn-primary.btn-lg', na); if (naBtn && c.arrivals) naBtn.textContent = c.arrivals.buttonText || '';

  const o = c.offer;
  const banner = $('.offer-banner-card');
  if (banner && o) {
    hideIf(banner.closest('section'), o.visible);
    $('.pill-badge', banner).textContent = o.badge || '';
    $('h3', banner).textContent = o.title || '';
    $('.offer-content > p', banner).textContent = o.desc || '';
    const code = o.code || '';
    $('.coupon-pill span', banner).textContent = code ? `CODE: ${code}` : '';
    const copy = $('.coupon-pill button', banner);
    if (copy) { copy.onclick = () => { navigator.clipboard.writeText(code); window.ACC_TOAST && window.ACC_TOAST('Coupon code copied to clipboard!', 'success'); }; }
    hideIf($('.coupon-pill', banner), !!code);
    const a = $('a.btn', banner); if (a) { a.textContent = o.buttonText || ''; a.href = safeUrl(o.buttonLink) || 'shop.html'; }
    const im = $('img', banner); if (im && o.image) im.src = o.image;
  }

  const t = c.testimonials, ts = $('#testimonials-section');
  if (ts && t) {
    setHeader(ts, t); hideIf(ts, t.visible);
    const grid = $('.testimonials-grid', ts);
    const bg = ['', 'var(--lavender)', 'var(--blush)'];
    if (grid) grid.innerHTML = (t.items || []).map((it, i) => {
      const ini = String(it.name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
      return `<div class="testimonial-card reveal-on-scroll reveal-delay-${(i % 3) + 1}">
        <div class="stars" style="margin-bottom: 14px;">★★★★★</div>
        <p class="testimonial-quote">"${esc(it.quote)}"</p>
        <div class="testimonial-author"><div class="author-avatar" style="${bg[i % 3] ? 'background:' + bg[i % 3] : ''}">${esc(ini)}</div>
        <div><div class="author-name">${esc(it.name)}</div><div class="author-city">${esc(it.city)}</div></div></div></div>`;
    }).join('');
  }

  const ig = c.instagram, igs = $('#instagram-section');
  if (igs && ig) {
    setHeader(igs, ig); hideIf(igs.querySelector('.insta-grid'), ig.visible);
    const grid = $('.insta-grid', igs);
    if (grid) grid.innerHTML = (ig.images || []).map((src) => `<div class="insta-item"><img src="${esc(src)}" alt="${esc(ig.handle)}" class="insta-img" loading="lazy" /><div class="insta-overlay">❤️ ${esc(ig.handle)}</div></div>`).join('');
    if (ig.visible === false) { setHeader(igs, ig); const hd = $('.section-header', igs); if (hd) hd.style.display = 'none'; }
  }

  const nl = c.newsletter, nlc = $('.newsletter-card');
  if (nlc && nl) {
    hideIf(nlc, nl.visible);
    const h3 = $('h3', nlc); if (h3) h3.textContent = nl.title || '';
    const p = $('p', nlc); if (p) p.textContent = nl.desc || '';
  }
}

export function applyRackHeader(c) {
  if (!c || !c.rack) return;
  const sec = document.getElementById('hanging-rack-container');
  if (!sec || !sec.querySelector('.section-header')) return;
  setHeader(sec, c.rack); hideIf(sec, c.rack.visible);
}

// --------------------------------------------------------------- ABOUT ----
export function applyAboutContent(c) {
  if (!c) return;
  const root = $('#about-root'); if (!root) return;
  const colors = { mint: 'var(--mint)', lavender: 'var(--lavender)', blush: 'var(--blush)' };
  const hero = c.hero || {};
  $('#about-badge').textContent = hero.badge || '';
  $('#about-title').innerHTML = fmt(hero.title);
  $('#about-subtitle').textContent = hero.subtitle || '';

  $('#about-values').innerHTML = (c.values || []).map((v) => `
    <div style="background: var(--white); border-radius: var(--radius-lg); padding: 36px; border: 1px solid var(--border-color); box-shadow: var(--shadow-sm);">
      <div style="width: 52px; height: 52px; border-radius: 50%; background: ${colors[v.color] || 'var(--mint)'}; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 20px;">${esc(v.icon)}</div>
      <h3 style="margin-bottom: 12px;">${esc(v.title)}</h3><p>${fmt(v.text)}</p></div>`).join('');

  $('#about-sections').innerHTML = (c.sections || []).map((s, i) => {
    const img = s.image ? `<div style="flex:1 1 320px;"><img src="${esc(s.image)}" alt="${esc(s.title)}" style="width:100%; border-radius: var(--radius-lg); object-fit: cover; max-height: 420px;" /></div>` : '';
    const txt = `<div style="flex:1 1 320px;"><h2 style="font-size:2rem; margin-bottom:14px;">${fmt(s.title)}</h2><p style="line-height:1.8;">${fmt(s.text)}</p></div>`;
    const rev = s.imageRight === false ? true : (i % 2 === 1 && s.imageRight === undefined);
    return `<div style="display:flex; flex-wrap:wrap; gap:40px; align-items:center; margin-top:60px; ${rev ? 'flex-direction:row-reverse;' : ''}">${txt}${img}</div>`;
  }).join('');

  const q = c.quote || {}, qb = $('#about-quote');
  hideIf(qb, q.visible);
  $('#about-quote-text').textContent = `"${q.text || ''}"`;
  $('#about-quote-author').textContent = q.author || '';
}

// ------------------------------------------------------------- CONTACT ----
export function applyContactContent(c) {
  if (!c) return;
  const root = $('#contact-root'); if (!root) return;
  const colors = { mint: 'var(--mint)', lavender: 'var(--lavender)', blush: 'var(--blush)' };
  const h = c.hero || {};
  $('#contact-badge').textContent = h.badge || '';
  $('#contact-title').innerHTML = fmt(h.title);
  $('#contact-subtitle').textContent = h.subtitle || '';
  $('#contact-info-title').textContent = c.infoTitle || '';
  $('#contact-info-list').innerHTML = (c.info || []).map((i) => `
    <div class="info-item"><div class="info-icon" style="background:${colors[i.color] || 'var(--mint)'};">${esc(i.icon)}</div>
    <div><strong style="display:block; margin-bottom:4px;">${esc(i.label)}</strong><p style="margin:0; font-size:0.95rem;">${fmt(i.text)}</p></div></div>`).join('');
  $('#contact-form-title').textContent = c.formTitle || '';
  $('#contact-form-btn').innerHTML = esc(c.formButton || 'Send');
  window.__contactSuccess = c.formSuccess || 'Thank you! Your message has been sent.';
  const map = $('#contact-map');
  if (map) {
    const u = safeUrl(c.mapUrl);
    map.innerHTML = u ? `<iframe src="${esc(u)}" style="width:100%; height:320px; border:0; border-radius: var(--radius-lg);" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>` : '';
  }
}

// ---------------------------------------------------------------- BLOG ----
const BADGE = { mint: 'var(--mint)', lavender: 'var(--lavender)', blush: 'var(--blush)' };

export function applyBlogHeader(c) {
  if (!c || !c.hero) return;
  $('#blog-badge').textContent = c.hero.badge || '';
  $('#blog-title').innerHTML = fmt(c.hero.title);
  $('#blog-subtitle').textContent = c.hero.subtitle || '';
}

export function renderBlogList(posts, emptyText) {
  const grid = $('#blog-grid'); if (!grid) return;
  if (!posts.length) { grid.innerHTML = `<p style="grid-column:1/-1; text-align:center; color: var(--text-muted);">${esc(emptyText || 'No posts yet.')}</p>`; return; }
  grid.innerHTML = posts.map((p) => `
    <article class="blog-card">
      <a href="blog-post.html?slug=${encodeURIComponent(p.slug)}" class="blog-thumb-wrap" style="display:block;">
        <img src="${esc(p.image || 'assets/products/girl.jpg')}" alt="${esc(p.title)}" />
      </a>
      <div class="blog-content">
        ${p.category ? `<span class="badge" style="background:${BADGE[p.badgeColor] || BADGE.mint}; color: var(--navy); margin-bottom: 10px;">${esc(p.category)}</span>` : ''}
        <h3 style="font-size: 1.25rem; margin-bottom: 10px;">${esc(p.title)}</h3>
        <p style="font-size: 0.95rem; margin-bottom: 16px;">${esc(p.excerpt)}</p>
        <a href="blog-post.html?slug=${encodeURIComponent(p.slug)}" class="btn btn-outline btn-sm">Read Article &rarr;</a>
      </div>
    </article>`).join('');
}

// Tiny safe renderer: paragraphs, "## heading", "- list", "![alt](url)", **bold**
export function renderArticleBody(text) {
  const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
  return blocks.map((b) => {
    b = b.trim(); if (!b) return '';
    let m;
    if ((m = b.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) {
      const u = safeUrl(m[2]); return u ? `<figure style="margin:28px 0;"><img src="${esc(u)}" alt="${esc(m[1])}" style="width:100%; border-radius: var(--radius-lg);" /></figure>` : '';
    }
    const lines = b.split('\n');
    return lines.map((_, i) => '').join('') + (function () {
      let html = '', list = [];
      const flush = () => { if (list.length) { html += `<ul style="margin:0 0 18px 22px; line-height:1.8;">${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`; list = []; } };
      let para = [];
      const flushP = () => { if (para.length) { html += `<p style="line-height:1.85; margin-bottom:18px;">${para.map(inline).join('<br />')}</p>`; para = []; } };
      for (const line of lines) {
        if (/^##\s+/.test(line)) { flush(); flushP(); html += `<h2 style="font-size:1.5rem; margin:28px 0 12px;">${inline(line.replace(/^##\s+/, ''))}</h2>`; }
        else if (/^[-*]\s+/.test(line)) { flushP(); list.push(line.replace(/^[-*]\s+/, '')); }
        else { flush(); para.push(line); }
      }
      flush(); flushP();
      return html;
    })();
  }).join('');
}
