/* ==========================================================================
   ADMIN - PAGES EDITOR (Home / About / Contact / Blog) + BLOG POST MANAGER
   Schema-driven forms: every text, image and list on the public pages is editable.
   ========================================================================== */
import { esc, adm, imgFieldHtml, imgSrc } from './admin-media.js';

// ------------------------------------------------------------------ schemas
const T = (key, label, hint) => ({ type: 'text', key, label, hint });
const A = (key, label, hint) => ({ type: 'textarea', key, label, hint });
const I = (key, label, hint) => ({ type: 'image', key, label, hint });
const V = (key = 'visible', label = 'Show this section on the website') => ({ type: 'toggle', key, label });
const G = (key, title, fields) => ({ type: 'group', key, title, fields });
const L = (key, title, itemTitle, fields, blank, extra = {}) => ({ type: 'list', key, title, itemTitle, fields, blank, ...extra });
const HL = 'Tip: put *stars* around words to highlight them, e.g. Shop by *Category*';

const COLORS = [['mint', 'Green'], ['lavender', 'Purple'], ['blush', 'Pink']];

const SCHEMAS = {
  home: [
    G('', '📢 Top Announcement Bar', [T('announcementText', 'Announcement text')]),
    G('hero', '🌟 Hero Section (top banner)', [
      T('tag', 'Small tag above headline'),
      A('title', 'Main headline', HL + '. New line = line break.'),
      A('subtitle', 'Subtitle / description'),
      T('primaryBtnText', 'Button 1 text'), T('primaryBtnLink', 'Button 1 link', 'e.g. shop.html?filter=new'),
      T('secondaryBtnText', 'Button 2 text'), T('secondaryBtnLink', 'Button 2 link'),
      I('image', 'Hero model image', '📐 Recommended 800 × 1000 px (4:5 portrait), JPG / PNG / WebP, max 5 MB. Model/garment centred.'),
      T('pill1Text', 'Floating badge 1 text'), T('pill2Rating', 'Floating badge 2 rating'), T('pill2Text', 'Floating badge 2 text'),
      V('showTrusted', 'Show "Trusted by" strip'), T('trustedLabel', '"Trusted by" text'),
      { type: 'lines', key: 'trustedBrands', label: 'Brand names (one per line)' }
    ]),
    G('categories', '🏷️ Shop by Category Section', [V(), T('badge', 'Small badge'), T('title', 'Heading', HL), A('desc', 'Description'), T('buttonText', 'Button text'), { type: 'note', text: 'Category cards & photos come from Admin → Categories & Tags.' }]),
    G('rack', '🪝 Hanging Rack Section', [V(), T('badge', 'Small badge'), T('title', 'Heading', HL), A('desc', 'Description')]),
    G('arrivals', '🆕 New Arrivals Section', [V(), T('badge', 'Small badge'), T('title', 'Heading', HL), A('desc', 'Description'), T('buttonText', 'Bottom button text')]),
    G('offer', '🎁 Special Offer Banner', [V(), T('badge', 'Small badge'), T('title', 'Heading'), A('desc', 'Description'), T('code', 'Coupon code (leave empty to hide)'), T('buttonText', 'Button text'), T('buttonLink', 'Button link'), I('image', 'Banner image', '📐 Recommended 800 × 600 px (4:3 landscape), max 5 MB.')]),
    G('testimonials', '💬 Testimonials Section', [
      V(), T('badge', 'Small badge'), T('title', 'Heading', HL), A('desc', 'Description'),
      L('items', 'Customer testimonials', 'Testimonial', [A('quote', 'Quote'), T('name', 'Customer name'), T('city', 'City')], { quote: '', name: '', city: '' })
    ]),
    G('instagram', '📸 Instagram Gallery', [
      V(), T('badge', 'Small badge'), T('title', 'Heading', HL), A('desc', 'Description'), T('handle', 'Instagram handle (shown on hover)'),
      L('images', 'Gallery photos (📐 square 800 × 800 px each, max 5 MB)', 'Photo', [I('', 'Photo')], '', { primitive: true })
    ]),
    G('newsletter', '✉️ Newsletter Box', [V(), T('title', 'Heading'), A('desc', 'Description')])
  ],
  about: [
    G('hero', '🌟 Page Header', [T('badge', 'Small badge'), A('title', 'Heading', HL), A('subtitle', 'Intro text')]),
    L('values', '✨ Brand Value Cards', 'Card', [T('icon', 'Icon / emoji'), { type: 'select', key: 'color', label: 'Icon background', options: COLORS }, T('title', 'Title'), A('text', 'Text')], { icon: '⭐', color: 'mint', title: '', text: '' }),
    L('sections', '➕ Extra Content Sections (add your own story, team, process...)', 'Section', [A('title', 'Heading', HL), A('text', 'Text (new line = line break)'), I('image', 'Image (optional)', '📐 Recommended 1200 × 800 px (3:2 landscape), max 5 MB.')], { title: '', text: '', image: '' }),
    G('quote', '❝ Founder Quote', [V(), A('text', 'Quote'), T('author', 'Author line')])
  ],
  contact: [
    G('hero', '🌟 Page Header', [T('badge', 'Small badge'), A('title', 'Heading', HL), A('subtitle', 'Intro text')]),
    T('infoTitle', 'Info box title'),
    L('info', '📍 Contact Details (address, email, phone, WhatsApp, hours...)', 'Detail', [T('icon', 'Icon / emoji'), { type: 'select', key: 'color', label: 'Icon background', options: COLORS }, T('label', 'Label'), A('text', 'Text (new line = line break)')], { icon: '📌', color: 'mint', label: '', text: '' }),
    T('formTitle', 'Form title'), T('formButton', 'Form button text'), T('formSuccess', 'Message shown after sending'),
    T('mapUrl', 'Google Maps embed URL (optional)', 'In Google Maps → Share → Embed a map → copy the src="..." link')
  ],
  blog: [
    G('hero', '🌟 Blog Page Header', [T('badge', 'Small badge'), A('title', 'Heading', HL), A('subtitle', 'Intro text')]),
    T('emptyText', 'Text shown when there are no posts')
  ]
};

