// Cakes Catalog Filtering, Sorting, Searching & Cake Details Page Logic

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('cakes-grid')) {
    initCakesCatalog();
  }
  if (document.getElementById('cake-detail-container')) {
    initCakeDetails();
  }
});

async function initCakesCatalog() {
  const params = new URLSearchParams(window.location.search);
  const searchEl = document.getElementById('filter-search');
  const catEl = document.getElementById('filter-category');
  const priceEl = document.getElementById('filter-price');
  const ratingEl = document.getElementById('filter-rating');
  const sortEl = document.getElementById('filter-sort');
  const tagEl = document.getElementById('filter-tag');

  // Load categories
  try {
    const { categories } = await AM.api('/api/categories');
    categories.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.slug;
      opt.textContent = `${c.name} (${c.cake_count})`;
      catEl.appendChild(opt);
    });
  } catch (_) {}

  // Pre-fill from URL params
  if (params.get('search')) searchEl.value = params.get('search');
  if (params.get('category')) catEl.value = params.get('category');
  if (params.get('sort')) sortEl.value = params.get('sort');
  if (params.get('tag')) tagEl.value = params.get('tag');

  const fetchAndRender = async () => {
    const grid = document.getElementById('cakes-grid');
    const countEl = document.getElementById('cakes-count');
    grid.innerHTML = Array(8)
      .fill('<div class="h-96 rounded-2xl skeleton"></div>')
      .join('');

    const q = new URLSearchParams();
    if (searchEl.value.trim()) q.set('search', searchEl.value.trim());
    if (catEl.value && catEl.value !== 'all') q.set('category', catEl.value);
    if (priceEl.value) {
      const [minP, maxP] = priceEl.value.split('-');
      if (minP) q.set('minPrice', minP);
      if (maxP) q.set('maxPrice', maxP);
    }
    if (ratingEl.value) q.set('minRating', ratingEl.value);
    if (sortEl.value) q.set('sort', sortEl.value);
    if (tagEl.value === 'bestseller') q.set('bestseller', '1');
    if (tagEl.value === 'new') q.set('newArrival', '1');
    if (tagEl.value === 'featured') q.set('featured', '1');

    try {
      const { cakes, count } = await AM.api(`/api/cakes?${q.toString()}`);
      countEl.textContent = `Showing ${count} delicious cake${count === 1 ? '' : 's'}`;
      if (!cakes.length) {
        grid.innerHTML = `
          <div class="col-span-full text-center py-16 bg-[#F7EFE8] rounded-2xl">
            <i class="fa-solid fa-cake-candles text-4xl text-[#C98A82] mb-3"></i>
            <h3 class="font-serif-display text-2xl font-bold text-[#3E2312]">No Cakes Found</h3>
            <p class="text-sm text-[#7C665B] mt-1">Try clearing filters or searching for another flavour.</p>
            <button onclick="resetCakeFilters()" class="btn-primary mt-4 px-6 py-2.5 rounded-xl text-sm font-semibold">Reset Filters</button>
          </div>
        `;
        return;
      }
      grid.innerHTML = cakes.map((c) => AM.renderCakeCard(c)).join('');
    } catch (err) {
      grid.innerHTML = `<p class="col-span-full text-center text-rose-600">${err.message}</p>`;
    }
  };

  window.resetCakeFilters = () => {
    searchEl.value = '';
    catEl.value = 'all';
    priceEl.value = '';
    ratingEl.value = '';
    sortEl.value = '';
    tagEl.value = '';
    fetchAndRender();
  };

  let debounceTimer;
  searchEl.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(fetchAndRender, 300);
  });
  [catEl, priceEl, ratingEl, sortEl, tagEl].forEach((el) => el.addEventListener('change', fetchAndRender));

  fetchAndRender();
}

