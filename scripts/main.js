// Public storefront renderer — same-origin ./cv-data.json, pure DOM APIs, bilingual + A4 PDF.

const LANG_PREF_KEY = 'cv_lang_pref';
const THEME_PREF_KEY = 'cv_theme_pref';
const SUPPORTED_LANGS = ['zh-TW', 'en'];
const SUPPORTED_THEMES = ['dark', 'light'];

const BARE_SOCIAL_RE = /^https?:\/\/(www\.)?(github|linkedin)\.com\/?$/i;
const SAFE_RELATIVE_ASSET_RE = /^\.\/assets\/images\/[a-zA-Z0-9._-]+$/;
const SAFE_LEGACY_ASSET_RE = /^assets\/images\/[a-zA-Z0-9._-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const LEVEL_MAP = {
  proficient: { score: 5, 'zh-TW': '熟練', en: 'Proficient' },
  advanced: { score: 4, 'zh-TW': '進階', en: 'Advanced' },
  intermediate: { score: 3, 'zh-TW': '中等', en: 'Intermediate' },
  beginner: { score: 2, 'zh-TW': '入門', en: 'Beginner' },
  familiar: { score: 1, 'zh-TW': '基礎', en: 'Familiar' }
};

const LEGACY_LEVEL_TO_KEY = {
  '熟練': 'proficient',
  '精通': 'proficient',
  '進階': 'advanced',
  '中等': 'intermediate',
  '入門': 'beginner',
  '基礎': 'familiar',
  '剛接觸': 'familiar'
};

const UI_TEXT = {
  'zh-TW': {
    skipLink: '跳至主要內容',
    nav: {
      projects: '代表作',
      experience: '經歷',
      skills: '技能',
      achievements: '證照 / 獎項',
      about: '關於我',
      contact: '聯絡'
    },
    hero: {
      ctaProjects: '查看代表作',
      ctaContact: '聯絡方式',
      exportZh: '匯出中文 PDF',
      exportEn: 'Export EN PDF',
      bridgeCta: '查看相關經歷'
    },
    themeToggle: {
      dark: '淺色主題',
      light: '深色主題',
      ariaDark: '切換至淺色主題',
      ariaLight: '切換至深色主題'
    },
    langToggle: {
      label: 'EN',
      aria: 'Switch language to English'
    },
    section: {
      projectsEyebrow: 'Featured Projects',
      projectsTitle: '精選代表作',
      experienceEyebrow: 'Experience & Education',
      experienceTitle: '工作經歷與學歷',
      workTitle: '工作經歷',
      educationTitle: '學歷',
      skillsEyebrow: 'Skills',
      skillsTitle: '技術能力與工具',
      achievementsEyebrow: 'Certifications, Awards & Courses',
      achievementsTitle: '證照 / 獎項 / 進修課程',
      certificatesTitle: '專業證照',
      awardsTitle: '競賽獎項與榮譽',
      coursesTitle: '專業進修課程',
      aboutEyebrow: 'About',
      aboutTitle: '關於我',
      contactEyebrow: 'Contact',
      contactTitle: '聯絡方式'
    },
    filter: {
      all: '全部作品',
      fullstackAi: '全端與 AI 應用',
      dataBi: '數據分析 / BI'
    },
    badges: {
      featured: '精選代表作',
      trackFullstackAi: '全端 / AI',
      trackDataBi: '數據 / BI',
      work: '工作經歷',
      education: '學歷',
      certificate: '證照',
      award: '獎項',
      course: '課程',
      present: '至今',
      statusPrivate: '企業內部專案',
      statusPending: '專案整理中',
      liveDemo: '線上展示',
      sourceCode: '檢視原始碼',
      viewLink: '查看連結',
      zoomImage: '放大檢視'
    },
    contact: {
      locationLabel: '所在地',
      emailLabel: '電子信箱',
      copyEmail: '複製 Email',
      copied: '已複製 Email 至剪貼簿。',
      copyFailed: '無法自動複製，請手動選取 Email。',
      github: 'GitHub',
      linkedin: 'LinkedIn',
      empty: '目前尚無公開聯絡資訊。'
    },
    states: {
      loading: '正在載入履歷資料...',
      errorTitle: '無法載入履歷資料',
      errorMessage: '連線中斷或資料暫時無法讀取，請點擊下方按鈕重試。',
      retry: '重新載入',
      emptyGlobal: '目前尚無公開履歷內容。',
      emptyProjects: '此分類目前尚無作品項目。',
      emptyWork: '目前尚無工作經歷資料。',
      emptyEducation: '目前尚無學歷資料。',
      emptySkills: '目前尚無技能資料。',
      emptyCertificates: '目前尚無專業證照資料。',
      emptyAwards: '目前尚無競賽獎項資料。',
      emptyCourses: '目前尚無進修課程資料。',
      emptyAbout: '目前尚無自我介紹內容。'
    },
    backToTop: '回到頂部',
    closeLightbox: '關閉圖片預覽'
  },
  en: {
    skipLink: 'Skip to main content',
    nav: {
      projects: 'Projects',
      experience: 'Experience',
      skills: 'Skills',
      achievements: 'Credentials',
      about: 'About',
      contact: 'Contact'
    },
    hero: {
      ctaProjects: 'View Projects',
      ctaContact: 'Contact',
      exportZh: '匯出中文 PDF',
      exportEn: 'Export EN PDF',
      bridgeCta: 'Explore Experience'
    },
    themeToggle: {
      dark: 'Light',
      light: 'Dark',
      ariaDark: 'Switch to light theme',
      ariaLight: 'Switch to dark theme'
    },
    langToggle: {
      label: '中文',
      aria: '切換語言至繁體中文'
    },
    section: {
      projectsEyebrow: 'Featured Projects',
      projectsTitle: 'Featured Projects',
      experienceEyebrow: 'Experience & Education',
      experienceTitle: 'Work Experience & Education',
      workTitle: 'Work Experience',
      educationTitle: 'Education',
      skillsEyebrow: 'Skills',
      skillsTitle: 'Technical Skills & Tools',
      achievementsEyebrow: 'Certifications, Awards & Courses',
      achievementsTitle: 'Certifications, Awards & Courses',
      certificatesTitle: 'Certifications',
      awardsTitle: 'Awards & Honors',
      coursesTitle: 'Professional Courses',
      aboutEyebrow: 'About',
      aboutTitle: 'About Me',
      contactEyebrow: 'Contact',
      contactTitle: 'Contact'
    },
    filter: {
      all: 'All Projects',
      fullstackAi: 'Fullstack & AI',
      dataBi: 'Data & BI'
    },
    badges: {
      featured: 'Featured',
      trackFullstackAi: 'Fullstack / AI',
      trackDataBi: 'Data / BI',
      work: 'Work',
      education: 'Education',
      certificate: 'Certificate',
      award: 'Award',
      course: 'Course',
      present: 'Present',
      statusPrivate: 'Internal Project',
      statusPending: 'Coming Soon',
      liveDemo: 'Live Demo',
      sourceCode: 'Source Code',
      viewLink: 'View Link',
      zoomImage: 'View larger'
    },
    contact: {
      locationLabel: 'Location',
      emailLabel: 'Email',
      copyEmail: 'Copy Email',
      copied: 'Email copied to clipboard.',
      copyFailed: 'Copy failed. Please copy the email manually.',
      github: 'GitHub',
      linkedin: 'LinkedIn',
      empty: 'No public contact information available.'
    },
    states: {
      loading: 'Loading resume data...',
      errorTitle: 'Unable to load resume data',
      errorMessage: 'A network or data error occurred. Please retry below.',
      retry: 'Retry',
      emptyGlobal: 'No public resume content available yet.',
      emptyProjects: 'No projects found in this category.',
      emptyWork: 'No work experience entries yet.',
      emptyEducation: 'No education entries yet.',
      emptySkills: 'No skills listed yet.',
      emptyCertificates: 'No certifications listed yet.',
      emptyAwards: 'No awards listed yet.',
      emptyCourses: 'No courses listed yet.',
      emptyAbout: 'No biography available yet.'
    },
    backToTop: 'Back to top',
    closeLightbox: 'Close image preview'
  }
};

const state = {
  cv: null,
  lang: 'zh-TW',
  theme: 'dark',
  projectFilter: 'all',
  lastLightboxTrigger: null,
  printRestore: null
};

// --- Safe Helpers ---

function createSvgIcon(paths, viewBox = '0 0 24 24') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  paths.forEach((d) => {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });
  return svg;
}

