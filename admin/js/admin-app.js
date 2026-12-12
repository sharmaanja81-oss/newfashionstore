/* ==========================================================================
   ANJALI CREATIVE COLLECTION - ADMIN APPLICATION CORE
   Connected directly to js/api.js data layer for real-time synchronization.
   ========================================================================== */

import {
  adminLogin,
  adminLogout,
  getAdminSession,
  adminChangePassword,
  uploadMedia,
  getDashboardStats,
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  saveCategory,
  deleteCategory,
  getOrders,
  getOrder,
  updateOrderStatus,
  getCustomers,
  getCoupons,
  saveCoupon,
  deleteCoupon,
  getReviews,
  moderateReview,
  getSettings,
  saveSettings
} from '../../js/api.js';

import { renderSalesLineChart, renderOrderStatusDoughnut } from './charts.js';
import { esc, adm, imgSrc, uploadFiles, pickFiles, openMediaPicker, enhanceImageInput } from './admin-media.js';
import { loadPagesEditor } from './admin-pages.js';

// --------------------------------------------------------------------------
// 1. AUTHENTICATION & SESSION
// --------------------------------------------------------------------------
const loginOverlay = document.getElementById('admin-login-overlay');
const loginForm = document.getElementById('admin-login-form');
const loginError = document.getElementById('login-error-msg');
const logoutBtn = document.getElementById('btn-admin-logout');
const changePasswordModal = document.getElementById('modal-change-password');
const forcePasswordForm = document.getElementById('form-force-change-password');
const forcePasswordError = document.getElementById('force-pwd-error');

async function checkAuth() {
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('demo') === '1') {
    await adminLogin('admin@anjali.com', 'admin123');
  }
  const session = await getAdminSession();
  if (!session) {
    loginOverlay.style.display = 'flex';
  } else {
    loginOverlay.style.display = 'none';
    if (session.mustChangePassword) {
      if (changePasswordModal) changePasswordModal.classList.add('active');
    } else {
      initAdminDashboard();
    }
  }
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value.trim();

  const res = await adminLogin(email, password);
  if (res.success) {
    loginOverlay.style.display = 'none';
    const session = await getAdminSession();
    if (session && session.mustChangePassword) {
      if (changePasswordModal) changePasswordModal.classList.add('active');
    } else {
      initAdminDashboard();
    }
  } else {
    loginError.style.display = 'block';
    loginError.textContent = res.error;
  }
});

if (forcePasswordForm) {
  forcePasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curr = document.getElementById('force-curr-pwd').value;
    const newPwd = document.getElementById('force-new-pwd').value;
    const conf = document.getElementById('force-confirm-pwd').value;

    if (newPwd !== conf) {
      forcePasswordError.style.display = 'block';
      forcePasswordError.textContent = 'New passwords do not match';
      return;
    }

    const res = await adminChangePassword(curr, newPwd);
    if (res.success || res.ok) {
      changePasswordModal.classList.remove('active');
      alert('Password updated successfully! Welcome to your admin dashboard.');
      initAdminDashboard();
    } else {
      forcePasswordError.style.display = 'block';
      forcePasswordError.textContent = res.error || 'Failed to update password';
    }
  });
}

logoutBtn.addEventListener('click', async () => {
  await adminLogout();
  window.location.reload();
});

// --------------------------------------------------------------------------
// 2. TAB SWITCHING
// --------------------------------------------------------------------------
window.switchTab = function (tabId) {
  document.querySelectorAll('.sidebar-nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-pane').forEach((p) => {
    p.classList.toggle('active', p.id === tabId);
  });

  const titles = {
    'tab-dashboard': 'Dashboard Overview',
    'tab-products': 'Products & Inventory',
    'tab-categories': 'Categories & Taxonomy',
    'tab-orders': 'Orders Management',
    'tab-customers': 'Customer Directory',
    'tab-coupons': 'Coupons & Promos',
    'tab-reviews': 'Customer Reviews Moderation',
    'tab-media': 'Media & Asset Library',
    'tab-homepage': 'Website Content Editor (Home, About, Contact, Blog)',
    'tab-reports': 'Sales Reports & Export',
    'tab-settings': 'Store Settings'
  };
  document.getElementById('page-title').textContent = titles[tabId] || 'Admin';

  if (tabId === 'tab-dashboard') loadDashboard();
  if (tabId === 'tab-products') loadProductsTable();
  if (tabId === 'tab-categories') loadCategoriesTable();
  if (tabId === 'tab-orders') loadOrdersTable();
  if (tabId === 'tab-customers') loadCustomersTable();
  if (tabId === 'tab-coupons') loadCouponsTable();
  if (tabId === 'tab-reviews') loadReviewsTable();
  if (tabId === 'tab-media') loadMediaLibrary();
  if (tabId === 'tab-homepage') loadPagesEditor();
  if (tabId === 'tab-settings') loadSettingsForm();
};

