import { jsonError } from './http.js';

export const ALLOWED_CATEGORIES = Object.freeze([
  'avatar',
  'course',
  'certificate',
  'award',
  'project',
]);

export const ALLOWED_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_FILE_BYTES = 5242880; // 5 MB

const MIME_EXTENSIONS = Object.freeze({
  'image/jpeg': new Set(['.jpg', '.jpeg']),
  'image/png': new Set(['.png']),
  'image/webp': new Set(['.webp']),
});

const textEncoder = new TextEncoder();

export function isCloudinaryConfigured(env) {
  return Boolean(
    env &&
      typeof env.CLOUDINARY_CLOUD_NAME === 'string' &&
      env.CLOUDINARY_CLOUD_NAME.trim().length > 0 &&
      typeof env.CLOUDINARY_API_KEY === 'string' &&
      env.CLOUDINARY_API_KEY.trim().length > 0 &&
      typeof env.CLOUDINARY_API_SECRET === 'string' &&
      env.CLOUDINARY_API_SECRET.trim().length > 0 &&
      typeof env.CLOUDINARY_SIGNED_PRESET === 'string' &&
      env.CLOUDINARY_SIGNED_PRESET.trim().length > 0,
  );
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function computeCloudinarySignature({ folder, timestamp, upload_preset }, apiSecret) {
  // Strictly lock signed parameter keys to { folder, timestamp, upload_preset } sorted alphabetically.
  const signParams = {
    folder: String(folder),
    timestamp: String(timestamp),
    upload_preset: String(upload_preset),
  };

  const sortedQuery = Object.keys(signParams)
    .sort()
    .map((key) => `${key}=${signParams[key]}`)
    .join('&');

  const payload = `${sortedQuery}${String(apiSecret)}`;
  const digestBuffer = await crypto.subtle.digest('SHA-1', textEncoder.encode(payload));
  return bytesToHex(new Uint8Array(digestBuffer));
}

export function validateMediaSignPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'Request payload must be an object'),
    };
  }

  const category = typeof body.category === 'string' ? body.category.trim() : '';
  if (!ALLOWED_CATEGORIES.includes(category)) {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_CATEGORY', 'Unsupported media category', {
        allowedCategories: ALLOWED_CATEGORIES,
      }),
    };
  }

  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    return {
      ok: false,
      response: jsonError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported image MIME type', {
        allowedMimeTypes: ALLOWED_MIME_TYPES,
      }),
    };
  }

  const { sizeBytes } = body;
  if (typeof sizeBytes !== 'number' || !Number.isInteger(sizeBytes) || sizeBytes < 1) {
    return {
      ok: false,
      response: jsonError(400, 'INVALID_PAYLOAD', 'sizeBytes must be a positive integer'),
    };
  }

  if (sizeBytes > MAX_FILE_BYTES) {
    return {
      ok: false,
      response: jsonError(413, 'FILE_TOO_LARGE', 'File size exceeds 5 MB limit', {
        maxBytes: MAX_FILE_BYTES,
      }),
    };
  }

  if (body.filename !== undefined && body.filename !== null && body.filename !== '') {
    if (typeof body.filename !== 'string') {
      return {
        ok: false,
        response: jsonError(400, 'INVALID_PAYLOAD', 'filename must be a string'),
      };
    }

    const trimmedName = body.filename.trim();
    if (
      trimmedName.length > 255 ||
      trimmedName.includes('/') ||
      trimmedName.includes('\\') ||
      trimmedName.includes('\0')
    ) {
      return {
        ok: false,
        response: jsonError(400, 'INVALID_PAYLOAD', 'Invalid filename'),
      };
    }

    const dotIndex = trimmedName.lastIndexOf('.');
    if (dotIndex > 0) {
      const ext = trimmedName.slice(dotIndex).toLowerCase();
      const allowedExts = MIME_EXTENSIONS[mimeType];
      if (!allowedExts || !allowedExts.has(ext)) {
        return {
          ok: false,
          response: jsonError(
            415,
            'UNSUPPORTED_MEDIA_TYPE',
            'Filename extension does not match allowed image type',
            { allowedMimeTypes: ALLOWED_MIME_TYPES },
          ),
        };
      }
    }
  }

  return {
    ok: true,
    value: { category, mimeType, sizeBytes },
  };
}

export async function createCloudinaryUploadSignature(env, body, nowMs = Date.now()) {
  if (!isCloudinaryConfigured(env)) {
    return {
      ok: false,
      response: jsonError(503, 'CLOUDINARY_NOT_CONFIGURED', 'Cloudinary service is not configured'),
    };
  }

  const validation = validateMediaSignPayload(body);
  if (!validation.ok) {
    return validation;
  }

  const { category } = validation.value;
  const cloudName = env.CLOUDINARY_CLOUD_NAME.trim();
  const apiKey = env.CLOUDINARY_API_KEY.trim();
  const apiSecret = env.CLOUDINARY_API_SECRET;
  const uploadPreset = env.CLOUDINARY_SIGNED_PRESET.trim();
  const rootFolder =
    String(env.CLOUDINARY_UPLOAD_FOLDER || 'terry-cv')
      .trim()
      .replace(/^\/+|\/+$/g, '') || 'terry-cv';

  const folder = `${rootFolder}/${category}`;
  const timestamp = Math.floor(nowMs / 1000);
  const signature = await computeCloudinarySignature(
    {
      folder,
      timestamp,
      upload_preset: uploadPreset,
    },
    apiSecret,
  );

  return {
    ok: true,
    data: {
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      cloudName,
      apiKey,
      timestamp,
      signature,
      folder,
      uploadPreset,
      maxBytes: MAX_FILE_BYTES,
      allowedMimeTypes: [...ALLOWED_MIME_TYPES],
    },
  };
}
