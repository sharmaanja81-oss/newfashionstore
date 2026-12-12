import crypto from 'node:crypto';
import { db, queryOne, queryAll, execute } from '../db.mjs';

export async function formatProduct(p) {
  if (!p) return null;
  // Fetch images
  const images = (await queryAll(
    'SELECT url FROM product_images WHERE product_id = ? ORDER BY sort_order ASC',
    [p.id]
  )).map((img) => img.url);

  // If no images in product_images table, fallback
  if (images.length === 0) {
    images.push('assets/products/girl.jpg');
  }

  // Fetch variants (sizes & colors)
  const variants = await queryAll(
    'SELECT id, size, color_name, color_hex, sku, price, stock, image_url FROM product_variants WHERE product_id = ?',
    [p.id]
  );

  const sizes = [...new Set(variants.map((v) => v.size).filter(Boolean))];
  const colorsMap = new Map();
  variants.forEach((v) => {
    if (v.color_name && !colorsMap.has(v.color_name)) {
      colorsMap.set(v.color_name, {
        name: v.color_name,
        hex: v.color_hex || '#1E2A44',
        image: v.image_url || images[0]
      });
    }
  });
  const colors = Array.from(colorsMap.values());

  // Fetch tags
  const tags = (await queryAll(
    `SELECT t.name, t.slug FROM tags t 
     JOIN product_tags pt ON pt.tag_id = t.id 
     WHERE pt.product_id = ?`,
    [p.id]
  )).map((t) => t.slug);

  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    slug: p.slug,
    category: p.category_slug || p.category_id || 'general',
    categoryId: p.category_id,
    price: p.price,
    salePrice: p.sale_price !== null && p.sale_price !== undefined ? p.sale_price : null,
    stock: p.stock,
    lowStockThreshold: p.low_stock_threshold || 5,
    rating: p.rating || 5.0,
    reviewCount: p.review_count || 0,
    hangerImage: p.hanger_image || '',
    featured: Boolean(p.featured),
    isNew: Boolean(p.is_new),
    isSale: Boolean(p.sale_price && p.sale_price < p.price),
    status: p.status,
    description: p.description || '',
    seoTitle: p.seo_title || p.name,
    seoDescription: p.seo_description || p.description,
    images,
    sizes: sizes.length > 0 ? sizes : ['Standard'],
    colors: colors.length > 0 ? colors : [{ name: 'Default', hex: '#1E2A44', image: images[0] }],
    variants,
    tags
  };
}

