import crypto from 'node:crypto';
import { queryOne, queryAll, execute } from '../db.mjs';

// ---------------------------------------------------------------------------
// Default website content (identical to the original hard-coded pages).
// Text fields support:  *word*  -> highlighted chip,  \n -> line break.
// ---------------------------------------------------------------------------
export const DEFAULT_CONTENT = {
  home: {
    announcementText: 'Free Shipping On Orders Over Rs.999 | Easy Returns | COD Available',
    hero: {
      tag: '✨ New Season • Everyday Comfort',
      title: 'Redefine Your\nEveryday *Style*',
      subtitle:
        'Discover stylish, high-quality essentials made for comfort, confidence, and everyday wear. Anjali Creative Collection brings you outfits that fit your lifestyle effortlessly.',
      primaryBtnText: 'Shop New Arrivals →',
      primaryBtnLink: 'shop.html?filter=new',
      secondaryBtnText: 'Explore Collections →',
      secondaryBtnLink: 'shop.html',
      image: 'assets/products/girl.jpg',
      pill1Text: '100% Pure Organic Cotton',
      pill2Rating: '★ 4.9',
      pill2Text: 'Bestselling Chic Essentials',
      showTrusted: true,
      trustedLabel: 'Trusted by over 10,000+ style lovers',
      trustedBrands: ['NEXORA', '• VOGUE IND', 'CLOTHY', 'AESTHETE']
    },
    categories: {
      visible: true,
      badge: 'Curated Collections',
      title: 'Shop by *Category*',
      desc: 'Find your perfect style from our carefully curated clothing and lifestyle collections.',
      buttonText: 'See All Categories →'
    },
    rack: {
      visible: true,
      badge: 'Boutique Signature',
      title: 'The *Hanging Rack*',
      desc: 'Hand-picked wardrobe essentials suspended on our boutique rail. Hover or tap to sway, click any piece to shop.'
    },
    arrivals: {
      visible: true,
      badge: 'Fresh Picks',
      title: 'New *Arrivals*',
      desc: 'Handcrafted modern cuts, tailored silhouettes, and premium breathable fabrics.',
      buttonText: 'Browse Entire Catalog →'
    },
    offer: {
      visible: true,
      badge: 'Special Welcome Treat',
      title: 'Get 10% Off Your First Order',
      desc: 'Upgrade your everyday wardrobe with our handcrafted comfort essentials. Use this discount code during checkout.',
      code: 'WELCOME10',
      buttonText: 'Claim Offer Now →',
      buttonLink: 'shop.html',
      image: 'assets/products/men-variable-shirt-blue.jpg'
    },
    testimonials: {
      visible: true,
      badge: 'Real Love',
      title: 'Stories from Our *Community*',
      desc: 'See what style-conscious individuals love about Anjali Creative Collection.',
      items: [
        { quote: 'The linen fabric is remarkably breathable and comfortable in Delhi summers. The signature variable shirt fits like it was custom tailored!', name: 'Aditya Roy', city: 'New Delhi' },
        { quote: 'I ordered the botanical sage kurti and the quality exceeded my expectations. The colors remained radiant even after repeated gentle washes.', name: 'Pooja Sharma', city: 'Mumbai' },
        { quote: 'The 3D shopping experience is so fresh and seamless! Delivery arrived in 2 days and the packaging was eco-friendly and neat.', name: 'Simran Kaur', city: 'Chandigarh' }
      ]
    },
    instagram: {
      visible: true,
      badge: '#AnjaliCreative',
      title: 'Follow Our *Journey*',
      desc: 'Tag @anjalicreative on Instagram to be featured on our community board.',
      handle: '@anjalicreative',
      images: [
        'assets/products/western-wear-1.jpg',
        'assets/products/kurti-2.jpg',
        'assets/products/shoe-1.jpg',
        'assets/products/mens-wear-1.jpg',
        'assets/products/accessories-1.jpg',
        'assets/products/home-decor-1.jpg'
      ]
    },
    newsletter: {
      visible: true,
      title: 'Stay in Modern Fashion Flow',
      desc: 'Sign up for secret subscriber-only drops, seasonal style catalogs, and private fashion previews.'
    }
  },
  about: {
    hero: {
      badge: 'Our Story',
      title: 'Redefining Everyday Elegance with *Care*',
      subtitle:
        'Born out of a desire for effortless everyday dressing, Anjali Creative Collection blends traditional Indian craftsmanship with modern minimalist silhouettes.'
    },
    values: [
      { icon: '🌿', color: 'mint', title: 'Conscious Fabrics', text: 'We source only breathable pure mulmul cottons, European flax linens, and eco-friendly botanical dyes that nurture your skin all day long.' },
      { icon: '✂️', color: 'lavender', title: 'Artisanal Tailoring', text: 'Every piece is precision cut and tailored by seasoned master craftsmen in our studio, honoring ethical fair-wage craft communities.' },
      { icon: '💫', color: 'blush', title: 'Timeless Versatility', text: 'We design beyond transient trends. Outfits that move effortlessly from morning meetings to sunset gatherings with grace.' }
    ],
    sections: [],
    quote: {
      visible: true,
      text: 'Fashion should feel like a gentle second skin, inspiring quiet confidence every single day.',
      author: '— Anjali Sharma, Creative Director'
    }
  },
  contact: {
    hero: {
      badge: 'Get in Touch',
      title: 'We Would Love to *Hear From You*',
      subtitle: 'Have a question about sizing, customized orders, or tracking an existing parcel? Our team is always here to assist.'
    },
    infoTitle: 'Studio Details',
    info: [
      { icon: '📍', color: 'mint', label: 'Atelier & Showroom', text: 'Plot 42, Fashion Hub, Hauz Khas Village,\nNew Delhi 110016, India' },
      { icon: '✉️', color: 'lavender', label: 'Customer Care Email', text: 'care@anjalicreative.com\nResponse within 24 hours' },
      { icon: '📞', color: 'blush', label: 'Phone & WhatsApp Support', text: '+91 98765 43210\nMon - Sat: 10:00 AM – 7:00 PM IST' }
    ],
    formTitle: 'Send Us a Note',
    formButton: 'Send Message →',
    formSuccess: 'Thank you! Your message has been sent.',
    mapUrl: ''
  },
  blog: {
    hero: {
      badge: 'Style Journal',
      title: 'The Style *Edit*',
      subtitle: 'Curated styling guides, sustainable fabric stories, and seasonal trend perspectives from our creative studio.'
    },
    emptyText: 'New stories are coming soon. Stay tuned!'
  }
};