function appendMultilineText(container, text) {
  container.replaceChildren();
  if (!text) return;
  const lines = String(text).split(/\r?\n/);
  lines.forEach((line, index) => {
    container.appendChild(document.createTextNode(line));
    if (index < lines.length - 1) {
      container.appendChild(document.createElement('br'));
    }
  });
}

function appendParagraphs(container, text) {
  container.replaceChildren();
  if (!text) return;
  const blocks = String(text).split(/\r?\n\r?\n+/).filter((b) => b.trim());
  blocks.forEach((block) => {
    const p = document.createElement('p');
    appendMultilineText(p, block.trim());
    container.appendChild(p);
  });
}

function sanitizeUrl(raw, options = {}) {
  const mode = options.mode || 'external';
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return '';

  if (mode === 'email') {
    const candidate = cleaned.replace(/^mailto:/i, '').trim();
    return EMAIL_RE.test(candidate) ? `mailto:${candidate}` : '';
  }

  if (mode === 'image') {
    if (cleaned.includes('..')) return '';
    if (SAFE_RELATIVE_ASSET_RE.test(cleaned)) {
      return cleaned;
    }
    if (SAFE_LEGACY_ASSET_RE.test(cleaned)) {
      return `./${cleaned}`;
    }
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com') {
        return optimizeCloudinaryUrl(parsed.toString(), options.avatar ? 'avatar' : 'card');
      }
    } catch {
      return '';
    }
    return '';
  }

  // External https link
  if (BARE_SOCIAL_RE.test(cleaned)) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return '';
    if (BARE_SOCIAL_RE.test(parsed.href)) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function optimizeCloudinaryUrl(url, variant = 'card') {
  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;
  const rest = url.slice(idx + marker.length);
  if (rest.includes('f_auto') || rest.includes('q_auto')) return url;
  const transform = variant === 'avatar'
    ? 'f_auto,q_auto,c_fill,g_face,w_480,h_480'
    : 'f_auto,q_auto,c_limit,w_1200';
  return `${url.slice(0, idx + marker.length)}${transform}/${rest}`;
}

function toLocalized(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return {
      'zh-TW': typeof val['zh-TW'] === 'string' ? val['zh-TW'].trim() : '',
      en: typeof val.en === 'string' ? val.en.trim() : ''
    };
  }
  const str = typeof val === 'string' ? val.trim() : '';
  return { 'zh-TW': str, en: '' };
}

function t(field, lang = state.lang) {
  if (!field) return '';
  if (typeof field === 'string') return field.trim();
  const primary = typeof field[lang] === 'string' ? field[lang].trim() : '';
  if (primary) return primary;
  const fallback = typeof field['zh-TW'] === 'string' ? field['zh-TW'].trim() : '';
  if (fallback) return fallback;
  const alt = typeof field.en === 'string' ? field.en.trim() : '';
  return alt || '';
}

function normalizeImage(rawImage, legacyPath = '') {
  if (rawImage && typeof rawImage === 'object') {
    return {
      url: sanitizeUrl(rawImage.url || '', { mode: 'image' }),
      publicId: typeof rawImage.publicId === 'string' ? rawImage.publicId.trim() : '',
      alt: toLocalized(rawImage.alt)
    };
  }
  return {
    url: sanitizeUrl(legacyPath || '', { mode: 'image' }),
    publicId: '',
    alt: { 'zh-TW': '', en: '' }
  };
}

