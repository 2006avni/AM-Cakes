// Admin Login & Dashboard Logic

document.addEventListener('DOMContentLoaded', () => {
  const adminLoginForm = document.getElementById('admin-login-form');
  if (adminLoginForm) {
    adminLoginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await AM.api('/api/admin/login', {
          method: 'POST',
          body: {
            email: document.getElementById('adm-email').value.trim(),
            password: document.getElementById('adm-password').value
          }
        });
        AM.toast('Admin login successful!', 'success');
        setTimeout(() => (window.location.href = '/admin.html'), 600);
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    });
  }

  if (document.getElementById('admin-dashboard')) {
    initAdminDashboard();
  }
});

async function initAdminDashboard() {
  try {
    const me = await AM.api('/api/admin/me');
    if (!me.admin) {
      window.location.href = '/admin-login.html';
      return;
    }
    document.getElementById('admin-name').textContent = me.admin.email;
    loadAdminStats();
    loadAdminCakes();
    loadAdminOrders();
    loadAdminUsers();
    loadAdminBlogs();
    loadAdminCoupons();
    loadAdminMessages();
    loadAdminCategories();
  } catch (err) {
    window.location.href = '/admin-login.html';
  }
}

function switchAdminTab(tabName) {
  document.querySelectorAll('.admin-tab-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById(`tab-${tabName}`).classList.remove('hidden');
  document.querySelectorAll('.admin-tab-btn').forEach((b) => {
    b.classList.remove('bg-[#3E2312]', 'text-white');
    b.classList.add('bg-white', 'text-[#3E2312]');
  });
  const activeBtn = document.querySelector(`[data-tab="${tabName}"]`);
  if (activeBtn) {
    activeBtn.classList.add('bg-[#3E2312]', 'text-white');
    activeBtn.classList.remove('bg-white', 'text-[#3E2312]');
  }
}

async function adminLogout() {
  await AM.api('/api/admin/logout', { method: 'POST' });
  window.location.href = '/admin-login.html';
}

async function loadAdminStats() {
  const { stats, recentOrders } = await AM.api('/api/admin/stats');
  document.getElementById('stat-users').textContent = stats.totalUsers;
  document.getElementById('stat-cakes').textContent = stats.totalCakes;
  document.getElementById('stat-orders').textContent = stats.totalOrders;
  document.getElementById('stat-revenue').textContent = AM.formatINR(stats.totalRevenue);
  document.getElementById('stat-pending').textContent = stats.pendingOrders;
  document.getElementById('stat-completed').textContent = stats.completedOrders;

  document.getElementById('recent-orders-body').innerHTML = recentOrders.length
    ? recentOrders
        .map(
          (o) => `
      <tr class="border-b border-[#F7EFE8]">
        <td class="py-3 font-mono text-xs font-bold">${o.order_number}</td>
        <td class="py-3 text-sm">${o.customer_name}</td>
        <td class="py-3 text-sm font-semibold">${AM.formatINR(o.total_amount)}</td>
        <td class="py-3 text-xs">${o.order_status}</td>
        <td class="py-3 text-xs">${o.delivery_date}</td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="py-4 text-center text-stone-500">No orders yet.</td></tr>';
}

async function loadAdminCategories() {
  const { categories } = await AM.api('/api/categories');
  const sel = document.getElementById('cake-cat-select');
  if (sel) {
    sel.innerHTML = categories.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  }
}

async function loadAdminCakes() {
  const { cakes } = await AM.api('/api/admin/cakes');
  document.getElementById('admin-cakes-body').innerHTML = cakes
    .map(
      (c) => `
    <tr class="border-b border-[#F7EFE8]">
      <td class="py-3 flex items-center gap-3">
        <img src="${c.image_url}" onerror="AM.imgFallback(this)" class="w-10 h-10 rounded-lg object-cover"/>
        <span class="font-semibold text-sm">${c.name}</span>
      </td>
      <td class="py-3 text-xs">${c.category_name}</td>
      <td class="py-3 text-sm font-semibold">${AM.formatINR(c.price)}</td>
      <td class="py-3 text-xs">${c.is_available ? '<span class="text-emerald-700 font-semibold">Available</span>' : '<span class="text-rose-600">Hidden</span>'}</td>
      <td class="py-3 text-right space-x-2">
        <button onclick="toggleCakeAvail(${c.id}, ${c.is_available ? 0 : 1})" class="text-xs border px-2.5 py-1 rounded-lg hover:bg-[#F7EFE8]">${c.is_available ? 'Disable' : 'Enable'}</button>
        <button onclick="deleteAdminCake(${c.id})" class="text-xs text-rose-600 border border-rose-200 px-2.5 py-1 rounded-lg hover:bg-rose-50">Delete</button>
      </td>
    </tr>`
    )
    .join('');
}

async function submitNewCake(e) {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await AM.api('/api/admin/cakes', { method: 'POST', body: fd });
    AM.toast('Cake added!', 'success');
    e.target.reset();
    loadAdminCakes();
    loadAdminStats();
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function toggleCakeAvail(id, next) {
  await AM.api(`/api/admin/cakes/${id}`, { method: 'PUT', body: { is_available: next } });
  AM.toast('Cake availability updated.', 'info');
  loadAdminCakes();
}

async function deleteAdminCake(id) {
  if (!confirm('Delete this cake?')) return;
  await AM.api(`/api/admin/cakes/${id}`, { method: 'DELETE' });
  AM.toast('Cake deleted.', 'info');
  loadAdminCakes();
  loadAdminStats();
}

async function loadAdminOrders() {
  const { orders } = await AM.api('/api/admin/orders');
  const statuses = ['Pending', 'Confirmed', 'Preparing', 'Out for Delivery', 'Delivered', 'Cancelled'];
  document.getElementById('admin-orders-body').innerHTML = orders.length
    ? orders
        .map(
          (o) => `
      <tr class="border-b border-[#F7EFE8]">
        <td class="py-3 font-mono text-xs font-bold">${o.order_number}</td>
        <td class="py-3 text-xs"><strong>${o.customer_name}</strong><br/>${o.phone}<br/>${o.city}</td>
        <td class="py-3 text-sm font-semibold">${AM.formatINR(o.total_amount)}<br/><span class="text-xs font-normal">${o.payment_method} (${o.payment_status})</span></td>
        <td class="py-3">
          <select onchange="updateOrderStatus(${o.id}, this.value)" class="text-xs border rounded-lg px-2 py-1 bg-white">
            ${statuses.map((s) => `<option value="${s}" ${o.order_status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="4" class="py-4 text-center text-stone-500">No orders yet.</td></tr>';
}

async function updateOrderStatus(id, status) {
  await AM.api(`/api/admin/orders/${id}/status`, { method: 'PUT', body: { order_status: status } });
  AM.toast('Order status updated!', 'success');
  loadAdminStats();
}

async function loadAdminUsers(search = '') {
  const { users } = await AM.api(`/api/admin/users${search ? `?search=${encodeURIComponent(search)}` : ''}`);
  document.getElementById('admin-users-body').innerHTML = users.length
    ? users
        .map(
          (u) => `
      <tr class="border-b border-[#F7EFE8]">
        <td class="py-3 text-sm font-semibold">${u.full_name}</td>
        <td class="py-3 text-xs">${u.email}</td>
        <td class="py-3 text-xs">${u.phone}</td>
        <td class="py-3 text-xs">${u.is_active ? '<span class="text-emerald-700">Active</span>' : '<span class="text-rose-600">Suspended</span>'}</td>
        <td class="py-3 text-right">
          <button onclick="toggleUser(${u.id})" class="text-xs border px-3 py-1 rounded-lg">${u.is_active ? 'Suspend' : 'Activate'}</button>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="py-4 text-center text-stone-500">No users found.</td></tr>';
}

async function toggleUser(id) {
  await AM.api(`/api/admin/users/${id}/toggle`, { method: 'PUT' });
  loadAdminUsers();
}

async function loadAdminBlogs() {
  const { blogs } = await AM.api('/api/admin/blogs');
  document.getElementById('admin-blogs-body').innerHTML = blogs
    .map(
      (b) => `
    <tr class="border-b border-[#F7EFE8]">
      <td class="py-3 text-sm font-semibold">${b.title}</td>
      <td class="py-3 text-xs">${b.is_published ? 'Published' : 'Draft'}</td>
      <td class="py-3 text-right">
        <button onclick="toggleBlog(${b.id}, ${b.is_published ? 0 : 1})" class="text-xs border px-2.5 py-1 rounded-lg mr-2">${b.is_published ? 'Unpublish' : 'Publish'}</button>
        <button onclick="deleteBlog(${b.id})" class="text-xs text-rose-600 border border-rose-200 px-2.5 py-1 rounded-lg">Delete</button>
      </td>
    </tr>`
    )
    .join('');
}

async function submitNewBlog(e) {
  e.preventDefault();
  const body = {
    title: document.getElementById('blog-title').value,
    meta_description: document.getElementById('blog-meta').value,
    keywords: document.getElementById('blog-keywords').value,
    excerpt: document.getElementById('blog-excerpt').value,
    content: document.getElementById('blog-content').value
  };
  await AM.api('/api/admin/blogs', { method: 'POST', body });
  AM.toast('Blog post published!', 'success');
  e.target.reset();
  loadAdminBlogs();
}

async function toggleBlog(id, next) {
  await AM.api(`/api/admin/blogs/${id}`, { method: 'PUT', body: { is_published: next } });
  loadAdminBlogs();
}

async function deleteBlog(id) {
  if (!confirm('Delete this blog post?')) return;
  await AM.api(`/api/admin/blogs/${id}`, { method: 'DELETE' });
  loadAdminBlogs();
}

async function loadAdminCoupons() {
  const { coupons } = await AM.api('/api/admin/coupons');
  document.getElementById('admin-coupons-body').innerHTML = coupons
    .map(
      (c) => `
    <tr class="border-b border-[#F7EFE8]">
      <td class="py-3 font-mono font-bold text-sm">${c.code}</td>
      <td class="py-3 text-sm">${c.discount_percent}% (Max ₹${c.max_discount})</td>
      <td class="py-3 text-xs">${c.expiry_date}</td>
      <td class="py-3 text-xs">${c.is_active ? 'Active' : 'Inactive'}</td>
      <td class="py-3 text-right">
        <button onclick="toggleCoupon(${c.id})" class="text-xs border px-2.5 py-1 rounded-lg mr-2">${c.is_active ? 'Deactivate' : 'Activate'}</button>
        <button onclick="deleteCoupon(${c.id})" class="text-xs text-rose-600 border border-rose-200 px-2.5 py-1 rounded-lg">Delete</button>
      </td>
    </tr>`
    )
    .join('');
}

async function submitNewCoupon(e) {
  e.preventDefault();
  try {
    await AM.api('/api/admin/coupons', {
      method: 'POST',
      body: {
        code: document.getElementById('cp-code').value,
        discount_percent: document.getElementById('cp-pct').value,
        max_discount: document.getElementById('cp-max').value,
        min_order_amount: document.getElementById('cp-min').value,
        expiry_date: document.getElementById('cp-exp').value
      }
    });
    AM.toast('Coupon created!', 'success');
    e.target.reset();
    loadAdminCoupons();
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function toggleCoupon(id) {
  await AM.api(`/api/admin/coupons/${id}`, { method: 'PUT' });
  loadAdminCoupons();
}

async function deleteCoupon(id) {
  await AM.api(`/api/admin/coupons/${id}`, { method: 'DELETE' });
  loadAdminCoupons();
}

async function loadAdminMessages() {
  const { messages } = await AM.api('/api/admin/messages');
  document.getElementById('admin-messages-body').innerHTML = messages.length
    ? messages
        .map(
          (m) => `
      <tr class="border-b border-[#F7EFE8]">
        <td class="py-3 text-xs"><strong>${m.name}</strong><br/>${m.email}<br/>${m.phone}</td>
        <td class="py-3 text-xs font-semibold">${m.subject}</td>
        <td class="py-3 text-xs">${m.message}</td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="3" class="py-4 text-center text-stone-500">No contact enquiries yet.</td></tr>';
}

async function changeAdminPassword(e) {
  e.preventDefault();
  try {
    await AM.api('/api/admin/change-password', {
      method: 'PUT',
      body: {
        current_password: document.getElementById('adm-curr-pw').value,
        new_password: document.getElementById('adm-new-pw').value
      }
    });
    AM.toast('Admin password updated!', 'success');
    e.target.reset();
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}
