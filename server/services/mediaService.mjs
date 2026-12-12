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

/**
 * Saves an uploaded image file safely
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
    throw new Error('Invalid image format. Only JPG, PNG, and WebP are allowed.');
  }

  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const diskPath = path.join(config.uploadDir, filename);

  if (!fs.existsSync(config.uploadDir)) {
    fs.mkdirSync(config.uploadDir, { recursive: true });
  }

  fs.writeFileSync(diskPath, buffer);

  const relativeUrl = `uploads/${filename}`;
  const mediaId = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await execute(
    `INSERT INTO media (id, filename, original_name, path, mime_type, size, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      mediaId,
      filename,
      originalName,
      relativeUrl,
      detected.mime,
      buffer.length,
      createdAt
    ]
  );

  return {
    id: mediaId,
    filename,
    originalName,
    url: relativeUrl,
    mimeType: detected.mime,
    size: buffer.length
  };
}
