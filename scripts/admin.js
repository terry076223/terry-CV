// Admin dashboard controller — /api/auth/*, /api/cv, /api/media/sign + Cloudinary direct upload.
// Zero hardcoded credentials, zero localStorage PAT, pure DOM APIs.

const DRAFT_KEY = 'cv_admin_draft_v2';
const LEGACY_SENSITIVE_KEYS = [
  'cvAdminPassword',
  'githubToken',
  'cvGitHubToken',
  'cvAdminSession',
  'cvData'
];

const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const BARE_SOCIAL_RE = /^https?:\/\/(www\.)?(github|linkedin)\.com\/?$/i;
const SAFE_RELATIVE_ASSET_RE = /^\.\/assets\/images\/[a-zA-Z0-9._-]+$/;
const VALID_LEVEL_KEYS = ['proficient', 'advanced', 'intermediate', 'beginner', 'familiar'];
const LEGACY_LEVEL_TO_KEY = {
  '熟練': 'proficient',
  '精通': 'proficient',
  '進階': 'advanced',
  '中等': 'intermediate',
  '入門': 'beginner',
  '基礎': 'familiar',
  '剛接觸': 'familiar'
};

const adminState = {
  baseSha: '',
  latestConflictSha: '',
  dirty: false,
  savedAt: '',
  editLang: 'zh-TW',
  remoteCv: null,
  remoteSha: '',
  cv: null
};

// --- Security Hygiene & Normalization ---

function clearLegacySecrets() {
  LEGACY_SENSITIVE_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  });
}

function sanitizeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned || BARE_SOCIAL_RE.test(cleaned)) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' || BARE_SOCIAL_RE.test(parsed.href)) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function sanitizeImageUrl(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned || cleaned.includes('..')) return '';
  if (SAFE_RELATIVE_ASSET_RE.test(cleaned)) return cleaned;
  if (/^assets\/images\/[a-zA-Z0-9._-]+$/.test(cleaned)) return `./${cleaned}`;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function toLoc(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return {
      'zh-TW': typeof val['zh-TW'] === 'string' ? val['zh-TW'].trim() : '',
      en: typeof val.en === 'string' ? val.en.trim() : ''
    };
  }
  return { 'zh-TW': typeof val === 'string' ? val.trim() : '', en: '' };
}

function normalizeImageObj(raw, legacyPath = '') {
  if (raw && typeof raw === 'object') {
    return {
      url: sanitizeImageUrl(raw.url || ''),
      publicId: typeof raw.publicId === 'string' ? raw.publicId.trim() : '',
      alt: toLoc(raw.alt)
    };
  }
  return {
    url: sanitizeImageUrl(legacyPath || ''),
    publicId: '',
    alt: { 'zh-TW': '', en: '' }
  };
}

function normalizeCvData(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawProfile = src.profile && typeof src.profile === 'object' ? src.profile : {};
  const rawPos = rawProfile.positioning && typeof rawProfile.positioning === 'object' ? rawProfile.positioning : {};
  const rawBridge = rawPos.secondaryBridge && typeof rawPos.secondaryBridge === 'object' ? rawPos.secondaryBridge : {};
  const rawContact = rawProfile.contact && typeof rawProfile.contact === 'object' ? rawProfile.contact : {};

  let github = sanitizeHttpsUrl(rawContact.github || '');
  let linkedin = sanitizeHttpsUrl(rawContact.linkedin || '');
  if (!github && !linkedin && Array.isArray(rawProfile.links)) {
    const gh = rawProfile.links.find((l) => String(l.label || '').toLowerCase().includes('github'));
    const li = rawProfile.links.find((l) => String(l.label || '').toLowerCase().includes('linkedin'));
    github = sanitizeHttpsUrl(gh?.href || '');
    linkedin = sanitizeHttpsUrl(li?.href || '');
  }

  const profile = {
    name: toLoc(rawProfile.name),
    initials: typeof rawProfile.initials === 'string' && rawProfile.initials.trim()
      ? rawProfile.initials.trim().slice(0, 3).toUpperCase()
      : 'TL',
    location: toLoc(rawProfile.location),
    avatar: normalizeImageObj(rawProfile.avatar, rawProfile.avatarPath || ''),
    positioning: {
      primaryTrack: rawPos.primaryTrack === 'data-bi' ? 'data-bi' : 'fullstack-ai',
      primaryBadge: toLoc(rawPos.primaryBadge),
      headline: toLoc(rawPos.headline || rawProfile.title),
      heroSummary: toLoc(rawPos.heroSummary || rawProfile.heroDescription),
      secondaryTrack: rawPos.secondaryTrack === 'fullstack-ai' ? 'fullstack-ai' : 'data-bi',
      secondaryBridge: {
        label: toLoc(rawBridge.label),
        summary: toLoc(rawBridge.summary),
        targetAnchor: typeof rawBridge.targetAnchor === 'string' && rawBridge.targetAnchor.startsWith('#')
          ? rawBridge.targetAnchor
          : '#experience'
      },
      metrics: (Array.isArray(rawPos.metrics) ? rawPos.metrics : []).map((m, i) => ({
        id: m.id || `m-${i + 1}`,
        value: toLoc(m.value),
        label: toLoc(m.label)
      }))
    },
    about: toLoc(rawProfile.about || rawProfile.aboutDescription),
    contact: {
      email: typeof (rawContact.email || rawProfile.email) === 'string'
        ? (rawContact.email || rawProfile.email).trim()
        : '',
      github,
      linkedin
    }
  };

  const projects = (Array.isArray(src.projects) ? src.projects : []).map((p, idx) => ({
    id: p.id || crypto.randomUUID(),
    featured: Boolean(p.featured),
    order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx + 1,
    track: p.track === 'data-bi' ? 'data-bi' : 'fullstack-ai',
    name: toLoc(p.name),
    summary: toLoc(p.summary || p.desc),
    highlights: (Array.isArray(p.highlights) ? p.highlights : []).map((h) => toLoc(h)).filter((h) => h['zh-TW'] || h.en),
    tech: Array.isArray(p.tech)
      ? p.tech.map((x) => String(x || '').trim()).filter(Boolean)
      : String(p.tech || '').split(/[/,]/).map((x) => x.trim()).filter(Boolean),
    linkStatus: ['live', 'repo', 'private', 'pending'].includes(p.linkStatus) ? p.linkStatus : 'pending',
    linkUrl: sanitizeHttpsUrl(p.linkUrl || p.link || ''),
    image: normalizeImageObj(p.image, p.photoPath || '')
  }));

  const experience = (Array.isArray(src.experience) ? src.experience : []).map((e, idx) => ({
    id: e.id || crypto.randomUUID(),
    type: String(e.type || 'Work').toLowerCase() === 'education' ? 'Education' : 'Work',
    startDate: typeof e.startDate === 'string' ? e.startDate.trim() : '',
    endDate: typeof e.endDate === 'string' ? e.endDate.trim() : '',
    isCurrent: Boolean(e.isCurrent),
    periodNote: toLoc(e.periodNote || e.period),
    company: toLoc(e.company),
    role: toLoc(e.role),
    summary: toLoc(e.summary),
    highlights: (Array.isArray(e.highlights) ? e.highlights : []).map((h) => toLoc(h)).filter((h) => h['zh-TW'] || h.en),
    order: Number.isFinite(Number(e.order)) ? Number(e.order) : idx + 1
  }));

  const skills = (Array.isArray(src.skills) ? src.skills : []).map((s, idx) => ({
    id: s.id || crypto.randomUUID(),
    track: s.track === 'data-bi' ? 'data-bi' : 'fullstack-ai',
    order: Number.isFinite(Number(s.order)) ? Number(s.order) : idx + 1,
    name: toLoc(s.name),
    items: (Array.isArray(s.items) ? s.items : []).map((item) => {
      const key = VALID_LEVEL_KEYS.includes(item.levelKey)
        ? item.levelKey
        : (LEGACY_LEVEL_TO_KEY[item.level] || 'intermediate');
      return { name: String(item.name || '').trim(), levelKey: key };
    }).filter((item) => item.name)
  }));

  const normCred = (list) =>
    (Array.isArray(list) ? list : []).map((c) => ({
      id: c.id || crypto.randomUUID(),
      name: toLoc(c.name),
      issuer: toLoc(c.issuer),
      year: String(c.year || '').trim(),
      link: sanitizeHttpsUrl(c.link || ''),
      desc: toLoc(c.desc),
      image: normalizeImageObj(c.image, c.photoPath || '')
    }));

  const rawSeo = src.seo && typeof src.seo === 'object' ? src.seo : {};
  return {
    schemaVersion: 2,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
    defaultLocale: 'zh-TW',
    supportedLocales: ['zh-TW', 'en'],
    seo: {
      siteTitle: toLoc(rawSeo.siteTitle || profile.name),
      description: toLoc(rawSeo.description || profile.positioning.heroSummary),
      ogImage: sanitizeImageUrl(rawSeo.ogImage || '')
    },
    profile,
    projects,
    experience,
    skills,
    certificates: normCred(src.certificates),
    awards: normCred(src.awards),
    courses: normCred(src.courses)
  };
}