function normalizeCvData(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid CV JSON payload');
  }

  const isV2 = Number(raw.schemaVersion) >= 2;
  const rawProfile = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};

  // Contact normalization: strictly drop phone & bare homepage links
  let email = '';
  let github = '';
  let linkedin = '';
  if (rawProfile.contact && typeof rawProfile.contact === 'object') {
    email = typeof rawProfile.contact.email === 'string' ? rawProfile.contact.email.trim() : '';
    github = sanitizeUrl(rawProfile.contact.github || '', { mode: 'external' });
    linkedin = sanitizeUrl(rawProfile.contact.linkedin || '', { mode: 'external' });
  } else {
    email = typeof rawProfile.email === 'string' ? rawProfile.email.trim() : '';
    const links = Array.isArray(rawProfile.links) ? rawProfile.links : [];
    const gh = links.find((l) => String(l.label || '').toLowerCase().includes('github'));
    const li = links.find((l) => String(l.label || '').toLowerCase().includes('linkedin'));
    github = sanitizeUrl(gh?.href || '', { mode: 'external' });
    linkedin = sanitizeUrl(li?.href || '', { mode: 'external' });
  }
  if (!EMAIL_RE.test(email)) email = '';

  const rawPos = rawProfile.positioning && typeof rawProfile.positioning === 'object' ? rawProfile.positioning : {};
  const rawBridge = rawPos.secondaryBridge && typeof rawPos.secondaryBridge === 'object' ? rawPos.secondaryBridge : {};
  const metrics = Array.isArray(rawPos.metrics)
    ? rawPos.metrics.map((m, i) => ({
        id: m.id || `metric-${i + 1}`,
        value: toLocalized(m.value),
        label: toLocalized(m.label)
      }))
    : [];

  const profile = {
    name: toLocalized(rawProfile.name),
    initials: typeof rawProfile.initials === 'string' && rawProfile.initials.trim()
      ? rawProfile.initials.trim().slice(0, 3).toUpperCase()
      : 'TL',
    location: toLocalized(rawProfile.location),
    avatar: {
      url: sanitizeUrl(
        isV2 ? (rawProfile.avatar?.url || '') : (rawProfile.avatarPath || ''),
        { mode: 'image', avatar: true }
      ),
      publicId: typeof rawProfile.avatar?.publicId === 'string' ? rawProfile.avatar.publicId.trim() : '',
      alt: toLocalized(rawProfile.avatar?.alt || { 'zh-TW': '個人頭像', en: 'Profile portrait' })
    },
    positioning: {
      primaryTrack: rawPos.primaryTrack || 'fullstack-ai',
      primaryBadge: toLocalized(rawPos.primaryBadge || { 'zh-TW': '全端開發 × AI 應用', en: 'Fullstack & AI Engineering' }),
      headline: toLocalized(rawPos.headline || rawProfile.title),
      heroSummary: toLocalized(rawPos.heroSummary || rawProfile.heroDescription || rawProfile.intro),
      secondaryTrack: rawPos.secondaryTrack || 'data-bi',
      secondaryBridge: {
        label: toLocalized(rawBridge.label),
        summary: toLocalized(rawBridge.summary),
        targetAnchor: typeof rawBridge.targetAnchor === 'string' && rawBridge.targetAnchor.startsWith('#')
          ? rawBridge.targetAnchor
          : '#experience'
      },
      metrics
    },
    about: toLocalized(rawProfile.about || rawProfile.aboutDescription || rawProfile.aboutSection1),
    contact: { email, github, linkedin }
  };

  const projects = (Array.isArray(raw.projects) ? raw.projects : []).map((p, idx) => {
    const rawTech = Array.isArray(p.tech)
      ? p.tech.map((x) => String(x || '').trim()).filter(Boolean)
      : String(p.tech || '').split(/[/,]/).map((x) => x.trim()).filter(Boolean);
    const linkUrl = sanitizeUrl(p.linkUrl || p.link || '', { mode: 'external' });
    let linkStatus = p.linkStatus || (linkUrl ? 'live' : 'pending');
    if ((linkStatus === 'live' || linkStatus === 'repo') && !linkUrl) {
      linkStatus = 'pending';
    }
    return {
      id: p.id || `proj-${idx + 1}`,
      featured: Boolean(p.featured),
      order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx + 1,
      track: p.track === 'data-bi' ? 'data-bi' : 'fullstack-ai',
      name: toLocalized(p.name),
      summary: toLocalized(p.summary || p.desc),
      highlights: Array.isArray(p.highlights) ? p.highlights.map((h) => toLocalized(h)).filter((h) => h['zh-TW'] || h.en) : [],
      tech: rawTech,
      linkStatus,
      linkUrl,
      image: normalizeImage(p.image, p.photoPath || '')
    };
  });

  const experience = (Array.isArray(raw.experience) ? raw.experience : []).map((e, idx) => ({
    id: e.id || `exp-${idx + 1}`,
    type: String(e.type || 'Work').toLowerCase() === 'education' ? 'Education' : 'Work',
    startDate: typeof e.startDate === 'string' ? e.startDate.trim() : '',
    endDate: typeof e.endDate === 'string' ? e.endDate.trim() : '',
    isCurrent: Boolean(e.isCurrent),
    periodNote: toLocalized(e.periodNote || e.period),
    company: toLocalized(e.company),
    role: toLocalized(e.role),
    summary: toLocalized(e.summary),
    highlights: Array.isArray(e.highlights) ? e.highlights.map((h) => toLocalized(h)).filter((h) => h['zh-TW'] || h.en) : [],
    order: Number.isFinite(Number(e.order)) ? Number(e.order) : idx + 1
  }));

  const skills = (Array.isArray(raw.skills) ? raw.skills : []).map((s, idx) => ({
    id: s.id || `skill-${idx + 1}`,
    track: s.track === 'data-bi' ? 'data-bi' : 'fullstack-ai',
    order: Number.isFinite(Number(s.order)) ? Number(s.order) : idx + 1,
    name: toLocalized(s.name),
    items: (Array.isArray(s.items) ? s.items : []).map((item) => {
      const levelKey = LEVEL_MAP[item.levelKey]
        ? item.levelKey
        : (LEGACY_LEVEL_TO_KEY[item.level] || 'intermediate');
      return {
        name: String(item.name || '').trim(),
        levelKey
      };
    }).filter((item) => item.name)
  }));

  const normalizeCredential = (list, prefix) =>
    (Array.isArray(list) ? list : []).map((c, idx) => ({
      id: c.id || `${prefix}-${idx + 1}`,
      name: toLocalized(c.name),
      issuer: toLocalized(c.issuer),
      year: String(c.year || '').trim(),
      link: sanitizeUrl(c.link || '', { mode: 'external' }),
      desc: toLocalized(c.desc),
      image: normalizeImage(c.image, c.photoPath || '')
    }));

  const seoRaw = raw.seo && typeof raw.seo === 'object' ? raw.seo : {};
  const seo = {
    siteTitle: toLocalized(seoRaw.siteTitle || profile.name),
    description: toLocalized(seoRaw.description || profile.positioning.heroSummary),
    ogImage: sanitizeUrl(seoRaw.ogImage || '', { mode: 'image' })
  };

  return {
    schemaVersion: 2,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    seo,
    profile,
    projects,
    experience,
    skills,
    certificates: normalizeCredential(raw.certificates, 'cert'),
    awards: normalizeCredential(raw.awards, 'award'),
    courses: normalizeCredential(raw.courses, 'course')
  };
}

