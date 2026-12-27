import { jsonError } from './http.js';

export const MAX_CV_PAYLOAD_BYTES = 512 * 1024; // 512 KB

const ALLOWED_TOP_LEVEL_KEYS = new Set([
  'schemaVersion',
  'updatedAt',
  'defaultLocale',
  'supportedLocales',
  'seo',
  'profile',
  'projects',
  'experience',
  'skills',
  'certificates',
  'awards',
  'courses',
]);

const REQUIRED_ARRAY_KEYS = [
  'projects',
  'experience',
  'skills',
  'certificates',
  'awards',
  'courses',
];

const FORBIDDEN_PHONE_KEYS = new Set([
  'phone',
  'mobile',
  'tel',
  'telephone',
  'cell',
  'cellphone',
  'phonenumber',
]);

const IMAGE_FIELD_KEYS = new Set([
  'url',
  'ogImage',
  'avatarPath',
  'imagePath',
  'imageUrl',
  'src',
]);

const LINK_FIELD_KEYS = new Set(['href', 'linkUrl', 'link', 'github', 'linkedin']);

const RELATIVE_ASSET_REGEX = /^\.\/assets\/images\/[a-zA-Z0-9._-]+$/;
const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;
const MAX_RECURSION_DEPTH = 20;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripControlChars(str) {
  return str.replace(/[\u0000-\u001F\u007F]+/g, '');
}

function containsDangerousScheme(raw) {
  if (/data\s*:\s*image\//i.test(raw)) {
    return 'Inline data:image/ URIs are not allowed';
  }
  const normalized = stripControlChars(raw).trim();
  if (/^(javascript|vbscript|file)\s*:/i.test(normalized)) {
    return 'Dangerous URI scheme is not allowed';
  }
  if (/(javascript|vbscript)\s*:/i.test(normalized)) {
    return 'Dangerous URI scheme is not allowed';
  }
  return null;
}

export function isValidImageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (containsDangerousScheme(trimmed)) return false;

  if (RELATIVE_ASSET_REGEX.test(trimmed)) {
    return !trimmed.includes('..');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname.toLowerCase() !== 'res.cloudinary.com') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.pathname.length <= 1 || parsed.pathname.includes('..')) return false;
    return true;
  } catch {
    return false;
  }
}

export function isValidExternalUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (containsDangerousScheme(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.hostname) return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

function walkAndValidate(node, path, errors, depth = 0) {
  if (depth > MAX_RECURSION_DEPTH) {
    errors.push({ path, message: 'Object nesting depth exceeded' });
    return;
  }

  if (typeof node === 'string') {
    const danger = containsDangerousScheme(node);
    if (danger) {
      errors.push({ path, message: danger });
    }
    return;
  }

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      walkAndValidate(node[i], `${path}[${i}]`, errors, depth + 1);
    }
    return;
  }

  if (isPlainObject(node)) {
    for (const [key, value] of Object.entries(node)) {
      const childPath = `${path}.${key}`;
      const lowerKey = key.toLowerCase();

      if (
        (path === 'cv.profile' || path.startsWith('cv.profile.')) &&
        FORBIDDEN_PHONE_KEYS.has(lowerKey)
      ) {
        errors.push({
          path: childPath,
          message: 'Public phone fields are prohibited in cv.profile',
        });
        continue;
      }

      if (IMAGE_FIELD_KEYS.has(key)) {
        if (typeof value !== 'string') {
          errors.push({ path: childPath, message: 'Image field must be a string' });
          continue;
        }
        if (!isValidImageUrl(value)) {
          errors.push({
            path: childPath,
            message:
              'Image URL must be empty, https://res.cloudinary.com/..., or ./assets/images/<filename>',
          });
          continue;
        }
      } else if (LINK_FIELD_KEYS.has(key)) {
        if (typeof value !== 'string') {
          errors.push({ path: childPath, message: 'Link field must be a string' });
          continue;
        }
        if (!isValidExternalUrl(value)) {
          errors.push({
            path: childPath,
            message: 'External link must be empty or a valid https:// URL',
          });
          continue;
        }
      }

      walkAndValidate(value, childPath, errors, depth + 1);
    }
  }
}