document.querySelectorAll('.sidebar-nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// --------------------------------------------------------------------------
// 3. DASHBOARD TAB
// --------------------------------------------------------------------------
async function loadDashboard() {
  const res = await getDashboardStats();
  if (!res.success || !res.data) {
    console.error('Dashboard error:', res.error);
    document.getElementById('dash-recent-orders-body').innerHTML = `<tr><td colspan="4" style="color:#DC2626;">Could not load dashboard: ${esc(res.error || 'unknown error')}</td></tr>`;
    return;
  }
  const stats = res.data;
  const inr = (n) => `Rs. ${Math.round(n || 0).toLocaleString('en-IN')}`;

  document.getElementById('kpi-revenue').textContent = inr(stats.totalRevenue);
  document.getElementById('kpi-orders').textContent = stats.totalOrders;
  document.getElementById('kpi-customers').textContent = stats.totalCustomers;
  document.getElementById('kpi-low-stock').textContent = stats.lowStockCount;

  // Weekly change label
  const chg = document.getElementById('dash-week-change');
  if (stats.weekChange === null || stats.weekChange === undefined) {
    chg.style.color = 'var(--admin-text-muted)';
    chg.textContent = `This week: ${inr(stats.weekRevenue)}`;
  } else {
    chg.style.color = stats.weekChange >= 0 ? 'var(--admin-green)' : '#DC2626';
    chg.textContent = `${stats.weekChange >= 0 ? '+' : ''}${stats.weekChange}% vs last week (${inr(stats.weekRevenue)})`;
  }

  // Charts (real data)
  renderSalesLineChart('salesChart', stats.revenueTrend || []);
  renderOrderStatusDoughnut('ordersDoughnut', stats.ordersByStatus);

  // Recent Orders table
  const tbody = document.getElementById('dash-recent-orders-body');
  tbody.innerHTML = stats.recentOrders.length
    ? stats.recentOrders
        .map(
          (o) => `
    <tr class="clickable" data-id="${esc(o.id)}">
      <td><strong>${esc(o.orderNumber || o.id)}</strong><div style="font-size:0.72rem;color:var(--admin-text-muted);">${new Date(o.createdAt).toLocaleDateString('en-GB')}</div></td>
      <td>${esc(o.customer.name)}</td>
      <td>${inr(o.total)}</td>
      <td><span class="badge-status ${o.status}">${o.status}</span></td>
    </tr>`
        )
        .join('')
    : '<tr><td colspan="4" style="color:var(--admin-text-muted);">No orders yet.</td></tr>';
  tbody.querySelectorAll('tr.clickable').forEach((tr) => tr.addEventListener('click', () => openOrderDetailModal(tr.dataset.id)));

  // Top products
  const topList = document.getElementById('dash-top-products-list');
  topList.innerHTML = stats.topProducts
    .map(
      (p) => `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px; background: var(--admin-bg); border-radius: 8px;">
      <div>
        <div style="font-weight: 700; font-size: 0.9rem; color: var(--admin-navy);">${esc(p.name)}</div>
        <div style="font-size: 0.78rem; color: var(--admin-text-muted);">Sold: ${p.soldCount ?? 0} | Stock: ${p.stock}</div>
      </div>
      <div style="font-weight: 800; font-size: 0.9rem; color: var(--admin-green);">${inr(p.price)}</div>
    </div>`
    )
    .join('');
}

// --------------------------------------------------------------------------
// 4. PRODUCTS MANAGEMENT & MODAL (With Hanger Image support)
// --------------------------------------------------------------------------
const prodModal = document.getElementById('product-modal');
const prodModalTitle = document.getElementById('modal-product-title');
const prodModalForm = document.getElementById('form-product-modal');
const prodSaveBtn = document.getElementById('btn-save-product');
const hangerInput = document.getElementById('m-prod-hanger');
const hangerPreviewBox = document.getElementById('hanger-preview-box');
const hangerPreviewImg = document.getElementById('hanger-preview-img');
const hangerRemoveBtn = document.getElementById('btn-remove-hanger');

hangerInput.addEventListener('input', (e) => {
  if (e.target.value.trim() !== '') {
    hangerPreviewImg.src = imgSrc(e.target.value.trim());
    hangerPreviewBox.style.display = 'flex';
  } else {
    hangerPreviewBox.style.display = 'none';
  }
});

hangerRemoveBtn.addEventListener('click', () => {
  hangerInput.value = '';
  hangerPreviewBox.style.display = 'none';
});

// ---- Product photos, sizes & colors state ----
let prodImages = [];
let prodSizes = [];
let prodColors = [];
const SIZE_PRESETS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free Size', '28', '30', '32', '34', '36', '6', '7', '8', '9', '10'];
const COLOR_PRESETS = [
  ['Black', '#111111'], ['White', '#FFFFFF'], ['Navy', '#1E2A44'], ['Red', '#DC2626'], ['Green', '#138A3E'],
  ['Blue', '#2563EB'], ['Yellow', '#FACC15'], ['Pink', '#F0A9A1'], ['Beige', '#E8D8C3'], ['Grey', '#9CA3AF'], ['Maroon', '#7F1D1D'], ['Orange', '#F97316']
];

function renderGallery() {
  const box = document.getElementById('prod-gallery');
  box.innerHTML = prodImages.length
    ? prodImages.map((src, i) => `
      <div class="gallery-item ${i === 0 ? 'main' : ''}">
        <img src="${esc(imgSrc(src))}" alt="" onerror="this.style.opacity=0.3" />
        <button type="button" class="g-x" data-g="del" data-i="${i}" title="Remove">✕</button>
        ${i === 0 ? '<div class="g-main">MAIN</div>' : `<button type="button" class="g-set" data-g="main" data-i="${i}">Make main</button>`}
      </div>`).join('')
    : '<span style="font-size:0.82rem;color:var(--admin-text-muted);">No photos yet — upload or choose from library.</span>';
}

function renderVariantUI() {
  renderGallery();
  // sizes
  document.getElementById('size-presets').innerHTML = SIZE_PRESETS.map((s) => `<span class="chip ${prodSizes.includes(s) ? 'on' : ''}" data-size="${esc(s)}">${esc(s)}</span>`).join('');
  document.getElementById('size-chips').innerHTML = prodSizes.filter((s) => !SIZE_PRESETS.includes(s)).map((s) => `<span class="chip on">${esc(s)} <span class="x" data-size-del="${esc(s)}">✕</span></span>`).join('');
  // colors
  document.getElementById('color-presets').innerHTML = COLOR_PRESETS.map(([n, h]) => `<span class="chip ${prodColors.some((c) => c.name === n) ? 'on' : ''}" data-color="${n}"><span class="swatch" style="background:${h}"></span>${n}</span>`).join('');
  document.getElementById('color-rows').innerHTML = prodColors.map((c, i) => `
    <div class="color-row" data-ci="${i}">
      <input type="color" value="${esc(c.hex)}" data-cf="hex" title="Pick color" />
      <input type="text" class="admin-input c-name" value="${esc(c.name)}" data-cf="name" placeholder="Color name" />
      <div class="img-field">
        <img class="img-prev" src="${esc(imgSrc(c.image))}" alt="" style="${c.image ? '' : 'display:none;'}" onerror="this.style.display='none'" />
        <input type="text" class="admin-input img-input" value="${esc(c.image || '')}" data-cf="image" placeholder="Photo for this color (800×1000 px, optional)" />
        <button type="button" class="img-btn" data-img-act="upload">⬆ Upload</button>
        <button type="button" class="img-btn" data-img-act="library">🖼 Library</button>
      </div>
      <button type="button" class="pg-mini danger" data-color-del="${i}">✕</button>
    </div>`).join('');
}

function addImages(list) {
  list.forEach((u) => { if (u && !prodImages.includes(u)) prodImages.push(u); });
  renderGallery();
}

document.getElementById('prod-gallery').addEventListener('click', (e) => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  const i = Number(b.dataset.i);
  if (b.dataset.g === 'del') prodImages.splice(i, 1);
  if (b.dataset.g === 'main') prodImages.unshift(prodImages.splice(i, 1)[0]);
  renderGallery();
});
document.getElementById('btn-gallery-upload').addEventListener('click', async () => {
  const files = await pickFiles(true);
  if (!files.length) return;
  const st = document.getElementById('gallery-status');
  addImages(await uploadFiles(files, (m) => (st.textContent = m)));
});
document.getElementById('btn-gallery-library').addEventListener('click', async () => {
  const picked = await openMediaPicker({ multiple: true });
  if (picked) addImages(picked);
});
document.getElementById('btn-gallery-url').addEventListener('click', () => {
  const inp = document.getElementById('gallery-url');
  if (inp.value.trim()) { addImages([inp.value.trim()]); inp.value = ''; }
});

