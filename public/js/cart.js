// Shopping Cart Page Logic

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('cart-container')) {
    loadCartPage();
  }
});

async function loadCartPage() {
  const container = document.getElementById('cart-container');
  try {
    const me = await AM.api('/api/auth/me');
    if (!me.user) {
      container.innerHTML = `
        <div class="text-center py-16 bg-[#F7EFE8] rounded-3xl p-8">
          <i class="fa-solid fa-bag-shopping text-5xl text-[#C98A82] mb-4"></i>
          <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Sign In to View Your Cart</h2>
          <p class="text-sm text-[#7C665B] mt-2">Your saved cakes and coupons are synced securely to your AM Cakes account.</p>
          <a href="/login.html?redirect=/cart.html" class="btn-primary inline-block mt-6 px-8 py-3 rounded-xl text-sm font-semibold">Login Now</a>
        </div>`;
      return;
    }

    const cart = await AM.api('/api/cart');
    AM.updateCartBadge(cart.totalQuantity);
    renderCart(cart);
  } catch (err) {
    container.innerHTML = `<p class="text-center text-rose-600 py-10">${err.message}</p>`;
  }
}

function renderCart(cart) {
  const container = document.getElementById('cart-container');
  if (!cart.items.length) {
    container.innerHTML = `
      <div class="text-center py-16 bg-[#F7EFE8] rounded-3xl p-8">
        <i class="fa-solid fa-cake-candles text-5xl text-[#C98A82] mb-4"></i>
        <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Your Cart is Empty</h2>
        <p class="text-sm text-[#7C665B] mt-2">Explore our 50+ handcrafted cakes and make every celebration sweeter!</p>
        <a href="/cakes.html" class="btn-primary inline-block mt-6 px-8 py-3 rounded-xl text-sm font-semibold">Explore Cakes</a>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
      <div class="lg:col-span-2 space-y-4">
        ${cart.items
          .map(
            (item) => `
          <div class="bg-white border border-[#EFE2D8] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-center">
            <img src="${item.cake_image}" alt="${item.cake_name}" onerror="AM.imgFallback(this)"
                 class="w-28 h-28 rounded-xl object-cover shrink-0"/>
            <div class="flex-1 w-full">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <a href="/cake-details.html?slug=${encodeURIComponent(item.cake_slug)}" class="font-serif-display text-lg font-bold text-[#3E2312] hover:text-[#A66A62]">${item.cake_name}</a>
                  <p class="text-xs text-[#7C665B] mt-0.5">${item.flavour} &bull; ${item.egg_type}</p>
                  ${item.cake_message ? `<p class="text-xs text-[#A66A62] mt-1"><i class="fa-solid fa-pen-fancy mr-1"></i>"${item.cake_message}"</p>` : ''}
                </div>
                <button onclick="removeCartItem(${item.id})" class="text-stone-400 hover:text-rose-600 transition" title="Remove item">
                  <i class="fa-solid fa-trash-can"></i>
                </button>
              </div>

              <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <select onchange="updateCartItem(${item.id}, ${item.quantity}, this.value)"
                          class="text-xs border border-[#E6D6CC] rounded-lg px-2.5 py-1.5 bg-[#FFFDF9]">
                    ${['500g', '1kg', '1.5kg', '2kg']
                      .map((w) => `<option value="${w}" ${item.weight === w ? 'selected' : ''}>${w}</option>`)
                      .join('')}
                  </select>

                  <div class="flex items-center border border-[#E6D6CC] rounded-lg overflow-hidden">
                    <button onclick="updateCartItem(${item.id}, ${item.quantity - 1}, '${item.weight}')" class="px-2.5 py-1 hover:bg-[#F7EFE8] text-sm">-</button>
                    <span class="px-3 text-sm font-semibold">${item.quantity}</span>
                    <button onclick="updateCartItem(${item.id}, ${item.quantity + 1}, '${item.weight}')" class="px-2.5 py-1 hover:bg-[#F7EFE8] text-sm">+</button>
                  </div>
                </div>
                <div class="text-right">
                  <p class="text-xs text-[#7C665B]">${AM.formatINR(item.unit_price)} each</p>
                  <p class="text-base font-bold text-[#3E2312]">${AM.formatINR(item.unit_price * item.quantity)}</p>
                </div>
              </div>
            </div>
          </div>`
          )
          .join('')}
      </div>

      <div class="bg-white border border-[#EFE2D8] rounded-2xl p-6 shadow-sm space-y-5">
        <h3 class="font-serif-display text-xl font-bold text-[#3E2312]">Order Summary</h3>

        <div class="space-y-2.5 text-sm border-b border-[#EFE2D8] pb-4">
          <div class="flex justify-between">
            <span class="text-[#7C665B]">Items (${cart.totalQuantity})</span>
            <span class="font-semibold">${AM.formatINR(cart.subtotal)}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-[#7C665B]">Delivery Charge</span>
            <span class="font-semibold ${cart.deliveryCharge === 0 ? 'text-emerald-700' : ''}">${cart.deliveryCharge === 0 ? 'FREE' : AM.formatINR(cart.deliveryCharge)}</span>
          </div>
          ${
            cart.discountAmount > 0
              ? `<div class="flex justify-between text-emerald-700">
                  <span>Coupon (${cart.couponCode})</span>
                  <span>-${AM.formatINR(cart.discountAmount)}</span>
                 </div>`
              : ''
          }
        </div>

        <div class="flex justify-between items-center text-lg font-bold text-[#3E2312]">
          <span>Total Amount</span>
          <span>${AM.formatINR(cart.finalAmount)}</span>
        </div>

        <!-- Coupon Form -->
        <div>
          <label class="block text-xs font-semibold text-[#3E2312] mb-1.5">Have a Coupon Code? (Try SWEET10)</label>
          <div class="flex gap-2">
            <input id="coupon-input" type="text" value="${cart.couponCode || ''}" placeholder="Enter code"
                   class="flex-1 border border-[#E6D6CC] rounded-xl px-3 py-2 text-sm uppercase focus:outline-none focus:border-[#C98A82]"/>
            ${
              cart.couponCode
                ? `<button onclick="removeCoupon()" class="border border-rose-300 text-rose-600 px-3 py-2 rounded-xl text-xs font-semibold">Remove</button>`
                : `<button onclick="applyCoupon()" class="btn-rose px-4 py-2 rounded-xl text-xs font-semibold">Apply</button>`
            }
          </div>
        </div>

        <a href="/checkout.html" class="block w-full text-center btn-primary py-3.5 rounded-xl font-semibold text-sm">
          Proceed to Checkout <i class="fa-solid fa-arrow-right ml-1.5"></i>
        </a>
      </div>
    </div>
  `;
}

async function updateCartItem(itemId, quantity, weight) {
  try {
    const res = await AM.api(`/api/cart/item/${itemId}`, { method: 'PUT', body: { quantity, weight } });
    AM.updateCartBadge(res.cart.totalQuantity);
    renderCart(res.cart);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function removeCartItem(itemId) {
  try {
    const res = await AM.api(`/api/cart/item/${itemId}`, { method: 'DELETE' });
    AM.updateCartBadge(res.cart.totalQuantity);
    AM.toast('Item removed.', 'info');
    renderCart(res.cart);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function applyCoupon() {
  const code = document.getElementById('coupon-input').value.trim();
  if (!code) return;
  try {
    const res = await AM.api('/api/cart/apply-coupon', { method: 'POST', body: { code } });
    AM.toast(res.message, 'success');
    renderCart(res.cart);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function removeCoupon() {
  try {
    const res = await AM.api('/api/cart/coupon', { method: 'DELETE' });
    AM.toast('Coupon removed.', 'info');
    renderCart(res.cart);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}