export function validateCvUpdatePayload(body) {
  const errors = [];

  if (!isPlainObject(body)) {
    return {
      ok: false,
      response: jsonError(400, 'VALIDATION_FAILED', 'Payload must be a JSON object'),
    };
  }

  const baseSha = typeof body.baseSha === 'string' ? body.baseSha.trim() : '';
  if (!baseSha || baseSha.length > 128 || /\s/.test(baseSha)) {
    errors.push({ path: 'baseSha', message: 'baseSha must be a non-empty string' });
  }

  let commitMessage = 'Update cv-data.json via admin';
  if (body.commitMessage !== undefined && body.commitMessage !== null) {
    if (typeof body.commitMessage !== 'string') {
      errors.push({ path: 'commitMessage', message: 'commitMessage must be a string' });
    } else if (/[\r\n]/.test(body.commitMessage)) {
      errors.push({ path: 'commitMessage', message: 'commitMessage must be a single line' });
    } else {
      const trimmedMsg = body.commitMessage.trim();
      if (trimmedMsg.length > 200) {
        errors.push({
          path: 'commitMessage',
          message: 'commitMessage must be 200 characters or fewer',
        });
      } else if (trimmedMsg.length > 0) {
        commitMessage = trimmedMsg;
      }
    }
  }

  const { cv } = body;
  if (!isPlainObject(cv)) {
    errors.push({ path: 'cv', message: 'cv must be an object' });
    return {
      ok: false,
      response: jsonError(400, 'VALIDATION_FAILED', 'CV payload validation failed', { errors }),
    };
  }

  if (cv.schemaVersion !== 2) {
    errors.push({ path: 'cv.schemaVersion', message: 'cv.schemaVersion must equal 2' });
  }

  for (const key of Object.keys(cv)) {
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      errors.push({ path: `cv.${key}`, message: `Unexpected top-level key "${key}"` });
    }
  }

  if (!isPlainObject(cv.profile)) {
    errors.push({ path: 'cv.profile', message: 'cv.profile must be an object' });
  }

  for (const arrayKey of REQUIRED_ARRAY_KEYS) {
    if (!Array.isArray(cv[arrayKey])) {
      errors.push({ path: `cv.${arrayKey}`, message: `cv.${arrayKey} must be an array` });
    }
  }

  if (cv.updatedAt !== undefined && typeof cv.updatedAt !== 'string') {
    errors.push({ path: 'cv.updatedAt', message: 'cv.updatedAt must be a string' });
  }

  if (cv.defaultLocale !== undefined) {
    if (typeof cv.defaultLocale !== 'string' || !['zh-TW', 'en'].includes(cv.defaultLocale)) {
      errors.push({
        path: 'cv.defaultLocale',
        message: 'cv.defaultLocale must be "zh-TW" or "en"',
      });
    }
  }

  if (cv.supportedLocales !== undefined) {
    if (
      !Array.isArray(cv.supportedLocales) ||
      cv.supportedLocales.some((item) => typeof item !== 'string' || !item.trim())
    ) {
      errors.push({
        path: 'cv.supportedLocales',
        message: 'cv.supportedLocales must be an array of locale strings',
      });
    }
  }

  if (cv.seo !== undefined && !isPlainObject(cv.seo)) {
    errors.push({ path: 'cv.seo', message: 'cv.seo must be an object' });
  }

  if (isPlainObject(cv.profile) && cv.profile.contact !== undefined) {
    if (!isPlainObject(cv.profile.contact)) {
      errors.push({ path: 'cv.profile.contact', message: 'cv.profile.contact must be an object' });
    } else {
      const email = cv.profile.contact.email;
      if (email !== undefined && email !== '') {
        if (
          typeof email !== 'string' ||
          email.trim().length > 254 ||
          !EMAIL_REGEX.test(email.trim())
        ) {
          errors.push({
            path: 'cv.profile.contact.email',
            message: 'Contact email must be empty or a valid email address',
          });
        }
      }
    }
  }

  walkAndValidate(cv, 'cv', errors, 0);

  if (errors.length > 0) {
    return {
      ok: false,
      response: jsonError(400, 'VALIDATION_FAILED', 'CV payload validation failed', { errors }),
    };
  }

  return {
    ok: true,
    value: {
      baseSha,
      commitMessage,
      cv,
    },
  };
}