// --- API Helpers ---

async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    headers['X-CV-Admin-CSRF'] = '1';
  }

  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  return { status: res.status, ok: res.ok, headers: res.headers, payload };
}

function redirectToLoginSessionExpired() {
  persistDraft();
  window.location.replace('./login.html?reason=session_expired');
}

// --- Draft Storage ---

function persistDraft() {
  if (!adminState.cv) return;
  adminState.savedAt = new Date().toISOString();
  const draft = {
    baseSha: adminState.baseSha,
    dirty: adminState.dirty,
    savedAt: adminState.savedAt,
    cv: adminState.cv
  };
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch (err) {
    console.error('Failed to persist draft:', err);
  }
  updatePublishBar();
}

function readStoredDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.cv) return null;
    return parsed;
  } catch {
    return null;
  }
}

function markDirty(feedbackMsg = '已暫存至本地草稿，請按上方「發佈至正式站」同步上線。') {
  adminState.dirty = true;
  adminState.cv.updatedAt = new Date().toISOString();
  persistDraft();
  showPublishFeedback('banner-info', feedbackMsg);
}

function updatePublishBar() {
  const badge = document.getElementById('draft-status-badge');
  const shaEl = document.getElementById('draft-sha');
  const savedEl = document.getElementById('draft-saved-at');

  if (badge) {
    badge.textContent = adminState.dirty ? '有未發佈變更（本地草稿）' : '已與正式站同步';
    badge.className = adminState.dirty ? 'badge badge-warning' : 'badge badge-success';
  }
  if (shaEl) {
    shaEl.textContent = adminState.baseSha ? adminState.baseSha.slice(0, 10) : '—';
  }
  if (savedEl) {
    savedEl.textContent = adminState.savedAt
      ? `本地草稿時間：${new Date(adminState.savedAt).toLocaleTimeString()}`
      : '尚未修改';
  }
}

function showPublishFeedback(typeClass, message) {
  const el = document.getElementById('publish-feedback');
  if (!el) return;
  if (!message) {
    el.textContent = '';
    el.className = 'banner is-hidden';
    return;
  }
  el.textContent = message;
  el.className = `banner ${typeClass}`;
}

function downloadDraftBackup() {
  if (!adminState.cv) return;
  const blob = new Blob([JSON.stringify(adminState.cv, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cv-draft-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Publish & 409 Conflict Flow ---

async function publishCv(overrideSha = '') {
  if (!adminState.cv) return;
  const publishBtn = document.getElementById('publish-btn');
  const commitInput = document.getElementById('publish-commit-msg');
  const conflictBanner = document.getElementById('conflict-banner');

  const targetSha = overrideSha || adminState.baseSha;
  const commitMessage = (commitInput?.value || '').trim() || 'Update cv-data.json via Admin Portal';

  if (publishBtn) {
    publishBtn.disabled = true;
    publishBtn.textContent = '發佈中...';
  }

  try {
    const cleanCv = normalizeCvData(adminState.cv);
    cleanCv.updatedAt = new Date().toISOString();

    const { status, ok, payload } = await apiRequest('/api/cv', {
      method: 'PUT',
      body: {
        baseSha: targetSha,
        commitMessage,
        cv: cleanCv
      }
    });

    if (status === 401) {
      redirectToLoginSessionExpired();
      return;
    }

    if (status === 409) {
      const latestSha = payload?.error?.details?.latestSha || payload?.data?.latestSha || '';
      adminState.latestConflictSha = latestSha;
      const msgEl = document.getElementById('conflict-message');
      if (msgEl) {
        msgEl.textContent = latestSha
          ? `遠端 cv-data.json 已更新（最新 SHA：${latestSha.slice(0, 10)}）。您的本地草稿已完整保留，請選擇備份並載入最新版，或以最新 SHA 強制覆蓋發佈。`
          : '遠端 cv-data.json 已更新，您的本地草稿已完整保留。';
      }
      conflictBanner?.classList.remove('is-hidden');
      showPublishFeedback('banner-error', '發佈因版本衝突中止（409），請檢視上方衝突選項。');
      return;
    }

    if (ok && payload && payload.ok) {
      const newSha = payload.data?.newSha || targetSha;
      adminState.baseSha = newSha;
      adminState.remoteSha = newSha;
      adminState.latestConflictSha = '';
      adminState.dirty = false;
      adminState.cv = cleanCv;
      adminState.remoteCv = structuredClone(cleanCv);
      persistDraft();
      conflictBanner?.classList.add('is-hidden');
      const hint = payload.data?.deployHint || '已提交至 GitHub，Cloudflare Pages 約 30–90 秒完成正式站更新。';
      showPublishFeedback('banner-success', `發佈成功！${hint}`);
      if (commitInput) commitInput.value = '';
      return;
    }

    const errMsg = payload?.error?.message || `發佈失敗（HTTP ${status}）`;
    showPublishFeedback('banner-error', errMsg);
  } catch {
    showPublishFeedback('banner-error', '網路連線異常，發佈失敗。您的本地草稿已安全保留，請稍後重試。');
  } finally {
    if (publishBtn) {
      publishBtn.disabled = false;
      publishBtn.textContent = '發佈至正式站';
    }
  }
}

// --- Cloudinary Signed Direct Upload + Local Preview ---

function setPreviewImage(previewEl, src, altText, emptyText) {
  if (!previewEl) return;
  previewEl.replaceChildren();
  if (!src) {
    const span = document.createElement('span');
    span.className = 'preview-placeholder';
    span.textContent = emptyText;
    previewEl.appendChild(span);
    return;
  }
  const img = document.createElement('img');
  img.className = 'preview-img';
  img.src = src;
  img.alt = altText || 'Preview';
  previewEl.appendChild(img);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('無法讀取本機圖片預覽'));
    reader.readAsDataURL(file);
  });
}

function uploadWithXhr(uploadUrl, formData, progressEl) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.timeout = 30000;

    xhr.upload.onprogress = (event) => {
      if (progressEl && event.lengthComputable) {
        progressEl.value = Math.round((event.loaded / event.total) * 100);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed);
        } else {
          reject(new Error(parsed?.error?.message || `圖床上傳失敗（HTTP ${xhr.status}）`));
        }
      } catch {
        reject(new Error(`圖床回應格式異常（HTTP ${xhr.status}）`));
      }
    };

    xhr.onerror = () => reject(new Error('上傳至圖床時發生網路錯誤'));
    xhr.ontimeout = () => reject(new Error('圖片上傳逾時（30 秒），請重試'));
    xhr.send(formData);
  });
}

