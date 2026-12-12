import crypto from 'node:crypto';
import { queryOne, queryAll, execute } from '../db.mjs';
import { logAudit } from '../services/auditService.mjs';
import {
  CONTENT_PAGES, getContent, saveContent, formatPost, slugify, seedBlogIfEmpty
} from '../services/contentService.mjs';

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.error('Forbidden: Admin privilege required', 403);
  next();
}

export function registerCmsRoutes(router) {
  let blogSeeded = false;
  const ensureBlogSeeded = async () => {
    if (blogSeeded) return;
    await seedBlogIfEmpty();
    blogSeeded = true;
  };

  // ---------------- Public ----------------
  router.get('/api/site-content', async (req, res) => {
    const out = {};
    for (const p of CONTENT_PAGES) out[p] = await getContent(p);
    return res.success(out);
  });

  router.get('/api/site-content/:page', async (req, res) => {
    const c = await getContent(req.params.page);
    if (!c) return res.error('Page not found', 404);
    return res.success(c);
  });

  router.get('/api/blog', async (req, res) => {
    await ensureBlogSeeded();
    const rows = await queryAll("SELECT * FROM blog_posts WHERE status = 'published' ORDER BY published_at DESC");
    return res.success(rows.map((r) => formatPost(r, false)));
  });

  router.get('/api/blog/:slug', async (req, res) => {
    await ensureBlogSeeded();
    const r = await queryOne("SELECT * FROM blog_posts WHERE slug = ? AND status = 'published'", [req.params.slug]);
    if (!r) return res.error('Article not found', 404);
    return res.success(formatPost(r));
  });

  // ---------------- Admin: page content ----------------
  router.get('/api/admin/site-content/:page', requireAdmin, async (req, res) => {
    const c = await getContent(req.params.page);
    if (!c) return res.error('Page not found', 404);
    return res.success(c);
  });

  router.put('/api/admin/site-content/:page', requireAdmin, async (req, res) => {
    try {
      const saved = await saveContent(req.params.page, req.body || {});
      logAudit({ userId: req.user.id, action: 'UPDATE_PAGE_CONTENT', entityId: req.params.page });
      return res.success(saved);
    } catch (err) {
      return res.error(err.message, 400);
    }
  });

  // ---------------- Admin: blog posts ----------------
  router.get('/api/admin/blog', requireAdmin, async (req, res) => {
    await ensureBlogSeeded();
    const rows = await queryAll('SELECT * FROM blog_posts ORDER BY published_at DESC');
    return res.success(rows.map((r) => formatPost(r)));
  });

  router.post('/api/admin/blog', requireAdmin, async (req, res) => {
    const b = req.body || {};
    if (!b.title || !String(b.title).trim()) return res.error('Title is required', 400);
    const now = new Date().toISOString();
    const now_ = b.publishedAt ? new Date(b.publishedAt).toISOString() : now;
    const base = slugify(b.slug || b.title);
    let slug = base, n = 1;
    while (await queryOne('SELECT id FROM blog_posts WHERE slug = ?', [slug])) slug = `${base}-${++n}`;
    const id = crypto.randomUUID();
    await execute(
      `INSERT INTO blog_posts (id, slug, title, category, badge_color, image, excerpt, content, author, status, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, slug, b.title.trim(), b.category || '', b.badgeColor || 'mint', b.image || '', b.excerpt || '', b.content || '',
       b.author || '', b.status === 'draft' ? 'draft' : 'published', now_, now, now]
    );
    logAudit({ userId: req.user.id, action: 'CREATE_BLOG_POST', entityId: id, details: { title: b.title } });
    return res.success(formatPost(await queryOne('SELECT * FROM blog_posts WHERE id = ?', [id])), 201);
  });

  router.put('/api/admin/blog/:id', requireAdmin, async (req, res) => {
    const ex = await queryOne('SELECT * FROM blog_posts WHERE id = ?', [req.params.id]);
    if (!ex) return res.error('Post not found', 404);
    const b = req.body || {};
    if (b.title !== undefined && !String(b.title).trim()) return res.error('Title is required', 400);
    await execute(
      `UPDATE blog_posts SET title = ?, category = ?, badge_color = ?, image = ?, excerpt = ?, content = ?,
         author = ?, status = ?, published_at = ?, updated_at = ? WHERE id = ?`,
      [
        (b.title ?? ex.title).trim(), b.category ?? ex.category, b.badgeColor ?? ex.badge_color, b.image ?? ex.image,
        b.excerpt ?? ex.excerpt, b.content ?? ex.content, b.author ?? ex.author,
        b.status ? (b.status === 'draft' ? 'draft' : 'published') : ex.status,
        b.publishedAt ? new Date(b.publishedAt).toISOString() : ex.published_at,
        new Date().toISOString(), ex.id
      ]
    );
    logAudit({ userId: req.user.id, action: 'UPDATE_BLOG_POST', entityId: ex.id });
    return res.success(formatPost(await queryOne('SELECT * FROM blog_posts WHERE id = ?', [ex.id])));
  });

  router.delete('/api/admin/blog/:id', requireAdmin, async (req, res) => {
    await execute('DELETE FROM blog_posts WHERE id = ?', [req.params.id]);
    logAudit({ userId: req.user.id, action: 'DELETE_BLOG_POST', entityId: req.params.id });
    return res.success({ message: 'Post deleted' });
  });
}