async function initCakeDetails() {
  const params = new URLSearchParams(window.location.search);
  const key = params.get('slug') || params.get('id') || '1';
  const container = document.getElementById('cake-detail-container');

  try {
    const { cake, reviews, related } = await AM.api(`/api/cakes/${encodeURIComponent(key)}`);
    document.title = `${cake.name} | Order Online at AM Cakes`;

    // Inject Product JSON-LD
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org/',
      '@type': 'Product',
      name: cake.name,
      image: cake.image_url,
      description: cake.full_description,
      brand: { '@type': 'Brand', name: 'AM Cakes' },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: cake.rating,
        reviewCount: cake.review_count
      },
      offers: {
        '@type': 'Offer',
        priceCurrency: 'INR',
        price: cake.price,
        availability: cake.is_available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
      }
    });
    document.head.appendChild(ld);

    const flavoursList = (cake.flavours || 'Classic').split(',').map((f) => f.trim());
    const minDate = new Date().toISOString().slice(0, 10);

    container.innerHTML = `
      <nav class="text-xs text-[#7C665B] mb-6 flex items-center gap-2">
        <a href="/index.html" class="hover:text-[#3E2312]">Home</a> /
        <a href="/cakes.html" class="hover:text-[#3E2312]">Cakes</a> /
        <a href="/cakes.html?category=${encodeURIComponent(cake.category_slug)}" class="hover:text-[#3E2312]">${cake.category_name}</a> /
        <span class="text-[#3E2312] font-semibold">${cake.name}</span>
      </nav>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
        <div class="bg-white rounded-3xl overflow-hidden border border-[#EFE2D8] shadow-sm">
          <img src="${cake.image_url}" alt="${cake.name}" onerror="AM.imgFallback(this)" class="w-full h-[440px] object-cover"/>
        </div>

        <div class="space-y-5">
          <div class="flex items-center gap-3">
            <span class="bg-[#F9E2E2] text-[#3E2312] text-xs font-semibold px-3 py-1 rounded-full">${cake.category_name}</span>
            <span class="text-sm font-semibold text-amber-600 flex items-center gap-1">
              <i class="fa-solid fa-star"></i> ${Number(cake.rating).toFixed(1)} (${cake.review_count} reviews)
            </span>
          </div>

          <h1 class="font-serif-display text-3xl sm:text-4xl font-bold text-[#3E2312]">${cake.name}</h1>

          <div class="flex items-baseline gap-3">
            <span id="detail-price" class="text-3xl font-bold text-[#3E2312]">${AM.formatINR(cake.price)}</span>
            ${cake.original_price > cake.price ? `<span id="detail-orig" class="text-lg text-stone-400 line-through">${AM.formatINR(cake.original_price)}</span>` : ''}
            <span class="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-full">100% Freshly Baked</span>
          </div>

          <p class="text-sm text-[#5C473C] leading-relaxed">${cake.full_description}</p>

          <div class="bg-[#F7EFE8] rounded-2xl p-4 text-xs text-[#5C473C]">
            <strong class="text-[#3E2312]">Key Ingredients:</strong> ${cake.ingredients}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Select Weight</label>
              <select id="detail-weight" class="w-full border border-[#E6D6CC] rounded-xl px-3.5 py-2.5 text-sm bg-white">
                <option value="500g">500g (Serves 4-6)</option>
                <option value="1kg">1kg (Serves 8-12)</option>
                <option value="1.5kg">1.5kg (Serves 14-18)</option>
                <option value="2kg">2kg (Serves 20-25)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Select Flavour</label>
              <select id="detail-flavour" class="w-full border border-[#E6D6CC] rounded-xl px-3.5 py-2.5 text-sm bg-white">
                ${flavoursList.map((f) => `<option value="${f}">${f}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Preference</label>
              <select id="detail-egg" class="w-full border border-[#E6D6CC] rounded-xl px-3.5 py-2.5 text-sm bg-white">
                <option value="Eggless">100% Eggless</option>
                <option value="With Egg">With Egg</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Delivery Date</label>
              <input type="date" id="detail-date" min="${minDate}" value="${minDate}"
                     class="w-full border border-[#E6D6CC] rounded-xl px-3.5 py-2.5 text-sm bg-white"/>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Quantity</label>
              <div class="flex items-center border border-[#E6D6CC] rounded-xl bg-white overflow-hidden">
                <button type="button" onclick="const q=document.getElementById('detail-qty'); if(q.value>1) q.value--;" class="px-3.5 py-2.5 hover:bg-[#F7EFE8]">-</button>
                <input id="detail-qty" type="number" min="1" max="20" value="1" class="w-full text-center text-sm font-semibold focus:outline-none"/>
                <button type="button" onclick="const q=document.getElementById('detail-qty'); if(q.value<20) q.value++;" class="px-3.5 py-2.5 hover:bg-[#F7EFE8]">+</button>
              </div>
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Special Message on Cake (Optional)</label>
              <input id="detail-msg" type="text" maxlength="60" placeholder="e.g., Happy Birthday Aarav!"
                     class="w-full border border-[#E6D6CC] rounded-xl px-3.5 py-2.5 text-sm bg-white"/>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row gap-3 pt-2">
            <button id="detail-add-btn" class="flex-1 btn-rose py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2">
              <i class="fa-solid fa-cart-plus"></i> Add to Cart
            </button>
            <button id="detail-buy-btn" class="flex-1 btn-primary py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2">
              <i class="fa-solid fa-bolt"></i> Buy Now
            </button>
          </div>
        </div>
      </div>

      <!-- Reviews Section -->
      <section class="mt-16 pt-12 border-t border-[#EFE2D8]">
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-10">
          <div class="bg-[#F7EFE8] p-6 rounded-2xl">
            <h3 class="font-serif-display text-xl font-bold text-[#3E2312] mb-3">Write a Review</h3>
            <form id="review-form" class="space-y-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Rating</label>
                <select id="rev-rating" class="w-full border border-[#E6D6CC] rounded-xl px-3 py-2 text-sm bg-white">
                  <option value="5">★★★★★ (5/5)</option>
                  <option value="4">★★★★☆ (4/5)</option>
                  <option value="3">★★★☆☆ (3/5)</option>
                  <option value="2">★★☆☆☆ (2/5)</option>
                  <option value="1">★☆☆☆☆ (1/5)</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Your Review</label>
                <textarea id="rev-comment" rows="3" required placeholder="Share your experience..."
                          class="w-full border border-[#E6D6CC] rounded-xl px-3 py-2 text-sm bg-white"></textarea>
              </div>
              <button type="submit" class="w-full btn-primary py-2.5 rounded-xl text-sm font-semibold">Submit Review</button>
            </form>
          </div>

          <div class="lg:col-span-2 space-y-4">
            <h3 class="font-serif-display text-2xl font-bold text-[#3E2312]">Customer Reviews (${reviews.length})</h3>
            ${
              reviews.length
                ? reviews
                    .map(
                      (r) => `
                  <div class="bg-white p-5 rounded-2xl border border-[#EFE2D8]">
                    <div class="flex items-center justify-between">
                      <strong class="text-sm text-[#3E2312]">${r.customer_name}</strong>
                      <span class="text-amber-500 text-xs">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
                    </div>
                    <p class="text-sm text-[#5C473C] mt-2">${r.comment}</p>
                  </div>`
                    )
                    .join('')
                : '<p class="text-sm text-[#7C665B]">Be the first to review this delicious cake!</p>'
            }
          </div>
        </div>
      </section>

      <!-- Related Cakes -->
      ${
        related.length
          ? `<section class="mt-16">
              <h2 class="font-serif-display text-2xl font-bold text-[#3E2312] mb-6">You May Also Love</h2>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                ${related.map((c) => AM.renderCakeCard(c)).join('')}
              </div>
            </section>`
          : ''
      }
    `;

    // Weight change price update
    document.getElementById('detail-weight').addEventListener('change', (e) => {
      document.getElementById('detail-price').textContent = AM.formatINR(AM.getWeightPrice(cake.price, e.target.value));
    });

    const addHandler = async (goCheckout) => {
      if (!AM.user) {
        AM.toast('Please sign in to order cakes.', 'info');
        setTimeout(() => (window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.href)}`), 700);
        return;
      }
      try {
        const res = await AM.api('/api/cart/add', {
          method: 'POST',
          body: {
            cake_id: cake.id,
            weight: document.getElementById('detail-weight').value,
            flavour: document.getElementById('detail-flavour').value,
            egg_type: document.getElementById('detail-egg').value,
            quantity: Number(document.getElementById('detail-qty').value) || 1,
            cake_message: document.getElementById('detail-msg').value.trim(),
            delivery_date: document.getElementById('detail-date').value
          }
        });
        AM.updateCartBadge(res.cart.totalQuantity, true);
        AM.toast(res.message, 'success');
        if (goCheckout) window.location.href = '/checkout.html';
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    };

    document.getElementById('detail-add-btn').addEventListener('click', () => addHandler(false));
    document.getElementById('detail-buy-btn').addEventListener('click', () => addHandler(true));

    document.getElementById('review-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!AM.user) {
        AM.toast('Please sign in to post a review.', 'info');
        return;
      }
      try {
        await AM.api(`/api/cakes/${cake.id}/reviews`, {
          method: 'POST',
          body: {
            rating: document.getElementById('rev-rating').value,
            comment: document.getElementById('rev-comment').value
          }
        });
        AM.toast('Review submitted!', 'success');
        setTimeout(() => location.reload(), 700);
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="text-center py-20"><h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Cake Not Found</h2><a href="/cakes.html" class="btn-primary inline-block mt-4 px-6 py-3 rounded-xl text-sm">Browse All Cakes</a></div>`;
  }
}