// --- Avatar Monogram Fallback ---

function buildMonogramDataUri(initials, theme) {
  const safeInitials = String(initials || 'TL').replace(/[^A-Za-z0-9]/g, '').slice(0, 3) || 'TL';
  const bg = theme === 'light' ? '#1d4ed8' : '#0f294a';
  const ring = theme === 'light' ? '#93c5fd' : '#38bdf8';
  const fg = '#ffffff';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="120" fill="${bg}"/><circle cx="120" cy="120" r="108" fill="none" stroke="${ring}" stroke-width="4" opacity="0.7"/><text x="120" y="136" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="78" font-weight="700" letter-spacing="4" fill="${fg}">${safeInitials}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function applyAvatar(imgEl, avatarConfig, initials) {
  if (!imgEl) return;
  const fallbackUri = buildMonogramDataUri(initials, state.theme);
  const altText = t(avatarConfig?.alt) || t(state.cv?.profile?.name) || 'Profile Avatar';
  imgEl.alt = altText;

  const validUrl = sanitizeUrl(avatarConfig?.url || '', { mode: 'image', avatar: true });
  if (!validUrl) {
    imgEl.dataset.avatarFallback = 'true';
    imgEl.src = fallbackUri;
    return;
  }

  delete imgEl.dataset.avatarFallback;
  imgEl.addEventListener(
    'error',
    () => {
      imgEl.dataset.avatarFallback = 'true';
      imgEl.src = buildMonogramDataUri(initials, state.theme);
    },
    { once: true }
  );
  imgEl.src = validUrl;
}

// --- Sorting & Formatting ---

function sortExperienceDeterministic(items) {
  return [...items].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    const endCmp = (b.endDate || '').localeCompare(a.endDate || '');
    if (endCmp !== 0) return endCmp;
    const startCmp = (b.startDate || '').localeCompare(a.startDate || '');
    if (startCmp !== 0) return startCmp;
    return (a.order || 999) - (b.order || 999);
  });
}

function formatExperiencePeriod(item, lang) {
  const ui = UI_TEXT[lang];
  if (item.startDate) {
    const start = item.startDate.replace('-', '/');
    const end = item.isCurrent
      ? ui.badges.present
      : (item.endDate ? item.endDate.replace('-', '/') : ui.badges.present);
    return `${start} – ${end}`;
  }
  return t(item.periodNote, lang);
}

// --- Language & Theme ---

function resolveInitialLang() {
  const params = new URLSearchParams(window.location.search);
  const queryLang = params.get('lang');
  if (SUPPORTED_LANGS.includes(queryLang)) return queryLang;

  const hashMatch = window.location.hash.match(/lang=(zh-TW|en)/);
  if (hashMatch && SUPPORTED_LANGS.includes(hashMatch[1])) return hashMatch[1];

  const saved = localStorage.getItem(LANG_PREF_KEY);
  if (SUPPORTED_LANGS.includes(saved)) return saved;

  return 'zh-TW';
}

function resolveInitialTheme() {
  const saved = localStorage.getItem(THEME_PREF_KEY);
  if (SUPPORTED_THEMES.includes(saved)) return saved;
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function applyTheme(theme, persist = true) {
  const next = SUPPORTED_THEMES.includes(theme) ? theme : 'dark';
  state.theme = next;
  document.documentElement.setAttribute('data-theme', next);
  if (persist) {
    localStorage.setItem(THEME_PREF_KEY, next);
  }
  updateThemeButton();
  if (state.cv && document.getElementById('hero-avatar')?.dataset.avatarFallback === 'true') {
    applyAvatar(
      document.getElementById('hero-avatar'),
      state.cv.profile.avatar,
      state.cv.profile.initials
    );
  }
}

function updateThemeButton() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const ui = UI_TEXT[state.lang].themeToggle;
  btn.textContent = state.theme === 'dark' ? ui.dark : ui.light;
  btn.setAttribute('aria-label', state.theme === 'dark' ? ui.ariaDark : ui.ariaLight);
}

function syncSeoAndUrl(lang, updateUrl = true) {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    window.history.replaceState(null, '', url.toString());
  }

  if (!state.cv) return;
  const titleText = t(state.cv.seo.siteTitle, lang) || t(state.cv.profile.name, lang);
  const descText = t(state.cv.seo.description, lang) || t(state.cv.profile.positioning.heroSummary, lang);

  if (!state.printRestore) {
    document.title = titleText;
  }

  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', descText);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', titleText);
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', descText);
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) {
    const canonUrl = new URL(window.location.href);
    canonUrl.searchParams.set('lang', lang);
    canonUrl.hash = '';
    canonical.setAttribute('href', canonUrl.toString());
  }
}

