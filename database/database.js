const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const tursoUrlRaw = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
const isTurso = Boolean(tursoUrlRaw && tursoToken);

let rawLocalDb = null;

if (!isTurso) {
  const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'am_cakes.db');
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  rawLocalDb = new DatabaseSync(dbPath);
  rawLocalDb.exec('PRAGMA journal_mode = WAL;');
  rawLocalDb.exec('PRAGMA foreign_keys = ON;');
}

// Convert Turso JS arg to Hrana v2 value
function toTursoArg(val) {
  if (val === null || val === undefined) return { type: 'null' };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { type: 'integer', value: String(val) } : { type: 'float', value: val };
  }
  if (typeof val === 'boolean') return { type: 'integer', value: val ? '1' : '0' };
  return { type: 'text', value: String(val) };
}

function fromTursoCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  return cell.value;
}

async function tursoPipeline(requests) {
  const httpUrl = tursoUrlRaw.replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '') + '/v2/pipeline';
  const res = await fetch(httpUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tursoToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ requests })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Turso HTTP error (${res.status}): ${text}`);
  }
  const data = await res.json();
  for (const r of data.results || []) {
    if (r.type === 'error') {
      throw new Error(r.error?.message || 'Turso SQL execution error');
    }
  }
  return data.results;
}

function parseTursoResult(resultItem) {
  const execRes = resultItem?.response?.result;
  if (!execRes) return { rows: [], lastInsertRowid: null, changes: 0 };
  const cols = (execRes.cols || []).map((c) => c.name);
  const rows = (execRes.rows || []).map((row) => {
    const obj = {};
    cols.forEach((col, i) => {
      obj[col] = fromTursoCell(row[i]);
    });
    return obj;
  });
  return {
    rows,
    lastInsertRowid: execRes.last_insert_rowid ? Number(execRes.last_insert_rowid) : null,
    changes: execRes.affected_row_count || 0
  };
}

// Unified async DB interface (works seamlessly with both Turso Cloud SQLite & local node:sqlite)
const db = {
  isTurso,

  async exec(sql) {
    if (!isTurso) {
      rawLocalDb.exec(sql);
      return;
    }
    const statements = sql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!statements.length) return;
    const reqs = statements.map((s) => ({ type: 'execute', stmt: { sql: s } }));
    reqs.push({ type: 'close' });
    await tursoPipeline(reqs);
  },

  async get(sql, params = []) {
    if (!isTurso) {
      return rawLocalDb.prepare(sql).get(...params);
    }
    const results = await tursoPipeline([
      { type: 'execute', stmt: { sql, args: params.map(toTursoArg) } },
      { type: 'close' }
    ]);
    return parseTursoResult(results[0]).rows[0];
  },

  async all(sql, params = []) {
    if (!isTurso) {
      return rawLocalDb.prepare(sql).all(...params);
    }
    const results = await tursoPipeline([
      { type: 'execute', stmt: { sql, args: params.map(toTursoArg) } },
      { type: 'close' }
    ]);
    return parseTursoResult(results[0]).rows;
  },

  async run(sql, params = []) {
    if (!isTurso) {
      const info = rawLocalDb.prepare(sql).run(...params);
      return { lastInsertRowid: Number(info.lastInsertRowid), changes: info.changes };
    }
    const results = await tursoPipeline([
      { type: 'execute', stmt: { sql, args: params.map(toTursoArg) } },
      { type: 'close' }
    ]);
    const parsed = parseTursoResult(results[0]);
    return { lastInsertRowid: parsed.lastInsertRowid, changes: parsed.changes };
  }
};

async function initDatabase() {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expired INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT 'AM Cakes Admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      image_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      category_id INTEGER NOT NULL,
      price REAL NOT NULL,
      original_price REAL,
      short_description TEXT NOT NULL,
      full_description TEXT NOT NULL,
      ingredients TEXT NOT NULL,
      flavours TEXT NOT NULL,
      image_url TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 4.8,
      review_count INTEGER NOT NULL DEFAULT 24,
      is_eggless_available INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      occasion_tags TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      coupon_code TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cart_id INTEGER NOT NULL,
      cake_id INTEGER NOT NULL,
      weight TEXT NOT NULL DEFAULT '500g',
      flavour TEXT NOT NULL DEFAULT 'Classic',
      egg_type TEXT NOT NULL DEFAULT 'Eggless',
      quantity INTEGER NOT NULL DEFAULT 1,
      cake_message TEXT DEFAULT '',
      delivery_date TEXT DEFAULT '',
      unit_price REAL NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (cart_id) REFERENCES cart(id) ON DELETE CASCADE,
      FOREIGN KEY (cake_id) REFERENCES cakes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      delivery_date TEXT NOT NULL,
      delivery_time TEXT NOT NULL,
      special_instructions TEXT DEFAULT '',
      subtotal REAL NOT NULL,
      delivery_charge REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      coupon_code TEXT DEFAULT '',
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      order_status TEXT NOT NULL DEFAULT 'Pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      cake_id INTEGER,
      cake_name TEXT NOT NULL,
      cake_image TEXT NOT NULL,
      weight TEXT NOT NULL,
      flavour TEXT NOT NULL,
      egg_type TEXT NOT NULL,
      cake_message TEXT DEFAULT '',
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      total_price REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (cake_id) REFERENCES cakes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      payment_method TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      discount_percent REAL NOT NULL,
      max_discount REAL NOT NULL DEFAULT 500,
      min_order_amount REAL NOT NULL DEFAULT 499,
      expiry_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cake_id INTEGER NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (cake_id) REFERENCES cakes(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS blogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      meta_description TEXT NOT NULL,
      keywords TEXT NOT NULL,
      featured_image TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      content TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT 'Chef Ananya & Meera',
      related_cake_ids TEXT DEFAULT '1,2,3',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cookie_consents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      user_id INTEGER,
      essential INTEGER NOT NULL DEFAULT 1,
      functional INTEGER NOT NULL DEFAULT 0,
      analytics INTEGER NOT NULL DEFAULT 0,
      marketing INTEGER NOT NULL DEFAULT 0,
      consent_status TEXT NOT NULL DEFAULT 'custom',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_cakes_category ON cakes(category_id);
    CREATE INDEX IF NOT EXISTS idx_cakes_slug ON cakes(slug);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
    CREATE INDEX IF NOT EXISTS idx_blogs_slug ON blogs(slug);
    CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items(cart_id);
  `);

  await seedAdmin();
  await seedCategoriesAndCakes();
  await seedCoupons();
  await seedBlogs();
  await seedSampleReviews();
  console.log(`Database initialized (${isTurso ? 'Turso Cloud SQLite' : 'Local SQLite'})`);
}