// sizes
document.getElementById('size-presets').addEventListener('click', (e) => {
  const c = e.target.closest('[data-size]');
  if (!c) return;
  const s = c.dataset.size;
  prodSizes = prodSizes.includes(s) ? prodSizes.filter((x) => x !== s) : [...prodSizes, s];
  renderVariantUI();
});
document.getElementById('size-chips').addEventListener('click', (e) => {
  const x = e.target.closest('[data-size-del]');
  if (x) { prodSizes = prodSizes.filter((s) => s !== x.dataset.sizeDel); renderVariantUI(); }
});
function addCustomSize() {
  const inp = document.getElementById('size-custom');
  inp.value.split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => { if (!prodSizes.includes(s)) prodSizes.push(s); });
  inp.value = '';
  renderVariantUI();
}
document.getElementById('btn-add-size').addEventListener('click', addCustomSize);
document.getElementById('size-custom').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomSize(); } });

// colors
document.getElementById('color-presets').addEventListener('click', (e) => {
  const c = e.target.closest('[data-color]');
  if (!c) return;
  const n = c.dataset.color;
  if (prodColors.some((x) => x.name === n)) prodColors = prodColors.filter((x) => x.name !== n);
  else prodColors.push({ name: n, hex: COLOR_PRESETS.find((p) => p[0] === n)[1], image: '' });
  renderVariantUI();
});
document.getElementById('btn-add-color').addEventListener('click', () => {
  prodColors.push({ name: '', hex: '#1E2A44', image: '' });
  renderVariantUI();
});
const colorRows = document.getElementById('color-rows');
colorRows.addEventListener('input', (e) => {
  const row = e.target.closest('.color-row');
  const f = e.target.dataset.cf;
  if (row && f) prodColors[Number(row.dataset.ci)][f] = e.target.value;
});
colorRows.addEventListener('click', (e) => {
  const d = e.target.closest('[data-color-del]');
  if (d) { prodColors.splice(Number(d.dataset.colorDel), 1); renderVariantUI(); }
});