function bindMediaUploader(config) {
  const {
    category,
    fileInputId,
    buttonId,
    clearBtnId,
    urlInputId,
    publicIdInputId,
    previewId,
    progressId,
    statusId,
    emptyText,
    onCommitted
  } = config;

  const fileInput = document.getElementById(fileInputId);
  const uploadBtn = document.getElementById(buttonId);
  const clearBtn = document.getElementById(clearBtnId);
  const urlInput = document.getElementById(urlInputId);
  const publicIdInput = document.getElementById(publicIdInputId);
  const previewEl = document.getElementById(previewId);
  const progressEl = document.getElementById(progressId);
  const statusEl = document.getElementById(statusId);

  uploadBtn?.addEventListener('click', () => fileInput?.click());

  clearBtn?.addEventListener('click', () => {
    if (urlInput) urlInput.value = '';
    if (publicIdInput) publicIdInput.value = '';
    setPreviewImage(previewEl, '', '', emptyText);
    if (statusEl) statusEl.textContent = '已清除圖片參照（尚未發佈）。';
    if (typeof onCommitted === 'function') onCommitted('', '');
  });

  fileInput?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_MIME.includes(file.type)) {
      if (statusEl) statusEl.textContent = '格式不支援：僅允許 JPG、PNG 或 WebP 圖片。';
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      if (statusEl) statusEl.textContent = '檔案超過 5 MB 上限，請壓縮後再上傳。';
      return;
    }

    const prevUrl = urlInput?.value || '';
    const prevPublicId = publicIdInput?.value || '';

    try {
      const localDataUrl = await readFileAsDataUrl(file);
      setPreviewImage(previewEl, localDataUrl, file.name, emptyText);
      if (statusEl) statusEl.textContent = '正在取得安全上傳簽章...';
      if (progressEl) {
        progressEl.value = 5;
        progressEl.classList.remove('is-hidden');
      }

      const signRes = await apiRequest('/api/media/sign', {
        method: 'POST',
        body: {
          category,
          filename: file.name,
          mimeType: file.type,
          sizeBytes: file.size
        }
      });

      if (signRes.status === 401) {
        redirectToLoginSessionExpired();
        return;
      }
      if (!signRes.ok || !signRes.payload?.ok || !signRes.payload?.data) {
        throw new Error(signRes.payload?.error?.message || `簽章失敗（HTTP ${signRes.status}）`);
      }

      const signData = signRes.payload.data;
      const uploadUrl = signData.uploadUrl || `https://api.cloudinary.com/v1_1/${signData.cloudName}/image/upload`;
      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', String(signData.apiKey || ''));
      formData.append('timestamp', String(signData.timestamp || ''));
      formData.append('signature', String(signData.signature || ''));
      formData.append('folder', String(signData.folder || ''));
      formData.append('upload_preset', String(signData.uploadPreset || ''));

      if (statusEl) statusEl.textContent = '正在直傳圖片至 Cloudinary...';
      const uploaded = await uploadWithXhr(uploadUrl, formData, progressEl);
      const secureUrl = sanitizeImageUrl(uploaded.secure_url || '');
      if (!secureUrl) {
        throw new Error('回傳之 secure_url 未通過安全網域檢核');
      }

      const publicId = String(uploaded.public_id || '');
      if (urlInput) urlInput.value = secureUrl;
      if (publicIdInput) publicIdInput.value = publicId;
      setPreviewImage(previewEl, secureUrl, file.name, emptyText);
      if (statusEl) statusEl.textContent = '圖片上傳成功，已更新欄位（別忘了儲存表單並發佈至正式站）。';
      if (typeof onCommitted === 'function') onCommitted(secureUrl, publicId);
    } catch (err) {
      if (urlInput) urlInput.value = prevUrl;
      if (publicIdInput) publicIdInput.value = prevPublicId;
      setPreviewImage(previewEl, prevUrl, '', emptyText);
      if (statusEl) statusEl.textContent = `上傳失敗：${err.message || err}（已還原舊預覽，可重新選檔重試）。`;
    } finally {
      if (progressEl) {
        progressEl.value = 0;
        progressEl.classList.add('is-hidden');
      }
    }
  });
}

// --- Bilingual Language Switcher ---

function setGlobalEditLang(lang) {
  adminState.editLang = lang === 'en' ? 'en' : 'zh-TW';
  document.querySelectorAll('[data-global-lang]').forEach((btn) => {
    const active = btn.getAttribute('data-global-lang') === adminState.editLang;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-lang-pane]').forEach((pane) => {
    const active = pane.getAttribute('data-lang-pane') === adminState.editLang;
    pane.classList.toggle('is-active', active);
  });
}