const PAGE_LINKS = { home: 'index.html', about: 'about.html', contact: 'contact.html', blog: 'blog.html' };

// ----------------------------------------------------------------- helpers
const getPath = (o, p) => (p === '' ? o : p.split('.').reduce((a, k) => (a == null ? a : a[k]), o));
function setPath(o, p, v) {
  const ks = p.split('.');
  let a = o;
  for (const k of ks.slice(0, -1)) a = a[k];
  a[ks[ks.length - 1]] = v;
}
const join = (a, b) => (a === '' ? String(b) : b === '' ? String(a) : `${a}.${b}`);

let state = null;
let current = 'home';
let root;

function fieldHtml(f, base) {
  const path = join(base, f.key);
  const val = getPath(state, path);
  const hint = f.hint ? `<span class="pg-hint">${esc(f.hint)}</span>` : '';
  switch (f.type) {
    case 'text':
      return `<div class="admin-form-group"><label>${esc(f.label)}</label><input type="text" class="admin-input" data-path="${path}" value="${esc(val)}" />${hint}</div>`;
    case 'textarea':
      return `<div class="admin-form-group"><label>${esc(f.label)}</label><textarea class="admin-input" rows="3" data-path="${path}">${esc(val)}</textarea>${hint}</div>`;
    case 'lines':
      return `<div class="admin-form-group"><label>${esc(f.label)}</label><textarea class="admin-input" rows="4" data-path="${path}" data-lines="1">${esc((val || []).join('\n'))}</textarea></div>`;
    case 'image':
      return `<div class="admin-form-group"><label>${esc(f.label)}</label>${imgFieldHtml({ path, value: val })}${hint}</div>`;
    case 'toggle':
      return `<label style="display:flex; align-items:center; gap:8px; cursor:pointer; margin:6px 0 14px;"><input type="checkbox" data-path="${path}" data-bool="1" ${val === false ? '' : 'checked'} style="accent-color: var(--admin-navy);" /><span style="font-weight:700;">${esc(f.label)}</span></label>`;
    case 'select':
      return `<div class="admin-form-group"><label>${esc(f.label)}</label><select class="admin-input" data-path="${path}">${f.options.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    case 'note':
      return `<p class="pg-hint" style="margin-bottom:12px;">ℹ️ ${esc(f.text)}</p>`;
    case 'group':
      return `<div class="pg-card"><h4>${esc(f.title)}</h4>${f.fields.map((x) => fieldHtml(x, join(base, f.key))).join('')}</div>`;
    case 'list': {
      const arr = getPath(state, path) || [];
      const items = arr.map((_, i) => {
        const ip = `${path}.${i}`;
        const inner = f.primitive
          ? imgFieldHtml({ path: ip, value: arr[i] })
          : f.fields.map((x) => fieldHtml(x, ip)).join('');
        return `<div class="pg-item"><div class="pg-item-head"><span>${esc(f.itemTitle)} ${i + 1}</span><span>
          <button type="button" class="pg-mini" data-act="up" data-path="${path}" data-idx="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="pg-mini" data-act="down" data-path="${path}" data-idx="${i}" ${i === arr.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="pg-mini danger" data-act="del" data-path="${path}" data-idx="${i}">Remove</button></span></div>${inner}</div>`;
      }).join('');
      const blank = encodeURIComponent(JSON.stringify(f.blank));
      const wrapTitle = base === '' && f.key ? `<h4>${esc(f.title)}</h4>` : `<h4 style="font-size:0.9rem;">${esc(f.title)}</h4>`;
      return `<div class="${base === '' ? 'pg-card' : ''}" style="${base === '' ? '' : 'margin-top:10px;'}">${wrapTitle}${items || '<p class="pg-hint">Nothing here yet.</p>'}
        <button type="button" class="btn-admin-primary" data-act="add" data-path="${path}" data-blank="${blank}" style="width:auto; padding:8px 16px; font-size:0.82rem; background: var(--admin-green);">+ Add ${esc(f.itemTitle)}</button></div>`;
    }
  }
  return '';
}

