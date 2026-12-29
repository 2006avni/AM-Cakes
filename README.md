# AM Cakes – Premium Online Cake Ordering & Delivery Website

**"Every Celebration Deserves a Sweet Moment!"**

AM Cakes is a full-stack online cake ordering, customization, and delivery web application built with **HTML5, Tailwind CSS, JavaScript, Node.js, Express.js, and SQLite (Local or Turso Cloud SQLite)**.

## Features

- **52 Handcrafted Cakes** across 20 categories with live search, filters, sorting, and wishlist.
- **Cake Customization** with weight, flavours, eggless/with-egg options, delivery date, and custom message.
- **Customer Authentication** with bcryptjs password hashing and session management.
- **Persistent Shopping Cart & Coupons** stored in SQLite.
- **Checkout & Payments** supporting Cash on Delivery, UPI, and Razorpay Test Mode.
- **My Orders & Cancellation** for tracking and managing orders.
- **Admin Dashboard** for managing cakes, orders, users, blogs, coupons, and customer messages.
- **SEO & Legal Compliance** including sitemap, robots.txt, metadata, Terms, Privacy, and Cookie Policy.

## Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables by copying `.env.example` to `.env`.

3. Start the server:

   ```bash
   npm start
   ```

4. Open the website:

   - Storefront: `http://localhost:3000`
   - Admin Portal: `http://localhost:3000/admin-login.html`

## Online Deployment

AM Cakes supports deployment using GitHub, Render, and Turso Cloud SQLite.

### 1. GitHub

Upload the project source code to your GitHub repository.

### 2. Turso Database

Create a cloud SQLite database at https://turso.tech and obtain the database URL and authentication token.

### 3. Render Hosting

1. Visit https://render.com.
2. Select **New → Web Service**.
3. Connect the GitHub repository.
4. Set Build Command to `npm install`.
5. Set Start Command to `npm start`.
6. Configure the required environment variables.
7. Deploy the application.

### Environment Variables

Configure these securely in Render:

- `NODE_ENV`
- `SESSION_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `BASE_URL`

Never publish passwords, API keys, or authentication tokens in GitHub.

---

**AM Cakes – Every Celebration Deserves a Sweet Moment!**