// --- Helpers for Line Lists ---

function parseHighlightsPair(zhText, enText) {
  const zhLines = String(zhText || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const enLines = String(enText || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const max = Math.max(zhLines.length, enLines.length);
  const result = [];
  for (let i = 0; i < max; i += 1) {
    result.push({ 'zh-TW': zhLines[i] || '', en: enLines[i] || '' });
  }
  return result;
}

function joinHighlights(list, lang) {
  return (Array.isArray(list) ? list : []).map((h) => h?.[lang] || '').filter(Boolean).join('\n');
}

function setVal(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value ?? '';
}

function getVal(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

// --- Profile Form ---

function fillProfileForm() {
  const { profile, seo } = adminState.cv;
  setVal('profile-initials', profile.initials);
  setVal('profile-email', profile.contact.email);
  setVal('profile-github', profile.contact.github);
  setVal('profile-linkedin', profile.contact.linkedin);
  setVal('profile-primary-track', profile.positioning.primaryTrack);
  setVal('profile-secondary-track', profile.positioning.secondaryTrack);

  setVal('avatar-url', profile.avatar.url);
  setVal('avatar-public-id', profile.avatar.publicId);
  setPreviewImage(
    document.getElementById('avatar-preview-box'),
    profile.avatar.url,
    profile.name['zh-TW'],
    '尚未上傳頭像（前台自動顯示 TL SVG）'
  );

  setVal('profile-name-zh', profile.name['zh-TW']);
  setVal('profile-name-en', profile.name.en);
  setVal('profile-location-zh', profile.location['zh-TW']);
  setVal('profile-location-en', profile.location.en);
  setVal('profile-badge-zh', profile.positioning.primaryBadge['zh-TW']);
  setVal('profile-badge-en', profile.positioning.primaryBadge.en);
  setVal('profile-headline-zh', profile.positioning.headline['zh-TW']);
  setVal('profile-headline-en', profile.positioning.headline.en);
  setVal('profile-hero-zh', profile.positioning.heroSummary['zh-TW']);
  setVal('profile-hero-en', profile.positioning.heroSummary.en);
  setVal('profile-bridge-label-zh', profile.positioning.secondaryBridge.label['zh-TW']);
  setVal('profile-bridge-label-en', profile.positioning.secondaryBridge.label.en);
  setVal('profile-bridge-summary-zh', profile.positioning.secondaryBridge.summary['zh-TW']);
  setVal('profile-bridge-summary-en', profile.positioning.secondaryBridge.summary.en);
  setVal('profile-about-zh', profile.about['zh-TW']);
  setVal('profile-about-en', profile.about.en);
  setVal('seo-title-zh', seo.siteTitle['zh-TW']);
  setVal('seo-title-en', seo.siteTitle.en);
  setVal('seo-desc-zh', seo.description['zh-TW']);
  setVal('seo-desc-en', seo.description.en);
}

function handleProfileSubmit(event) {
  event.preventDefault();
  const cv = adminState.cv;
  cv.profile.initials = (getVal('profile-initials') || 'TL').slice(0, 3).toUpperCase();
  cv.profile.contact = {
    email: getVal('profile-email'),
    github: sanitizeHttpsUrl(getVal('profile-github')),
    linkedin: sanitizeHttpsUrl(getVal('profile-linkedin'))
  };
  cv.profile.avatar.url = sanitizeImageUrl(getVal('avatar-url'));
  cv.profile.avatar.publicId = getVal('avatar-public-id');

  cv.profile.name = { 'zh-TW': getVal('profile-name-zh'), en: getVal('profile-name-en') };
  cv.profile.location = { 'zh-TW': getVal('profile-location-zh'), en: getVal('profile-location-en') };
  cv.profile.positioning.primaryTrack = getVal('profile-primary-track') === 'data-bi' ? 'data-bi' : 'fullstack-ai';
  cv.profile.positioning.secondaryTrack = getVal('profile-secondary-track') === 'fullstack-ai' ? 'fullstack-ai' : 'data-bi';
  cv.profile.positioning.primaryBadge = { 'zh-TW': getVal('profile-badge-zh'), en: getVal('profile-badge-en') };
  cv.profile.positioning.headline = { 'zh-TW': getVal('profile-headline-zh'), en: getVal('profile-headline-en') };
  cv.profile.positioning.heroSummary = { 'zh-TW': getVal('profile-hero-zh'), en: getVal('profile-hero-en') };
  cv.profile.positioning.secondaryBridge.label = { 'zh-TW': getVal('profile-bridge-label-zh'), en: getVal('profile-bridge-label-en') };
  cv.profile.positioning.secondaryBridge.summary = { 'zh-TW': getVal('profile-bridge-summary-zh'), en: getVal('profile-bridge-summary-en') };
  cv.profile.about = { 'zh-TW': getVal('profile-about-zh'), en: getVal('profile-about-en') };
  cv.seo.siteTitle = { 'zh-TW': getVal('seo-title-zh'), en: getVal('seo-title-en') };
  cv.seo.description = { 'zh-TW': getVal('seo-desc-zh'), en: getVal('seo-desc-en') };

  markDirty('個人資料與雙軸定位已暫存至草稿。');
}

// --- Pure DOM List Builder ---

function buildListItem({ id, type, title, meta, desc, needsEn, onEdit, onDelete }) {
  const row = document.createElement('div');
  row.className = 'list-item';
  row.dataset.id = id;
  row.dataset.type = type;

  const head = document.createElement('div');
  head.className = 'list-item-head';
  const h4 = document.createElement('h4');
  h4.textContent = title;
  head.appendChild(h4);

  if (needsEn) {
    const enBadge = document.createElement('span');
    enBadge.className = 'badge badge-warning';
    enBadge.textContent = 'EN 待補';
    head.appendChild(enBadge);
  }
  row.appendChild(head);

  if (meta) {
    const metaEl = document.createElement('div');
    metaEl.className = 'list-meta';
    metaEl.textContent = meta;
    row.appendChild(metaEl);
  }

  if (desc) {
    const p = document.createElement('p');
    p.className = 'list-desc';
    p.textContent = desc.length > 140 ? `${desc.slice(0, 140)}…` : desc;
    row.appendChild(p);
  }

  const actions = document.createElement('div');
  actions.className = 'list-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn ghost btn-sm';
  editBtn.textContent = '編輯';
  editBtn.addEventListener('click', () => onEdit(id));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn danger btn-sm';
  delBtn.textContent = '刪除';
  delBtn.addEventListener('click', () => onDelete(id));

  actions.append(editBtn, delBtn);
  row.appendChild(actions);
  return row;
}

// --- Render All Lists & Stats ---

function refreshListsAndStats() {
  const cv = adminState.cv;
  if (!cv) return;

  const setStat = (id, count) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(count);
  };
  setStat('stat-proj', cv.projects.length);
  setStat('stat-exp', cv.experience.length);
  setStat('stat-skills', cv.skills.length);
  setStat('stat-cred', cv.certificates.length + cv.awards.length + cv.courses.length);

  // Metrics
  const metricList = document.getElementById('metric-list');
  if (metricList) {
    metricList.replaceChildren();
    cv.profile.positioning.metrics.forEach((m) => {
      metricList.appendChild(buildListItem({
        id: m.id,
        type: 'metric',
        title: `${m.value['zh-TW']} — ${m.label['zh-TW']}`,
        meta: m.value.en ? `EN: ${m.value.en} — ${m.label.en}` : '',
        needsEn: !m.value.en || !m.label.en,
        onEdit: (id) => {
          const item = cv.profile.positioning.metrics.find((x) => x.id === id);
          if (!item) return;
          setVal('metric-id', item.id);
          setVal('metric-val-zh', item.value['zh-TW']);
          setVal('metric-val-en', item.value.en);
          setVal('metric-label-zh', item.label['zh-TW']);
          setVal('metric-label-en', item.label.en);
        },
        onDelete: (id) => {
          cv.profile.positioning.metrics = cv.profile.positioning.metrics.filter((x) => x.id !== id);
          markDirty('已刪除量化指標（草稿）。');
          refreshListsAndStats();
        }
      }));
    });
  }

  // Projects
  const projList = document.getElementById('proj-list');
  if (projList) {
    projList.replaceChildren();
    [...cv.projects].sort((a, b) => (a.order || 999) - (b.order || 999)).forEach((p) => {
      projList.appendChild(buildListItem({
        id: p.id,
        type: 'proj',
        title: `${p.featured ? '★ ' : ''}${p.name['zh-TW']}`,
        meta: `#${p.order} · ${p.track} · ${p.linkStatus} · ${p.tech.join(', ')}`,
        desc: p.summary['zh-TW'],
        needsEn: !p.name.en || !p.summary.en,
        onEdit: (id) => {
          const item = cv.projects.find((x) => x.id === id);
          if (!item) return;
          setVal('proj-id', item.id);
          setVal('proj-track', item.track);
          setVal('proj-order', item.order);
          setVal('proj-link-status', item.linkStatus);
          setVal('proj-link-url', item.linkUrl);
          setVal('proj-tech', item.tech.join(', '));
          const feat = document.getElementById('proj-featured');
          if (feat) feat.checked = Boolean(item.featured);
          setVal('proj-image-url', item.image.url);
          setVal('proj-image-public-id', item.image.publicId);
          setPreviewImage(document.getElementById('proj-image-preview'), item.image.url, item.name['zh-TW'], '選填作品預覽圖');
          setVal('proj-name-zh', item.name['zh-TW']);
          setVal('proj-name-en', item.name.en);
          setVal('proj-summary-zh', item.summary['zh-TW']);
          setVal('proj-summary-en', item.summary.en);
          setVal('proj-highlights-zh', joinHighlights(item.highlights, 'zh-TW'));
          setVal('proj-highlights-en', joinHighlights(item.highlights, 'en'));
        },
        onDelete: (id) => {
          cv.projects = cv.projects.filter((x) => x.id !== id);
          markDirty('已刪除作品（草稿）。');
          refreshListsAndStats();
        }
      }));
    });
  }

  // Work & Education
  const workList = document.getElementById('work-list');
  if (workList) {
    workList.replaceChildren();
    cv.experience.filter((e) => e.type === 'Work').forEach((e) => {
      const dateLabel = e.startDate
        ? `${e.startDate} ~ ${e.isCurrent ? '至今' : (e.endDate || '至今')}`
        : `${e.periodNote['zh-TW'] || '未填期間'}（建議補齊 YYYY-MM）`;
      workList.appendChild(buildListItem({
        id: e.id,
        type: 'work',
        title: `${e.company['zh-TW']} — ${e.role['zh-TW']}`,
        meta: `#${e.order} · ${dateLabel}`,
        desc: e.summary['zh-TW'],
        needsEn: !e.company.en || !e.role.en,
        onEdit: (id) => {
          const item = cv.experience.find((x) => x.id === id);
          if (!item) return;
          setVal('exp-work-id', item.id);
          setVal('exp-work-start', item.startDate);
          setVal('exp-work-end', item.endDate);
          setVal('exp-work-order', item.order);
          const curr = document.getElementById('exp-work-current');
          if (curr) curr.checked = Boolean(item.isCurrent);
          setVal('exp-work-company-zh', item.company['zh-TW']);
          setVal('exp-work-company-en', item.company.en);
          setVal('exp-work-role-zh', item.role['zh-TW']);
          setVal('exp-work-role-en', item.role.en);
          setVal('exp-work-period-zh', item.periodNote['zh-TW']);
          setVal('exp-work-period-en', item.periodNote.en);
          setVal('exp-work-summary-zh', item.summary['zh-TW']);
          setVal('exp-work-summary-en', item.summary.en);
          setVal('exp-work-highlights-zh', joinHighlights(item.highlights, 'zh-TW'));
          setVal('exp-work-highlights-en', joinHighlights(item.highlights, 'en'));
        },
        onDelete: (id) => {
          cv.experience = cv.experience.filter((x) => x.id !== id);
          markDirty('已刪除工作經歷（草稿）。');
          refreshListsAndStats();
        }
      }));
    });
  }

  const eduList = document.getElementById('edu-list');
  if (eduList) {
    eduList.replaceChildren();
    cv.experience.filter((e) => e.type === 'Education').forEach((e) => {
      eduList.appendChild(buildListItem({
        id: e.id,
        type: 'edu',
        title: `${e.company['zh-TW']} — ${e.role['zh-TW']}`,
        meta: e.startDate ? `${e.startDate} ~ ${e.endDate}` : e.periodNote['zh-TW'],
        desc: e.summary['zh-TW'],
        needsEn: !e.company.en || !e.role.en,
        onEdit: (id) => {
          const item = cv.experience.find((x) => x.id === id);
          if (!item) return;
          setVal('exp-edu-id', item.id);
          setVal('exp-edu-start', item.startDate);
          setVal('exp-edu-end', item.endDate);
          setVal('exp-edu-order', item.order);
          setVal('exp-edu-company-zh', item.company['zh-TW']);
          setVal('exp-edu-company-en', item.company.en);
          setVal('exp-edu-role-zh', item.role['zh-TW']);
          setVal('exp-edu-role-en', item.role.en);
          setVal('exp-edu-period-zh', item.periodNote['zh-TW']);
          setVal('exp-edu-period-en', item.periodNote.en);
          setVal('exp-edu-summary-zh', item.summary['zh-TW']);
          setVal('exp-edu-summary-en', item.summary.en);
        },
        onDelete: (id) => {
          cv.experience = cv.experience.filter((x) => x.id !== id);
          markDirty('已刪除學歷（草稿）。');
          refreshListsAndStats();
        }
      }));
    });
  }

  // Skills
  const skillList = document.getElementById('skill-list');
  if (skillList) {
    skillList.replaceChildren();
    [...cv.skills].sort((a, b) => (a.order || 999) - (b.order || 999)).forEach((s) => {
      skillList.appendChild(buildListItem({
        id: s.id,
        type: 'skill',
        title: s.name['zh-TW'],
        meta: `#${s.order} · ${s.track} · ${s.items.map((i) => `${i.name}(${i.levelKey})`).join('、')}`,
        needsEn: !s.name.en,
        onEdit: (id) => {
          const item = cv.skills.find((x) => x.id === id);
          if (!item) return;
          setVal('skill-id', item.id);
          setVal('skill-track', item.track);
          setVal('skill-order', item.order);
          setVal('skill-name-zh', item.name['zh-TW']);
          setVal('skill-name-en', item.name.en);
          setVal('skill-items', item.items.map((i) => `${i.name}|${i.levelKey}`).join(', '));
        },
        onDelete: (id) => {
          cv.skills = cv.skills.filter((x) => x.id !== id);
          markDirty('已刪除技能分組（草稿）。');
          refreshListsAndStats();
        }
      }));
    });
  }

  // Credentials (Certificates, Awards, Courses)
  renderCredList('cert', cv.certificates, 'cert-list', '尚未上傳證照圖');
  renderCredList('award', cv.awards, 'award-list', '尚未上傳獎狀圖');
  renderCredList('course', cv.courses, 'course-list', '尚未上傳課程圖片');
}

function renderCredList(prefix, items, listId, emptyPreviewText) {
  const listEl = document.getElementById(listId);
  if (!listEl) return;
  listEl.replaceChildren();
  const fieldKey = prefix === 'cert' ? 'certificates' : (prefix === 'award' ? 'awards' : 'courses');

  items.forEach((item) => {
    listEl.appendChild(buildListItem({
      id: item.id,
      type: prefix,
      title: item.name['zh-TW'],
      meta: `${item.issuer['zh-TW']} · ${item.year}${item.image.url ? ' · 含圖片' : ''}`,
      desc: item.desc['zh-TW'],
      needsEn: !item.name.en || !item.issuer.en,
      onEdit: (id) => {
        const found = adminState.cv[fieldKey].find((x) => x.id === id);
        if (!found) return;
        setVal(`${prefix}-id`, found.id);
        setVal(`${prefix}-year`, found.year);
        setVal(`${prefix}-link`, found.link);
        setVal(`${prefix}-image-url`, found.image.url);
        setVal(`${prefix}-image-public-id`, found.image.publicId);
        setPreviewImage(document.getElementById(`${prefix}-image-preview`), found.image.url, found.name['zh-TW'], emptyPreviewText);
        setVal(`${prefix}-name-zh`, found.name['zh-TW']);
        setVal(`${prefix}-name-en`, found.name.en);
        setVal(`${prefix}-issuer-zh`, found.issuer['zh-TW']);
        setVal(`${prefix}-issuer-en`, found.issuer.en);
        setVal(`${prefix}-desc-zh`, found.desc['zh-TW']);
        setVal(`${prefix}-desc-en`, found.desc.en);
      },
      onDelete: (id) => {
        adminState.cv[fieldKey] = adminState.cv[fieldKey].filter((x) => x.id !== id);
        markDirty('已刪除項目（草稿）。');
        refreshListsAndStats();
      }
    }));
  });
}

// --- Form Handlers ---

function resetFormById(formId, previewId = '', emptyText = '') {
  const form = document.getElementById(formId);
  if (form) form.reset();
  form?.querySelectorAll('input[type="hidden"]').forEach((h) => {
    h.value = '';
  });
  if (previewId) {
    setPreviewImage(document.getElementById(previewId), '', '', emptyText);
  }
}

function wireForms() {
  document.getElementById('profile-form')?.addEventListener('submit', handleProfileSubmit);

  // Metrics
  document.getElementById('metric-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = getVal('metric-id') || crypto.randomUUID();
    const item = {
      id,
      value: { 'zh-TW': getVal('metric-val-zh'), en: getVal('metric-val-en') },
      label: { 'zh-TW': getVal('metric-label-zh'), en: getVal('metric-label-en') }
    };
    const arr = adminState.cv.profile.positioning.metrics;
    const idx = arr.findIndex((x) => x.id === id);
    if (idx >= 0) arr[idx] = item; else arr.push(item);
    resetFormById('metric-form');
    markDirty('量化指標已暫存至草稿。');
    refreshListsAndStats();
  });
  document.getElementById('metric-reset')?.addEventListener('click', () => resetFormById('metric-form'));

  // Projects
  document.getElementById('proj-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = getVal('proj-id') || crypto.randomUUID();
    const item = {
      id,
      featured: Boolean(document.getElementById('proj-featured')?.checked),
      order: Number(getVal('proj-order')) || 1,
      track: getVal('proj-track') === 'data-bi' ? 'data-bi' : 'fullstack-ai',
      name: { 'zh-TW': getVal('proj-name-zh'), en: getVal('proj-name-en') },
      summary: { 'zh-TW': getVal('proj-summary-zh'), en: getVal('proj-summary-en') },
      highlights: parseHighlightsPair(getVal('proj-highlights-zh'), getVal('proj-highlights-en')),
      tech: getVal('proj-tech').split(',').map((s) => s.trim()).filter(Boolean),
      linkStatus: getVal('proj-link-status') || 'pending',
      linkUrl: sanitizeHttpsUrl(getVal('proj-link-url')),
      image: {
        url: sanitizeImageUrl(getVal('proj-image-url')),
        publicId: getVal('proj-image-public-id'),
        alt: { 'zh-TW': getVal('proj-name-zh'), en: getVal('proj-name-en') }
      }
    };
    const arr = adminState.cv.projects;
    const idx = arr.findIndex((x) => x.id === id);
    if (idx >= 0) arr[idx] = item; else arr.unshift(item);
    resetFormById('proj-form', 'proj-image-preview', '選填作品預覽圖');
    markDirty('作品已暫存至草稿。');
    refreshListsAndStats();
  });
  document.getElementById('proj-reset')?.addEventListener('click', () => resetFormById('proj-form', 'proj-image-preview', '選填作品預覽圖'));

  // Work Experience
  document.getElementById('exp-work-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = getVal('exp-work-id') || crypto.randomUUID();
    const item = {
      id,
      type: 'Work',
      startDate: getVal('exp-work-start'),
      endDate: getVal('exp-work-end'),
      isCurrent: Boolean(document.getElementById('exp-work-current')?.checked),
      order: Number(getVal('exp-work-order')) || 1,
      periodNote: { 'zh-TW': getVal('exp-work-period-zh'), en: getVal('exp-work-period-en') },
      company: { 'zh-TW': getVal('exp-work-company-zh'), en: getVal('exp-work-company-en') },
      role: { 'zh-TW': getVal('exp-work-role-zh'), en: getVal('exp-work-role-en') },
      summary: { 'zh-TW': getVal('exp-work-summary-zh'), en: getVal('exp-work-summary-en') },
      highlights: parseHighlightsPair(getVal('exp-work-highlights-zh'), getVal('exp-work-highlights-en'))
    };
    const arr = adminState.cv.experience;
    const idx = arr.findIndex((x) => x.id === id);
    if (idx >= 0) arr[idx] = item; else arr.unshift(item);
    resetFormById('exp-work-form');
    markDirty('工作經歷已暫存至草稿。');
    refreshListsAndStats();
  });
  document.getElementById('exp-work-reset')?.addEventListener('click', () => resetFormById('exp-work-form'));

  // Education
  document.getElementById('exp-edu-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = getVal('exp-edu-id') || crypto.randomUUID();
    const item = {
      id,
      type: 'Education',
      startDate: getVal('exp-edu-start'),
      endDate: getVal('exp-edu-end'),
      isCurrent: false,
      order: Number(getVal('exp-edu-order')) || 1,
      periodNote: { 'zh-TW': getVal('exp-edu-period-zh'), en: getVal('exp-edu-period-en') },
      company: { 'zh-TW': getVal('exp-edu-company-zh'), en: getVal('exp-edu-company-en') },
      role: { 'zh-TW': getVal('exp-edu-role-zh'), en: getVal('exp-edu-role-en') },
      summary: { 'zh-TW': getVal('exp-edu-summary-zh'), en: getVal('exp-edu-summary-en') },
      highlights: []
    };
    const arr = adminState.cv.experience;
    const idx = arr.findIndex((x) => x.id === id);
    if (idx >= 0) arr[idx] = item; else arr.push(item);
    resetFormById('exp-edu-form');
    markDirty('學歷已暫存至草稿。');
    refreshListsAndStats();
  });
  document.getElementById('exp-edu-reset')?.addEventListener('click', () => resetFormById('exp-edu-form'));

  // Skills
  document.getElementById('skill-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = getVal('skill-id') || crypto.randomUUID();
    const items = getVal('skill-items')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, rawLevel] = part.split('|').map((x) => (x || '').trim());
        const key = VALID_LEVEL_KEYS.includes(rawLevel)
          ? rawLevel
          : (LEGACY_LEVEL_TO_KEY[rawLevel] || 'intermediate');
        return { name: name || part, levelKey: key };
      });
    const item = {
      id,
      track: getVal('skill-track') === 'data-bi' ? 'data-bi' : 'fullstack-ai',
      order: Number(getVal('skill-order')) || 1,
      name: { 'zh-TW': getVal('skill-name-zh'), en: getVal('skill-name-en') },
      items
    };
    const arr = adminState.cv.skills;
    const idx = arr.findIndex((x) => x.id === id);
    if (idx >= 0) arr[idx] = item; else arr.push(item);
    resetFormById('skill-form');
    markDirty('技能分組已暫存至草稿。');
    refreshListsAndStats();
  });
  document.getElementById('skill-reset')?.addEventListener('click', () => resetFormById('skill-form'));

  // Certificates, Awards, Courses
  const credConfigs = [
    { prefix: 'cert', key: 'certificates', empty: '尚未上傳證照圖', label: '證照' },
    { prefix: 'award', key: 'awards', empty: '尚未上傳獎狀圖', label: '獎項' },
    { prefix: 'course', key: 'courses', empty: '尚未上傳課程圖片', label: '課程' }
  ];

  credConfigs.forEach(({ prefix, key, empty, label }) => {
    document.getElementById(`${prefix}-form`)?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = getVal(`${prefix}-id`) || crypto.randomUUID();
      const item = {
        id,
        name: { 'zh-TW': getVal(`${prefix}-name-zh`), en: getVal(`${prefix}-name-en`) },
        issuer: { 'zh-TW': getVal(`${prefix}-issuer-zh`), en: getVal(`${prefix}-issuer-en`) },
        year: getVal(`${prefix}-year`),
        link: sanitizeHttpsUrl(getVal(`${prefix}-link`)),
        desc: { 'zh-TW': getVal(`${prefix}-desc-zh`), en: getVal(`${prefix}-desc-en`) },
        image: {
          url: sanitizeImageUrl(getVal(`${prefix}-image-url`)),
          publicId: getVal(`${prefix}-image-public-id`),
          alt: { 'zh-TW': getVal(`${prefix}-name-zh`), en: getVal(`${prefix}-name-en`) }
        }
      };
      const arr = adminState.cv[key];
      const idx = arr.findIndex((x) => x.id === id);
      if (idx >= 0) arr[idx] = item; else arr.unshift(item);
      resetFormById(`${prefix}-form`, `${prefix}-image-preview`, empty);
      markDirty(`${label}已暫存至草稿。`);
      refreshListsAndStats();
    });
    document.getElementById(`${prefix}-reset`)?.addEventListener('click', () =>
      resetFormById(`${prefix}-form`, `${prefix}-image-preview`, empty)
    );
  });
}