function applyStaticUiLabels(lang) {
  const ui = UI_TEXT[lang];
  const skip = document.getElementById('skip-link');
  if (skip) skip.textContent = ui.skipLink;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const [group, prop] = key.split('.');
    if (ui[group] && ui[group][prop]) {
      el.textContent = ui[group][prop];
    }
  });

  const ctaProj = document.getElementById('hero-cta-projects');
  if (ctaProj) ctaProj.textContent = ui.hero.ctaProjects;
  const ctaContact = document.getElementById('hero-cta-contact');
  if (ctaContact) ctaContact.textContent = ui.hero.ctaContact;
  const pdfZh = document.getElementById('export-pdf-zh');
  if (pdfZh) pdfZh.textContent = ui.hero.exportZh;
  const pdfEn = document.getElementById('export-pdf-en');
  if (pdfEn) pdfEn.textContent = ui.hero.exportEn;

  const langBtn = document.getElementById('lang-toggle');
  if (langBtn) {
    langBtn.textContent = ui.langToggle.label;
    langBtn.setAttribute('aria-label', ui.langToggle.aria);
  }

  const loadingText = document.getElementById('loading-text');
  if (loadingText) loadingText.textContent = ui.states.loading;
  const errorTitle = document.getElementById('error-title');
  if (errorTitle) errorTitle.textContent = ui.states.errorTitle;
  const errorMsg = document.getElementById('error-message');
  if (errorMsg) errorMsg.textContent = ui.states.errorMessage;
  const retryBtn = document.getElementById('retry-load-btn');
  if (retryBtn) retryBtn.textContent = ui.states.retry;
  const emptyGlobal = document.getElementById('empty-global-text');
  if (emptyGlobal) emptyGlobal.textContent = ui.states.emptyGlobal;
  const backTop = document.getElementById('back-to-top-link');
  if (backTop) backTop.textContent = ui.backToTop;
  const lbClose = document.getElementById('lightbox-close');
  if (lbClose) lbClose.setAttribute('aria-label', ui.closeLightbox);

  updateThemeButton();
}

// --- Renderers (100% Pure DOM APIs) ---

function createEmptyState(message) {
  const div = document.createElement('div');
  div.className = 'empty-state';
  div.textContent = message;
  return div;
}

function renderHero(data, lang) {
  const { profile } = data;
  const pos = profile.positioning;
  const ui = UI_TEXT[lang];

  const badgeEl = document.getElementById('hero-primary-badge');
  if (badgeEl) badgeEl.textContent = t(pos.primaryBadge, lang);

  const nameEl = document.getElementById('hero-name');
  if (nameEl) nameEl.textContent = t(profile.name, lang);

  const titleEl = document.getElementById('hero-title');
  if (titleEl) titleEl.textContent = t(pos.headline, lang);

  const introEl = document.getElementById('hero-intro');
  if (introEl) appendMultilineText(introEl, t(pos.heroSummary, lang));

  applyAvatar(document.getElementById('hero-avatar'), profile.avatar, profile.initials);

  // Hero metadata badges (NO phone!)
  const metaEl = document.getElementById('hero-meta');
  if (metaEl) {
    metaEl.replaceChildren();
    const loc = t(profile.location, lang);
    if (loc) {
      const span = document.createElement('span');
      span.className = 'badge badge-muted';
      span.textContent = loc;
      metaEl.appendChild(span);
    }
    if (profile.contact.email) {
      const mail = document.createElement('a');
      mail.className = 'badge';
      mail.href = sanitizeUrl(profile.contact.email, { mode: 'email' });
      mail.textContent = profile.contact.email;
      metaEl.appendChild(mail);
    }
  }

  // Print contact bar (plain text email + valid links, NO phone)
  const printBar = document.getElementById('print-contact-bar');
  if (printBar) {
    printBar.replaceChildren();
    const addPrintItem = (label, value) => {
      if (!value) return;
      const span = document.createElement('span');
      const strong = document.createElement('strong');
      strong.textContent = `${label}: `;
      span.appendChild(strong);
      span.appendChild(document.createTextNode(value));
      printBar.appendChild(span);
    };
    addPrintItem(ui.contact.locationLabel, t(profile.location, lang));
    addPrintItem(ui.contact.emailLabel, profile.contact.email);
    if (profile.contact.github) addPrintItem('GitHub', profile.contact.github);
    if (profile.contact.linkedin) addPrintItem('LinkedIn', profile.contact.linkedin);
  }

  // KPI Metrics
  const kpiWrap = document.getElementById('hero-metrics');
  if (kpiWrap) {
    kpiWrap.replaceChildren();
    (pos.metrics || []).forEach((metric) => {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      const val = document.createElement('p');
      val.className = 'kpi-value';
      val.textContent = t(metric.value, lang);
      const label = document.createElement('p');
      label.className = 'kpi-label';
      label.textContent = t(metric.label, lang);
      card.append(val, label);
      kpiWrap.appendChild(card);
    });
  }

  // Secondary track bridge
  const bridgeWrap = document.getElementById('secondary-bridge');
  if (bridgeWrap) {
    bridgeWrap.replaceChildren();
    const bridgeLabel = t(pos.secondaryBridge.label, lang);
    const bridgeSummary = t(pos.secondaryBridge.summary, lang);
    if (!bridgeLabel && !bridgeSummary) {
      bridgeWrap.classList.add('is-hidden');
    } else {
      bridgeWrap.classList.remove('is-hidden');
      const textWrap = document.createElement('div');
      const h = document.createElement('p');
      h.className = 'secondary-bridge-title';
      h.textContent = bridgeLabel;
      const p = document.createElement('p');
      p.className = 'secondary-bridge-summary';
      p.textContent = bridgeSummary;
      textWrap.append(h, p);

      const link = document.createElement('a');
      link.className = 'btn ghost btn-sm secondary-bridge-link';
      link.href = pos.secondaryBridge.targetAnchor || '#experience';
      link.textContent = ui.hero.bridgeCta;

      bridgeWrap.append(textWrap, link);
    }
  }

  const footerName = document.getElementById('footer-name');
  if (footerName) {
    footerName.textContent = `© ${new Date().getFullYear()} ${t(profile.name, lang)}`.trim();
  }
}

