// Admin login client — authenticates exclusively via Cloudflare Pages Functions (/api/auth/*).

const LEGACY_SENSITIVE_KEYS = [
  'cvAdminPassword',
  'githubToken',
  'cvGitHubToken',
  'cvAdminSession',
  'cvData'
];

function clearLegacySecrets() {
  LEGACY_SENSITIVE_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  });
}

function showBanner(id, message) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!message) {
    el.textContent = '';
    el.classList.add('is-hidden');
    return;
  }
  el.textContent = message;
  el.classList.remove('is-hidden');
}

async function checkExistingSession() {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (!res.ok) return false;
    const payload = await res.json();
    if (payload && payload.ok && payload.data && payload.data.authenticated) {
      window.location.replace('./admin.html');
      return true;
    }
  } catch {
    // Stay on login page if session check fails
  }
  return false;
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  showBanner('login-error', '');

  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const submitBtn = document.getElementById('login-submit');

  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) {
    showBanner('login-error', '請輸入帳號與密碼。');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = '驗證中...';
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-CV-Admin-CSRF': '1'
      },
      body: JSON.stringify({ username, password })
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (res.ok && payload && payload.ok) {
      window.location.replace('./admin.html');
      return;
    }

    if (res.status === 401) {
      showBanner('login-error', '帳號或密碼錯誤，請確認後重試。');
    } else if (res.status === 429) {
      const retryAfter = res.headers.get('Retry-After');
      const hint = retryAfter ? `請於 ${retryAfter} 秒後再試。` : '嘗試次數過多，請稍後再試。';
      showBanner('login-error', `登入頻率受限：${hint}`);
    } else if (res.status === 503) {
      showBanner('login-error', '後台環境變數尚未完成設定（503），請檢查 Cloudflare Pages Secrets。');
    } else {
      const msg = payload?.error?.message || `登入失敗（HTTP ${res.status}），請稍後再試。`;
      showBanner('login-error', msg);
    }
  } catch {
    showBanner('login-error', '無法連線至認證伺服器，請檢查網路或稍後重試。');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = '安全登入';
    }
  }
}

async function bootstrap() {
  clearLegacySecrets();

  const params = new URLSearchParams(window.location.search);
  if (params.get('reason') === 'session_expired') {
    showBanner('login-notice', '登入階段已逾時，您未發佈的本地草稿已安全保留，請重新登入繼續作業。');
  }

  const alreadyLoggedIn = await checkExistingSession();
  if (alreadyLoggedIn) return;

  const form = document.getElementById('login-form');
  if (form) {
    form.addEventListener('submit', handleLoginSubmit);
  }
}

bootstrap();
