// Checkout & Payment Page Logic

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('checkout-form')) {
    initCheckoutPage();
  }
  if (document.getElementById('payment-container')) {
    initPaymentPage();
  }
});

async function initCheckoutPage() {
  try {
    const me = await AM.api('/api/auth/me');
    if (!me.user) {
      window.location.href = '/login.html?redirect=/checkout.html';
      return;
    }

    const cart = await AM.api('/api/cart');
    if (!cart.items.length) {
      AM.toast('Your cart is empty.', 'info');
      window.location.href = '/cakes.html';
      return;
    }

    // Pre-fill user info
    document.getElementById('chk-name').value = me.user.full_name || '';
    document.getElementById('chk-email').value = me.user.email || '';
    document.getElementById('chk-phone').value = me.user.phone || '';
    document.getElementById('chk-address').value = me.user.address || '';

    const minDate = new Date().toISOString().slice(0, 10);
    const dateInput = document.getElementById('chk-date');
    dateInput.min = minDate;
    dateInput.value = minDate;

    // Render order summary
    const summaryEl = document.getElementById('checkout-summary');
    summaryEl.innerHTML = `
      <h3 class="font-serif-display text-xl font-bold text-[#3E2312] mb-4">Order Summary</h3>
      <div class="space-y-3 max-h-64 overflow-y-auto pr-1 border-b border-[#EFE2D8] pb-4">
        ${cart.items
          .map(
            (i) => `
          <div class="flex items-center gap-3 text-sm">
            <img src="${i.cake_image}" alt="${i.cake_name}" onerror="AM.imgFallback(this)" class="w-12 h-12 rounded-lg object-cover"/>
            <div class="flex-1 min-w-0">
              <p class="font-semibold text-[#3E2312] truncate">${i.cake_name}</p>
              <p class="text-xs text-[#7C665B]">${i.weight} &times; ${i.quantity}</p>
            </div>
            <span class="font-semibold">${AM.formatINR(i.unit_price * i.quantity)}</span>
          </div>`
          )
          .join('')}
      </div>
      <div class="space-y-2 text-sm py-4 border-b border-[#EFE2D8]">
        <div class="flex justify-between"><span class="text-[#7C665B]">Subtotal</span><span>${AM.formatINR(cart.subtotal)}</span></div>
        <div class="flex justify-between"><span class="text-[#7C665B]">Delivery</span><span>${cart.deliveryCharge === 0 ? 'FREE' : AM.formatINR(cart.deliveryCharge)}</span></div>
        ${cart.discountAmount > 0 ? `<div class="flex justify-between text-emerald-700"><span>Discount (${cart.couponCode})</span><span>-${AM.formatINR(cart.discountAmount)}</span></div>` : ''}
      </div>
      <div class="flex justify-between text-lg font-bold text-[#3E2312] pt-4">
        <span>Total Payable</span>
        <span>${AM.formatINR(cart.finalAmount)}</span>
      </div>
    `;

    document.getElementById('checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Processing Order...';

      const payment_method = document.querySelector('input[name="payment_method"]:checked')?.value || 'COD';
      const payload = {
        customer_name: document.getElementById('chk-name').value.trim(),
        email: document.getElementById('chk-email').value.trim(),
        phone: document.getElementById('chk-phone').value.trim(),
        address: document.getElementById('chk-address').value.trim(),
        city: document.getElementById('chk-city').value.trim(),
        state: document.getElementById('chk-state').value.trim(),
        pincode: document.getElementById('chk-pincode').value.trim(),
        delivery_date: document.getElementById('chk-date').value,
        delivery_time: document.getElementById('chk-time').value,
        special_instructions: document.getElementById('chk-notes').value.trim(),
        payment_method
      };

      try {
        const res = await AM.api('/api/orders', { method: 'POST', body: payload });
        if (payment_method === 'COD') {
          AM.updateCartBadge(0);
          window.location.href = `/payment.html?orderId=${res.order.id}&status=confirmed`;
        } else {
          window.location.href = `/payment.html?orderId=${res.order.id}`;
        }
      } catch (err) {
        AM.toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Place Order & Continue';
      }
    });
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function initPaymentPage() {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('orderId');
  const container = document.getElementById('payment-container');

  if (!orderId) {
    container.innerHTML = `<div class="text-center py-12"><p>No order specified.</p><a href="/my-orders.html" class="btn-primary inline-block mt-4 px-6 py-2.5 rounded-xl text-sm">View My Orders</a></div>`;
    return;
  }

  try {
    const { order } = await AM.api(`/api/orders/${orderId}`);

    if (order.payment_method === 'COD' || order.payment_status === 'Paid') {
      renderOrderReceipt(container, order);
      return;
    }

    if (order.payment_method === 'UPI') {
      container.innerHTML = `
        <div class="max-w-lg mx-auto bg-white border border-[#EFE2D8] rounded-3xl p-8 shadow-sm text-center space-y-5">
          <div class="w-16 h-16 mx-auto rounded-full bg-[#F9E2E2] flex items-center justify-center text-[#3E2312] text-2xl">
            <i class="fa-solid fa-qrcode"></i>
          </div>
          <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Complete UPI Payment</h2>
          <p class="text-sm text-[#7C665B]">Order <strong>${order.order_number}</strong> &bull; Amount: <strong class="text-[#3E2312]">${AM.formatINR(order.total_amount)}</strong></p>

          <div class="bg-[#F7EFE8] rounded-2xl p-5 text-sm space-y-2">
            <p class="font-semibold text-[#3E2312]">UPI ID: <span class="text-[#A66A62]">amcakes@upi</span></p>
            <p class="text-xs text-[#7C665B]">Scan or pay using Google Pay, PhonePe, Paytm, or BHIM UPI and enter your UPI Reference / UTR below.</p>
          </div>

          <input id="upi-ref-input" type="text" placeholder="Enter 12-digit UPI Ref / UTR (e.g., 412345678901)"
                 class="w-full border border-[#E6D6CC] rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#C98A82]"/>

          <button onclick="completeSimulatedPayment(${order.id}, true)" class="w-full btn-primary py-3.5 rounded-xl font-semibold text-sm">
            Confirm UPI Payment
          </button>
        </div>
      `;
      return;
    }

    // Razorpay Flow
    container.innerHTML = `
      <div class="max-w-lg mx-auto bg-white border border-[#EFE2D8] rounded-3xl p-8 shadow-sm text-center space-y-5">
        <div class="w-16 h-16 mx-auto rounded-full bg-[#F9E2E2] flex items-center justify-center text-[#3E2312] text-2xl">
          <i class="fa-solid fa-shield-halved"></i>
        </div>
        <h2 class="font-serif-display text-2xl font-bold text-[#3E2312]">Razorpay Secure Checkout</h2>
        <p class="text-sm text-[#7C665B]">Order <strong>${order.order_number}</strong></p>
        <p class="text-3xl font-bold text-[#3E2312]">${AM.formatINR(order.total_amount)}</p>
        <button id="rzp-pay-btn" class="w-full btn-primary py-3.5 rounded-xl font-semibold text-sm">
          Pay Now with Razorpay
        </button>
        <p class="text-xs text-[#7C665B]">Test mode enabled. No real money is charged.</p>
      </div>
    `;

    document.getElementById('rzp-pay-btn').addEventListener('click', async () => {
      try {
        const rzpData = await AM.api('/api/payments/razorpay/create-order', {
          method: 'POST',
          body: { order_id: order.id }
        });

        if (rzpData.testMode || typeof Razorpay === 'undefined') {
          await completeSimulatedPayment(order.id, true, rzpData.razorpayOrderId);
          return;
        }

        const rzp = new Razorpay({
          key: rzpData.keyId,
          amount: rzpData.amount,
          currency: rzpData.currency,
          name: 'AM Cakes',
          description: `Order ${rzpData.orderNumber}`,
          order_id: rzpData.razorpayOrderId,
          prefill: { name: order.customer_name, email: order.email, contact: order.phone },
          theme: { color: '#3E2312' },
          handler: async (response) => {
            await AM.api('/api/payments/razorpay/verify', {
              method: 'POST',
              body: {
                order_id: order.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                test_mode: false
              }
            });
            AM.updateCartBadge(0);
            location.reload();
          }
        });
        rzp.open();
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<p class="text-center text-rose-600 py-10">${err.message}</p>`;
  }
}

async function completeSimulatedPayment(orderId, testMode = true, rzpOrderId = '') {
  const upiRef = document.getElementById('upi-ref-input')?.value.trim();
  try {
    await AM.api('/api/payments/razorpay/verify', {
      method: 'POST',
      body: {
        order_id: orderId,
        razorpay_order_id: rzpOrderId,
        upi_ref: upiRef || `UPI_TEST_${Date.now()}`,
        test_mode: testMode
      }
    });
    AM.updateCartBadge(0);
    AM.toast('Payment successful! Order confirmed.', 'success');
    setTimeout(() => location.reload(), 600);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

function renderOrderReceipt(container, order) {
  container.innerHTML = `
    <div class="max-w-2xl mx-auto bg-white border border-[#EFE2D8] rounded-3xl p-8 shadow-sm space-y-6">
      <div class="text-center border-b border-[#EFE2D8] pb-6">
        <div class="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-3xl mb-3">
          <i class="fa-solid fa-circle-check"></i>
        </div>
        <h1 class="font-serif-display text-3xl font-bold text-[#3E2312]">Order Confirmed!</h1>
        <p class="text-sm text-[#7C665B] mt-1">Thank you for celebrating with AM Cakes. Your order receipt is below.</p>
        <span class="inline-block mt-3 bg-[#F7EFE8] text-[#3E2312] font-mono text-sm font-bold px-4 py-1.5 rounded-full">
          ${order.order_number}
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div class="bg-[#FFFDF9] p-4 rounded-2xl border border-[#EFE2D8]">
          <p class="text-xs text-[#7C665B] font-semibold uppercase mb-1">Delivery Address</p>
          <p class="font-semibold text-[#3E2312]">${order.customer_name}</p>
          <p class="text-[#5C473C]">${order.address}, ${order.city}, ${order.state} - ${order.pincode}</p>
          <p class="text-[#5C473C] mt-1"><i class="fa-solid fa-phone mr-1"></i>${order.phone}</p>
        </div>
        <div class="bg-[#FFFDF9] p-4 rounded-2xl border border-[#EFE2D8]">
          <p class="text-xs text-[#7C665B] font-semibold uppercase mb-1">Schedule &amp; Payment</p>
          <p><strong>Date:</strong> ${order.delivery_date}</p>
          <p><strong>Slot:</strong> ${order.delivery_time}</p>
          <p><strong>Method:</strong> ${order.payment_method} (${order.payment_status})</p>
          <p><strong>Status:</strong> <span class="text-emerald-700 font-semibold">${order.order_status}</span></p>
        </div>
      </div>

      <div class="space-y-3">
        <h3 class="font-serif-display text-lg font-bold text-[#3E2312]">Items Ordered</h3>
        ${order.items
          .map(
            (i) => `
          <div class="flex items-center justify-between text-sm border-b border-[#F7EFE8] pb-2">
            <div>
              <p class="font-semibold text-[#3E2312]">${i.cake_name} (${i.weight}) &times; ${i.quantity}</p>
              <p class="text-xs text-[#7C665B]">${i.flavour} &bull; ${i.egg_type} ${i.cake_message ? `&bull; "${i.cake_message}"` : ''}</p>
            </div>
            <span class="font-bold">${AM.formatINR(i.total_price)}</span>
          </div>`
          )
          .join('')}
      </div>

      <div class="bg-[#F7EFE8] rounded-2xl p-4 space-y-1.5 text-sm">
        <div class="flex justify-between"><span>Subtotal</span><span>${AM.formatINR(order.subtotal)}</span></div>
        <div class="flex justify-between"><span>Delivery</span><span>${order.delivery_charge === 0 ? 'FREE' : AM.formatINR(order.delivery_charge)}</span></div>
        ${order.discount_amount > 0 ? `<div class="flex justify-between text-emerald-700"><span>Discount</span><span>-${AM.formatINR(order.discount_amount)}</span></div>` : ''}
        <div class="flex justify-between font-bold text-base text-[#3E2312] pt-1 border-t border-[#E6D6CC]"><span>Total Paid / Payable</span><span>${AM.formatINR(order.total_amount)}</span></div>
      </div>

      <div class="flex flex-wrap gap-3 justify-center pt-2">
        <button onclick="window.print()" class="border border-[#3E2312] text-[#3E2312] px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-[#F7EFE8]">
          <i class="fa-solid fa-print mr-1.5"></i>Print Receipt
        </button>
        <a href="/my-orders.html" class="btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold">View My Orders</a>
      </div>
    </div>
  `;
}