function renderForm() {
  const y = window.scrollY;
  const body = SCHEMAS[current].map((f) => fieldHtml(f, '')).join('');
  root.querySelector('#pg-form').innerHTML = body;
  window.scrollTo(0, y);
}

async function loadPage(page) {
  current = page;
  root.querySelectorAll('.pg-tab').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  root.querySelector('#pg-blog-manager').style.display = page === 'blog' ? 'block' : 'none';
  root.querySelector('#pg-view-link').href = '../' + PAGE_LINKS[page];
  const form = root.querySelector('#pg-form');
  form.innerHTML = '<p>Loading...</p>';
  const res = await adm('GET', `/api/admin/site-content/${page}`);
  if (!res.ok) { form.innerHTML = `<p style="color:#DC2626;">${esc(res.error)}</p>`; return; }
  state = res.data;
  renderForm();
  if (page === 'blog') loadBlogPosts();
}

async function savePage() {
  const btn = root.querySelector('#pg-save');
  const msg = root.querySelector('#pg-msg');
  btn.disabled = true; msg.style.color = 'var(--admin-navy)'; msg.textContent = 'Saving...';
  const res = await adm('PUT', `/api/admin/site-content/${current}`, state);
  btn.disabled = false;
  if (res.ok) { msg.style.color = 'var(--admin-green)'; msg.textContent = '✓ Saved! Changes are live on the website.'; state = res.data; }
  else { msg.style.color = '#DC2626'; msg.textContent = res.error || 'Save failed'; }
  setTimeout(() => { if (msg.textContent.startsWith('✓')) msg.textContent = ''; }, 5000);
}

// -------------------------------------------------------------- blog posts
let posts = [];
async function loadBlogPosts() {
  const res = await adm('GET', '/api/admin/blog');
  posts = res.ok ? res.data : [];
  const tb = root.querySelector('#pg-blog-body');
  tb.innerHTML = posts.length ? posts.map((p) => `
    <tr>
      <td><img src="${esc(imgSrc(p.image))}" alt="" style="width:56px;height:44px;object-fit:cover;border-radius:6px;" onerror="this.style.display='none'" /></td>
      <td><strong>${esc(p.title)}</strong><div style="font-size:0.78rem;color:var(--admin-text-muted);">${esc(p.category)}</div></td>
      <td>${new Date(p.publishedAt).toLocaleDateString('en-GB')}</td>
      <td><span class="badge" style="background:${p.status === 'published' ? '#DCFCE7;color:#166534;' : '#FEF3C7;color:#B45309;'}">${p.status}</span></td>
      <td><button class="pg-mini" data-blog="edit" data-id="${p.id}">Edit</button>
          <a class="pg-mini" href="../blog-post.html?slug=${encodeURIComponent(p.slug)}" target="_blank" style="text-decoration:none;color:inherit;">View ↗</a>
          <button class="pg-mini danger" data-blog="del" data-id="${p.id}">Delete</button></td>
    </tr>`).join('') : '<tr><td colspan="5" style="color:var(--admin-text-muted);">No posts yet. Click "+ New Blog Post".</td></tr>';
}