export function registerProductRoutes(router) {
  // GET /api/categories
  router.get('/api/categories', async (req, res) => {
    const categories = await queryAll(
      `SELECT c.*, COUNT(p.id) as real_count 
       FROM categories c 
       LEFT JOIN products p ON p.category_id = c.id AND p.status = 'published'
       GROUP BY c.id ORDER BY c.name ASC`
    );
    const data = categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      image: c.image || 'assets/products/girl.jpg',
      itemCount: c.real_count || c.item_count || 0,
      description: c.description || ''
    }));
    return res.success(data);
  });

  // GET /api/products/hanging-rack (Signature 3D Hanging Rack products)
  router.get('/api/products/hanging-rack', async (req, res) => {
    const rows = await queryAll(
      `SELECT p.*, c.slug as category_slug 
       FROM products p 
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.status = 'published'
       ORDER BY (p.hanger_image IS NOT NULL AND p.hanger_image != '') DESC, p.featured DESC, p.created_at DESC
       LIMIT 10`
    );
    return res.success(await Promise.all(rows.map(formatProduct)));
  });

  // GET /api/products (Catalog listing with full filters)
  router.get('/api/products', async (req, res) => {
    const {
      category,
      q,
      search,
      min,
      minPrice,
      max,
      maxPrice,
      size,
      color,
      sort = 'featured',
      page = 1,
      limit = 100,
      featured,
      isNew,
      isSale,
      inStock
    } = req.query;

    let sql = `
      SELECT DISTINCT p.*, c.slug as category_slug 
      FROM products p 
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN product_variants pv ON pv.product_id = p.id
      LEFT JOIN product_tags pt ON pt.product_id = p.id
      LEFT JOIN tags t ON t.id = pt.tag_id
      WHERE p.status = 'published'
    `;
    const params = [];

    // Category filter
    if (category && category !== 'all') {
      sql += ' AND (c.slug = ? OR c.id = ?)';
      params.push(category, category);
    }

    // Keyword search
    const searchQuery = (q || search || '').trim().toLowerCase();
    if (searchQuery) {
      sql += ' AND (LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(t.name) LIKE ?)';
      const term = `%${searchQuery}%`;
      params.push(term, term, term, term);
    }

    // Price range
    const minVal = minPrice || min;
    if (minVal !== undefined && minVal !== '') {
      sql += ' AND COALESCE(p.sale_price, p.price) >= ?';
      params.push(Number(minVal));
    }
    const maxVal = maxPrice || max;
    if (maxVal !== undefined && maxVal !== '') {
      sql += ' AND COALESCE(p.sale_price, p.price) <= ?';
      params.push(Number(maxVal));
    }

    // Size filter
    if (size && size !== 'all') {
      sql += ' AND pv.size = ?';
      params.push(size);
    }

    // Color filter
    if (color && color !== 'all') {
      sql += ' AND LOWER(pv.color_name) = ?';
      params.push(color.toLowerCase());
    }

    // Flag filters
    if (featured === 'true' || featured === '1') {
      sql += ' AND p.featured = 1';
    }
    if (isNew === 'true' || isNew === '1') {
      sql += ' AND p.is_new = 1';
    }
    if (isSale === 'true' || isSale === '1') {
      sql += ' AND (p.sale_price IS NOT NULL AND p.sale_price < p.price)';
    }
    if (inStock === 'true' || inStock === '1') {
      sql += ' AND p.stock > 0';
    }

    // Sorting
    if (sort === 'price-asc') {
      sql += ' ORDER BY COALESCE(p.sale_price, p.price) ASC';
    } else if (sort === 'price-desc') {
      sql += ' ORDER BY COALESCE(p.sale_price, p.price) DESC';
    } else if (sort === 'rating') {
      sql += ' ORDER BY p.rating DESC';
    } else if (sort === 'newest') {
      sql += ' ORDER BY p.created_at DESC';
    } else if (sort === 'name-asc') {
      sql += ' ORDER BY p.name ASC';
    } else {
      sql += ' ORDER BY p.featured DESC, p.created_at DESC';
    }

    const allMatches = await queryAll(sql, params);
    const total = allMatches.length;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 100);
    const offset = (pageNum - 1) * limitNum;
    const paginated = allMatches.slice(offset, offset + limitNum);

    return res.json({
      ok: true,
      success: true,
      data: await Promise.all(paginated.map(formatProduct)),
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1
    });
  });

  // GET /api/products/:slugOrId
  router.get('/api/products/:slugOrId', async (req, res) => {
    const param = req.params.slugOrId;
    const product = await queryOne(
      `SELECT p.*, c.slug as category_slug 
       FROM products p 
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE (p.id = ? OR p.slug = ? OR p.sku = ?)`,
      [param, param, param]
    );

    if (!product) {
      return res.error('Product not found', 404);
    }
    return res.success(await formatProduct(product));
  });

  // GET /api/products/:id/reviews
  router.get('/api/products/:id/reviews', async (req, res) => {
    const reviews = await queryAll(
      `SELECT id, product_id, author_name as author, rating, title, comment, created_at as date, approved
       FROM reviews 
       WHERE product_id = ? AND approved = 1 
       ORDER BY created_at DESC`,
      [req.params.id]
    );
    return res.success(reviews);
  });

  // POST /api/products/:id/reviews
  router.post('/api/products/:id/reviews', async (req, res) => {
    const productId = req.params.id;
    const { author, authorName, rating, title, comment } = req.body || {};
    const name = (author || authorName || (req.user && req.user.name) || '').trim();

    if (!name || !comment) {
      return res.error('Author name and comment are required', 400);
    }

    const numRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));
    const reviewId = crypto.randomUUID();
    const now = new Date().toISOString();

    // Auto-approve if from logged-in customer or set to pending (0) for moderation
    const approved = req.user ? 1 : 0;

    await execute(
      `INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, comment, approved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reviewId,
        productId,
        req.user ? req.user.id : null,
        name,
        numRating,
        title || null,
        comment.trim(),
        approved,
        now
      ]
    );

    // Update product rating summary
    const stats = await queryOne(
      'SELECT AVG(rating) as avg_rating, COUNT(*) as cnt FROM reviews WHERE product_id = ? AND approved = 1',
      [productId]
    );
    if (stats && stats.cnt > 0) {
      await execute(
        'UPDATE products SET rating = ROUND(?, 1), review_count = ? WHERE id = ?',
        [stats.avg_rating, stats.cnt, productId]
      );
    }

    return res.success({
      id: reviewId,
      author: name,
      rating: numRating,
      title,
      comment: comment.trim(),
      approved: Boolean(approved),
      message: approved ? 'Review published!' : 'Thank you! Your review is awaiting moderation.'
    });
  });
}
