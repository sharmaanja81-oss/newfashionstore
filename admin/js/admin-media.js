/* ==========================================================================
   ADMIN - IMAGE UPLOAD + MEDIA LIBRARY PICKER (shared by every image field)
   ========================================================================== */
import { uploadMedia } from '../../js/api.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Admin lives in /admin/, site assets are relative to the site root
export function imgSrc(p) {
  p = String(p || '').trim();
  if (!p) return '';
  if (/^(https?:)?\/\//i.test(p) || p.startsWith('data:') || p.startsWith('/')) return p;
  return '../' + p;
}

export async function adm(method, url, body) {
  try {
    const r = await fetch(url, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) return { ok: false, error: j.error || `HTTP ${r.status}` };
    return { ok: true, data: j.data };
  } catch (e) {
    return { ok: false, error: 'Network error. Is the server running?' };
  }
}

// Upload one or more File objects -> array of saved paths
export async function uploadFiles(files, onStatus = () => {}) {
  const out = [];
  for (const f of files) {
    onStatus(`Uploading ${f.name}...`);
    const res = await uploadMedia(f);
    if (res.ok && res.data && res.data.url) out.push(res.data.url);
    else { alert(`${f.name}: ${res.error || 'Upload failed'}`); }
  }
  onStatus('');
  return out;
}

export function pickFiles(multiple = false) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/jpeg,image/png,image/webp,image/svg+xml';
    inp.multiple = multiple;
    inp.onchange = () => resolve(Array.from(inp.files || []));
    inp.click();
  });
}

// ------------------------------------------------------------------ picker
let pickerEl, pickerResolve, pickerSelected = [], pickerMultiple = false, pickerItems = [];

function ensurePicker() {
  if (pickerEl) return;
  pickerEl = document.createElement('div');
  pickerEl.className = 'admin-modal-overlay';
  pickerEl.id = 'media-picker-modal';
  pickerEl.style.zIndex = 3000;
  pickerEl.innerHTML = `
    <div class="admin-modal-box" style="max-width: 880px;">
      <div class="admin-modal-header">
        <h3>Choose from Media Library <span style="font-size:0.75rem;font-weight:500;color:var(--admin-text-muted);">· JPG / PNG / WebP / SVG, max 5 MB</span></h3>
        <button type="button" data-mp="close" style="border:none;background:none;font-size:1.4rem;cursor:pointer;">✕</button>
      </div>
      <div class="admin-modal-body">
        <div style="display:flex; gap:10px; margin-bottom:14px; flex-wrap:wrap;">
          <input type="text" id="mp-search" class="admin-input" placeholder="Search images..." style="max-width:260px;" />
          <button type="button" class="btn-admin-primary" data-mp="upload" style="width:auto; padding:8px 16px;">⬆ Upload New Photo</button>
          <span id="mp-status" style="align-self:center; font-size:0.85rem; font-weight:600; color: var(--admin-navy);"></span>
        </div>
        <div id="mp-grid" class="mp-grid"></div>
      </div>
      <div class="admin-modal-footer">
        <span id="mp-count" style="margin-right:auto; font-size:0.85rem; color: var(--admin-text-muted);"></span>
        <button type="button" class="btn-admin-primary" data-mp="close" style="background:#94A3B8;">Cancel</button>
        <button type="button" class="btn-admin-primary" data-mp="use">Use Selected</button>
      </div>
    </div>`;
  document.body.appendChild(pickerEl);

  pickerEl.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-mp]');
    const card = e.target.closest('.mp-card');
    if (card && !e.target.closest('[data-mp]')) {
      const p = card.dataset.path;
      if (pickerMultiple) {
        pickerSelected = pickerSelected.includes(p) ? pickerSelected.filter((x) => x !== p) : [...pickerSelected, p];
      } else pickerSelected = [p];
      renderPickerGrid();
      return;
    }
    if (!t) return;
    const act = t.dataset.mp;
    if (act === 'close') closePicker(null);
    if (act === 'use') closePicker(pickerSelected.length ? pickerSelected : null);
    if (act === 'upload') {
      const files = await pickFiles(pickerMultiple);
      if (!files.length) return;
      const urls = await uploadFiles(files, (m) => (document.getElementById('mp-status').textContent = m));
      if (urls.length) {
        pickerSelected = pickerMultiple ? [...pickerSelected, ...urls] : [urls[0]];
        await loadPickerItems();
      }
    }
  });
  pickerEl.querySelector('#mp-search').addEventListener('input', renderPickerGrid);
}

