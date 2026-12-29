// Customer Login, Register, Profile & GDPR Privacy Actions

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const btn = loginForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Signing in...';
      try {
        await AM.api('/api/auth/login', { method: 'POST', body: { email, password } });
        AM.toast('Welcome back to AM Cakes!', 'success');
        const params = new URLSearchParams(window.location.search);
        const redirect = params.get('redirect') || '/index.html';
        setTimeout(() => (window.location.href = redirect), 700);
      } catch (err) {
        AM.toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Sign In';
      }
    });
  }

  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = {
        full_name: document.getElementById('reg-name').value.trim(),
        email: document.getElementById('reg-email').value.trim(),
        phone: document.getElementById('reg-phone').value.trim(),
        address: document.getElementById('reg-address').value.trim(),
        password: document.getElementById('reg-password').value,
        confirm_password: document.getElementById('reg-confirm').value
      };
      const btn = registerForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Creating Account...';
      try {
        await AM.api('/api/auth/register', { method: 'POST', body });
        AM.toast('Account created! Welcome to AM Cakes.', 'success');
        setTimeout(() => (window.location.href = '/index.html'), 800);
      } catch (err) {
        AM.toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Create Account';
      }
    });
  }

  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
    initProfilePage();
  }
});

async function initProfilePage() {
  try {
    const res = await AM.api('/api/auth/me');
    if (!res.user) {
      window.location.href = '/login.html?redirect=/profile.html';
      return;
    }
    document.getElementById('prof-name').value = res.user.full_name;
    document.getElementById('prof-email').value = res.user.email;
    document.getElementById('prof-phone').value = res.user.phone;
    document.getElementById('prof-address').value = res.user.address;

    document.getElementById('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await AM.api('/api/auth/profile', {
          method: 'PUT',
          body: {
            full_name: document.getElementById('prof-name').value,
            phone: document.getElementById('prof-phone').value,
            address: document.getElementById('prof-address').value
          }
        });
        AM.toast('Profile updated successfully!', 'success');
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    });

    document.getElementById('password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await AM.api('/api/auth/change-password', {
          method: 'PUT',
          body: {
            current_password: document.getElementById('curr-pass').value,
            new_password: document.getElementById('new-pass').value
          }
        });
        AM.toast('Password updated!', 'success');
        e.target.reset();
      } catch (err) {
        AM.toast(err.message, 'error');
      }
    });
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function downloadMyData() {
  try {
    const data = await AM.api('/api/gdpr/my-data');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'am-cakes-my-data.json';
    a.click();
    URL.revokeObjectURL(url);
    AM.toast('Your personal data export is ready.', 'success');
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}

async function deleteMyAccount() {
  if (!confirm('Are you sure you want to permanently delete your AM Cakes account and all personal data? This cannot be undone.')) {
    return;
  }
  try {
    await AM.api('/api/gdpr/delete-account', { method: 'DELETE' });
    AM.toast('Account deleted permanently.', 'info');
    setTimeout(() => (window.location.href = '/index.html'), 1000);
  } catch (err) {
    AM.toast(err.message, 'error');
  }
}