function renderProjects(data, lang) {
  const grid = document.getElementById('projects-grid');
  if (!grid) return;
  grid.replaceChildren();
  const ui = UI_TEXT[lang];

  const sorted = [...(data.projects || [])].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    return (a.order || 999) - (b.order || 999);
  });

  const filtered = state.projectFilter === 'all'
    ? sorted
    : sorted.filter((p) => p.track === state.projectFilter);

  if (!filtered.length) {
    grid.appendChild(createEmptyState(ui.states.emptyProjects));
    return;
  }

  filtered.forEach((proj) => {
    const card = document.createElement('article');
    card.className = `card project-card${proj.featured ? ' is-featured' : ''}`;

    const top = document.createElement('div');
    top.className = 'project-top';

    if (proj.featured) {
      const feat = document.createElement('span');
      feat.className = 'badge';
      feat.textContent = ui.badges.featured;
      top.appendChild(feat);
    }

    const trackBadge = document.createElement('span');
    trackBadge.className = `badge ${proj.track === 'data-bi' ? 'badge-secondary' : 'badge-muted'}`;
    trackBadge.textContent = proj.track === 'data-bi' ? ui.badges.trackDataBi : ui.badges.trackFullstackAi;
    top.appendChild(trackBadge);

    const title = document.createElement('h3');
    title.textContent = t(proj.name, lang);

    const summary = document.createElement('p');
    summary.className = 'project-summary';
    appendMultilineText(summary, t(proj.summary, lang));

    card.append(top, title, summary);

    if (proj.image && proj.image.url) {
      card.appendChild(createMediaTrigger(proj.image.url, t(proj.image.alt, lang) || t(proj.name, lang), t(proj.name, lang), ui.badges.zoomImage));
    }

    if (proj.highlights && proj.highlights.length) {
      const ul = document.createElement('ul');
      ul.className = 'bullet-list';
      proj.highlights.forEach((h) => {
        const text = t(h, lang);
        if (!text) return;
        const li = document.createElement('li');
        li.textContent = text;
        ul.appendChild(li);
      });
      if (ul.childElementCount) card.appendChild(ul);
    }

    if (proj.tech && proj.tech.length) {
      const tags = document.createElement('div');
      tags.className = 'tags';
      proj.tech.forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'tag-chip';
        chip.textContent = tag;
        tags.appendChild(chip);
      });
      card.appendChild(tags);
    }

    const footer = document.createElement('div');
    footer.className = 'project-footer';
    const validLink = sanitizeUrl(proj.linkUrl, { mode: 'external' });
    if ((proj.linkStatus === 'live' || proj.linkStatus === 'repo') && validLink) {
      const a = document.createElement('a');
      a.className = 'btn ghost btn-sm';
      a.href = validLink;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = proj.linkStatus === 'repo' ? ui.badges.sourceCode : ui.badges.liveDemo;
      footer.appendChild(a);
    } else {
      const statusBadge = document.createElement('span');
      statusBadge.className = 'badge badge-muted';
      statusBadge.textContent = proj.linkStatus === 'private' ? ui.badges.statusPrivate : ui.badges.statusPending;
      footer.appendChild(statusBadge);
    }
    card.appendChild(footer);

    grid.appendChild(card);
  });
}

function renderExperienceList(containerId, items, typeLabel, emptyText, lang) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  wrap.replaceChildren();

  const sorted = sortExperienceDeterministic(items);
  if (!sorted.length) {
    wrap.appendChild(createEmptyState(emptyText));
    return;
  }

  sorted.forEach((item) => {
    const article = document.createElement('article');
    article.className = 'timeline-item';

    const header = document.createElement('div');
    header.className = 'timeline-header';

    const badge = document.createElement('span');
    badge.className = item.type === 'Work' ? 'badge' : 'badge badge-secondary';
    badge.textContent = typeLabel;

    const period = document.createElement('span');
    period.className = 'timeline-period';
    period.textContent = formatExperiencePeriod(item, lang);

    header.append(badge, period);

    const heading = document.createElement('h4');
    const companyText = t(item.company, lang);
    const roleText = t(item.role, lang);
    heading.textContent = roleText ? `${companyText} — ${roleText}` : companyText;

    article.append(header, heading);

    const summaryText = t(item.summary, lang);
    if (summaryText) {
      const summary = document.createElement('p');
      summary.className = 'timeline-summary';
      appendMultilineText(summary, summaryText);
      article.appendChild(summary);
    }

    if (item.highlights && item.highlights.length) {
      const ul = document.createElement('ul');
      ul.className = 'bullet-list';
      item.highlights.forEach((h) => {
        const text = t(h, lang);
        if (!text) return;
        const li = document.createElement('li');
        li.textContent = text;
        ul.appendChild(li);
      });
      if (ul.childElementCount) article.appendChild(ul);
    }

    wrap.appendChild(article);
  });
}

function renderExperience(data, lang) {
  const ui = UI_TEXT[lang];
  const all = data.experience || [];
  const work = all.filter((e) => e.type === 'Work');
  const edu = all.filter((e) => e.type === 'Education');
  renderExperienceList('work-timeline', work, ui.badges.work, ui.states.emptyWork, lang);
  renderExperienceList('education-timeline', edu, ui.badges.education, ui.states.emptyEducation, lang);
}

function renderSkills(data, lang) {
  const grid = document.getElementById('skills-grid');
  if (!grid) return;
  grid.replaceChildren();
  const ui = UI_TEXT[lang];

  const sorted = [...(data.skills || [])].sort((a, b) => (a.order || 999) - (b.order || 999));
  if (!sorted.length) {
    grid.appendChild(createEmptyState(ui.states.emptySkills));
    return;
  }

  sorted.forEach((group) => {
    const card = document.createElement('article');
    card.className = 'card skill-card';

    const head = document.createElement('div');
    head.className = 'skill-card-head';

    const h3 = document.createElement('h3');
    h3.textContent = t(group.name, lang);

    const track = document.createElement('span');
    track.className = `badge ${group.track === 'data-bi' ? 'badge-secondary' : 'badge-muted'}`;
    track.textContent = group.track === 'data-bi' ? ui.badges.trackDataBi : ui.badges.trackFullstackAi;

    head.append(h3, track);
    card.appendChild(head);

    const ul = document.createElement('ul');
    ul.className = 'skill-list';
    (group.items || []).forEach((item) => {
      const li = document.createElement('li');
      li.className = 'skill-item';

      const name = document.createElement('span');
      name.className = 'skill-name';
      name.textContent = item.name;

      const meta = LEVEL_MAP[item.levelKey] || LEVEL_MAP.intermediate;
      const badge = document.createElement('span');
      badge.className = 'badge badge-muted';
      badge.textContent = meta[lang];

      const meter = document.createElement('span');
      meter.className = 'level-meter';
      meter.setAttribute('aria-label', `${meta[lang]} (${meta.score}/5)`);
      for (let i = 0; i < 5; i += 1) {
        const cell = document.createElement('span');
        cell.className = i < meta.score ? 'level-cell filled' : 'level-cell';
        meter.appendChild(cell);
      }

      li.append(name, badge, meter);
      ul.appendChild(li);
    });

    card.appendChild(ul);
    grid.appendChild(card);
  });
}

