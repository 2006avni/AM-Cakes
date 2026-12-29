// Shared AM Cakes Frontend Utilities, Navbar, Footer, Cart Badge, Toasts & GDPR Cookie Consent

window.AM = {
  user: null,
  cartCount: 0,
  wishlist: JSON.parse(localStorage.getItem('am_wishlist') || '[]'),

  formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN');
  },

  imgFallback(imgEl) {
    imgEl.onerror = null;
    imgEl.src = '/images/cake-placeholder.svg';
  },

  toast(message, type = 'success') {
    let container = document.getElementById('am-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'am-toast-container';
      document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `am-toast ${type}`;
    const icon =
      type === 'success'
        ? '<i class="fa-solid fa-circle-check text-emerald-400 text-lg"></i>'
        : type === 'error'
        ? '<i class="fa-solid fa-circle-exclamation text-rose-400 text-lg"></i>'
        : '<i class="fa-solid fa-cake-candles text-pink-300 text-lg"></i>';
    toast.innerHTML = `${icon}<span class="flex-1">${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3400);
  },

  async api(url, options = {}) {
    const config = {
      headers: { ...(options.headers || {}) },
      credentials: 'same-origin',
      ...options
    };
    if (options.body && !(options.body instanceof FormData) && typeof options.body === 'object') {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(options.body);
    }
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  },

  toggleWishlist(cakeId, cakeName = 'Cake') {
    const id = Number(cakeId);
    const idx = this.wishlist.indexOf(id);
    if (idx > -1) {
      this.wishlist.splice(idx, 1);
      this.toast(`${cakeName} removed from wishlist`, 'info');
    } else {
      this.wishlist.push(id);
      this.toast(`${cakeName} saved to wishlist!`, 'success');
    }
    localStorage.setItem('am_wishlist', JSON.stringify(this.wishlist));
    document.querySelectorAll(`[data-wishlist-id="${id}"]`).forEach((btn) => {
      const active = this.wishlist.includes(id);
      btn.innerHTML = active
        ? '<i class="fa-solid fa-heart text-rose-500"></i>'
        : '<i class="fa-regular fa-heart text-stone-600"></i>';
    });
  },

  getWeightPrice(basePrice, weight) {
    const mult = { '500g': 1, '1kg': 1.85, '1.5kg': 2.65, '2kg': 3.4 };
    return Math.round(Number(basePrice) * (mult[weight] || 1));
  },

  async quickAddToCart(cakeId, weight = '500g', redirectCheckout = false) {
    if (!this.user) {
      this.toast('Please sign in to add cakes to your cart.', 'info');
      setTimeout(() => {
        window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }, 800);
      return;
    }
    try {
      const res = await this.api('/api/cart/add', {
        method: 'POST',
        body: { cake_id: cakeId, weight, quantity: 1 }
      });
      this.updateCartBadge(res.cart.totalQuantity, true);
      this.toast(res.message, 'success');
      if (redirectCheckout) {
        window.location.href = '/checkout.html';
      }
    } catch (err) {
      this.toast(err.message, 'error');
    }
  },

  updateCartBadge(count, animate = false) {
    this.cartCount = count;
    document.querySelectorAll('.am-cart-count').forEach((el) => {
      el.textContent = count;
      el.classList.toggle('hidden', count <= 0);
      if (animate) {
        el.classList.remove('cart-bounce');
        void el.offsetWidth;
        el.classList.add('cart-bounce');
      }
    });
  },

  renderCakeCard(cake) {
    const wished = this.wishlist.includes(cake.id);
    const hasDiscount = cake.original_price && cake.original_price > cake.price;
    const discountPct = hasDiscount
      ? Math.round(((cake.original_price - cake.price) / cake.original_price) * 100)
      : 0;

    return `
      <div class="cake-card rounded-2xl overflow-hidden flex flex-col justify-between group">
        <div>
          <div class="cake-img-wrap relative h-56 bg-[#F7EFE8]">
            <a href="/cake-details.html?slug=${encodeURIComponent(cake.slug)}">
              <img src="${cake.image_url}" alt="${cake.name} - AM Cakes" loading="lazy"
                   onerror="AM.imgFallback(this)"
                   class="w-full h-full object-cover"/>
            </a>
            ${discountPct > 0 ? `<span class="absolute top-3 left-3 bg-[#3E2312] text-[#FFFDF9] text-xs font-semibold px-2.5 py-1 rounded-full">${discountPct}% OFF</span>` : ''}
            ${cake.is_bestseller ? `<span class="absolute bottom-3 left-3 bg-[#F9E2E2] text-[#3E2312] text-[11px] font-semibold px-2.5 py-0.5 rounded-full shadow-sm"><i class="fa-solid fa-fire text-rose-500 mr-1"></i>Bestseller</span>` : ''}
            <button onclick="AM.toggleWishlist(${cake.id}, '${cake.name.replace(/'/g, "\\'")}')"
                    data-wishlist-id="${cake.id}"
                    aria-label="Add to wishlist"
                    class="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow hover:scale-110 transition">
              ${wished ? '<i class="fa-solid fa-heart text-rose-500"></i>' : '<i class="fa-regular fa-heart text-stone-600"></i>'}
            </button>
          </div>

          <div class="p-4">
            <div class="flex items-center justify-between text-xs text-[#7C665B] mb-1">
              <span>${cake.category_name || 'Artisan Cake'}</span>
              <span class="flex items-center gap-1 font-semibold text-amber-600">
                <i class="fa-solid fa-star"></i> ${Number(cake.rating).toFixed(1)}
              </span>
            </div>
            <a href="/cake-details.html?slug=${encodeURIComponent(cake.slug)}" class="block">
              <h3 class="font-serif-display text-lg font-bold text-[#3E2312] group-hover:text-[#A66A62] transition line-clamp-1">${cake.name}</h3>
            </a>
            <p class="text-xs text-[#7C665B] mt-1 line-clamp-2">${cake.short_description}</p>

            <div class="mt-3 flex items-center justify-between gap-2">
              <div>
                <span class="text-lg font-bold text-[#3E2312]" id="card-price-${cake.id}">${this.formatINR(cake.price)}</span>
                ${hasDiscount ? `<span class="text-xs text-stone-400 line-through ml-1">${this.formatINR(cake.original_price)}</span>` : ''}
              </div>
              <select aria-label="Select weight" id="card-weight-${cake.id}"
                      onchange="document.getElementById('card-price-${cake.id}').textContent = AM.formatINR(AM.getWeightPrice(${cake.price}, this.value))"
                      class="text-xs border border-[#E6D6CC] rounded-lg px-2 py-1 bg-[#FFFDF9] text-[#3E2312] focus:outline-none focus:border-[#C98A82]">
                <option value="500g">500g</option>
                <option value="1kg">1kg</option>
                <option value="1.5kg">1.5kg</option>
                <option value="2kg">2kg</option>
              </select>
            </div>
          </div>
        </div>

        <div class="px-4 pb-4 pt-1 flex flex-col gap-2">
          <div class="grid grid-cols-2 gap-2">
            <button onclick="AM.quickAddToCart(${cake.id}, document.getElementById('card-weight-${cake.id}').value, false)"
                    class="btn-rose text-xs font-semibold py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5">
              <i class="fa-solid fa-cart-plus"></i> Add to Cart
            </button>
            <button onclick="AM.quickAddToCart(${cake.id}, document.getElementById('card-weight-${cake.id}').value, true)"
                    class="btn-primary text-xs font-semibold py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5">
              <i class="fa-solid fa-bolt"></i> Buy Now
            </button>
          </div>
          <a href="/cake-details.html?slug=${encodeURIComponent(cake.slug)}"
             class="text-center text-xs font-medium text-[#A66A62] hover:text-[#3E2312] py-1 transition">
            View Details <i class="fa-solid fa-arrow-right ml-1"></i>
          </a>
        </div>
      </div>
    `;
  },

  injectNavbar() {
    const header = document.getElementById('am-header');
    if (!header) return;
    const path = window.location.pathname;
    const navLink = (href, label) => {
      const active = path === href || (href === '/index.html' && path === '/');
      return `<a href="${href}" class="text-sm font-medium transition ${active ? 'text-[#A66A62] font-semibold' : 'text-[#3E2312] hover:text-[#A66A62]'}">${label}</a>`;
    };

    header.innerHTML = `
      <div class="bg-[#3E2312] text-[#FFFDF9] text-xs py-2 px-4 text-center">
        <span><i class="fa-solid fa-truck-fast text-[#E8B4B8] mr-1.5"></i>Free Delivery on orders above ₹999! Use code <strong class="text-[#E8B4B8]">SWEET10</strong> for 10% OFF</span>
      </div>
      <nav class="sticky top-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#EFE2D8] shadow-sm">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between h-18 py-2">
            <a href="/index.html" class="flex items-center shrink-0">
              <img src="/images/logo.svg" alt="AM Cakes Logo" class="h-12 w-auto"/>
            </a>

            <div class="hidden lg:flex items-center gap-7">
              ${navLink('/index.html', 'Home')}
              ${navLink('/about.html', 'About')}
              ${navLink('/cakes.html', 'Cakes')}
              ${navLink('/my-orders.html', 'My Orders')}
              ${navLink('/blog.html', 'Blog')}
              ${navLink('/contact.html', 'Contact')}
            </div>

            <div class="flex items-center gap-3">
              <button onclick="AM.toggleSearchModal()" aria-label="Search cakes"
                      class="w-10 h-10 rounded-full bg-[#F7EFE8] text-[#3E2312] hover:bg-[#F9E2E2] transition flex items-center justify-center">
                <i class="fa-solid fa-magnifying-glass"></i>
              </button>

              <a href="/cart.html" aria-label="Shopping Cart"
                 class="relative w-10 h-10 rounded-full bg-[#F7EFE8] text-[#3E2312] hover:bg-[#F9E2E2] transition flex items-center justify-center">
                <i class="fa-solid fa-bag-shopping"></i>
                <span class="am-cart-count hidden absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#C98A82] text-white text-[11px] font-bold flex items-center justify-center">0</span>
              </a>

              <div id="am-auth-nav" class="hidden sm:flex items-center gap-2">
                <a href="/login.html" class="text-sm font-medium text-[#3E2312] hover:text-[#A66A62] px-3 py-2">Login</a>
                <a href="/register.html" class="btn-primary text-xs font-semibold px-4 py-2.5 rounded-full">Register</a>
              </div>

              <button onclick="document.getElementById('am-mobile-menu').classList.toggle('hidden')"
                      aria-label="Toggle menu"
                      class="lg:hidden w-10 h-10 rounded-full bg-[#F7EFE8] text-[#3E2312] flex items-center justify-center">
                <i class="fa-solid fa-bars"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- Mobile Menu -->
        <div id="am-mobile-menu" class="hidden lg:hidden bg-[#FFFDF9] border-t border-[#EFE2D8] px-4 py-4 space-y-3">
          <div class="flex flex-col space-y-2.5">
            <a href="/index.html" class="text-sm font-medium text-[#3E2312] py-1">Home</a>
            <a href="/about.html" class="text-sm font-medium text-[#3E2312] py-1">About Us</a>
            <a href="/cakes.html" class="text-sm font-medium text-[#3E2312] py-1">All Cakes (50+)</a>
            <a href="/my-orders.html" class="text-sm font-medium text-[#3E2312] py-1">My Orders</a>
            <a href="/blog.html" class="text-sm font-medium text-[#3E2312] py-1">Blog</a>
            <a href="/faq.html" class="text-sm font-medium text-[#3E2312] py-1">FAQ</a>
            <a href="/contact.html" class="text-sm font-medium text-[#3E2312] py-1">Contact Us</a>
          </div>
          <div id="am-auth-mobile" class="pt-3 border-t border-[#EFE2D8] flex gap-2">
            <a href="/login.html" class="flex-1 text-center border border-[#3E2312] text-[#3E2312] text-sm font-semibold py-2 rounded-xl">Login</a>
            <a href="/register.html" class="flex-1 text-center btn-primary text-sm font-semibold py-2 rounded-xl">Register</a>
          </div>
        </div>
      </nav>

      <!-- Search Modal -->
      <div id="am-search-modal" class="hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-start justify-center pt-24 px-4">
        <div class="bg-[#FFFDF9] w-full max-w-xl rounded-2xl p-6 shadow-2xl border border-[#EFE2D8]">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-serif-display text-xl font-bold text-[#3E2312]">Search AM Cakes</h3>
            <button onclick="AM.toggleSearchModal()" class="text-stone-500 hover:text-[#3E2312] text-xl"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <form onsubmit="event.preventDefault(); window.location.href='/cakes.html?search=' + encodeURIComponent(document.getElementById('am-global-search').value)" class="flex gap-2">
            <input id="am-global-search" type="text" placeholder="Search Belgian Chocolate, Red Velvet, Rasmalai..."
                   class="flex-1 border border-[#E6D6CC] rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#C98A82]"/>
            <button type="submit" class="btn-primary px-6 py-3 rounded-xl text-sm font-semibold">Search</button>
          </form>
        </div>
      </div>
    `;
  },

  toggleSearchModal() {
    const m = document.getElementById('am-search-modal');
    if (m) {
      m.classList.toggle('hidden');
      if (!m.classList.contains('hidden')) {
        setTimeout(() => document.getElementById('am-global-search')?.focus(), 100);
      }
    }
  },

  injectFooter() {
    const footer = document.getElementById('am-footer');
    if (!footer) return;
    footer.innerHTML = `
      <footer class="bg-[#3E2312] text-[#F7EFE8] pt-16 pb-8 mt-20">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-white/10">
            <div>
              <div class="bg-[#FFFDF9] inline-block px-3 py-2 rounded-xl mb-4">
                <img src="/images/logo.svg" alt="AM Cakes" class="h-11 w-auto"/>
              </div>
              <p class="text-sm text-[#E5D5C9] leading-relaxed">
                "Every Celebration Deserves a Sweet Moment!" Handcrafted artisan cakes baked fresh daily with pure ingredients and delivered across India.
              </p>
              <div class="flex gap-3 mt-5">
                <a href="#" aria-label="Instagram" class="w-9 h-9 rounded-full bg-white/10 hover:bg-[#C98A82] flex items-center justify-center transition"><i class="fa-brands fa-instagram"></i></a>
                <a href="#" aria-label="Facebook" class="w-9 h-9 rounded-full bg-white/10 hover:bg-[#C98A82] flex items-center justify-center transition"><i class="fa-brands fa-facebook-f"></i></a>
                <a href="#" aria-label="Pinterest" class="w-9 h-9 rounded-full bg-white/10 hover:bg-[#C98A82] flex items-center justify-center transition"><i class="fa-brands fa-pinterest-p"></i></a>
                <a href="#" aria-label="YouTube" class="w-9 h-9 rounded-full bg-white/10 hover:bg-[#C98A82] flex items-center justify-center transition"><i class="fa-brands fa-youtube"></i></a>
              </div>
            </div>

            <div>
              <h4 class="font-serif-display text-lg font-bold text-white mb-4">Quick Links</h4>
              <ul class="space-y-2.5 text-sm text-[#E5D5C9]">
                <li><a href="/index.html" class="hover:text-[#E8B4B8] transition">Home</a></li>
                <li><a href="/about.html" class="hover:text-[#E8B4B8] transition">About Us</a></li>
                <li><a href="/cakes.html" class="hover:text-[#E8B4B8] transition">All Cakes</a></li>
                <li><a href="/blog.html" class="hover:text-[#E8B4B8] transition">Bakery Blog</a></li>
                <li><a href="/faq.html" class="hover:text-[#E8B4B8] transition">FAQs</a></li>
                <li><a href="/contact.html" class="hover:text-[#E8B4B8] transition">Contact Us</a></li>
              </ul>
            </div>

            <div>
              <h4 class="font-serif-display text-lg font-bold text-white mb-4">Customer Care &amp; Legal</h4>
              <ul class="space-y-2.5 text-sm text-[#E5D5C9]">
                <li><a href="/my-orders.html" class="hover:text-[#E8B4B8] transition">Track My Orders</a></li>
                <li><a href="/profile.html" class="hover:text-[#E8B4B8] transition">My Profile &amp; Privacy</a></li>
                <li><a href="/terms.html" class="hover:text-[#E8B4B8] transition">Terms &amp; Conditions</a></li>
                <li><a href="/privacy.html" class="hover:text-[#E8B4B8] transition">Privacy Policy</a></li>
                <li><a href="/cookies.html" class="hover:text-[#E8B4B8] transition">Cookie Policy</a></li>
                <li><a href="/admin-login.html" class="hover:text-[#E8B4B8] transition">Admin Portal</a></li>
              </ul>
            </div>

            <div>
              <h4 class="font-serif-display text-lg font-bold text-white mb-4">Visit &amp; Contact</h4>
              <ul class="space-y-3 text-sm text-[#E5D5C9]">
                <li class="flex items-start gap-2.5"><i class="fa-solid fa-location-dot text-[#E8B4B8] mt-1"></i><span>42 Rose Gold Avenue, Bandra West, Mumbai 400050</span></li>
                <li class="flex items-center gap-2.5"><i class="fa-solid fa-phone text-[#E8B4B8]"></i><span>+91 98765 43210</span></li>
                <li class="flex items-center gap-2.5"><i class="fa-solid fa-envelope text-[#E8B4B8]"></i><span>hello@amcakes.in</span></li>
                <li class="flex items-center gap-2.5"><i class="fa-solid fa-clock text-[#E8B4B8]"></i><span>Daily: 8:00 AM – 11:30 PM</span></li>
              </ul>
            </div>
          </div>

          <div class="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-[#CBB5A6] gap-3">
            <p>&copy; ${new Date().getFullYear()} AM Cakes. All rights reserved.</p>
            <button onclick="AM.openCookieModal()" class="underline hover:text-white">Manage Cookie Preferences</button>
          </div>
        </div>
      </footer>
    `;
  },

  async loadSession() {
    try {
      const data = await this.api('/api/auth/me');
      this.user = data.user;
      const authNav = document.getElementById('am-auth-nav');
      const authMobile = document.getElementById('am-auth-mobile');

      if (this.user) {
        if (authNav) {
          authNav.innerHTML = `
            <a href="/profile.html" class="text-sm font-medium text-[#3E2312] hover:text-[#A66A62] flex items-center gap-1.5 px-2">
              <i class="fa-solid fa-circle-user text-[#C98A82] text-lg"></i>
              <span>${this.user.full_name.split(' ')[0]}</span>
            </a>
            <button onclick="AM.logout()" class="text-xs font-semibold border border-[#E6D6CC] hover:bg-[#F9E2E2] text-[#3E2312] px-3 py-2 rounded-full transition">Logout</button>
          `;
        }
        if (authMobile) {
          authMobile.innerHTML = `
            <a href="/profile.html" class="flex-1 text-center border border-[#3E2312] text-[#3E2312] text-sm font-semibold py-2 rounded-xl">Profile</a>
            <button onclick="AM.logout()" class="flex-1 text-center btn-primary text-sm font-semibold py-2 rounded-xl">Logout</button>
          `;
        }
        const cartRes = await this.api('/api/cart').catch(() => ({ totalQuantity: 0 }));
        this.updateCartBadge(cartRes.totalQuantity || 0);
      }
    } catch (_) {}
  },

  async logout() {
    await this.api('/api/auth/logout', { method: 'POST' });
    this.toast('Logged out successfully.', 'info');
    setTimeout(() => (window.location.href = '/index.html'), 600);
  },

  initCookieConsent() {
    const saved = localStorage.getItem('am_cookie_consent');
    if (!saved) {
      const banner = document.createElement('div');
      banner.id = 'am-cookie-banner';
      banner.className = 'fixed bottom-4 left-4 right-4 md:left-6 md:right-auto md:max-w-lg z-50 bg-[#FFFDF9] border border-[#E6D6CC] rounded-2xl p-5 shadow-2xl fade-in-up';
      banner.innerHTML = `
        <div class="flex items-start gap-3">
          <i class="fa-solid fa-cookie-bite text-2xl text-[#C98A82] mt-0.5"></i>
          <div>
            <h4 class="font-serif-display font-bold text-[#3E2312] text-base">We Value Your Privacy</h4>
            <p class="text-xs text-[#7C665B] mt-1 leading-relaxed">
              AM Cakes uses essential cookies for your shopping cart and session. Optional analytics/marketing cookies are only loaded with your consent.
              <a href="/cookies.html" class="underline text-[#A66A62]">Cookie Policy</a>
            </p>
            <div class="flex flex-wrap gap-2 mt-3">
              <button onclick="AM.saveCookieConsent({functional:1,analytics:1,marketing:1,status:'accept_all'})" class="btn-primary text-xs font-semibold px-4 py-2 rounded-xl">Accept All</button>
              <button onclick="AM.saveCookieConsent({functional:0,analytics:0,marketing:0,status:'essential_only'})" class="border border-[#3E2312] text-[#3E2312] text-xs font-semibold px-4 py-2 rounded-xl hover:bg-[#F7EFE8]">Reject Non-Essential</button>
              <button onclick="AM.openCookieModal()" class="text-xs font-semibold text-[#A66A62] px-2 py-2 hover:underline">Customize</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(banner);
    }
  },

  openCookieModal() {
    let modal = document.getElementById('am-cookie-modal');
    if (modal) modal.remove();
    const current = JSON.parse(localStorage.getItem('am_cookie_consent') || '{"functional":0,"analytics":0,"marketing":0}');
    modal = document.createElement('div');
    modal.id = 'am-cookie-modal';
    modal.className = 'fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-[#FFFDF9] max-w-md w-full rounded-2xl p-6 shadow-2xl border border-[#EFE2D8]">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-serif-display text-xl font-bold text-[#3E2312]">Cookie Preferences</h3>
          <button onclick="document.getElementById('am-cookie-modal').remove()" class="text-stone-500 text-lg"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="space-y-3 text-sm">
          <div class="flex items-center justify-between p-3 bg-[#F7EFE8] rounded-xl">
            <div><p class="font-semibold text-[#3E2312]">Essential Cookies</p><p class="text-xs text-[#7C665B]">Required for login &amp; cart</p></div>
            <span class="text-xs font-bold text-emerald-700">Always Active</span>
          </div>
          <label class="flex items-center justify-between p-3 border border-[#EFE2D8] rounded-xl cursor-pointer">
            <div><p class="font-semibold text-[#3E2312]">Functional Cookies</p><p class="text-xs text-[#7C665B]">Remember preferences</p></div>
            <input type="checkbox" id="ck-func" ${current.functional ? 'checked' : ''} class="w-4 h-4 accent-[#C98A82]"/>
          </label>
          <label class="flex items-center justify-between p-3 border border-[#EFE2D8] rounded-xl cursor-pointer">
            <div><p class="font-semibold text-[#3E2312]">Analytics Cookies</p><p class="text-xs text-[#7C665B]">Help us improve AM Cakes</p></div>
            <input type="checkbox" id="ck-ana" ${current.analytics ? 'checked' : ''} class="w-4 h-4 accent-[#C98A82]"/>
          </label>
          <label class="flex items-center justify-between p-3 border border-[#EFE2D8] rounded-xl cursor-pointer">
            <div><p class="font-semibold text-[#3E2312]">Marketing Cookies</p><p class="text-xs text-[#7C665B]">Personalized cake offers</p></div>
            <input type="checkbox" id="ck-mkt" ${current.marketing ? 'checked' : ''} class="w-4 h-4 accent-[#C98A82]"/>
          </label>
        </div>
        <div class="mt-5 flex gap-2">
          <button onclick="AM.saveCookieConsent({functional:document.getElementById('ck-func').checked?1:0, analytics:document.getElementById('ck-ana').checked?1:0, marketing:document.getElementById('ck-mkt').checked?1:0, status:'custom'})"
                  class="flex-1 btn-primary py-2.5 rounded-xl text-sm font-semibold">Save Preferences</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  async saveCookieConsent({ functional, analytics, marketing, status }) {
    const payload = { functional, analytics, marketing, consent_status: status };
    localStorage.setItem('am_cookie_consent', JSON.stringify(payload));
    document.getElementById('am-cookie-banner')?.remove();
    document.getElementById('am-cookie-modal')?.remove();
    try {
      await this.api('/api/cookies/consent', { method: 'POST', body: payload });
    } catch (_) {}
    this.toast('Privacy preferences saved.', 'info');
  },

  initRevealObserver() {
    const els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visible');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    els.forEach((el) => io.observe(el));
  }
};

document.addEventListener('DOMContentLoaded', () => {
  AM.injectNavbar();
  AM.injectFooter();
  AM.loadSession();
  AM.initCookieConsent();
  AM.initRevealObserver();

  const loader = document.getElementById('am-page-loader');
  if (loader) {
    setTimeout(() => loader.classList.add('hidden-loader'), 220);
  }
});