async function seedAdmin() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@gmail.com').toLowerCase().trim();
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin@123';
  const existing = await db.get('SELECT id FROM admins WHERE email = ?', [adminEmail]);
  if (!existing) {
    const hash = bcrypt.hashSync(adminPassword, 10);
    await db.run('INSERT INTO admins (email, password_hash, name) VALUES (?, ?, ?)', [
      adminEmail,
      hash,
      'AM Cakes Administrator'
    ]);
  }
}

async function seedCategoriesAndCakes() {
  const catRow = await db.get('SELECT COUNT(*) as cnt FROM categories');
  const cakeRow = await db.get('SELECT COUNT(*) as cnt FROM cakes');

  const categoriesData = [
    { name: 'Chocolate Cakes', desc: 'Rich, velvety cocoa creations crafted with Belgian and dark couverture chocolate.' },
    { name: 'Black Forest Cakes', desc: 'Classic German-inspired chocolate sponge layered with cherries and whipped cream.' },
    { name: 'White Forest Cakes', desc: 'Delicate vanilla sponge with white chocolate shavings and sweet red cherries.' },
    { name: 'Red Velvet Cakes', desc: 'Signature crimson sponge paired with silky cream cheese frosting.' },
    { name: 'Vanilla Cakes', desc: 'Timeless Madagascar vanilla bean sponge with light whipped buttercream.' },
    { name: 'Strawberry Cakes', desc: 'Fresh seasonal strawberry compote folded into airy sponge and cream.' },
    { name: 'Butterscotch Cakes', desc: 'Crunchy caramelized praline and golden butterscotch drizzle.' },
    { name: 'Pineapple Cakes', desc: 'Refreshing tropical pineapple chunks with whipped vanilla cream.' },
    { name: 'Fruit Cakes', desc: 'Loaded with fresh orchard fruits, kiwi, mango, berries, and light cream.' },
    { name: 'Truffle Cakes', desc: 'Decadent ganache-coated chocolate truffle masterpieces.' },
    { name: 'Cheesecakes', desc: 'Creamy baked and chilled artisanal cheesecakes on buttery biscuit crusts.' },
    { name: 'Photo Cakes', desc: 'Custom edible photo-printed cakes for unforgettable personal celebrations.' },
    { name: 'Designer Cakes', desc: 'Bespoke handcrafted cakes sculpted for grand celebrations.' },
    { name: 'Birthday Cakes', desc: 'Vibrant, joyful birthday cakes tailored for kids and adults alike.' },
    { name: 'Anniversary Cakes', desc: 'Romantic tiered and heart-shaped cakes to celebrate timeless love.' },
    { name: 'Wedding Cakes', desc: 'Luxurious multi-tier wedding cakes finished with floral artistry.' },
    { name: 'Cupcakes', desc: 'Gourmet frosted cupcakes baked fresh in curated celebration boxes.' },
    { name: 'Jar Cakes', desc: 'Layered dessert jars packed with cake, mousse, and rich toppings.' },
    { name: 'Theme Cakes', desc: 'Unicorn, superhero, sports, and princess themed showstopper cakes.' },
    { name: 'Premium Cakes', desc: 'Signature luxury cakes featuring Biscoff, Ferrero Rocher, and Indian fusion.' }
  ];

  if (catRow.cnt === 0) {
    for (const c of categoriesData) {
      await db.run('INSERT INTO categories (name, slug, description, image_url) VALUES (?, ?, ?, ?)', [
        c.name,
        slugify(c.name),
        c.desc,
        'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80'
      ]);
    }
  }

  if (cakeRow.cnt > 0) return;

  const cats = await db.all('SELECT id, name FROM categories');
  const catMap = {};
  for (const c of cats) catMap[c.name] = c.id;

  const IMG = {
    choco: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80',
    truffle: 'https://images.unsplash.com/photo-1606890737304-57a1ca8a5b62?auto=format&fit=crop&w=800&q=80',
    fudge: 'https://images.unsplash.com/photo-1588195538326-c5b1e9f80a1b?auto=format&fit=crop&w=800&q=80',
    oreo: 'https://images.unsplash.com/photo-1626803775151-61d756612f97?auto=format&fit=crop&w=800&q=80',
    blackforest: 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=800&q=80',
    whiteforest: 'https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&w=800&q=80',
    redvelvet: 'https://images.unsplash.com/photo-1586788680434-30d324b2d46f?auto=format&fit=crop&w=800&q=80',
    vanilla: 'https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?auto=format&fit=crop&w=800&q=80',
    strawberry: 'https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&w=800&q=80',
    butterscotch: 'https://images.unsplash.com/photo-1542826438-bd32f43d626f?auto=format&fit=crop&w=800&q=80',
    pineapple: 'https://images.unsplash.com/photo-1535141192574-5d4897c12636?auto=format&fit=crop&w=800&q=80',
    fruit: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=800&q=80',
    mango: 'https://images.unsplash.com/photo-1519869325930-281384150729?auto=format&fit=crop&w=800&q=80',
    cheesecake: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=80',
    biscoff: 'https://images.unsplash.com/photo-1621303837174-89787a7d4729?auto=format&fit=crop&w=800&q=80',
    coffee: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=800&q=80',
    ferrero: 'https://images.unsplash.com/photo-1605807646983-377bc5a76493?auto=format&fit=crop&w=800&q=80',
    rainbow: 'https://images.unsplash.com/photo-1558301211-0d8c8ddee6ec?auto=format&fit=crop&w=800&q=80',
    wedding: 'https://images.unsplash.com/photo-1535254973040-607b474cb50d?auto=format&fit=crop&w=800&q=80',
    anniversary: 'https://images.unsplash.com/photo-1522767131594-6b7e96848fba?auto=format&fit=crop&w=800&q=80',
    cupcake: 'https://images.unsplash.com/photo-1576618148400-f54bed99fcfd?auto=format&fit=crop&w=800&q=80',
    jar: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80',
    birthday: 'https://images.unsplash.com/photo-1558636508-e0db3814bd1d?auto=format&fit=crop&w=800&q=80',
    pistachio: 'https://images.unsplash.com/photo-1519915028121-7d3463d20b13?auto=format&fit=crop&w=800&q=80'
  };

  const cakesData = [
    { name: 'Classic Chocolate Cake', cat: 'Chocolate Cakes', price: 649, orig: 799, img: IMG.choco, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'birthday,chocolate' },
    { name: 'Belgian Chocolate Cake', cat: 'Chocolate Cakes', price: 899, orig: 1099, img: IMG.truffle, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'anniversary,chocolate,premium' },
    { name: 'Dark Chocolate Truffle', cat: 'Truffle Cakes', price: 799, orig: 949, img: IMG.truffle, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'chocolate,birthday' },
    { name: 'Chocolate Fudge Cake', cat: 'Chocolate Cakes', price: 749, orig: 899, img: IMG.fudge, rating: 4.8, featured: 0, best: 1, newArr: 0, tags: 'chocolate' },
    { name: 'Chocolate Oreo Cake', cat: 'Chocolate Cakes', price: 729, orig: 849, img: IMG.oreo, rating: 4.8, featured: 0, best: 1, newArr: 0, tags: 'birthday,chocolate' },
    { name: 'Chocolate KitKat Cake', cat: 'Designer Cakes', price: 949, orig: 1149, img: IMG.choco, rating: 4.9, featured: 1, best: 0, newArr: 0, tags: 'birthday,chocolate' },
    { name: 'Black Forest Cake', cat: 'Black Forest Cakes', price: 599, orig: 699, img: IMG.blackforest, rating: 4.8, featured: 1, best: 1, newArr: 0, tags: 'birthday,classic' },
    { name: 'White Forest Cake', cat: 'White Forest Cakes', price: 649, orig: 749, img: IMG.whiteforest, rating: 4.7, featured: 0, best: 0, newArr: 0, tags: 'anniversary,classic' },
    { name: 'Red Velvet Cake', cat: 'Red Velvet Cakes', price: 849, orig: 999, img: IMG.redvelvet, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'anniversary,birthday' },
    { name: 'Vanilla Cream Cake', cat: 'Vanilla Cakes', price: 549, orig: 649, img: IMG.vanilla, rating: 4.6, featured: 0, best: 0, newArr: 0, tags: 'birthday,classic' },
    { name: 'Strawberry Delight Cake', cat: 'Strawberry Cakes', price: 699, orig: 799, img: IMG.strawberry, rating: 4.8, featured: 1, best: 0, newArr: 1, tags: 'birthday,anniversary' },
    { name: 'Butterscotch Crunch Cake', cat: 'Butterscotch Cakes', price: 629, orig: 749, img: IMG.butterscotch, rating: 4.8, featured: 0, best: 1, newArr: 0, tags: 'birthday,classic' },
    { name: 'Pineapple Cream Cake', cat: 'Pineapple Cakes', price: 579, orig: 679, img: IMG.pineapple, rating: 4.7, featured: 0, best: 1, newArr: 0, tags: 'birthday,classic' },
    { name: 'Fresh Fruit Cake', cat: 'Fruit Cakes', price: 799, orig: 949, img: IMG.fruit, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'birthday,anniversary' },
    { name: 'Mango Mousse Cake', cat: 'Fruit Cakes', price: 749, orig: 899, img: IMG.mango, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'birthday,summer' },
    { name: 'Blueberry Cheesecake', cat: 'Cheesecakes', price: 1099, orig: 1299, img: IMG.cheesecake, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'premium,anniversary' },
    { name: 'New York Cheesecake', cat: 'Cheesecakes', price: 999, orig: 1199, img: IMG.cheesecake, rating: 4.8, featured: 0, best: 0, newArr: 0, tags: 'premium' },
    { name: 'Lotus Biscoff Cake', cat: 'Premium Cakes', price: 1199, orig: 1399, img: IMG.biscoff, rating: 5.0, featured: 1, best: 1, newArr: 1, tags: 'premium,birthday,anniversary' },
    { name: 'Coffee Mocha Cake', cat: 'Chocolate Cakes', price: 749, orig: 899, img: IMG.coffee, rating: 4.7, featured: 0, best: 0, newArr: 0, tags: 'chocolate' },
    { name: 'Chocolate Hazelnut Cake', cat: 'Truffle Cakes', price: 949, orig: 1099, img: IMG.ferrero, rating: 4.9, featured: 0, best: 1, newArr: 0, tags: 'chocolate,premium' },
    { name: 'Ferrero Rocher Cake', cat: 'Premium Cakes', price: 1299, orig: 1499, img: IMG.ferrero, rating: 5.0, featured: 1, best: 1, newArr: 1, tags: 'chocolate,premium,anniversary' },
    { name: 'Rainbow Cake', cat: 'Birthday Cakes', price: 899, orig: 1049, img: IMG.rainbow, rating: 4.8, featured: 1, best: 0, newArr: 0, tags: 'birthday,kids' },
    { name: 'Caramel Crunch Cake', cat: 'Butterscotch Cakes', price: 729, orig: 849, img: IMG.butterscotch, rating: 4.7, featured: 0, best: 0, newArr: 1, tags: 'birthday' },
    { name: 'Walnut Brownie Cake', cat: 'Chocolate Cakes', price: 849, orig: 999, img: IMG.fudge, rating: 4.8, featured: 0, best: 0, newArr: 0, tags: 'chocolate' },
    { name: 'Rasmalai Cake', cat: 'Premium Cakes', price: 949, orig: 1149, img: IMG.pistachio, rating: 4.9, featured: 1, best: 1, newArr: 1, tags: 'festive,anniversary,indian-fusion' },
    { name: 'Gulab Jamun Cake', cat: 'Premium Cakes', price: 999, orig: 1199, img: IMG.vanilla, rating: 4.9, featured: 0, best: 1, newArr: 1, tags: 'festive,indian-fusion' },
    { name: 'Kaju Katli Cake', cat: 'Premium Cakes', price: 1099, orig: 1299, img: IMG.pistachio, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'festive,indian-fusion' },
    { name: 'Rose Milk Cake', cat: 'Premium Cakes', price: 849, orig: 999, img: IMG.strawberry, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'anniversary,indian-fusion' },
    { name: 'Pistachio Cake', cat: 'Premium Cakes', price: 899, orig: 1049, img: IMG.pistachio, rating: 4.7, featured: 0, best: 0, newArr: 0, tags: 'premium' },
    { name: 'Coconut Cake', cat: 'Vanilla Cakes', price: 699, orig: 829, img: IMG.whiteforest, rating: 4.6, featured: 0, best: 0, newArr: 0, tags: 'classic' },
    { name: 'Almond Cake', cat: 'Vanilla Cakes', price: 749, orig: 899, img: IMG.butterscotch, rating: 4.7, featured: 0, best: 0, newArr: 0, tags: 'classic' },
    { name: 'Rainbow Unicorn Cake', cat: 'Theme Cakes', price: 1399, orig: 1649, img: IMG.rainbow, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'birthday,kids,theme' },
    { name: 'Barbie Doll Cake', cat: 'Theme Cakes', price: 1499, orig: 1799, img: IMG.strawberry, rating: 4.9, featured: 0, best: 0, newArr: 0, tags: 'birthday,kids,theme' },
    { name: 'Princess Theme Cake', cat: 'Theme Cakes', price: 1449, orig: 1699, img: IMG.birthday, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'birthday,kids,theme' },
    { name: 'Football Theme Cake', cat: 'Theme Cakes', price: 1299, orig: 1499, img: IMG.birthday, rating: 4.8, featured: 0, best: 0, newArr: 0, tags: 'birthday,theme' },
    { name: 'Cricket Theme Cake', cat: 'Theme Cakes', price: 1299, orig: 1499, img: IMG.birthday, rating: 4.9, featured: 0, best: 1, newArr: 0, tags: 'birthday,theme' },
    { name: 'Cartoon Theme Cake', cat: 'Theme Cakes', price: 1199, orig: 1399, img: IMG.rainbow, rating: 4.7, featured: 0, best: 0, newArr: 0, tags: 'birthday,kids,theme' },
    { name: 'Photo Print Cake', cat: 'Photo Cakes', price: 899, orig: 1099, img: IMG.vanilla, rating: 4.8, featured: 1, best: 1, newArr: 0, tags: 'birthday,anniversary' },
    { name: 'Heart Shape Cake', cat: 'Anniversary Cakes', price: 849, orig: 999, img: IMG.redvelvet, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'anniversary,romantic' },
    { name: 'Anniversary Special Cake', cat: 'Anniversary Cakes', price: 1199, orig: 1399, img: IMG.anniversary, rating: 4.9, featured: 1, best: 1, newArr: 0, tags: 'anniversary,romantic' },
    { name: 'Wedding Designer Cake', cat: 'Wedding Cakes', price: 3499, orig: 3999, img: IMG.wedding, rating: 5.0, featured: 1, best: 0, newArr: 0, tags: 'wedding,designer' },
    { name: 'Engagement Cake', cat: 'Wedding Cakes', price: 2499, orig: 2899, img: IMG.wedding, rating: 4.9, featured: 0, best: 0, newArr: 1, tags: 'wedding,anniversary' },
    { name: 'Baby Shower Cake', cat: 'Designer Cakes', price: 1599, orig: 1899, img: IMG.whiteforest, rating: 4.9, featured: 0, best: 0, newArr: 1, tags: 'designer,celebration' },
    { name: 'Number Shape Cake', cat: 'Designer Cakes', price: 1399, orig: 1599, img: IMG.fruit, rating: 4.8, featured: 0, best: 0, newArr: 0, tags: 'birthday,designer' },
    { name: 'Pull Me Up Cake', cat: 'Designer Cakes', price: 1299, orig: 1499, img: IMG.truffle, rating: 4.9, featured: 1, best: 1, newArr: 1, tags: 'birthday,trending,chocolate' },
    { name: 'Pinata Cake', cat: 'Designer Cakes', price: 1349, orig: 1599, img: IMG.choco, rating: 4.9, featured: 1, best: 1, newArr: 1, tags: 'birthday,trending,chocolate' },
    { name: 'Cupcake Box', cat: 'Cupcakes', price: 499, orig: 599, img: IMG.cupcake, rating: 4.8, featured: 0, best: 1, newArr: 0, tags: 'gifting,cupcakes' },
    { name: 'Chocolate Jar Cake', cat: 'Jar Cakes', price: 299, orig: 349, img: IMG.jar, rating: 4.8, featured: 0, best: 1, newArr: 0, tags: 'gifting,chocolate,jars' },
    { name: 'Red Velvet Jar Cake', cat: 'Jar Cakes', price: 329, orig: 379, img: IMG.jar, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'gifting,jars' },
    { name: 'Mini Bento Cake', cat: 'Birthday Cakes', price: 449, orig: 549, img: IMG.birthday, rating: 4.9, featured: 1, best: 1, newArr: 1, tags: 'birthday,trending,gifting' },
    { name: 'Royal Truffle Tier Cake', cat: 'Wedding Cakes', price: 2999, orig: 3499, img: IMG.wedding, rating: 5.0, featured: 0, best: 0, newArr: 1, tags: 'wedding,chocolate' },
    { name: 'Choco Berry Celebration Cake', cat: 'Fruit Cakes', price: 949, orig: 1099, img: IMG.fruit, rating: 4.8, featured: 0, best: 0, newArr: 1, tags: 'anniversary,birthday' }
  ];

  const sql = `
    INSERT INTO cakes (
      name, slug, category_id, price, original_price, short_description,
      full_description, ingredients, flavours, image_url, rating, review_count,
      is_eggless_available, is_featured, is_bestseller, is_new_arrival, is_available, occasion_tags
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 1, ?)
  `;

  for (let idx = 0; idx < cakesData.length; idx++) {
    const c = cakesData[idx];
    const categoryId = catMap[c.cat] || Object.values(catMap)[0];
    const shortDesc = `Handcrafted ${c.name} baked fresh with premium ingredients and silky frosting.`;
    const fullDesc = `Indulge in our signature ${c.name}, thoughtfully crafted by AM Cakes pastry chefs using farm-fresh dairy, fine European-style couverture, and delicate sponge layers. Perfect for birthdays, anniversaries, and sweet celebrations across India.`;
    const ingredients = 'Refined Wheat Flour, Pure Dairy Cream, Organic Sugar, Cocoa / Natural Fruit Extracts, Farm Butter, Madagascar Vanilla';
    const flavours = c.cat.includes('Chocolate') || c.cat.includes('Truffle')
      ? 'Belgian Dark Chocolate,Classic Chocolate,Choco-Hazelnut'
      : 'Classic Vanilla,Rich Cream,Signature Blend';
    const reviewCount = 18 + ((idx * 7) % 85);

    await db.run(sql, [
      c.name,
      slugify(c.name),
      categoryId,
      c.price,
      c.orig,
      shortDesc,
      fullDesc,
      ingredients,
      flavours,
      c.img,
      c.rating,
      reviewCount,
      c.featured,
      c.best,
      c.newArr,
      c.tags
    ]);
  }
}

