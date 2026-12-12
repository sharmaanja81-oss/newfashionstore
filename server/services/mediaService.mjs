import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.mjs';
import { execute, queryOne, queryAll } from '../db.mjs';

/**
 * Validates file buffer magic bytes against supported image formats
 */
export function detectImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4E &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0D &&
    buffer[5] === 0x0A &&
    buffer[6] === 0x1A &&
    buffer[7] === 0x0A
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: 'RIFF' .... 'WEBP'
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  // SVG support for vector graphics / hangers (Starts with <?xml or <svg)
  const prefix = buffer.slice(0, 100).toString('utf8').trim().toLowerCase();
  if (prefix.startsWith('<?xml') || prefix.startsWith('<svg') || prefix.includes('<svg')) {
    return { mime: 'image/svg+xml', ext: 'svg' };
  }

  return null;
}

export function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = config.cloudinary || {};
  return Boolean(cloudName && apiKey && apiSecret);
}

function signCloudinaryParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

async function uploadToCloudinary({ buffer, mime, originalName }) {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'anjali-fashion';
  const signature = signCloudinaryParams({ folder, timestamp }, apiSecret);

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), originalName || 'upload.jpg');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: form
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    throw new Error(data.error?.message || `Cloudinary upload failed (${res.status})`);
  }
  return {
    publicId: data.public_id,
    url: data.secure_url
  };
}

/**
 * Saves an uploaded image file safely (Cloudinary when configured, else local uploads/)
 */
export async function saveUploadedFile({ buffer, originalName = 'upload.jpg' }) {
  if (!buffer || buffer.length === 0) {
    throw new Error('Empty file received');
  }

  const maxBytes = 5 * 1024 * 1024; // 5 MB
  if (buffer.length > maxBytes) {
    throw new Error('File exceeds maximum size limit of 5 MB');
  }

  const detected = detectImageMime(buffer);
  if (!detected) {
    throw new Error('Invalid image format. Only JPG, PNG, WebP, and SVG are allowed.');
  }

  let storedFilename;
  let storedUrl;

  if (isCloudinaryConfigured()) {
    const cloud = await uploadToCloudinary({
      buffer,
      mime: detected.mime,
      originalName
    });
    storedFilename = cloud.publicId;
    storedUrl = cloud.url;
  } else {
    storedFilename = `${crypto.randomUUID()}.${detected.ext}`;
    const diskPath = path.join(config.uploadDir, storedFilename);

    if (!fs.existsSync(config.uploadDir)) {
      fs.mkdirSync(config.uploadDir, { recursive: true });
    }

    fs.writeFileSync(diskPath, buffer);
    storedUrl = `uploads/${storedFilename}`;
  }

  const mediaId = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await execute(
    `INSERT INTO media (id, filename, original_name, path, mime_type, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      mediaId,
      storedFilename,
      originalName,
      storedUrl,
      detected.mime,
      buffer.length,
      createdAt
    ]
  );

  return {
    id: mediaId,
    filename: storedFilename,
    originalName,
    url: storedUrl,
    mimeType: detected.mime,
    size: buffer.length
  };
}

export async function deleteMediaByIdOrPath(idOrPath) {
  let decoded = idOrPath;
  try {
    decoded = decodeURIComponent(idOrPath);
  } catch (e) {}

  const row = await queryOne('SELECT * FROM media WHERE id = ? OR path = ?', [decoded, decoded]);
  const rel = row ? row.path : decoded;

  if (row && /^https?:\/\//i.test(rel) && isCloudinaryConfigured() && row.filename) {
    try {
      const { cloudName, apiKey, apiSecret } = config.cloudinary;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signCloudinaryParams({ public_id: row.filename, timestamp }, apiSecret);
      const form = new FormData();
      form.append('public_id', row.filename);
      form.append('api_key', apiKey);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);
      await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
        method: 'POST',
        body: form
      });
    } catch (e) {
      // ignore remote cleanup error
    }
  } else if (/^uploads\/[A-Za-z0-9._-]+$/.test(rel)) {
    const abs = path.join(config.rootDir, rel);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }

  if (row) {
    await execute('DELETE FROM media WHERE id = ?', [row.id]);
  }
}