// hanger image upload / library
document.getElementById('btn-hanger-upload').addEventListener('click', async () => {
  const files = await pickFiles(false);
  if (!files.length) return;
  const urls = await uploadFiles(files);
  if (urls[0]) { hangerInput.value = urls[0]; hangerInput.dispatchEvent(new Event('input')); }
});
document.getElementById('btn-hanger-library').addEventListener('click', async () => {
  const picked = await openMediaPicker({ multiple: false });
  if (picked && picked[0]) { hangerInput.value = picked[0]; hangerInput.dispatchEvent(new Event('input')); }
});

async function loadProductsTable() {
  const { data: categories } = await getCategories();
  const catFilter = document.getElementById('admin-prod-cat-filter');
  const modalCatSelect = document.getElementById('m-prod-cat');

  catFilter.innerHTML = '<option value="all">All Categories</option>' + categories.map((c) => `<option value="${c.slug}">${c.name}</option>`).join('');
  modalCatSelect.innerHTML = categories.map((c) => `<option value="${c.slug}">${c.name}</option>`).join('');

  const searchVal = document.getElementById('admin-prod-search').value;
  const catVal = catFilter.value;

  const { data: products } = await getProducts({ search: searchVal, category: catVal, limit: 100 });
  const tbody = document.getElementById('admin-products-table-body');

  tbody.innerHTML = products
    .map(
      (p) => `
    <tr>
      <td>
        <img src="${esc(imgSrc(p.images[0]))}" alt="${esc(p.name)}" style="width: 44px; height: 56px; object-fit: cover; border-radius: 4px;" />
      </td>
      <td>
        <strong>${p.name}</strong>
        <div style="font-size: 0.78rem; color: var(--admin-text-muted);">SKU: ${p.sku}</div>
      </td>
      <td><span class="badge" style="background: var(--admin-lavender); color: var(--admin-navy);">${p.category}</span></td>
      <td>
        <strong>Rs. ${p.salePrice || p.price}</strong>
        ${p.salePrice ? `<div style="font-size: 0.75rem; text-decoration: line-through; color: var(--admin-text-muted);">Rs. ${p.price}</div>` : ''}
      </td>
      <td>
        <span style="font-weight: 700; ${p.stock <= 5 ? 'color: #DC2626;' : ''}">${p.stock}</span>
      </td>
      <td>
        ${
          p.hangerImage
            ? `<span title="${p.hangerImage}" style="cursor: pointer; font-size: 1.1rem;">🪝 Plan A</span>`
            : `<span style="color: var(--admin-text-muted); font-size: 0.8rem;">Plan B Tag</span>`
        }
      </td>
      <td>
        <span class="badge" style="background: ${p.stock > 0 ? '#DCFCE7; color: #166534;' : '#FEE2E2; color: #991B1B;'}">${p.stock > 0 ? 'Published' : 'Out of Stock'}</span>
      </td>
      <td>
        <button class="btn-admin-edit" data-id="${p.id}" style="border: 1px solid var(--admin-border); background: #fff; padding: 4px 10px; border-radius: 4px; cursor: pointer; margin-right: 6px;">Edit</button>
        <button class="btn-admin-del" data-id="${p.id}" style="border: 1px solid #FCA5A5; color: #DC2626; background: #FFF5F5; padding: 4px 8px; border-radius: 4px; cursor: pointer;">✕</button>
      </td>
    </tr>
  `
    )
    .join('');

  // Hook Edit & Delete
  tbody.querySelectorAll('.btn-admin-edit').forEach((btn) => {
    btn.addEventListener('click', () => openEditProductModal(btn.dataset.id));
  });
  tbody.querySelectorAll('.btn-admin-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (confirm('Are you sure you want to delete this product?')) {
        await deleteProduct(btn.dataset.id);
        loadProductsTable();
      }
    });
  });
}

document.getElementById('admin-prod-search').addEventListener('input', loadProductsTable);
document.getElementById('admin-prod-cat-filter').addEventListener('change', loadProductsTable);

// Open Modal: Add New
document.getElementById('btn-open-create-prod').addEventListener('click', openCreateProductModal);
document.getElementById('btn-quick-add-product').addEventListener('click', openCreateProductModal);

function openCreateProductModal() {
  prodModalTitle.textContent = 'Add New Product';
  document.getElementById('modal-prod-id').value = '';
  prodModalForm.reset();
  hangerPreviewBox.style.display = 'none';
  prodImages = [];
  prodSizes = [];
  prodColors = [];
  renderVariantUI();
  prodModal.classList.add('active');
}