export const CONTENT_PAGES = Object.keys(DEFAULT_CONTENT);

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

// Deep merge: objects merge key by key, arrays/primitives from `over` replace.
export function deepMerge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = isObj(base[k]) ? deepMerge(base[k], over[k]) : over[k];
  return out;
}

export async function getContent(page) {
  if (!DEFAULT_CONTENT[page]) return null;
  const row = await queryOne('SELECT value FROM homepage_content WHERE key = ?', [page]);
  let saved = {};
  if (row) {
    try { saved = JSON.parse(row.value); } catch (e) { saved = {}; }
  } else if (page === 'home') {
    // First time: carry over what the old 4-field homepage editor had saved
    const legacyRow = await queryOne("SELECT value FROM settings WHERE key = 'homepage'");
    if (legacyRow) {
      try {
        const l = JSON.parse(legacyRow.value);
        const d = DEFAULT_CONTENT.home;
        if (l.announcementText) saved.announcementText = l.announcementText;
        saved.hero = {};
        if (l.heroTitle && l.heroTitle !== 'Redefine Your Everyday Style') saved.hero.title = l.heroTitle;
        if (l.heroSubtitle && l.heroSubtitle !== d.hero.subtitle) saved.hero.subtitle = l.heroSubtitle;
        if (l.heroImage) saved.hero.image = l.heroImage;
      } catch (e) {}
    }
  }
  return deepMerge(DEFAULT_CONTENT[page], saved);
}