function wireUploaders() {
  bindMediaUploader({
    category: 'avatar',
    fileInputId: 'avatar-file',
    buttonId: 'avatar-upload-btn',
    clearBtnId: 'avatar-clear-btn',
    urlInputId: 'avatar-url',
    publicIdInputId: 'avatar-public-id',
    previewId: 'avatar-preview-box',
    progressId: 'avatar-progress',
    statusId: 'avatar-upload-status',
    emptyText: '尚未上傳頭像（前台自動顯示 TL SVG）',
    onCommitted: (url, publicId) => {
      if (!adminState.cv) return;
      adminState.cv.profile.avatar.url = url;
      adminState.cv.profile.avatar.publicId = publicId;
      markDirty('頭像圖片已更新至草稿，請按「發佈至正式站」同步。');
    }
  });

  const mediaMap = [
    { category: 'project', prefix: 'proj', empty: '選填作品預覽圖' },
    { category: 'certificate', prefix: 'cert', empty: '尚未上傳證照圖' },
    { category: 'award', prefix: 'award', empty: '尚未上傳獎狀圖' },
    { category: 'course', prefix: 'course', empty: '尚未上傳課程圖片' }
  ];

  mediaMap.forEach(({ category, prefix, empty }) => {
    bindMediaUploader({
      category,
      fileInputId: `${prefix}-image-file`,
      buttonId: `${prefix}-image-upload-btn`,
      clearBtnId: `${prefix}-image-clear-btn`,
      urlInputId: `${prefix}-image-url`,
      publicIdInputId: `${prefix}-image-public-id`,
      previewId: `${prefix}-image-preview`,
      progressId: `${prefix}-image-progress`,
      statusId: `${prefix}-image-status`,
      emptyText: empty
    });
  });
}

