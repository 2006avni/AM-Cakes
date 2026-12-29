require('dotenv').config();
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const Razorpay = require('razorpay');

const { db, initDatabase, slugify } = require('./database/database');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

// Persistent SQLite / Turso Session Store (no MemoryStore warning in production)
class SQLiteSessionStore extends session.Store {
  async get(sid, cb) {
    try {
      const row = await db.get('SELECT sess, expired FROM sessions WHERE sid = ?', [sid]);
      if (!row) return cb(null, null);
      if (Date.now() > Number(row.expired)) {
        await db.run('DELETE FROM sessions WHERE sid = ?', [sid]);
        return cb(null, null);
      }
      return cb(null, JSON.parse(row.sess));
    } catch (err) {
      return cb(err);
    }
  }
  async set(sid, sess, cb) {
    try {
      const maxAge = sess?.cookie?.maxAge || 7 * 24 * 60 * 60 * 1000;
      const expired = Date.now() + maxAge;
      await db.run(
        'INSERT INTO sessions (sid, sess, expired) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expired = excluded.expired',
        [sid, JSON.stringify(sess), expired]
      );
      if (cb) cb(null);
    } catch (err) {
      if (cb) cb(err);
    }
  }
  async destroy(sid, cb) {
    try {
      await db.run('DELETE FROM sessions WHERE sid = ?', [sid]);
      if (cb) cb(null);
    } catch (err) {
      if (cb) cb(err);
    }
  }
}

// Security HTTP Headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://cdn.tailwindcss.com',
          'https://checkout.razorpay.com',
          'https://cdnjs.cloudflare.com'
        ],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://cdnjs.cloudflare.com'
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://*.unsplash.com'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com']
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Session Configuration
app.use(
  session({
    name: 'am_cakes_sid',
    store: new SQLiteSessionStore(),
    secret: process.env.SESSION_SECRET || 'am_cakes_fallback_dev_secret_key',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000
    }
  })
);

// Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: { error: 'Too many authentication attempts. Please try again later.' }
});

app.use('/api/', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/admin/login', authLimiter);

// Multer setup for cake image uploads
const uploadDir = path.join(__dirname, 'public', 'images', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `cake-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error('Only JPG, PNG, and WebP images are allowed.'));
  }
});

// Dynamic SEO robots.txt & sitemap.xml using deployed BASE_URL or request host
function getBaseUrl(req) {
  return (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /admin-login.html\nDisallow: /api/admin/\n\nSitemap: ${baseUrl}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', async (req, res) => {
  const baseUrl = getBaseUrl(req);
  const staticPages = [
    { loc: '/index.html', priority: '1.0', freq: 'daily' },
    { loc: '/cakes.html', priority: '0.9', freq: 'daily' },
    { loc: '/about.html', priority: '0.7', freq: 'monthly' },
    { loc: '/blog.html', priority: '0.8', freq: 'weekly' },
    { loc: '/contact.html', priority: '0.7', freq: 'monthly' },
    { loc: '/faq.html', priority: '0.7', freq: 'monthly' },
    { loc: '/terms.html', priority: '0.5', freq: 'yearly' },
    { loc: '/privacy.html', priority: '0.5', freq: 'yearly' },
    { loc: '/cookies.html', priority: '0.5', freq: 'yearly' }
  ];
  const urls = staticPages.map(
    (p) => `<url><loc>${baseUrl}${p.loc}</loc><priority>${p.priority}</priority><changefreq>${p.freq}</changefreq></url>`
  );
  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`);
});

// Static Frontend Files
app.use(express.static(path.join(__dirname, 'public')));

// Auth Middlewares
function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Please log in to continue.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.admin) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  next();
}

function getWeightMultiplier(weight) {
  const map = { '500g': 1, '1kg': 1.85, '1.5kg': 2.65, '2kg': 3.4 };
  return map[weight] || 1;
}

async function buildCartResponse(userId) {
  const cart = await db.get('SELECT * FROM cart WHERE user_id = ?', [userId]);
  if (!cart) {
    return { items: [], totalQuantity: 0, subtotal: 0, deliveryCharge: 0, discountAmount: 0, couponCode: '', finalAmount: 0 };
  }

  const items = await db.all(
    `SELECT ci.*, c.name AS cake_name, c.slug AS cake_slug, c.image_url AS cake_image, c.is_available
     FROM cart_items ci
     JOIN cakes c ON ci.cake_id = c.id
     WHERE ci.cart_id = ?
     ORDER BY ci.created_at DESC`,
    [cart.id]
  );

  let subtotal = 0;
  let totalQuantity = 0;
  for (const item of items) {
    subtotal += Number(item.unit_price) * Number(item.quantity);
    totalQuantity += Number(item.quantity);
  }
  subtotal = Math.round(subtotal);

  const deliveryCharge = subtotal === 0 ? 0 : subtotal >= 999 ? 0 : 79;

  let discountAmount = 0;
  let validCouponCode = '';
  if (cart.coupon_code && subtotal > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const coupon = await db.get(
      'SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = 1 AND expiry_date >= ?',
      [cart.coupon_code, today]
    );
    if (coupon && subtotal >= coupon.min_order_amount) {
      discountAmount = Math.min(Math.round((subtotal * coupon.discount_percent) / 100), coupon.max_discount);
      validCouponCode = coupon.code;
    } else {
      await db.run('UPDATE cart SET coupon_code = NULL WHERE id = ?', [cart.id]);
    }
  }

  const finalAmount = Math.max(0, subtotal + deliveryCharge - discountAmount);
  return {
    items,
    totalQuantity,
    subtotal,
    deliveryCharge,
    discountAmount,
    couponCode: validCouponCode,
    finalAmount
  };
}