async function openEditProductModal(id) {
  const { data: p } = await getProduct(id);
  if (!p) return;

  prodModalTitle.textContent = 'Edit Product';
  document.getElementById('modal-prod-id').value = p.id;
  document.getElementById('m-prod-name').value = p.name;
  document.getElementById('m-prod-cat').value = p.category;
  document.getElementById('m-prod-price').value = p.price;
  document.getElementById('m-prod-sale-price').value = p.salePrice || '';
  document.getElementById('m-prod-sku').value = p.sku;
  document.getElementById('m-prod-stock').value = p.stock;
  document.getElementById('m-prod-threshold').value = p.lowStockThreshold || 5;
  prodImages = [...(p.images || [])];
  prodSizes = (p.sizes || []).filter((x) => x !== 'Standard');
  prodColors = (p.colors || []).filter((c) => c.name !== 'Default').map((c) => ({ name: c.name, hex: c.hex || '#1E2A44', image: c.image && c.image !== (p.images || [])[0] ? c.image : '' }));
  renderVariantUI();
  document.getElementById('m-prod-desc').value = p.description;
  document.getElementById('m-prod-featured').checked = !!p.featured;
  document.getElementById('m-prod-new').checked = !!p.isNew;

  // Hanger Image
  hangerInput.value = p.hangerImage || '';
  if (p.hangerImage && p.hangerImage.trim() !== '') {
    hangerPreviewImg.src = imgSrc(p.hangerImage);
    hangerPreviewBox.style.display = 'flex';
  } else {
    hangerPreviewBox.style.display = 'none';
  }

  prodModal.classList.add('active');
}

document.getElementById('btn-close-prod-modal').addEventListener('click', () => prodModal.classList.remove('active'));
document.getElementById('btn-cancel-prod-modal').addEventListener('click', () => prodModal.classList.remove('active'));

prodSaveBtn.addEventListener('click', async () => {
  const id = document.getElementById('modal-prod-id').value;
  const name = document.getElementById('m-prod-name').value.trim();
  if (!name) return alert('Product name is required');
  if (prodImages.length === 0) return alert('Please add at least one product photo (upload, library or link).');

  const productData = {
    name,
    category: document.getElementById('m-prod-cat').value,
    price: Number(document.getElementById('m-prod-price').value),
    salePrice: Number(document.getElementById('m-prod-sale-price').value) || null,
    sku: document.getElementById('m-prod-sku').value.trim(),
    stock: Number(document.getElementById('m-prod-stock').value),
    lowStockThreshold: Number(document.getElementById('m-prod-threshold').value) || 5,
    hangerImage: hangerInput.value.trim(),
    images: prodImages,
    sizes: prodSizes,
    colors: prodColors.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), hex: c.hex, image: c.image || undefined })),
    description: document.getElementById('m-prod-desc').value.trim(),
    featured: document.getElementById('m-prod-featured').checked,
    isNew: document.getElementById('m-prod-new').checked
  };

  if (id) {
    await updateProduct(id, productData);
  } else {
    await createProduct(productData);
  }

  prodModal.classList.remove('active');
  loadProductsTable();
});

// --------------------------------------------------------------------------
// 5. CATEGORIES TAB
// --------------------------------------------------------------------------
enhanceImageInput(document.getElementById('new-cat-img'));
enhanceImageInput(document.getElementById('bp-image'));
let adminCategories = [];

function resetCategoryForm() {
  document.getElementById('form-add-category').reset();
  document.getElementById('cat-edit-slug').value = '';
  document.getElementById('new-cat-slug').readOnly = false;
  document.getElementById('cat-form-title').textContent = 'Add New Category';
  document.getElementById('btn-save-cat').textContent = 'Save Category';
  document.getElementById('btn-cancel-cat-edit').style.display = 'none';
  const im = document.getElementById('new-cat-img');
  im.value = '';
  im.dispatchEvent(new Event('input', { bubbles: true }));
}

