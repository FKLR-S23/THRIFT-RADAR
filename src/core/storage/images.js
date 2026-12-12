'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ValidationError, isHttpUrl } = require('../util');

/**
 * Local image store. Files are content-addressed (sha256), so the same image
 * uploaded twice is stored once, and are kept under the app's data folder:
 *
 *   <root>/listings/ab/<sha>.jpg      listing images (uploads + cached URLs)
 *   <root>/references/ab/<sha>.png    Algorithm Studio reference images
 *   <root>/samples/…                  generated sample images
 *   <root>/thumbs/ab/<sha>.jpg        thumbnails (when a thumbnailer is available)
 *
 * Caching an image URL you provide is a single, user-initiated download of
 * that image. It is NOT automatic link-preview fetching of listing pages,
 * which V1 deliberately does not do.
 */

const SUBDIRS = ['listings', 'references', 'samples'];
const EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

function sniffMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.slice(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.slice(4, 12).toString('ascii') === 'ftypavif') return 'image/avif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  const head = buf.slice(0, 256).toString('utf8').trimStart();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return null;
}

function createImageStore({ rootDir, thumbnailer = null, fetchImpl = globalThis.fetch, maxBytes = 15 * 1024 * 1024 } = {}) {
  if (!rootDir) throw new Error('rootDir is required');
  for (const d of [...SUBDIRS, 'thumbs']) fs.mkdirSync(path.join(rootDir, d), { recursive: true });
  let limitBytes = maxBytes;

  function setMaxBytes(n) {
    if (Number.isFinite(n) && n > 0) limitBytes = n;
  }

  function writeOnce(rel, buf) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      const tmp = `${abs}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, abs);
    }
  }

  function storeBuffer(buf, { subdir = 'listings', originalUrl = null, allowSvg = false } = {}) {
    if (!SUBDIRS.includes(subdir)) throw new Error(`Invalid image folder ${subdir}`);
    if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
    if (buf.length > limitBytes) throw new ValidationError(`Image is larger than ${Math.round(limitBytes / 1048576)} MB`);
    const mime = sniffMime(buf);
    if (!mime || (mime === 'image/svg+xml' && !allowSvg)) {
      throw new ValidationError('Not a supported image file (use JPEG, PNG, WebP, GIF, AVIF or BMP)');
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const file = `${subdir}/${sha256.slice(0, 2)}/${sha256}.${EXT[mime]}`;
    writeOnce(file, buf);

    let thumb_file = null;
    let width = null;
    let height = null;
    if (thumbnailer && mime !== 'image/svg+xml') {
      try {
        const t = thumbnailer(buf, mime);
        if (t) {
          width = t.width || null;
          height = t.height || null;
          if (t.buffer && t.buffer.length) {
            thumb_file = `thumbs/${sha256.slice(0, 2)}/${sha256}.jpg`;
            writeOnce(thumb_file, t.buffer);
          }
        }
      } catch {
        thumb_file = null; // thumbnails are optional; fall back to the original
      }
    }
    return { file, thumb_file, sha256, mime, width, height, original_url: originalUrl };
  }

  function storeFromFile(absPath, opts = {}) {
    const st = fs.statSync(absPath);
    if (!st.isFile()) throw new ValidationError('Not a file');
    if (st.size > limitBytes) throw new ValidationError(`Image is larger than ${Math.round(limitBytes / 1048576)} MB`);
    return storeBuffer(fs.readFileSync(absPath), opts);
  }

  /** Downloads ONE image URL given by the user and stores a local copy. */
  async function storeFromUrl(url, opts = {}) {
    if (!isHttpUrl(url)) throw new ValidationError('Image URL must start with http:// or https://');
    if (typeof fetchImpl !== 'function') throw new Error('No fetch implementation available');
    let res;
    try {
      res = await fetchImpl(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
        headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' },
      });
    } catch (err) {
      throw new ValidationError(`Could not download the image (${err.name === 'TimeoutError' ? 'timed out' : err.message})`);
    }
    if (!res.ok) throw new ValidationError(`Could not download the image (HTTP ${res.status}). The link may have expired.`);
    const len = Number(res.headers.get('content-length') || 0);
    if (len && len > limitBytes) throw new ValidationError(`Image is larger than ${Math.round(limitBytes / 1048576)} MB`);
    const buf = Buffer.from(await res.arrayBuffer());
    return storeBuffer(buf, { ...opts, originalUrl: url, allowSvg: false });
  }

  /** Absolute path for a stored relative path, or null if it escapes the store. */
  function resolve(rel) {
    if (typeof rel !== 'string' || !rel) return null;
    const abs = path.resolve(rootDir, rel);
    const root = path.resolve(rootDir) + path.sep;
    if (!abs.startsWith(root)) return null;
    return abs;
  }

  /** Deletes stored files that are no longer referenced anywhere. */
  function removeUnreferenced(files, isReferenced) {
    let removed = 0;
    for (const rel of new Set(files.filter(Boolean))) {
      if (isReferenced(rel)) continue;
      const abs = resolve(rel);
      if (abs && fs.existsSync(abs)) {
        try {
          fs.unlinkSync(abs);
          removed += 1;
        } catch {
          /* ignore: a locked file is retried on next cleanup */
        }
      }
    }
    return removed;
  }

  return { rootDir, storeBuffer, storeFromFile, storeFromUrl, resolve, removeUnreferenced, setMaxBytes, sniffMime };
}

module.exports = { createImageStore, sniffMime };