async function seedCoupons() {
  const row = await db.get('SELECT COUNT(*) as cnt FROM coupons');
  if (row.cnt > 0) return;

  const sql = 'INSERT INTO coupons (code, discount_percent, max_discount, min_order_amount, expiry_date, is_active) VALUES (?, ?, ?, ?, ?, 1)';
  await db.run(sql, ['SWEET10', 10, 300, 499, '2027-12-31']);
  await db.run(sql, ['WELCOME15', 15, 450, 699, '2027-12-31']);
  await db.run(sql, ['CELEBRATE20', 20, 600, 999, '2027-12-31']);
}

async function seedBlogs() {
  const row = await db.get('SELECT COUNT(*) as cnt FROM blogs');
  if (row.cnt > 0) return;

  const blogs = [
    {
      title: 'Top 10 Birthday Cakes to Make Your Celebration Special',
      slug: 'top-10-birthday-cakes-to-make-your-celebration-special',
      meta_description: 'Discover the top 10 birthday cakes in India from Belgian Chocolate Truffle to Pull Me Up and Rainbow Unicorn cakes at AM Cakes.',
      keywords: 'Best Birthday Cakes, Online Cake Delivery, Order Cake Online, Designer Cakes',
      featured_image: 'https://images.unsplash.com/photo-1558636508-e0db3814bd1d?auto=format&fit=crop&w=1000&q=80',
      excerpt: 'From rich Belgian Chocolate Truffle to interactive Pinata and Pull Me Up cakes, explore the top 10 birthday cakes everyone loves.',
      related: '1,2,3,22,45',
      content: `<p>Birthdays are milestones worth celebrating with warmth, laughter, and a showstopping centerpiece cake. Whether you are planning a surprise midnight delivery or a grand family gathering, choosing the right cake sets the tone for the entire celebration.</p><h2>1. Belgian Chocolate Truffle Cake</h2><p>Nothing beats the timeless luxury of silky dark chocolate ganache layered over moist cocoa sponge. It remains our #1 bestseller for all age groups.</p><h2>2. Pull Me Up &amp; Pinata Cakes</h2><p>Interactive cakes bring instant excitement to birthday videos and party tables. Break open a chocolate shell or lift the collar to watch molten ganache cascade down.</p><h2>3. Lotus Biscoff &amp; Ferrero Rocher</h2><p>For gourmet palates, caramelized Biscoff spread and crunchy hazelnut Ferrero pralines deliver unforgettable texture and depth.</p><h2>4. Rainbow Unicorn &amp; Theme Cakes</h2><p>Kids' birthdays come alive with vibrant pastel buttercream, edible toppers, and custom flavours tailored to their favourite characters.</p><h2>5. Fresh Fruit &amp; Rasmalai Fusion</h2><p>If your family prefers lighter sweetness or traditional Indian notes, our Fresh Fruit and Rasmalai cakes are crowd-pleasing favourites.</p><h2>Conclusion</h2><p>Ready to pick the star of your next birthday party? Explore our complete <a href="/cakes.html">All Cakes collection</a> and schedule fresh doorstep delivery with AM Cakes.</p>`
    },
    {
      title: 'How to Choose the Perfect Cake for Your Anniversary',
      slug: 'how-to-choose-the-perfect-cake-for-your-anniversary',
      meta_description: 'A complete guide to picking the best anniversary cake—flavours, heart-shaped designs, tiered elegance, and custom messages.',
      keywords: 'Anniversary Cakes, Heart Shape Cake, Premium Cakes, Eggless Cakes',
      featured_image: 'https://images.unsplash.com/photo-1522767131594-6b7e96848fba?auto=format&fit=crop&w=1000&q=80',
      excerpt: 'Celebrate your love story with the ideal anniversary cake. Learn how to match flavours, shapes, and romantic themes effortlessly.',
      related: '9,39,40,18,21',
      content: `<p>An anniversary celebrates shared memories and new beginnings. The cake you choose should reflect your partner's personality and the elegance of your journey together.</p><h2>Consider Their Favourite Flavour Profile</h2><p>Does your partner adore velvety Red Velvet with cream cheese frosting, or are they a purist for Belgian Dark Chocolate? Choosing their comfort flavour shows genuine thoughtfulness.</p><h2>Romantic Shapes &amp; Floral Finishes</h2><p>Heart-shaped cakes, rose-gold drip accents, and delicate pastel buttercream florals instantly elevate an intimate dinner or milestone 25th anniversary celebration.</p><h2>Picking the Right Weight</h2><p>A 500g cake or Mini Bento Cake is ideal for a cozy celebration for two, while a 1kg or 2kg designer cake serves family and friends comfortably.</p><h2>Conclusion</h2><p>Browse our curated <a href="/cakes.html?category=anniversary-cakes">Anniversary Cakes</a> and add a heartfelt custom message during checkout.</p>`
    },
    {
      title: 'Chocolate Cake vs Red Velvet Cake: Which One Is Better?',
      slug: 'chocolate-cake-vs-red-velvet-cake-which-one-is-better',
      meta_description: 'Compare Chocolate Cake and Red Velvet Cake in flavour, texture, frosting, and occasions to decide which dessert wins your celebration.',
      keywords: 'Chocolate Cake Online, Red Velvet Cake, Best Cake Flavours, Fresh Cakes Online',
      featured_image: 'https://images.unsplash.com/photo-1586788680434-30d324b2d46f?auto=format&fit=crop&w=1000&q=80',
      excerpt: 'The ultimate dessert debate: deep cocoa decadence vs tangy cream cheese elegance. Here is how to pick the winner for your event.',
      related: '1,2,3,9,49',
      content: `<p>It is the sweetest dilemma in every bakery: should you order a classic Chocolate Truffle cake or a striking Red Velvet cake? Both are icons, yet each brings a distinct personality to the table.</p><h2>Flavour &amp; Richness</h2><p>Chocolate cakes deliver bold, comforting cocoa richness balanced with ganache. Red Velvet offers a subtle hint of cocoa paired with buttermilk tenderness and a bright, tangy cream cheese frosting.</p><h2>Visual Appeal</h2><p>Deep glossy chocolate drips exude timeless indulgence, whereas crimson sponge contrasted with snowy white frosting creates dramatic visual elegance—especially for anniversaries and Valentine's celebrations.</p><h2>Which Should You Choose?</h2><p>Choose Chocolate for die-hard chocoholics and kids' parties; choose Red Velvet when you want something lighter, sophisticated, and romantic. Or better yet, pair a cake with our <a href="/cakes.html?category=jar-cakes">Jar Cakes</a> to enjoy both!</p>`
    },
    {
      title: 'Best Cake Flavours for Every Special Occasion',
      slug: 'best-cake-flavours-for-every-special-occasion',
      meta_description: 'Match every occasion with the best cake flavour—from weddings and baby showers to corporate milestones and festive Diwali gatherings.',
      keywords: 'Cake Shop Online India, Wedding Cakes, Designer Cakes, Fresh Cakes Online',
      featured_image: 'https://images.unsplash.com/photo-1563729784474-d77dbb933a9e?auto=format&fit=crop&w=1000&q=80',
      excerpt: 'Not sure which cake flavour fits your event? Use our occasion-by-occasion pairing guide to delight every guest.',
      related: '14,25,26,41,43',
      content: `<p>Different celebrations call for different moods—and different cake flavours. Selecting a flavour that complements your menu and guest list guarantees empty plates and happy smiles.</p><h2>Weddings &amp; Engagements</h2><p>Multi-tiered Vanilla Bean, Belgian Chocolate, and Berry Chantilly cakes offer universal appeal and photograph beautifully.</p><h2>Festive &amp; Family Gatherings</h2><p>Indian fusion flavours like Rasmalai Cake, Gulab Jamun Cake, and Kaju Katli Cake bridge traditional mithai nostalgia with modern patisserie craft.</p><h2>Brunches &amp; Summer Parties</h2><p>Light Pineapple Cream, Mango Mousse, and Fresh Fruit cakes feel refreshing and never overly heavy after a meal.</p><h2>Conclusion</h2><p>Explore all 20+ categories in our <a href="/cakes.html">AM Cakes Shop</a> and enjoy 100% eggless options across every flavour.</p>`
    },
    {
      title: 'How to Store Cakes and Keep Them Fresh',
      slug: 'how-to-store-cakes-and-keep-them-fresh',
      meta_description: 'Learn expert bakery tips on how to store frosted, fondant, and cheesecake desserts so every slice stays moist and delicious.',
      keywords: 'Fresh Cakes Online, Cake Delivery, Cake Storage Tips, AM Cakes',
      featured_image: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=1000&q=80',
      excerpt: 'Keep leftover celebration cake soft, moist, and flavourful for days with these simple pastry-chef storage techniques.',
      related: '7,12,16,17,47',
      content: `<p>There is nothing better than enjoying a second slice of celebration cake the next day—provided it is stored properly so the sponge doesn't dry out or absorb fridge odours.</p><h2>Whipped Cream &amp; Cheesecake</h2><p>Always refrigerate fresh cream, fruit, and cheesecakes in an airtight cake box. Bring them out 15–20 minutes before serving so the frosting softens to perfection.</p><h2>Chocolate Truffle &amp; Ganache Cakes</h2><p>Keep ganache cakes chilled if your kitchen is warm, and let slices rest at room temperature for 25 minutes before eating for that melt-in-mouth texture.</p><h2>Fondant &amp; Designer Cakes</h2><p>Avoid direct moisture in the fridge if possible; store in a cool, dry air-conditioned room for up to 24 hours, or use a sealed box to prevent condensation.</p><h2>Conclusion</h2><p>At AM Cakes, every cake is baked fresh to order. Visit our <a href="/faq.html">FAQ page</a> for more care and delivery tips.</p>`
    }
  ];

  const sql = `
    INSERT INTO blogs (title, slug, meta_description, keywords, featured_image, excerpt, content, related_cake_ids, is_published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `;
  for (const b of blogs) {
    await db.run(sql, [b.title, b.slug, b.meta_description, b.keywords, b.featured_image, b.excerpt, b.content, b.related]);
  }
}

async function seedSampleReviews() {
  const row = await db.get('SELECT COUNT(*) as cnt FROM reviews');
  if (row.cnt > 0) return;

  const sql = 'INSERT INTO reviews (cake_id, customer_name, rating, comment) VALUES (?, ?, ?, ?)';
  await db.run(sql, [1, 'Priya Sharma', 5, 'Super moist sponge and rich chocolate frosting. Delivered right on time for my brother’s birthday!']);
  await db.run(sql, [2, 'Rohan Mehta', 5, 'The Belgian Chocolate Cake tastes genuinely gourmet—worth every rupee.']);
  await db.run(sql, [9, 'Aisha Khan', 5, 'Best Red Velvet cake in town! Cream cheese frosting was balanced and not overly sweet.']);
  await db.run(sql, [18, 'Sneha Patel', 5, 'Lotus Biscoff Cake was the highlight of our anniversary dinner. Gorgeous packaging too!']);
}

module.exports = {
  db,
  initDatabase,
  slugify
};