async function loadCategoriesTable() {
  const { data: categories } = await getCategories();
  adminCategories = categories;
  const tbody = document.getElementById('admin-categories-body');
  tbody.innerHTML = categories
    .map(
      (c) => `
    <tr>
      <td><img src="${esc(imgSrc(c.image))}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:8px;border:1px solid var(--admin-border);" /></td>
      <td><strong>${esc(c.name)}</strong></td>
      <td><code>${esc(c.slug)}</code></td>
      <td>${c.itemCount || 0}</td>
      <td>
        <button class="btn-edit-cat" data-slug="${esc(c.slug)}" style="border: 1px solid var(--admin-border); background:#fff; border-radius:4px; padding:4px 10px; cursor:pointer; margin-right:6px;">Edit</button>
        <button class="btn-del-cat" data-id="${esc(c.id)}" style="color: #DC2626; border: none; background: none; cursor: pointer;">Delete</button>
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll('.btn-edit-cat').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = adminCategories.find((x) => x.slug === btn.dataset.slug);
      if (!c) return;
      document.getElementById('cat-edit-slug').value = c.slug;
      document.getElementById('new-cat-name').value = c.name;
      document.getElementById('new-cat-slug').value = c.slug;
      document.getElementById('new-cat-slug').readOnly = true;
      document.getElementById('new-cat-desc').value = c.description || '';
      const im = document.getElementById('new-cat-img');
      im.value = c.image || '';
      im.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('cat-form-title').textContent = `Edit Category: ${c.name}`;
      document.getElementById('btn-save-cat').textContent = 'Update Category';
      document.getElementById('btn-cancel-cat-edit').style.display = 'inline-block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  tbody.querySelectorAll('.btn-del-cat').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (confirm('Delete this category?')) {
        await deleteCategory(btn.dataset.id);
        loadCategoriesTable();
      }
    });
  });
}

document.getElementById('btn-cancel-cat-edit').addEventListener('click', resetCategoryForm);

document.getElementById('form-add-category').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('new-cat-name').value.trim();
  const slug = document.getElementById('new-cat-slug').value.trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const image = document.getElementById('new-cat-img').value.trim();
  const description = document.getElementById('new-cat-desc').value.trim();

  const res = await saveCategory({ name, slug, image, description });
  if (res && res.ok === false) return alert(res.error || 'Could not save category');
  resetCategoryForm();
  loadCategoriesTable();
});

// --------------------------------------------------------------------------
// 6. ORDERS MANAGEMENT & MODAL
// --------------------------------------------------------------------------
const orderModal = document.getElementById('order-modal');
const orderModalBody = document.getElementById('modal-order-body');

async function loadOrdersTable() {
  const search = document.getElementById('order-search-input').value;
  const status = document.getElementById('order-status-filter').value;

  const { data: orders } = await getOrders({ search, status });
  const tbody = document.getElementById('admin-orders-table-body');

  tbody.innerHTML = orders
    .map(
      (o) => `
    <tr>
      <td><strong>${o.id}</strong></td>
      <td>${new Date(o.createdAt).toLocaleDateString()}</td>
      <td>
        <strong>${o.customer.name}</strong>
        <div style="font-size: 0.78rem; color: var(--admin-text-muted);">${o.customer.email}</div>
      </td>
      <td>${o.items.length} items</td>
      <td><strong>Rs. ${o.total}</strong></td>
      <td>
        <span>${o.paymentMethod}</span>
        <div style="font-size: 0.75rem; color: var(--admin-green);">${o.paymentStatus}</div>
      </td>
      <td><span class="badge-status ${o.status}">${o.status}</span></td>
      <td>
        <button class="btn-view-order btn-admin-primary" data-id="${o.id}" style="width: auto; padding: 4px 10px; font-size: 0.8rem;">View &amp; Update</button>
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll('.btn-view-order').forEach((btn) => {
    btn.addEventListener('click', () => openOrderDetailModal(btn.dataset.id));
  });
}

document.getElementById('order-search-input').addEventListener('input', loadOrdersTable);
document.getElementById('order-status-filter').addEventListener('change', loadOrdersTable);

async function openOrderDetailModal(orderId) {
  const { data: order } = await getOrder(orderId);
  if (!order) return;

  document.getElementById('modal-order-title').textContent = `Order ${order.id} - ${order.customer.name}`;
  orderModalBody.innerHTML = `
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; background: var(--admin-bg); padding: 18px; border-radius: 8px;">
      <div>
        <h4 style="margin-bottom: 6px;">Customer Address</h4>
        <p style="font-size: 0.9rem; margin: 0; line-height: 1.5;">
          ${order.customer.name}<br>
          ${order.customer.address}, ${order.customer.city}, ${order.customer.state} - ${order.customer.pincode}<br>
          Phone: ${order.customer.phone}<br>
          Email: ${order.customer.email}
        </p>
      </div>
      <div>
        <h4 style="margin-bottom: 6px;">Update Order Status</h4>
        <div style="display: flex; gap: 10px; align-items: center; margin-top: 8px;">
          <select id="modal-order-status-select" class="admin-input" ${['cancelled', 'refunded'].includes(order.status) ? 'disabled' : ''}>
            ${(() => {
              const allowedMap = {
                pending: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
                processing: ['processing', 'shipped', 'delivered', 'cancelled'],
                shipped: ['shipped', 'delivered'],
                delivered: ['delivered', 'return_requested', 'returned', 'refunded'],
                return_requested: ['return_requested', 'returned', 'refunded', 'delivered'],
                returned: ['returned', 'refunded'],
                cancelled: ['cancelled'],
                refunded: ['refunded']
              };
              const labels = {
                pending: 'Pending',
                processing: 'Processing',
                shipped: 'Shipped',
                delivered: 'Delivered',
                return_requested: 'Return Requested',
                returned: 'Returned',
                cancelled: 'Cancelled',
                refunded: 'Refunded'
              };
              const allowed = allowedMap[order.status] || [order.status];
              return allowed.map((s) => `<option value="${s}" ${order.status === s ? 'selected' : ''}>${labels[s] || s}</option>`).join('');
            })()}
          </select>
          <button id="btn-save-order-status" class="btn-admin-primary" style="width: auto; padding: 10px 14px;" ${['cancelled', 'refunded'].includes(order.status) ? 'disabled' : ''}>Update</button>
        </div>
        <div style="font-size: 0.8rem; color: var(--admin-text-muted); margin-top: 6px;">Payment: ${order.paymentMethod} (${order.paymentStatus})</div>
      </div>
    </div>

    <h4 style="margin-bottom: 12px;">Ordered Line Items</h4>
    <table class="admin-table" style="margin-bottom: 20px;">
      <thead>
        <tr>
          <th>Item</th>
          <th>Qty</th>
          <th>Size / Color</th>
          <th>Unit Price</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${order.items
          .map(
            (i) => `
          <tr>
            <td><strong>${i.name}</strong></td>
            <td>${i.quantity}</td>
            <td>${i.selectedSize || 'N/A'} / ${i.selectedColor || 'Default'}</td>
            <td>Rs. ${i.price}</td>
            <td>Rs. ${i.price * i.quantity}</td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>

    <div style="text-align: right; font-size: 1rem; border-top: 1px solid var(--admin-border); padding-top: 12px;">
      <div>Subtotal: Rs. ${order.subtotal}</div>
      ${order.discount ? `<div style="color: var(--admin-green);">Discount: -Rs. ${order.discount}</div>` : ''}
      <div>Shipping: Rs. ${order.shipping}</div>
      <div>GST: Rs. ${order.gst}</div>
      <div style="font-size: 1.25rem; font-weight: 800; color: var(--admin-navy); margin-top: 6px;">Total: Rs. ${order.total}</div>
    </div>
  `;

  document.getElementById('btn-save-order-status').addEventListener('click', async () => {
    const newStatus = document.getElementById('modal-order-status-select').value;
    const res = await updateOrderStatus(order.id, newStatus, `Updated via Admin Portal by Store Manager`);
    if (res && !res.success) {
      alert(res.error || 'Could not update order status');
      return;
    }
    alert(`Order ${order.id} status updated to ${newStatus}`);
    orderModal.classList.remove('active');
    loadOrdersTable();
  });

  orderModal.classList.add('active');
}

document.getElementById('btn-close-order-modal').addEventListener('click', () => orderModal.classList.remove('active'));
document.getElementById('btn-close-order-modal-2').addEventListener('click', () => orderModal.classList.remove('active'));

// --------------------------------------------------------------------------
// 7. CUSTOMERS TAB
// --------------------------------------------------------------------------
async function loadCustomersTable() {
  const { data: customers } = await getCustomers();
  const tbody = document.getElementById('admin-customers-table-body');
  tbody.innerHTML = customers
    .map(
      (c) => `
    <tr>
      <td><strong>${c.name}</strong></td>
      <td>
        <div>${c.email}</div>
        <div style="font-size: 0.8rem; color: var(--admin-text-muted);">${c.phone}</div>
      </td>
      <td>${c.city}</td>
      <td>${c.ordersCount}</td>
      <td><strong>Rs. ${c.totalSpent}</strong></td>
      <td>${c.joinedDate}</td>
    </tr>
  `
    )
    .join('');
}

// --------------------------------------------------------------------------
// 8. COUPONS TAB
// --------------------------------------------------------------------------
async function loadCouponsTable() {
  const { data: coupons } = await getCoupons();
  const tbody = document.getElementById('admin-coupons-table-body');
  tbody.innerHTML = coupons
    .map(
      (c) => `
    <tr>
      <td><strong>${c.code}</strong></td>
      <td>${c.type === 'percent' ? `${c.value}% OFF` : `Rs. ${c.value} OFF`}</td>
      <td>Rs. ${c.minOrder || 0}</td>
      <td>${c.usedCount} times</td>
      <td>
        <span class="badge" style="background: ${c.active ? '#DCFCE7; color: #166534;' : '#FEE2E2; color: #991B1B;'}">${c.active ? 'Active' : 'Disabled'}</span>
      </td>
      <td>
        <button class="btn-del-coup" data-id="${c.id}" style="color: #DC2626; border: none; background: none; cursor: pointer;">Delete</button>
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll('.btn-del-coup').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (confirm('Delete this coupon?')) {
        await deleteCoupon(btn.dataset.id);
        loadCouponsTable();
      }
    });
  });
}