// ==================== HEALTH CHECK ====================
app.get('/api/health', async (req, res) => {
  try {
    await db.get('SELECT 1 AS ok');
    res.json({
      status: 'ok',
      brand: 'AM Cakes',
      database: db.isTurso ? 'turso-cloud-sqlite' : 'local-sqlite',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// ==================== CUSTOMER AUTH ROUTES ====================
app.post('/api/auth/register', async (req, res) => {
  try {
    const { full_name, email, phone, address, password, confirm_password } = req.body;
    if (!full_name || !email || !phone || !address || !password || !confirm_password) {
      return res.status(400).json({ error: 'All registration fields are required.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (password !== confirm_password) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const existing = await db.get('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = await db.run(
      'INSERT INTO users (full_name, email, phone, address, password_hash) VALUES (?, ?, ?, ?, ?)',
      [full_name.trim(), cleanEmail, String(phone).trim(), address.trim(), passwordHash]
    );

    const user = {
      id: Number(result.lastInsertRowid),
      full_name: full_name.trim(),
      email: cleanEmail,
      phone: String(phone).trim(),
      address: address.trim()
    };
    req.session.user = user;
    res.status(201).json({ message: 'Registration successful! Welcome to AM Cakes.', user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to register account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const userRow = await db.get('SELECT * FROM users WHERE email = ?', [cleanEmail]);
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!userRow.is_active) {
      return res.status(403).json({ error: 'Your account has been deactivated. Contact support.' });
    }

    const user = {
      id: userRow.id,
      full_name: userRow.full_name,
      email: userRow.email,
      phone: userRow.phone,
      address: userRow.address
    };
    req.session.user = user;
    res.json({ message: 'Login successful!', user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (req.session) {
    delete req.session.user;
  }
  res.json({ message: 'Logged out successfully.' });
});

app.get('/api/auth/me', async (req, res) => {
  if (!req.session || !req.session.user) {
    return res.json({ user: null });
  }
  const fresh = await db.get(
    'SELECT id, full_name, email, phone, address, created_at FROM users WHERE id = ?',
    [req.session.user.id]
  );
  if (!fresh) {
    delete req.session.user;
    return res.json({ user: null });
  }
  req.session.user = fresh;
  res.json({ user: fresh });
});

app.put('/api/auth/profile', requireAuth, async (req, res) => {
  try {
    const { full_name, phone, address } = req.body;
    if (!full_name || !phone || !address) {
      return res.status(400).json({ error: 'Full name, phone, and address are required.' });
    }
    await db.run('UPDATE users SET full_name = ?, phone = ?, address = ? WHERE id = ?', [
      full_name.trim(),
      String(phone).trim(),
      address.trim(),
      req.session.user.id
    ]);
    const updated = await db.get(
      'SELECT id, full_name, email, phone, address, created_at FROM users WHERE id = ?',
      [req.session.user.id]
    );
    req.session.user = updated;
    res.json({ message: 'Profile updated successfully.', user: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.put('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password || new_password.length < 6) {
      return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
    }
    const row = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.session.user.id]);
    if (!row || !bcrypt.compareSync(current_password, row.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    const hash = bcrypt.hashSync(new_password, 10);
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.session.user.id]);
    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

// ==================== GDPR DATA ACCESS & DELETION ====================
app.get('/api/gdpr/my-data', requireAuth, async (req, res) => {
  const user = await db.get(
    'SELECT id, full_name, email, phone, address, created_at FROM users WHERE id = ?',
    [req.session.user.id]
  );
  const orders = await db.all(
    'SELECT order_number, total_amount, payment_method, order_status, delivery_date, created_at FROM orders WHERE user_id = ?',
    [req.session.user.id]
  );
  const consents = await db.all(
    'SELECT essential, functional, analytics, marketing, consent_status, updated_at FROM cookie_consents WHERE user_id = ?',
    [req.session.user.id]
  );
  res.json({ exported_at: new Date().toISOString(), user, orders, consents });
});

app.delete('/api/gdpr/delete-account', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    await db.run('DELETE FROM users WHERE id = ?', [userId]);
    delete req.session.user;
    res.json({ message: 'Your account and personal data have been permanently deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

// ==================== CATEGORIES & CAKES ====================
app.get('/api/categories', async (req, res) => {
  const categories = await db.all(`
    SELECT c.*, COUNT(k.id) AS cake_count
    FROM categories c
    LEFT JOIN cakes k ON k.category_id = c.id AND k.is_available = 1
    GROUP BY c.id
    ORDER BY c.name ASC
  `);
  res.json({ categories });
});

app.get('/api/cakes', async (req, res) => {
  try {
    const {
      search,
      category,
      minPrice,
      maxPrice,
      minRating,
      sort,
      featured,
      bestseller,
      newArrival,
      occasion,
      limit
    } = req.query;

    let sql = `
      SELECT k.*, c.name AS category_name, c.slug AS category_slug
      FROM cakes k
      JOIN categories c ON k.category_id = c.id
      WHERE k.is_available = 1
    `;
    const params = [];

    if (search) {
      sql += ` AND (LOWER(k.name) LIKE ? OR LOWER(k.short_description) LIKE ? OR LOWER(c.name) LIKE ?)`;
      const q = `%${String(search).toLowerCase().trim()}%`;
      params.push(q, q, q);
    }
    if (category && category !== 'all') {
      sql += ` AND (c.slug = ? OR LOWER(c.name) = LOWER(?) OR c.id = ?)`;
      params.push(category, category, Number(category) || -1);
    }
    if (minPrice) {
      sql += ` AND k.price >= ?`;
      params.push(Number(minPrice));
    }
    if (maxPrice) {
      sql += ` AND k.price <= ?`;
      params.push(Number(maxPrice));
    }
    if (minRating) {
      sql += ` AND k.rating >= ?`;
      params.push(Number(minRating));
    }
    if (featured === '1' || featured === 'true') sql += ` AND k.is_featured = 1`;
    if (bestseller === '1' || bestseller === 'true') sql += ` AND k.is_bestseller = 1`;
    if (newArrival === '1' || newArrival === 'true') sql += ` AND k.is_new_arrival = 1`;
    if (occasion) {
      sql += ` AND LOWER(k.occasion_tags) LIKE ?`;
      params.push(`%${String(occasion).toLowerCase()}%`);
    }

    switch (sort) {
      case 'price_asc':
        sql += ` ORDER BY k.price ASC`;
        break;
      case 'price_desc':
        sql += ` ORDER BY k.price DESC`;
        break;
      case 'popular':
        sql += ` ORDER BY k.review_count DESC, k.rating DESC`;
        break;
      case 'newest':
        sql += ` ORDER BY k.is_new_arrival DESC, k.id DESC`;
        break;
      default:
        sql += ` ORDER BY k.is_featured DESC, k.is_bestseller DESC, k.id ASC`;
    }

    if (limit) {
      sql += ` LIMIT ?`;
      params.push(Math.max(1, Math.min(100, Number(limit))));
    }

    const cakes = await db.all(sql, params);
    res.json({ cakes, count: cakes.length });
  } catch (err) {
    console.error('Get cakes error:', err);
    res.status(500).json({ error: 'Failed to load cakes.' });
  }
});

app.get('/api/cakes/:idOrSlug', async (req, res) => {
  const key = req.params.idOrSlug;
  const cake = await db.get(
    `SELECT k.*, c.name AS category_name, c.slug AS category_slug
     FROM cakes k
     JOIN categories c ON k.category_id = c.id
     WHERE k.id = ? OR k.slug = ?`,
    [Number(key) || -1, key]
  );

  if (!cake) {
    return res.status(404).json({ error: 'Cake not found.' });
  }

  const reviews = await db.all('SELECT * FROM reviews WHERE cake_id = ? ORDER BY created_at DESC LIMIT 20', [cake.id]);
  const related = await db.all(
    `SELECT k.*, c.name AS category_name
     FROM cakes k
     JOIN categories c ON k.category_id = c.id
     WHERE k.category_id = ? AND k.id != ? AND k.is_available = 1
     LIMIT 4`,
    [cake.category_id, cake.id]
  );

  res.json({ cake, reviews, related });
});

app.post('/api/cakes/:id/reviews', requireAuth, async (req, res) => {
  try {
    const cakeId = Number(req.params.id);
    const { rating, comment } = req.body;
    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5 || !comment || !comment.trim()) {
      return res.status(400).json({ error: 'Rating (1-5) and comment are required.' });
    }
    const cake = await db.get('SELECT id FROM cakes WHERE id = ?', [cakeId]);
    if (!cake) return res.status(404).json({ error: 'Cake not found.' });

    await db.run('INSERT INTO reviews (cake_id, user_id, customer_name, rating, comment) VALUES (?, ?, ?, ?, ?)', [
      cakeId,
      req.session.user.id,
      req.session.user.full_name,
      numRating,
      comment.trim()
    ]);

    const stats = await db.get('SELECT AVG(rating) as avg_r, COUNT(*) as cnt FROM reviews WHERE cake_id = ?', [cakeId]);
    await db.run('UPDATE cakes SET rating = ?, review_count = ? WHERE id = ?', [
      Math.round(stats.avg_r * 10) / 10,
      stats.cnt,
      cakeId
    ]);

    res.status(201).json({ message: 'Thank you for your review!' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit review.' });
  }
});

// ==================== CART ROUTES ====================
app.get('/api/cart', requireAuth, async (req, res) => {
  res.json(await buildCartResponse(req.session.user.id));
});

app.post('/api/cart/add', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const { cake_id, weight = '500g', flavour = 'Classic', egg_type = 'Eggless', quantity = 1, cake_message = '', delivery_date = '' } = req.body;

    const cake = await db.get('SELECT * FROM cakes WHERE id = ? AND is_available = 1', [Number(cake_id)]);
    if (!cake) return res.status(404).json({ error: 'Cake not found or unavailable.' });

    let cart = await db.get('SELECT * FROM cart WHERE user_id = ?', [userId]);
    if (!cart) {
      const r = await db.run('INSERT INTO cart (user_id) VALUES (?)', [userId]);
      cart = { id: Number(r.lastInsertRowid) };
    }

    const qty = Math.max(1, Math.min(20, Number(quantity) || 1));
    const unitPrice = Math.round(cake.price * getWeightMultiplier(weight));

    const existingItem = await db.get(
      'SELECT * FROM cart_items WHERE cart_id = ? AND cake_id = ? AND weight = ? AND flavour = ? AND egg_type = ? AND cake_message = ?',
      [cart.id, cake.id, weight, flavour, egg_type, cake_message || '']
    );

    if (existingItem) {
      await db.run('UPDATE cart_items SET quantity = quantity + ?, unit_price = ?, delivery_date = ? WHERE id = ?', [
        qty,
        unitPrice,
        delivery_date || existingItem.delivery_date,
        existingItem.id
      ]);
    } else {
      await db.run(
        `INSERT INTO cart_items (cart_id, cake_id, weight, flavour, egg_type, quantity, cake_message, delivery_date, unit_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [cart.id, cake.id, weight, flavour, egg_type, qty, cake_message || '', delivery_date || '', unitPrice]
      );
    }

    await db.run('UPDATE cart SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [cart.id]);
    res.json({ message: `${cake.name} added to your cart!`, cart: await buildCartResponse(userId) });
  } catch (err) {
    console.error('Cart add error:', err);
    res.status(500).json({ error: 'Failed to add item to cart.' });
  }
});

app.put('/api/cart/item/:itemId', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const itemId = Number(req.params.itemId);
    const { quantity, weight } = req.body;

    const cart = await db.get('SELECT * FROM cart WHERE user_id = ?', [userId]);
    if (!cart) return res.status(404).json({ error: 'Cart not found.' });

    const item = await db.get(
      'SELECT ci.*, c.price AS base_price FROM cart_items ci JOIN cakes c ON ci.cake_id = c.id WHERE ci.id = ? AND ci.cart_id = ?',
      [itemId, cart.id]
    );
    if (!item) return res.status(404).json({ error: 'Cart item not found.' });

    if (quantity !== undefined && Number(quantity) <= 0) {
      await db.run('DELETE FROM cart_items WHERE id = ?', [itemId]);
    } else {
      const nextWeight = weight || item.weight;
      const nextQty = quantity !== undefined ? Math.max(1, Math.min(20, Number(quantity))) : item.quantity;
      const unitPrice = Math.round(item.base_price * getWeightMultiplier(nextWeight));
      await db.run('UPDATE cart_items SET quantity = ?, weight = ?, unit_price = ? WHERE id = ?', [
        nextQty,
        nextWeight,
        unitPrice,
        itemId
      ]);
    }

    res.json({ message: 'Cart updated.', cart: await buildCartResponse(userId) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update cart item.' });
  }
});

app.delete('/api/cart/item/:itemId', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const cart = await db.get('SELECT * FROM cart WHERE user_id = ?', [userId]);
  if (cart) {
    await db.run('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [Number(req.params.itemId), cart.id]);
  }
  res.json({ message: 'Item removed from cart.', cart: await buildCartResponse(userId) });
});

app.post('/api/cart/apply-coupon', requireAuth, async (req, res) => {
  const userId = req.session.user.id;
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Please enter a coupon code.' });

  const today = new Date().toISOString().slice(0, 10);
  const coupon = await db.get(
    'SELECT * FROM coupons WHERE UPPER(code) = UPPER(?) AND is_active = 1 AND expiry_date >= ?',
    [String(code).trim(), today]
  );

  if (!coupon) {
    return res.status(404).json({ error: 'Invalid or expired coupon code.' });
  }

  const cartState = await buildCartResponse(userId);
  if (cartState.subtotal < coupon.min_order_amount) {
    return res.status(400).json({
      error: `Minimum order of ₹${coupon.min_order_amount} required for coupon ${coupon.code}.`
    });
  }

  await db.run('UPDATE cart SET coupon_code = ? WHERE user_id = ?', [coupon.code, userId]);
  res.json({ message: `Coupon ${coupon.code} (${coupon.discount_percent}% OFF) applied!`, cart: await buildCartResponse(userId) });
});

app.delete('/api/cart/coupon', requireAuth, async (req, res) => {
  await db.run('UPDATE cart SET coupon_code = NULL WHERE user_id = ?', [req.session.user.id]);
  res.json({ message: 'Coupon removed.', cart: await buildCartResponse(req.session.user.id) });
});

// ==================== ORDERS & PAYMENTS ====================
app.post('/api/orders', requireAuth, async (req, res) => {
  try {
    const userId = req.session.user.id;
    const {
      customer_name,
      email,
      phone,
      address,
      city,
      state,
      pincode,
      delivery_date,
      delivery_time,
      special_instructions = '',
      payment_method = 'COD'
    } = req.body;

    if (!customer_name || !email || !phone || !address || !city || !state || !pincode || !delivery_date || !delivery_time) {
      return res.status(400).json({ error: 'Please fill in all required delivery details.' });
    }

    const cartState = await buildCartResponse(userId);
    if (!cartState.items.length) {
      return res.status(400).json({ error: 'Your shopping cart is empty.' });
    }

    const validMethods = ['COD', 'UPI', 'RAZORPAY'];
    const method = validMethods.includes(String(payment_method).toUpperCase())
      ? String(payment_method).toUpperCase()
      : 'COD';

    const orderNumber = `AMC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const initialPaymentStatus = method === 'COD' ? 'Pending (COD)' : 'Pending';
    const initialOrderStatus = method === 'COD' ? 'Confirmed' : 'Pending';

    const orderRes = await db.run(
      `INSERT INTO orders (
        order_number, user_id, customer_name, email, phone, address, city, state, pincode,
        delivery_date, delivery_time, special_instructions, subtotal, delivery_charge,
        discount_amount, coupon_code, total_amount, payment_method, payment_status, order_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        userId,
        customer_name.trim(),
        email.trim(),
        String(phone).trim(),
        address.trim(),
        city.trim(),
        state.trim(),
        String(pincode).trim(),
        delivery_date,
        delivery_time,
        special_instructions.trim(),
        cartState.subtotal,
        cartState.deliveryCharge,
        cartState.discountAmount,
        cartState.couponCode,
        cartState.finalAmount,
        method,
        initialPaymentStatus,
        initialOrderStatus
      ]
    );

    const orderId = Number(orderRes.lastInsertRowid);
    for (const item of cartState.items) {
      await db.run(
        `INSERT INTO order_items (
          order_id, cake_id, cake_name, cake_image, weight, flavour, egg_type,
          cake_message, quantity, unit_price, total_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          item.cake_id,
          item.cake_name,
          item.cake_image,
          item.weight,
          item.flavour,
          item.egg_type,
          item.cake_message || '',
          item.quantity,
          item.unit_price,
          item.unit_price * item.quantity
        ]
      );
    }

    await db.run('INSERT INTO payments (order_id, payment_method, amount, currency, status) VALUES (?, ?, ?, ?, ?)', [
      orderId,
      method,
      cartState.finalAmount,
      'INR',
      initialPaymentStatus
    ]);

    if (method === 'COD') {
      const cartRow = await db.get('SELECT id FROM cart WHERE user_id = ?', [userId]);
      if (cartRow) {
        await db.run('DELETE FROM cart_items WHERE cart_id = ?', [cartRow.id]);
        await db.run('UPDATE cart SET coupon_code = NULL WHERE id = ?', [cartRow.id]);
      }
    }

    const createdOrder = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
    res.status(201).json({ message: 'Order created successfully!', order: createdOrder });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to place order.' });
  }
});

app.post('/api/payments/razorpay/create-order', requireAuth, async (req, res) => {
  try {
    const { order_id } = req.body;
    const order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(order_id), req.session.user.id]);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const isPlaceholder = !keyId || !keySecret || keyId.includes('placeholder') || keyId.includes('amcakes123456');

    if (isPlaceholder) {
      const simOrderId = `order_test_${Date.now()}`;
      await db.run('UPDATE payments SET razorpay_order_id = ? WHERE order_id = ?', [simOrderId, order.id]);
      return res.json({
        testMode: true,
        keyId: 'rzp_test_demo',
        razorpayOrderId: simOrderId,
        amount: Math.round(order.total_amount * 100),
        currency: 'INR',
        orderNumber: order.order_number
      });
    }

    const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const rzpOrder = await rzp.orders.create({
      amount: Math.round(order.total_amount * 100),
      currency: 'INR',
      receipt: order.order_number
    });

    await db.run('UPDATE payments SET razorpay_order_id = ? WHERE order_id = ?', [rzpOrder.id, order.id]);
    res.json({
      testMode: false,
      keyId,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      orderNumber: order.order_number
    });
  } catch (err) {
    console.error('Razorpay create order error:', err);
    res.status(500).json({ error: 'Failed to initialize payment.' });
  }
});

app.post('/api/payments/razorpay/verify', requireAuth, async (req, res) => {
  try {
    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature, test_mode, upi_ref } = req.body;
    const order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(order_id), req.session.user.id]);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    if (!test_mode && order.payment_method === 'RAZORPAY') {
      const secret = process.env.RAZORPAY_KEY_SECRET || '';
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');
      if (expected !== razorpay_signature) {
        return res.status(400).json({ error: 'Payment signature verification failed.' });
      }
    }

    const paymentId = razorpay_payment_id || upi_ref || `pay_test_${Date.now()}`;
    await db.run(
      "UPDATE orders SET payment_status = 'Paid', order_status = 'Confirmed', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [order.id]
    );
    await db.run("UPDATE payments SET razorpay_payment_id = ?, status = 'Captured' WHERE order_id = ?", [paymentId, order.id]);
    const cartRow = await db.get('SELECT id FROM cart WHERE user_id = ?', [req.session.user.id]);
    if (cartRow) {
      await db.run('DELETE FROM cart_items WHERE cart_id = ?', [cartRow.id]);
      await db.run('UPDATE cart SET coupon_code = NULL WHERE id = ?', [cartRow.id]);
    }

    const updatedOrder = await db.get('SELECT * FROM orders WHERE id = ?', [order.id]);
    res.json({ message: 'Payment verified and order confirmed!', order: updatedOrder });
  } catch (err) {
    console.error('Payment verify error:', err);
    res.status(500).json({ error: 'Payment verification failed.' });
  }
});

app.get('/api/orders', requireAuth, async (req, res) => {
  const orders = await db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC', [req.session.user.id]);
  const enriched = await Promise.all(
    orders.map(async (o) => ({
      ...o,
      items: await db.all('SELECT * FROM order_items WHERE order_id = ?', [o.id])
    }))
  );
  res.json({ orders: enriched });
});

app.get('/api/orders/:id', requireAuth, async (req, res) => {
  const order = await db.get('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND user_id = ?', [
    Number(req.params.id) || -1,
    req.params.id,
    req.session.user.id
  ]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
  const payment = await db.get('SELECT payment_method, razorpay_payment_id, status, created_at FROM payments WHERE order_id = ?', [
    order.id
  ]);
  res.json({ order: { ...order, items, payment } });
});

app.put('/api/orders/:id/cancel', requireAuth, async (req, res) => {
  const order = await db.get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(req.params.id), req.session.user.id]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  if (!['Pending', 'Confirmed'].includes(order.order_status)) {
    return res.status(400).json({
      error: `Order cannot be cancelled because it is already "${order.order_status}".`
    });
  }

  await db.run("UPDATE orders SET order_status = 'Cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [order.id]);
  res.json({ message: 'Order cancelled successfully.' });
});

// ==================== BLOGS ====================
app.get('/api/blogs', async (req, res) => {
  const limit = req.query.limit ? Math.min(50, Number(req.query.limit)) : 50;
  const blogs = await db.all('SELECT * FROM blogs WHERE is_published = 1 ORDER BY created_at DESC LIMIT ?', [limit]);
  res.json({ blogs });
});

app.get('/api/blogs/:slugOrId', async (req, res) => {
  const key = req.params.slugOrId;
  const blog = await db.get('SELECT * FROM blogs WHERE (id = ? OR slug = ?) AND is_published = 1', [
    Number(key) || -1,
    key
  ]);
  if (!blog) return res.status(404).json({ error: 'Blog post not found.' });

  const ids = (blog.related_cake_ids || '')
    .split(',')
    .map((x) => Number(x.trim()))
    .filter(Boolean);
  let relatedCakes = [];
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    relatedCakes = await db.all(`SELECT * FROM cakes WHERE id IN (${placeholders}) AND is_available = 1`, ids);
  }
  res.json({ blog, relatedCakes });
});

// ==================== CONTACT, NEWSLETTER & COOKIES ====================
app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, phone, subject, message } = req.body;
    if (!name || !email || !phone || !subject || !message) {
      return res.status(400).json({ error: 'All contact fields are required.' });
    }
    await db.run('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?)', [
      name.trim(),
      email.trim(),
      String(phone).trim(),
      subject.trim(),
      message.trim()
    ]);
    res.status(201).json({ message: 'Thank you! Your message has been sent to AM Cakes.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit contact form.' });
  }
});

app.post('/api/newsletter', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    await db.run('INSERT OR IGNORE INTO newsletter_subscribers (email) VALUES (?)', [String(email).toLowerCase().trim()]);
    res.json({ message: 'Subscribed to AM Cakes sweet offers & updates!' });
  } catch (err) {
    res.status(500).json({ error: 'Subscription failed.' });
  }
});

app.post('/api/cookies/consent', async (req, res) => {
  try {
    const { functional = 0, analytics = 0, marketing = 0, consent_status = 'custom' } = req.body;
    const sessionId = req.sessionID || 'anon';
    const userId = req.session?.user?.id || null;

    const existing = await db.get('SELECT id FROM cookie_consents WHERE session_id = ?', [sessionId]);
    if (existing) {
      await db.run(
        `UPDATE cookie_consents SET user_id = ?, functional = ?, analytics = ?, marketing = ?, consent_status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [userId, functional ? 1 : 0, analytics ? 1 : 0, marketing ? 1 : 0, consent_status, existing.id]
      );
    } else {
      await db.run(
        `INSERT INTO cookie_consents (session_id, user_id, essential, functional, analytics, marketing, consent_status)
         VALUES (?, ?, 1, ?, ?, ?, ?)`,
        [sessionId, userId, functional ? 1 : 0, analytics ? 1 : 0, marketing ? 1 : 0, consent_status]
      );
    }
    res.json({ message: 'Cookie preferences saved.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save cookie consent.' });
  }
});

// ==================== ADMIN ROUTES ====================
app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const adminRow = await db.get('SELECT * FROM admins WHERE email = ?', [String(email).toLowerCase().trim()]);
    if (!adminRow || !bcrypt.compareSync(password, adminRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid admin credentials.' });
    }
    req.session.admin = { id: adminRow.id, email: adminRow.email, name: adminRow.name };
    res.json({ message: 'Admin login successful.', admin: req.session.admin });
  } catch (err) {
    res.status(500).json({ error: 'Admin login failed.' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  if (req.session) delete req.session.admin;
  res.json({ message: 'Admin logged out.' });
});

app.get('/api/admin/me', (req, res) => {
  res.json({ admin: req.session?.admin || null });
});

app.put('/api/admin/change-password', requireAdmin, async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password || new_password.length < 6) {
    return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
  }
  const row = await db.get('SELECT password_hash FROM admins WHERE id = ?', [req.session.admin.id]);
  if (!row || !bcrypt.compareSync(current_password, row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const hash = bcrypt.hashSync(new_password, 10);
  await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', [hash, req.session.admin.id]);
  res.json({ message: 'Admin password updated successfully.' });
});

app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  const totalUsers = (await db.get('SELECT COUNT(*) c FROM users')).c;
  const totalCakes = (await db.get('SELECT COUNT(*) c FROM cakes')).c;
  const totalOrders = (await db.get('SELECT COUNT(*) c FROM orders')).c;
  const totalRevenue = (
    await db.get("SELECT COALESCE(SUM(total_amount), 0) s FROM orders WHERE order_status != 'Cancelled'")
  ).s;
  const pendingOrders = (
    await db.get("SELECT COUNT(*) c FROM orders WHERE order_status IN ('Pending', 'Confirmed', 'Preparing', 'Out for Delivery')")
  ).c;
  const completedOrders = (await db.get("SELECT COUNT(*) c FROM orders WHERE order_status = 'Delivered'")).c;
  const recentOrders = await db.all('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8');

  res.json({
    stats: { totalUsers, totalCakes, totalOrders, totalRevenue, pendingOrders, completedOrders },
    recentOrders
  });
});

app.get('/api/admin/cakes', requireAdmin, async (req, res) => {
  const cakes = await db.all(
    'SELECT k.*, c.name AS category_name FROM cakes k JOIN categories c ON k.category_id = c.id ORDER BY k.id DESC'
  );
  res.json({ cakes });
});

app.post('/api/admin/cakes', requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const {
      name,
      category_id,
      price,
      original_price,
      short_description,
      full_description,
      ingredients,
      flavours,
      image_url,
      is_featured = 0,
      is_bestseller = 0,
      is_available = 1
    } = req.body;

    if (!name || !category_id || !price) {
      return res.status(400).json({ error: 'Name, category, and price are required.' });
    }

    const finalImage = req.file
      ? `/images/uploads/${req.file.filename}`
      : image_url || 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80';
    const slug = `${slugify(name)}-${Date.now().toString().slice(-4)}`;

    const result = await db.run(
      `INSERT INTO cakes (
        name, slug, category_id, price, original_price, short_description,
        full_description, ingredients, flavours, image_url, is_featured, is_bestseller, is_available
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        slug,
        Number(category_id),
        Number(price),
        Number(original_price) || Number(price) + 150,
        short_description || `Delicious handcrafted ${name.trim()} by AM Cakes.`,
        full_description || `Freshly baked ${name.trim()} crafted with premium ingredients.`,
        ingredients || 'Flour, Sugar, Cream, Butter, Natural Extracts',
        flavours || 'Classic,Rich Cream',
        finalImage,
        Number(is_featured) ? 1 : 0,
        Number(is_bestseller) ? 1 : 0,
        Number(is_available) ? 1 : 0
      ]
    );

    res.status(201).json({ message: 'Cake added successfully!', id: Number(result.lastInsertRowid) });
  } catch (err) {
    console.error('Admin add cake error:', err);
    res.status(500).json({ error: 'Failed to add cake.' });
  }
});

app.put('/api/admin/cakes/:id', requireAdmin, upload.single('image'), async (req, res) => {
  try {
    const cakeId = Number(req.params.id);
    const existing = await db.get('SELECT * FROM cakes WHERE id = ?', [cakeId]);
    if (!existing) return res.status(404).json({ error: 'Cake not found.' });

    const {
      name = existing.name,
      category_id = existing.category_id,
      price = existing.price,
      original_price = existing.original_price,
      short_description = existing.short_description,
      full_description = existing.full_description,
      image_url = existing.image_url,
      is_featured = existing.is_featured,
      is_bestseller = existing.is_bestseller,
      is_available = existing.is_available
    } = req.body;

    const finalImage = req.file ? `/images/uploads/${req.file.filename}` : image_url;

    await db.run(
      `UPDATE cakes SET
        name = ?, category_id = ?, price = ?, original_price = ?, short_description = ?,
        full_description = ?, image_url = ?, is_featured = ?, is_bestseller = ?, is_available = ?
      WHERE id = ?`,
      [
        name.trim(),
        Number(category_id),
        Number(price),
        Number(original_price) || Number(price),
        short_description,
        full_description,
        finalImage,
        Number(is_featured) ? 1 : 0,
        Number(is_bestseller) ? 1 : 0,
        Number(is_available) ? 1 : 0,
        cakeId
      ]
    );

    res.json({ message: 'Cake updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update cake.' });
  }
});

app.delete('/api/admin/cakes/:id', requireAdmin, async (req, res) => {
  await db.run('DELETE FROM cakes WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Cake deleted.' });
});

app.post('/api/admin/categories', requireAdmin, async (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Category name is required.' });
  try {
    await db.run('INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)', [
      name.trim(),
      slugify(name),
      description || ''
    ]);
    res.status(201).json({ message: 'Category added.' });
  } catch (err) {
    res.status(409).json({ error: 'Category already exists.' });
  }
});

app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
  await db.run('DELETE FROM categories WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Category deleted.' });
});

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  const orders = await db.all('SELECT * FROM orders ORDER BY created_at DESC');
  const enriched = await Promise.all(
    orders.map(async (o) => ({ ...o, items: await db.all('SELECT * FROM order_items WHERE order_id = ?', [o.id]) }))
  );
  res.json({ orders: enriched });
});

app.put('/api/admin/orders/:id/status', requireAdmin, async (req, res) => {
  const { order_status, payment_status } = req.body;
  const validStatuses = ['Pending', 'Confirmed', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'];
  if (order_status && !validStatuses.includes(order_status)) {
    return res.status(400).json({ error: 'Invalid order status.' });
  }
  const order = await db.get('SELECT * FROM orders WHERE id = ?', [Number(req.params.id)]);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  await db.run('UPDATE orders SET order_status = ?, payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
    order_status || order.order_status,
    payment_status || order.payment_status,
    order.id
  ]);
  res.json({ message: 'Order status updated.' });
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  const q = req.query.search ? `%${String(req.query.search).toLowerCase()}%` : null;
  const users = q
    ? await db.all(
        'SELECT id, full_name, email, phone, address, is_active, created_at FROM users WHERE LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? ORDER BY created_at DESC',
        [q, q]
      )
    : await db.all('SELECT id, full_name, email, phone, address, is_active, created_at FROM users ORDER BY created_at DESC');
  res.json({ users });
});

app.put('/api/admin/users/:id/toggle', requireAdmin, async (req, res) => {
  const user = await db.get('SELECT id, is_active FROM users WHERE id = ?', [Number(req.params.id)]);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const next = user.is_active ? 0 : 1;
  await db.run('UPDATE users SET is_active = ? WHERE id = ?', [next, user.id]);
  res.json({ message: next ? 'User activated.' : 'User deactivated.' });
});

app.get('/api/admin/blogs', requireAdmin, async (req, res) => {
  const blogs = await db.all('SELECT * FROM blogs ORDER BY created_at DESC');
  res.json({ blogs });
});

app.post('/api/admin/blogs', requireAdmin, async (req, res) => {
  const { title, meta_description, keywords, featured_image, excerpt, content, is_published = 1 } = req.body;
  if (!title || !content) return res.status(400).json({ error: 'Title and content are required.' });
  const slug = `${slugify(title)}-${Date.now().toString().slice(-4)}`;
  await db.run(
    `INSERT INTO blogs (title, slug, meta_description, keywords, featured_image, excerpt, content, is_published)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      title.trim(),
      slug,
      meta_description || excerpt || title.trim(),
      keywords || 'AM Cakes, Cake Delivery',
      featured_image || 'https://images.unsplash.com/photo-1558636508-e0db3814bd1d?auto=format&fit=crop&w=1000&q=80',
      excerpt || title.trim(),
      content,
      Number(is_published) ? 1 : 0
    ]
  );
  res.status(201).json({ message: 'Blog post created.' });
});

app.put('/api/admin/blogs/:id', requireAdmin, async (req, res) => {
  const existing = await db.get('SELECT * FROM blogs WHERE id = ?', [Number(req.params.id)]);
  if (!existing) return res.status(404).json({ error: 'Blog not found.' });
  const {
    title = existing.title,
    meta_description = existing.meta_description,
    keywords = existing.keywords,
    featured_image = existing.featured_image,
    excerpt = existing.excerpt,
    content = existing.content,
    is_published = existing.is_published
  } = req.body;
  await db.run(
    `UPDATE blogs SET title = ?, meta_description = ?, keywords = ?, featured_image = ?, excerpt = ?, content = ?, is_published = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [title, meta_description, keywords, featured_image, excerpt, content, Number(is_published) ? 1 : 0, existing.id]
  );
  res.json({ message: 'Blog post updated.' });
});

app.delete('/api/admin/blogs/:id', requireAdmin, async (req, res) => {
  await db.run('DELETE FROM blogs WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Blog deleted.' });
});

app.get('/api/admin/coupons', requireAdmin, async (req, res) => {
  res.json({ coupons: await db.all('SELECT * FROM coupons ORDER BY id DESC') });
});

app.post('/api/admin/coupons', requireAdmin, async (req, res) => {
  const { code, discount_percent, max_discount = 500, min_order_amount = 499, expiry_date } = req.body;
  if (!code || !discount_percent || !expiry_date) {
    return res.status(400).json({ error: 'Code, discount percentage, and expiry date are required.' });
  }
  try {
    await db.run(
      'INSERT INTO coupons (code, discount_percent, max_discount, min_order_amount, expiry_date, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [String(code).toUpperCase().trim(), Number(discount_percent), Number(max_discount), Number(min_order_amount), expiry_date]
    );
    res.status(201).json({ message: 'Coupon created.' });
  } catch (err) {
    res.status(409).json({ error: 'Coupon code already exists.' });
  }
});

app.put('/api/admin/coupons/:id', requireAdmin, async (req, res) => {
  const coupon = await db.get('SELECT * FROM coupons WHERE id = ?', [Number(req.params.id)]);
  if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
  const next = coupon.is_active ? 0 : 1;
  await db.run('UPDATE coupons SET is_active = ? WHERE id = ?', [next, coupon.id]);
  res.json({ message: next ? 'Coupon activated.' : 'Coupon deactivated.' });
});

app.delete('/api/admin/coupons/:id', requireAdmin, async (req, res) => {
  await db.run('DELETE FROM coupons WHERE id = ?', [Number(req.params.id)]);
  res.json({ message: 'Coupon deleted.' });
});

app.get('/api/admin/messages', requireAdmin, async (req, res) => {
  const messages = await db.all('SELECT * FROM contact_messages ORDER BY created_at DESC');
  res.json({ messages });
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

initDatabase()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`AM Cakes server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