function wireToolbarActions() {
  document.querySelectorAll('[data-global-lang]').forEach((btn) => {
    btn.addEventListener('click', () => setGlobalEditLang(btn.getAttribute('data-global-lang')));
  });

  document.getElementById('publish-btn')?.addEventListener('click', () => publishCv());
  document.getElementById('export-draft-btn')?.addEventListener('click', () => downloadDraftBackup());

  document.getElementById('restore-draft-btn')?.addEventListener('click', () => {
    const stored = readStoredDraft();
    if (stored && stored.cv) {
      adminState.cv = normalizeCvData(stored.cv);
      adminState.baseSha = stored.baseSha || adminState.remoteSha;
      adminState.dirty = true;
      adminState.savedAt = stored.savedAt || '';
      fillProfileForm();
      refreshListsAndStats();
      updatePublishBar();
      showPublishFeedback('banner-info', '已恢復本地草稿。');
    }
    document.getElementById('draft-recovery-banner')?.classList.add('is-hidden');
  });

  document.getElementById('discard-draft-btn')?.addEventListener('click', () => {
    adminState.cv = structuredClone(adminState.remoteCv);
    adminState.baseSha = adminState.remoteSha;
    adminState.dirty = false;
    persistDraft();
    fillProfileForm();
    refreshListsAndStats();
    showPublishFeedback('banner-info', '已採用遠端最新版履歷資料。');
    document.getElementById('draft-recovery-banner')?.classList.add('is-hidden');
  });

  document.getElementById('conflict-backup-reload-btn')?.addEventListener('click', async () => {
    downloadDraftBackup();
    const cvRes = await apiRequest('/api/cv', { method: 'GET' });
    if (cvRes.status === 401) {
      redirectToLoginSessionExpired();
      return;
    }
    if (cvRes.ok && cvRes.payload?.ok && cvRes.payload?.data) {
      adminState.remoteSha = cvRes.payload.data.sha || '';
      adminState.remoteCv = normalizeCvData(cvRes.payload.data.cv);
      adminState.baseSha = adminState.remoteSha;
      adminState.cv = structuredClone(adminState.remoteCv);
      adminState.dirty = false;
      adminState.latestConflictSha = '';
      persistDraft();
      fillProfileForm();
      refreshListsAndStats();
      document.getElementById('conflict-banner')?.classList.add('is-hidden');
      showPublishFeedback('banner-info', '已下載原草稿備份，並重新載入遠端最新版資料。');
    }
  });

  document.getElementById('conflict-force-publish-btn')?.addEventListener('click', async () => {
    let targetSha = adminState.latestConflictSha;
    if (!targetSha) {
      const cvRes = await apiRequest('/api/cv', { method: 'GET' });
      if (cvRes.status === 401) {
        redirectToLoginSessionExpired();
        return;
      }
      targetSha = cvRes.payload?.data?.sha || adminState.baseSha;
    }
    await publishCv(targetSha);
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: {} });
    } catch {
      // Redirect even if logout network call fails
    }
    window.location.replace('./login.html');
  });
}