export async function saveContent(page, data) {
  if (!DEFAULT_CONTENT[page]) throw new Error('Unknown page');
  if (!isObj(data)) throw new Error('Invalid content');
  const merged = deepMerge(DEFAULT_CONTENT[page], data);
  await execute(
    `INSERT INTO homepage_content (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [page, JSON.stringify(merged)]
  );

  // Keep the older settings.homepage record in sync (announcement bar etc.)
  if (page === 'home') {
    const row = await queryOne("SELECT value FROM settings WHERE key = 'homepage'");
    let legacy = {};
    if (row) { try { legacy = JSON.parse(row.value); } catch (e) {} }
    legacy.announcementText = merged.announcementText;
    legacy.heroTitle = merged.hero.title.replace(/\*/g, '').replace(/\n/g, ' ');
    legacy.heroSubtitle = merged.hero.subtitle;
    legacy.heroImage = merged.hero.image;
    await execute(
      `INSERT INTO settings (key, value) VALUES ('homepage', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(legacy)]
    );
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Blog
// ---------------------------------------------------------------------------
export function slugify(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 80) || 'post';
}

export function formatPost(r, withContent = true) {
  if (!r) return null;
  const o = {
    id: r.id,
    slug: r.slug,
    title: r.title,
    category: r.category || '',
    badgeColor: r.badge_color || 'mint',
    image: r.image || '',
    excerpt: r.excerpt || '',
    author: r.author || '',
    status: r.status,
    publishedAt: r.published_at,
    updatedAt: r.updated_at
  };
  if (withContent) o.content = r.content || '';
  return o;
}

const SEED_POSTS = [
  {
    title: 'How to Style Breathable Linen Shirts for Every Season',
    category: 'Styling Guide', badge_color: 'mint', image: 'assets/products/men-variable-shirt-blue.jpg',
    excerpt: 'From layered trench coats to crisp rolled sleeves with chinos, discover effortless ways to wear our signature European linen shirt.',
    content: 'Linen is the original all-season fabric. Light enough for peak summer, and a perfect base layer when the weather turns.\n\n## Summer: keep it crisp\nRoll the sleeves, leave the top button open and pair with tailored chinos or shorts.\n\n## Winter: layer it up\nWear the shirt under a wool blazer or a trench coat. The texture of linen adds depth to darker outfits.\n\n- Choose a relaxed fit for warm days\n- Pick neutral colours to mix and match\n- Wash gently and air-dry to keep the fabric soft'
  },
  {
    title: 'The Art of Botanical Woodblock Printing on Pure Cotton',
    category: 'Craftsmanship', badge_color: 'lavender', image: 'assets/products/kurti-1.jpg',
    excerpt: 'A behind-the-scenes journey into the artisan heritage behind our handblock printed botanical sage and terracotta kurtis.',
    content: 'Every handblock print starts with a carved wooden block and natural dye. Our artisans press each block by hand, one repeat at a time.\n\n## Why it matters\nNo two pieces are exactly alike. The tiny variations are the signature of real handwork.\n\n## Care tips\nWash separately in cold water the first few times and dry in shade to keep the colours radiant.'
  },
  {
    title: 'Building a 10-Piece Everyday Capsule Wardrobe',
    category: 'Wardrobe Essentials', badge_color: 'blush', image: 'assets/products/western-wear-2.jpg',
    excerpt: 'Simplify your mornings with versatile tailored blazers, classic white sneakers, and comfortable silhouettes that mix and match.',
    content: 'A capsule wardrobe is a small set of pieces that all work together.\n\n## The 10 pieces\n- A tailored blazer\n- Two plain tees\n- A linen shirt\n- A pair of straight trousers\n- Classic blue jeans\n- A versatile kurti\n- A day dress\n- White sneakers\n- Comfortable flats\n- One statement accessory\n\nStick to a colour palette of two or three tones and every combination will look intentional.'
  }
];

export async function seedBlogIfEmpty() {
  const c = await queryOne('SELECT COUNT(*) as c FROM blog_posts');
  if (c && c.c > 0) return;
  const now = Date.now();
  for (let i = 0; i < SEED_POSTS.length; i++) {
    const p = SEED_POSTS[i];
    const ts = new Date(now - i * 86400000).toISOString();
    await execute(
      `INSERT INTO blog_posts (id, slug, title, category, badge_color, image, excerpt, content, author, status, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
      [crypto.randomUUID(), slugify(p.title), p.title, p.category, p.badge_color, p.image, p.excerpt, p.content, 'Anjali Creative Studio', ts, ts, ts]
    );
  }
}