document.getElementById('form-create-coupon').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('coup-code').value.trim();
  const type = document.getElementById('coup-type').value;
  const value = Number(document.getElementById('coup-value').value);
  const minOrder = Number(document.getElementById('coup-min').value) || 0;
  const expiry = document.getElementById('coup-expiry').value;

  await saveCoupon({ code, type, value, minOrder, expiry, active: true });
  e.target.reset();
  loadCouponsTable();
});

// --------------------------------------------------------------------------
// 9. REVIEWS TAB
// --------------------------------------------------------------------------
async function loadReviewsTable() {
  const { data: reviews } = await getReviews();
  const tbody = document.getElementById('admin-reviews-table-body');
  tbody.innerHTML = reviews
    .map(
      (r) => `
    <tr>
      <td>${r.date}</td>
      <td><strong>${r.author}</strong></td>
      <td><code>${r.productId}</code></td>
      <td>
        <div>${'★'.repeat(r.rating)}</div>
        <p style="font-size: 0.88rem; margin: 4px 0 0;">${r.comment}</p>
      </td>
      <td>
        <span class="badge" style="background: ${r.approved ? '#DCFCE7; color: #166534;' : '#FEF3C7; color: #B45309;'}">${r.approved ? 'Approved' : 'Pending'}</span>
      </td>
      <td>
        <button class="btn-toggle-rev" data-id="${r.id}" data-app="${!r.approved}" style="border: 1px solid var(--admin-border); background: #fff; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
          ${r.approved ? 'Reject' : 'Approve'}
        </button>
      </td>
    </tr>
  `
    )
    .join('');

  tbody.querySelectorAll('.btn-toggle-rev').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await moderateReview(btn.dataset.id, btn.dataset.app === 'true');
      loadReviewsTable();
    });
  });
}