// --- Bootstrap ---

async function bootstrap() {
  clearLegacySecrets();
  const loadingEl = document.getElementById('admin-loading');
  const errorEl = document.getElementById('admin-error');
  const dashboardEl = document.getElementById('dashboard');

  const showLoadError = (msg) => {
    loadingEl?.classList.add('is-hidden');
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.remove('is-hidden');
    }
  };

  // 1. Verify Session
  let sessionRes;
  try {
    sessionRes = await apiRequest('/api/auth/session', { method: 'GET' });
  } catch {
    showLoadError('無法連線至認證端點（/api/auth/session），請稍後重試。');
    return;
  }

  if (sessionRes.status === 401 || !sessionRes.ok || !sessionRes.payload?.data?.authenticated) {
    window.location.replace('./login.html');
    return;
  }

  const sData = sessionRes.payload.data;
  const userBadge = document.getElementById('session-user');
  if (userBadge) userBadge.textContent = `管理員：${sData.username || 'admin'}`;
  const ghBadge = document.getElementById('service-github');
  if (ghBadge) {
    const ok = Boolean(sData.services?.githubConfigured);
    ghBadge.textContent = ok ? 'GitHub: 已設定' : 'GitHub: 未設定';
    ghBadge.className = ok ? 'badge badge-success' : 'badge badge-warning';
  }
  const cldBadge = document.getElementById('service-cloudinary');
  if (cldBadge) {
    const ok = Boolean(sData.services?.cloudinaryConfigured);
    cldBadge.textContent = ok ? 'Cloudinary: 已設定' : 'Cloudinary: 未設定';
    cldBadge.className = ok ? 'badge badge-success' : 'badge badge-warning';
  }

  // 2. Load latest remote CV
  let cvRes;
  try {
    cvRes = await apiRequest('/api/cv', { method: 'GET' });
  } catch {
    showLoadError('無法連線至 /api/cv，請確認後端服務與網路狀態。');
    return;
  }

  if (cvRes.status === 401) {
    window.location.replace('./login.html?reason=session_expired');
    return;
  }
  if (!cvRes.ok || !cvRes.payload?.ok || !cvRes.payload?.data) {
    showLoadError(cvRes.payload?.error?.message || `載入遠端履歷失敗（HTTP ${cvRes.status}）。`);
    return;
  }

  adminState.remoteSha = cvRes.payload.data.sha || '';
  adminState.remoteCv = normalizeCvData(cvRes.payload.data.cv);
  adminState.baseSha = adminState.remoteSha;
  adminState.cv = structuredClone(adminState.remoteCv);
  adminState.dirty = false;

  loadingEl?.classList.add('is-hidden');
  dashboardEl?.classList.remove('is-hidden');

  wireToolbarActions();
  wireForms();
  wireUploaders();
  setGlobalEditLang('zh-TW');
  fillProfileForm();
  refreshListsAndStats();
  updatePublishBar();

  // 3. Check for unsaved local draft
  const storedDraft = readStoredDraft();
  if (storedDraft && storedDraft.dirty) {
    const recoveryBanner = document.getElementById('draft-recovery-banner');
    const recoveryText = document.getElementById('draft-recovery-text');
    if (recoveryText && storedDraft.savedAt) {
      recoveryText.textContent = `偵測到 ${new Date(storedDraft.savedAt).toLocaleString()} 的未發佈本地草稿，是否恢復編輯？`;
    }
    recoveryBanner?.classList.remove('is-hidden');
  }
}

bootstrap();
