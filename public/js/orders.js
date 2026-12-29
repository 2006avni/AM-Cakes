// My Orders Page Logic

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('orders-list')) {
    loadMyOrders();
  }
});

const STATUS_BADGES = {
  Pending: 'bg-amber-100 text-amber-800',
  Confirmed: 'bg-sky-100 text-sky-800',
  Preparing: 'bg-purple-100 text-purple-800',
  'Out for Delivery': 'bg-indigo-100 text-indigo-800',
  Delivered: 'bg-emerald-100 text-emerald-800',
  Cancelled: 'bg-rose-100 text-rose-800'
};

async function loadMyOrders() {
  const container = document.getElementById('orders-list');
  try {
    const me = await AM.api('/api/auth/me');
    if (!me.user) {
      container.innerHTML = `
        <div class="text-center py-16 bg-[#F7EFE8] rounded-3xl p-8">
          <i class="fa-solid fa-box-open text-5xl text-[#C98A82] mb-4"></i>
          <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Sign In to Track Orders</h2>
          <a href="/login.html?redirect=/my-orders.html" class="btn-primary inline-block mt-6 px-8 py-3 rounded-xl text-sm font-semibold">Login Now</a>
        </div>`;
      return;
    }

    const { orders } = await AM.api('/api/orders');
    if (!orders.length) {
      container.innerHTML = `
        <div class="text-center py-16 bg-[#F7EFE8] rounded-3xl p-8">
          <i class="fa-solid fa-cake-candles text-5xl text-[#C98A82] mb-4"></i>
          <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">No Orders Yet</h2>
          <p class="text-sm text-[#7C665B] mt-2">Order your first handcrafted cake from AM Cakes today!</p>
          <a href="/cakes.html" class="btn-primary inline-block mt-6 px-8 py-3 rounded-xl text-sm font-semibold">Explore Cakes</a>
        </div>`;
      return;
    }

    container.innerHTML = orders
      .map((o) => {
        const badge = STATUS_BADGES[o.order_status] || 'bg-stone-100 text-stone-800';
        const canCancel = ['Pending', 'Confirmed'].includes(o.order_status);
        return `
        <div class="bg-white border border-[#EFE2D8] rounded-2xl p-5 sm:p-6 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#F7EFE8] pb-4">
            <div>
              <span class="font-mono font-bold text-[#3E2312]">${o.order_number}</span>
              <p class="text-xs text-[#7C665B]">Ordered on ${new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })} &bull; Delivery: <strong>${o.delivery_date}</strong> (${o.delivery_time})</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-semibold px-3 py-1 rounded-full ${badge}">${o.order_status}</span>
              <span class="text-xs font-medium px-3 py-1 rounded-full bg-[#F7EFE8] text-[#3E2312]">${o.payment_method} (${o.payment_status})</span>
            </div>
          </div>

          <div class="py-4 space-y-3">
            ${o.items
              .map(
                (i) => `
              <div class="flex items-center gap-4">
                <img src="${i.cake_image}" alt="${i.cake_name}" onerror="AM.imgFallback(this)" class="w-16 h-16 rounded-xl object-cover"/>
                <div class="flex-1">
                  <p class="font-serif-display font-bold text-[#3E2312]">${i.cake_name}</p>
                  <p class="text-xs text-[#7C665B]">${i.weight} &bull; ${i.flavour} &bull; ${i.egg_type} &bull; Qty: ${i.quantity}</p>
                </div>
                <span class="font-semibold text-sm">${AM.formatINR(i.total_price)}</span>
              </div>`
              )
              .join('')}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#F7EFE8]">
            <div class="text-sm">
              <span class="text-[#7C665B]">Total:</span>
              <strong class="text-lg text-[#3E2312] ml-1">${AM.formatINR(o.total_amount)}</strong>
            </div>
            <div class="flex gap-2">
              <a href="/payment.html?orderId=${o.id}" class="border border-[#3E2312] text-[#3E2312] text-xs font-semibold px-4 py-2 rounded-xl hover:bg-[#F7EFE8]">
                View Receipt
              </a>
              ${
                canCancel
                  ? `<button onclick="cancelMyOrder(${o.id})" class="border border-rose-300 text-rose-600 text-xs font-semibold px-4 py-2 rounded-xl hover:bg-rose-50">
                      Cancel Order
                    </button>`
                  : ''
              }
            </div>
          </div>
        </div>`;
      })
      .join('');
  } catch (err) {
    container.innerHTML = `<p class="text-center text-rose-600">${err.message}</p>`;
  }
}

async function cancelMyOrder(orderId) {
  if (!confirm('Are you sure you want to cancel this order?')) return;
  try {
    const res = await AM.api(`/api/orders/${orderId}/cancel`, { method: 'PUT' });
    AM.toast(res.message, 'info');
    loadMyOrders();
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}