// --------------------------------------------------------------------------
// 10. MEDIA LIBRARY & UPLOAD
// --------------------------------------------------------------------------
const triggerMediaUploadBtn = document.getElementById('btn-trigger-media-upload');
const mediaUploadInput = document.getElementById('media-upload-input');
const mediaUploadStatus = document.getElementById('media-upload-status');

if (triggerMediaUploadBtn && mediaUploadInput) {
  triggerMediaUploadBtn.addEventListener('click', () => mediaUploadInput.click());
  mediaUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    mediaUploadStatus.style.color = 'var(--admin-navy)';
    mediaUploadStatus.textContent = `Uploading ${file.name}...`;

    const res = await uploadMedia(file);
    if (res.ok && res.data) {
      mediaUploadStatus.style.color = 'var(--admin-green)';
      mediaUploadStatus.textContent = `Uploaded successfully! Path: ${res.data.url}`;
      loadMediaLibrary();
    } else {
      mediaUploadStatus.style.color = '#DC2626';
      mediaUploadStatus.textContent = res.error || 'Upload failed';
    }
  });
}

async function loadMediaLibrary() {
  const container = document.getElementById('media-grid-container');
  const res = await adm('GET', '/api/admin/media/library');
  const items = res.ok ? res.data : [];
  container.innerHTML = items
    .map(
      (m) => `
    <div style="background: #fff; border: 1px solid var(--admin-border); border-radius: 8px; padding: 8px; text-align: center;">
      <img src="${esc(imgSrc(m.path))}" alt="Media" style="width: 100%; aspect-ratio: 1/1; object-fit: cover; border-radius: 4px; margin-bottom: 6px;" />
      <div style="font-size:0.65rem;color:var(--admin-text-muted);margin-bottom:4px;">${esc(m.source)}</div>
      <button data-copy="${esc(m.path)}" style="font-size: 0.72rem; padding: 3px 6px; border: 1px solid var(--admin-border); border-radius: 4px; background: #fff; cursor: pointer; width: 100%;">Copy Path</button>
      ${m.deletable ? `<button data-del-media="${esc(m.path)}" style="font-size: 0.72rem; padding: 3px 6px; border: 1px solid #FCA5A5; color:#DC2626; border-radius: 4px; background: #FFF5F5; cursor: pointer; width: 100%; margin-top:4px;">Delete</button>` : ''}
    </div>`
    )
    .join('') || '<p>No images yet.</p>';
}

document.getElementById('media-grid-container').addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) { navigator.clipboard.writeText(c.dataset.copy); c.textContent = 'Copied ✓'; setTimeout(() => (c.textContent = 'Copy Path'), 1200); return; }
  const d = e.target.closest('[data-del-media]');
  if (d && confirm('Delete this uploaded image? Products still using it will show a broken image.')) {
    await adm('DELETE', `/api/admin/media/${encodeURIComponent(d.dataset.delMedia)}`);
    loadMediaLibrary();
  }
});

// --------------------------------------------------------------------------
// 11. HOMEPAGE EDITOR
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// 12. REPORTS & CSV EXPORT
// --------------------------------------------------------------------------
document.getElementById('btn-export-csv').addEventListener('click', async () => {
  const { data: orders } = await getOrders();

  let csvContent = 'data:text/csv;charset=utf-8,';
  csvContent += 'Order ID,Date,Customer Name,Customer Email,Items Count,Subtotal,Discount,Shipping,GST,Total,Payment Method,Status\n';

  orders.forEach((o) => {
    const row = [
      o.id,
      new Date(o.createdAt).toLocaleDateString(),
      `"${o.customer.name}"`,
      o.customer.email,
      o.items.length,
      o.subtotal,
      o.discount || 0,
      o.shipping,
      o.gst,
      o.total,
      o.paymentMethod,
      o.status
    ].join(',');
    csvContent += row + '\n';
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Anjali_Creative_Sales_Report_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
});

// --------------------------------------------------------------------------
// 13. SETTINGS TAB
// --------------------------------------------------------------------------
async function loadSettingsForm() {
  const { data: settings } = await getSettings();
  document.getElementById('set-store-name').value = settings.storeName || '';
  document.getElementById('set-email').value = settings.supportEmail || '';
  document.getElementById('set-gst').value = settings.gstPercentage || 5;
  document.getElementById('set-shipping-flat').value = settings.shippingFlatRate || 99;
  document.getElementById('set-shipping-free').value = settings.freeShippingThreshold || 999;
  document.getElementById('set-upi-id').value = settings.upiId || 'anjalicreative@upi';
  document.getElementById('set-enable-cod').checked = !!settings.enableCod;
}

document.getElementById('form-settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  await saveSettings({
    storeName: document.getElementById('set-store-name').value.trim(),
    supportEmail: document.getElementById('set-email').value.trim(),
    gstPercentage: Number(document.getElementById('set-gst').value),
    shippingFlatRate: Number(document.getElementById('set-shipping-flat').value),
    freeShippingThreshold: Number(document.getElementById('set-shipping-free').value),
    upiId: document.getElementById('set-upi-id').value.trim(),
    enableCod: document.getElementById('set-enable-cod').checked
  });
  alert('Store settings saved successfully!');
});

// --------------------------------------------------------------------------
// BOOTSTRAP
// --------------------------------------------------------------------------
function initAdminDashboard() {
  loadDashboard();
}

checkAuth();