function openBlogModal(p) {
  const m = document.getElementById('blog-modal');
  const v = p || { title: '', category: '', badgeColor: 'mint', image: '', excerpt: '', content: '', author: 'Anjali Creative Studio', status: 'published', publishedAt: new Date().toISOString() };
  m.dataset.id = p ? p.id : '';
  document.getElementById('blog-modal-title').textContent = p ? 'Edit Blog Post' : 'New Blog Post';
  document.getElementById('bp-title').value = v.title;
  document.getElementById('bp-category').value = v.category;
  document.getElementById('bp-color').value = v.badgeColor || 'mint';
  document.getElementById('bp-image').value = v.image;
  document.getElementById('bp-image').dispatchEvent(new Event('input'));
  document.getElementById('bp-excerpt').value = v.excerpt;
  document.getElementById('bp-content').value = v.content;
  document.getElementById('bp-author').value = v.author;
  document.getElementById('bp-status').value = v.status;
  document.getElementById('bp-date').value = new Date(v.publishedAt).toISOString().slice(0, 10);
  m.classList.add('active');
}

async function saveBlogPost() {
  const m = document.getElementById('blog-modal');
  const body = {
    title: document.getElementById('bp-title').value.trim(),
    category: document.getElementById('bp-category').value.trim(),
    badgeColor: document.getElementById('bp-color').value,
    image: document.getElementById('bp-image').value.trim(),
    excerpt: document.getElementById('bp-excerpt').value.trim(),
    content: document.getElementById('bp-content').value,
    author: document.getElementById('bp-author').value.trim(),
    status: document.getElementById('bp-status').value,
    publishedAt: document.getElementById('bp-date').value || undefined
  };
  if (!body.title) return alert('Post title is required');
  const id = m.dataset.id;
  const res = id ? await adm('PUT', `/api/admin/blog/${id}`, body) : await adm('POST', '/api/admin/blog', body);
  if (!res.ok) return alert(res.error || 'Could not save post');
  m.classList.remove('active');
  loadBlogPosts();
}

// -------------------------------------------------------------------- init
let wired = false;
export async function loadPagesEditor() {
  root = document.getElementById('tab-homepage');
  if (!wired) {
    wired = true;
    root.addEventListener('click', async (e) => {
      const tab = e.target.closest('.pg-tab');
      if (tab) return loadPage(tab.dataset.page);
      if (e.target.closest('#pg-save')) return savePage();
      if (e.target.closest('#pg-new-post')) return openBlogModal(null);
      const bl = e.target.closest('[data-blog]');
      if (bl) {
        const p = posts.find((x) => x.id === bl.dataset.id);
        if (bl.dataset.blog === 'edit') openBlogModal(p);
        if (bl.dataset.blog === 'del' && confirm(`Delete "${p.title}"?`)) { await adm('DELETE', `/api/admin/blog/${p.id}`); loadBlogPosts(); }
        return;
      }
      const b = e.target.closest('[data-act]');
      if (!b || b.dataset.imgAct) return;
      const arr = getPath(state, b.dataset.path);
      const i = Number(b.dataset.idx);
      if (b.dataset.act === 'add') arr.push(JSON.parse(decodeURIComponent(b.dataset.blank)));
      if (b.dataset.act === 'del') arr.splice(i, 1);
      if (b.dataset.act === 'up' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      if (b.dataset.act === 'down' && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      renderForm();
    });
    root.addEventListener('input', (e) => {
      const el = e.target;
      const path = el.dataset && el.dataset.path;
      if (!path || !state) return;
      if (el.dataset.bool) setPath(state, path, el.checked);
      else if (el.dataset.lines) setPath(state, path, el.value.split('\n').map((s) => s.trim()).filter(Boolean));
      else setPath(state, path, el.value);
    });
    document.getElementById('btn-save-blog').addEventListener('click', saveBlogPost);
    document.getElementById('btn-close-blog').addEventListener('click', () => document.getElementById('blog-modal').classList.remove('active'));
    document.getElementById('btn-cancel-blog').addEventListener('click', () => document.getElementById('blog-modal').classList.remove('active'));
  }
  loadPage(current);
}