async function loadPickerItems() {
  const res = await adm('GET', '/api/admin/media/library');
  pickerItems = res.ok ? res.data : [];
  renderPickerGrid();
}

function renderPickerGrid() {
  const q = (document.getElementById('mp-search').value || '').toLowerCase();
  const grid = document.getElementById('mp-grid');
  const list = pickerItems.filter((i) => !q || i.path.toLowerCase().includes(q));
  grid.innerHTML = list.length
    ? list.map((i) => `
      <div class="mp-card ${pickerSelected.includes(i.path) ? 'selected' : ''}" data-path="${esc(i.path)}" title="${esc(i.path)}">
        <img src="${esc(imgSrc(i.path))}" alt="" loading="lazy" />
        <div class="mp-name">${esc(i.name)}</div>
        <div class="mp-src">${esc(i.source)}</div>
        ${pickerSelected.includes(i.path) ? '<span class="mp-tick">✓</span>' : ''}
      </div>`).join('')
    : '<p style="color: var(--admin-text-muted);">No images found. Upload a new photo.</p>';
  document.getElementById('mp-count').textContent = pickerSelected.length ? `${pickerSelected.length} selected` : '';
}

function closePicker(result) {
  pickerEl.classList.remove('active');
  if (pickerResolve) pickerResolve(result);
  pickerResolve = null;
}

// Resolves with array of selected paths (or null if cancelled)
export function openMediaPicker({ multiple = false } = {}) {
  ensurePicker();
  pickerMultiple = multiple;
  pickerSelected = [];
  document.getElementById('mp-search').value = '';
  pickerEl.classList.add('active');
  loadPickerItems();
  return new Promise((resolve) => { pickerResolve = resolve; });
}

// ------------------------------------------------------- image input field
// HTML for:  [preview] [path input] [Upload] [Library]
export function imgFieldHtml({ id = '', path = '', value = '', placeholder = 'assets/products/your-image.jpg or https://...' } = {}) {
  return `<div class="img-field">
    <img class="img-prev" src="${esc(imgSrc(value))}" alt="" style="${value ? '' : 'display:none;'}" onerror="this.style.display='none'" />
    <input type="text" class="admin-input img-input" ${id ? `id="${id}"` : ''} ${path ? `data-path="${path}"` : ''} value="${esc(value)}" placeholder="${esc(placeholder)}" />
    <button type="button" class="img-btn" data-img-act="upload">⬆ Upload</button>
    <button type="button" class="img-btn" data-img-act="library">🖼 Library</button>
  </div>`;
}

function setInput(input, value) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// Turn an existing <input> into an image field (Upload + Library buttons)
export function enhanceImageInput(input) {
  if (!input || input.closest('.img-field')) return;
  const wrap = document.createElement('div');
  wrap.className = 'img-field';
  input.parentNode.insertBefore(wrap, input);
  wrap.innerHTML = `<img class="img-prev" alt="" style="display:none;" onerror="this.style.display='none'" />`;
  input.classList.add('img-input');
  wrap.appendChild(input);
  wrap.insertAdjacentHTML('beforeend', `<button type="button" class="img-btn" data-img-act="upload">⬆ Upload</button><button type="button" class="img-btn" data-img-act="library">🖼 Library</button>`);
  updatePreview(input);
}

function updatePreview(input) {
  const prev = input.closest('.img-field')?.querySelector('.img-prev');
  if (!prev) return;
  const v = input.value.trim();
  if (v) { prev.src = imgSrc(v); prev.style.display = ''; } else prev.style.display = 'none';
}

// One-time global handlers (works for dynamically rendered fields too)
document.addEventListener('input', (e) => {
  if (e.target.classList && e.target.classList.contains('img-input')) updatePreview(e.target);
});
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-img-act]');
  if (!btn) return;
  const input = btn.closest('.img-field').querySelector('.img-input');
  if (btn.dataset.imgAct === 'upload') {
    const files = await pickFiles(false);
    if (!files.length) return;
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'Uploading...';
    const urls = await uploadFiles(files);
    btn.disabled = false; btn.textContent = old;
    if (urls[0]) setInput(input, urls[0]);
  } else {
    const picked = await openMediaPicker({ multiple: false });
    if (picked && picked[0]) setInput(input, picked[0]);
  }
});
