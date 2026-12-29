# AM Cakes – Premium Online Cake Ordering & Delivery Website

**"Every Celebration Deserves a Sweet Moment!"**

AM Cakes is a full-stack online cake ordering, customization, and delivery web application built with **HTML5, Tailwind CSS, JavaScript, Node.js, Express.js, and SQLite (Local or Turso Cloud SQLite)**.

## Features
- **52 Handcrafted Cakes** across **20 categories** with live search, category/price/rating filters, sorting, and wishlist.
- **Cake Customization** with weight selection (`500g`, `1kg`, `1.5kg`, `2kg`), flavours, eggless/with-egg option, delivery date, and custom cake message.
- **Customer Authentication** with `bcryptjs` password hashing, persistent SQLite/Turso sessions, profile management, and GDPR data export/deletion.
- **Persistent Shopping Cart & Coupons** (`SWEET10`, `WELCOME15`, `CELEBRATE20`) stored in SQLite.
- **Checkout & Payments** supporting Cash on Delivery (COD), UPI, and Razorpay Test Mode with HMAC-SHA256 verification and printable order receipts.
- **My Orders & Cancellation** allowing customers to track order status and cancel before preparation begins.
- **Admin Dashboard** (`/admin-login.html`) to manage cakes (with image upload), orders, users, blogs, coupons, and customer messages.
- **SEO & Legal Compliance**: Meta tags, Open Graph, Twitter cards, JSON-LD (`Bakery`, `Product`, `Article`), dynamic `/sitemap.xml` & `/robots.txt`, Terms, Privacy, Cookie Policy, and GDPR Cookie Consent Banner.

---

## Local Development

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. **Start the server:**
   ```bash
   npm start
   ```
   The SQLite database (`database/am_cakes.db`) initializes automatically on startup with all tables, the default admin account, 20 categories, 52 cakes, 5 SEO blog articles, and sample coupons.
4. **Open in browser:**
   - Storefront: `http://localhost:3000`
   - Admin Portal: `http://localhost:3000/admin-login.html` (`admin@gmail.com` / `admin@123`)

---

## Free Online Deployment (GitHub + Render + Turso Cloud SQLite)

Render's **Free** Web Service tier has an ephemeral filesystem (data resets when the service sleeps or redeploys). To keep customer accounts, carts, and orders **100% persistent for free**, AM Cakes supports **Turso** (a free, 100% SQLite-compatible cloud database) over HTTPS with zero extra packages.

### Step 1: Create a Free Cloud SQLite Database on Turso
1. Sign up free at [turso.tech](https://turso.tech).
2. Create a database (e.g., `am-cakes`).
3. Copy your **Database URL** (`libsql://am-cakes-<your-org>.turso.io`) and generate an **Auth Token**.

### Step 2: Push Code to GitHub
```bash
git init
git add .
git commit -m "Initial AM Cakes deployment"
git branch -M main
git remote add origin https://github.com/<your-username>/am-cakes.git
git push -u origin main
```

### Step 3: Deploy Free on Render
1. Log in to [render.com](https://render.com) and click **New + -> Web Service** (or **Blueprint** to use the included `render.yaml`).
2. Connect your GitHub repository.
3. Configure:
   - **Plan:** `Free`
   - **Runtime:** `Node` (uses `engines.node >= 22.13.0` from `package.json`)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `SESSION_SECRET` = `<strong-random-string>`
   - `ADMIN_EMAIL` = `admin@gmail.com`
   - `ADMIN_PASSWORD` = `<your-secure-admin-password>`
   - `TURSO_DATABASE_URL` = `<your-turso-libsql-url>`
   - `TURSO_AUTH_TOKEN` = `<your-turso-auth-token>`
   - `RAZORPAY_KEY_ID` = `<your-razorpay-key-id>`
   - `RAZORPAY_KEY_SECRET` = `<your-razorpay-key-secret>`
   - `BASE_URL` = `https://<your-app-name>.onrender.com`
5. Click **Create Web Service**. AM Cakes will automatically create all tables and seed the 52 cakes, 20 categories, 5 blogs, coupons, and admin account into your Turso database on first boot!

> **Note on Render Paid Persistent Disk:** If you upgrade to a paid Render plan with a Persistent Disk mounted at `/var/data`, simply leave `TURSO_DATABASE_URL` empty and set `DATABASE_PATH=/var/data/am_cakes.db` instead.