function createMediaTrigger(url, altText, titleText, zoomLabel) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'media-trigger';
  btn.setAttribute('aria-label', `${zoomLabel}: ${titleText}`);

  const img = document.createElement('img');
  img.className = 'award-photo';
  img.src = url;
  img.alt = altText || titleText;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener(
    'error',
    () => {
      btn.classList.add('is-hidden');
    },
    { once: true }
  );

  const hint = document.createElement('span');
  hint.className = 'media-zoom-hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.textContent = zoomLabel;

  btn.addEventListener('click', () => openLightbox(url, titleText, altText || titleText, btn));
  btn.append(img, hint);
  return btn;
}

function renderCredentialGroup(targetId, list, badgeLabel, emptyMessage, lang) {
  const grid = document.getElementById(targetId);
  if (!grid) return;
  grid.replaceChildren();
  const ui = UI_TEXT[lang];

  if (!list || !list.length) {
    grid.appendChild(createEmptyState(emptyMessage));
    return;
  }

  list.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'card achievement-card';

    const top = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = 'badge badge-muted';
    badge.textContent = badgeLabel;
    top.appendChild(badge);
    card.appendChild(top);

    const titleText = t(item.name, lang);
    if (item.image && item.image.url) {
      card.appendChild(
        createMediaTrigger(item.image.url, t(item.image.alt, lang) || titleText, titleText, ui.badges.zoomImage)
      );
    }

    const h4 = document.createElement('h4');
    h4.textContent = titleText;
    card.appendChild(h4);

    const issuerText = t(item.issuer, lang);
    const metaParts = [issuerText, item.year].filter(Boolean);
    if (metaParts.length) {
      const meta = document.createElement('p');
      meta.className = 'achievement-meta';
      meta.textContent = metaParts.join(' · ');
      card.appendChild(meta);
    }

    const descText = t(item.desc, lang);
    if (descText) {
      const desc = document.createElement('p');
      desc.className = 'achievement-desc';
      appendMultilineText(desc, descText);
      card.appendChild(desc);
    }

    const validLink = sanitizeUrl(item.link, { mode: 'external' });
    if (validLink) {
      const a = document.createElement('a');
      a.className = 'btn ghost btn-sm';
      a.href = validLink;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = ui.badges.viewLink;
      card.appendChild(a);
    }

    grid.appendChild(card);
  });
}

function renderAbout(data, lang) {
  const wrap = document.getElementById('about-content');
  if (!wrap) return;
  const aboutText = t(data.profile.about, lang) || t(data.profile.positioning.heroSummary, lang);
  if (!aboutText) {
    wrap.replaceChildren(createEmptyState(UI_TEXT[lang].states.emptyAbout));
    return;
  }
  appendParagraphs(wrap, aboutText);
}

function renderContact(data, lang) {
  const wrap = document.getElementById('contact-card');
  if (!wrap) return;
  wrap.replaceChildren();
  const ui = UI_TEXT[lang].contact;
  const { contact, location } = data.profile;
  const locText = t(location, lang);

  if (!locText && !contact.email && !contact.github && !contact.linkedin) {
    wrap.appendChild(createEmptyState(ui.empty));
    return;
  }

  const card = document.createElement('div');
  card.className = 'card contact-card-inner';

  if (locText) {
    const row = document.createElement('div');
    row.className = 'contact-row';
    row.appendChild(createSvgIcon(['M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z', 'M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z']));
    const label = document.createElement('strong');
    label.textContent = `${ui.locationLabel}：`;
    const val = document.createElement('span');
    val.textContent = locText;
    row.append(label, val);
    card.appendChild(row);
  }

  if (contact.email) {
    const row = document.createElement('div');
    row.className = 'contact-row';
    row.appendChild(createSvgIcon(['M4 4h16v16H4z', 'M4 6l8 6 8-6']));
    const label = document.createElement('strong');
    label.textContent = `${ui.emailLabel}：`;

    const mailLink = document.createElement('a');
    mailLink.href = sanitizeUrl(contact.email, { mode: 'email' });
    mailLink.textContent = contact.email;

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn ghost btn-sm copy-email-btn';
    copyBtn.textContent = ui.copyEmail;
    copyBtn.addEventListener('click', () => copyEmailToClipboard(contact.email));

    row.append(label, mailLink, copyBtn);
    card.appendChild(row);
  }

  const validLinks = [];
  if (contact.github) validLinks.push({ label: ui.github, href: contact.github });
  if (contact.linkedin) validLinks.push({ label: ui.linkedin, href: contact.linkedin });

  if (validLinks.length) {
    const linksRow = document.createElement('div');
    linksRow.className = 'contact-links';
    validLinks.forEach((item) => {
      const a = document.createElement('a');
      a.className = 'btn ghost btn-sm';
      a.href = item.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = item.label;
      linksRow.appendChild(a);
    });
    card.appendChild(linksRow);
  }

  wrap.appendChild(card);
}

async function copyEmailToClipboard(email) {
  const statusEl = document.getElementById('copy-status');
  const ui = UI_TEXT[state.lang].contact;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(email);
      if (statusEl) statusEl.textContent = ui.copied;
    } else {
      throw new Error('Clipboard API unavailable');
    }
  } catch {
    if (statusEl) statusEl.textContent = ui.copyFailed;
  }
}

function renderAll(updateUrl = false) {
  applyStaticUiLabels(state.lang);
  syncSeoAndUrl(state.lang, updateUrl);
  if (!state.cv) return;

  const cv = state.cv;
  const isCompletelyEmpty =
    !t(cv.profile.name, state.lang) &&
    !cv.projects.length &&
    !cv.experience.length &&
    !cv.skills.length &&
    !cv.certificates.length &&
    !cv.awards.length &&
    !cv.courses.length;

  const emptyGlobal = document.getElementById('empty-global-state');
  const sections = document.getElementById('cv-sections');
  if (isCompletelyEmpty) {
    emptyGlobal?.classList.remove('is-hidden');
    sections?.classList.add('is-hidden');
    return;
  }

  emptyGlobal?.classList.add('is-hidden');
  sections?.classList.remove('is-hidden');

  renderHero(cv, state.lang);
  renderProjects(cv, state.lang);
  renderExperience(cv, state.lang);
  renderSkills(cv, state.lang);

  const ui = UI_TEXT[state.lang];
  renderCredentialGroup('certificates-grid', cv.certificates, ui.badges.certificate, ui.states.emptyCertificates, state.lang);
  renderCredentialGroup('awards-grid', cv.awards, ui.badges.award, ui.states.emptyAwards, state.lang);
  renderCredentialGroup('courses-grid', cv.courses, ui.badges.course, ui.states.emptyCourses, state.lang);

  renderAbout(cv, state.lang);
  renderContact(cv, state.lang);
}

// --- Native <dialog> Lightbox ---

function openLightbox(url, title, caption, triggerEl) {
  const dialog = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const titleEl = document.getElementById('lightbox-title');
  const captionEl = document.getElementById('lightbox-caption');
  if (!dialog || !img) return;

  state.lastLightboxTrigger = triggerEl || document.activeElement;
  img.src = url;
  img.alt = caption || title;
  if (titleEl) titleEl.textContent = title || '';
  if (captionEl) captionEl.textContent = caption && caption !== title ? caption : '';

  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', 'open');
  }
}

function setupLightbox() {
  const dialog = document.getElementById('image-lightbox');
  const closeBtn = document.getElementById('lightbox-close');
  if (!dialog) return;

  const restoreFocus = () => {
    const trigger = state.lastLightboxTrigger;
    state.lastLightboxTrigger = null;
    if (trigger && typeof trigger.focus === 'function') {
      trigger.focus();
    }
  };

  closeBtn?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', restoreFocus);
}

// --- Independent Bilingual A4 PDF Export ---

async function exportResumePdf(targetLang) {
  if (!state.cv || !SUPPORTED_LANGS.includes(targetLang)) return;

  const prevLang = state.lang;
  const prevTitle = document.title;

  state.printRestore = { prevLang, prevTitle };
  if (state.lang !== targetLang) {
    state.lang = targetLang;
    renderAll(false);
  }
  document.title = targetLang === 'en' ? 'Terry_Liu_Resume_EN' : 'Terry_Liu_Resume_ZH';

  const restoreAfterPrint = () => {
    if (!state.printRestore) return;
    const { prevLang: oldLang, prevTitle: oldTitle } = state.printRestore;
    state.printRestore = null;
    if (state.lang !== oldLang) {
      state.lang = oldLang;
      renderAll(false);
    }
    document.title = oldTitle;
  };

  window.addEventListener('afterprint', restoreAfterPrint, { once: true });

  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (document.fonts && document.fonts.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 400))
    ]);
  }

  window.print();
}

// --- Data Fetching ---

async function loadCvData() {
  const loadingEl = document.getElementById('loading-state');
  const errorEl = document.getElementById('error-state');
  const sectionsEl = document.getElementById('cv-sections');

  loadingEl?.classList.remove('is-hidden');
  errorEl?.classList.add('is-hidden');
  sectionsEl?.classList.add('is-hidden');

  try {
    const res = await fetch('./cv-data.json', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const raw = await res.json();
    state.cv = normalizeCvData(raw);
    loadingEl?.classList.add('is-hidden');
    renderAll(false);
  } catch (err) {
    console.error('Failed to load ./cv-data.json:', err);
    state.cv = null;
    loadingEl?.classList.add('is-hidden');
    sectionsEl?.classList.add('is-hidden');
    errorEl?.classList.remove('is-hidden');
  }
}

// --- Event Wiring ---

function setupControls() {
  const langBtn = document.getElementById('lang-toggle');
  langBtn?.addEventListener('click', () => {
    state.lang = state.lang === 'zh-TW' ? 'en' : 'zh-TW';
    localStorage.setItem(LANG_PREF_KEY, state.lang);
    renderAll(true);
  });

  const themeBtn = document.getElementById('theme-toggle');
  themeBtn?.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
  });

  const menuBtn = document.getElementById('nav-menu-toggle');
  const navMenu = document.getElementById('nav-menu');
  menuBtn?.addEventListener('click', () => {
    const expanded = menuBtn.getAttribute('aria-expanded') === 'true';
    menuBtn.setAttribute('aria-expanded', String(!expanded));
    navMenu?.classList.toggle('is-open', !expanded);
  });

  navMenu?.addEventListener('click', (event) => {
    if (event.target.closest('a') && navMenu.classList.contains('is-open')) {
      navMenu.classList.remove('is-open');
      menuBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  const filterWrap = document.getElementById('project-filters');
  filterWrap?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-track-filter]');
    if (!btn) return;
    state.projectFilter = btn.getAttribute('data-track-filter') || 'all';
    filterWrap.querySelectorAll('[data-track-filter]').forEach((chip) => {
      const active = chip === btn;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
    if (state.cv) renderProjects(state.cv, state.lang);
  });

  document.getElementById('export-pdf-zh')?.addEventListener('click', () => exportResumePdf('zh-TW'));
  document.getElementById('export-pdf-en')?.addEventListener('click', () => exportResumePdf('en'));
  document.getElementById('retry-load-btn')?.addEventListener('click', () => loadCvData());
}

function bootstrap() {
  state.lang = resolveInitialLang();
  applyTheme(resolveInitialTheme(), false);
  applyStaticUiLabels(state.lang);
  applyAvatar(document.getElementById('hero-avatar'), { url: '' }, 'TL');
  setupControls();
  setupLightbox();
  loadCvData();
}

bootstrap();
