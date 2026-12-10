const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

const MAX_UPLOAD_BYTES = 500 * 1024; // 500 KB max per compressed hotel thumbnail
const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);

// Social / aggregator domains whose og:image is typically a login wall or generic site logo
const SKIP_OG_HOSTS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'twitter.com',
  'x.com',
  'linkedin.com',
  'google.com',
  'goo.gl',
  'maps.app.goo.gl',
  'booking.com',
  'tripadvisor.com',
  'tripadvisor.fr'
];

/**
 * Returns true if the URL is a temporary/expiring Google Places photo URL
 * that must NEVER be persisted in MongoDB (and violates Google Maps ToS to cache).
 */
function isTemporaryGooglePhotoUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const lower = url.trim().toLowerCase();
  return (
    lower.includes('maps.googleapis.com/maps/api/place/js/photoservice.getphoto') ||
    lower.includes('maps.googleapis.com/maps/api/place/photo') ||
    lower.includes('places.googleapis.com/v1/places/') ||
    lower.includes('lh3.googleusercontent.com/places/') ||
    lower.includes('lh3.googleusercontent.com/place-photos/')
  );
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback, or reserved range.
 */
function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe80') || normalized.startsWith('ff')) return true; // Link-local / multicast
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }
  return true;
}

/**
 * Validates that a URL uses http/https and resolves only to public IPs (SSRF protection).
 */
async function validatePublicUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }

  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host) ? null : parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) return null;
    if (records.some(r => isPrivateOrReservedIp(r.address))) return null;
    return parsed;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function extractMetaImageCandidates(html) {
  const candidates = [];
  const metaRegex = /<meta\s+[^>]*>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const propMatch = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = tag.match(/content\s*=\s*["']([^"']+)["']/i);
    if (!propMatch || !contentMatch) continue;

    const key = propMatch[1].toLowerCase().trim();
    const val = decodeHtmlEntities(contentMatch[1].trim());
    if (!val) continue;

    if (key === 'og:image:secure_url' || key === 'og:image') {
      candidates.unshift(val); // Prefer og:image first
    } else if (key === 'twitter:image' || key === 'twitter:image:src') {
      candidates.push(val);
    }
  }

  const linkRegex = /<link\s+[^>]*rel\s*=\s*["']image_src["'][^>]*>/gi;
  while ((match = linkRegex.exec(html)) !== null) {
    const hrefMatch = match[0].match(/href\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch && hrefMatch[1]) {
      candidates.push(decodeHtmlEntities(hrefMatch[1].trim()));
    }
  }

  return [...new Set(candidates)];
}

function looksLikeJunkImageUrl(urlStr) {
  const lower = urlStr.toLowerCase();
  if (lower.startsWith('data:')) return true;
  if (isTemporaryGooglePhotoUrl(lower)) return true;
  if (/\.(svg|ico)(\?|$)/i.test(lower)) return true;
  if (lower.includes('favicon') || lower.includes('pixel') || lower.includes('1x1')) return true;
  // Skip site logos / wordmarks (e.g. logo-transparent-400x55.png) which look bad as landscape cover banners
  const pathPart = lower.split('?')[0];
  if (/(?:^|[/_-])logo(?:[/_.-]|$)/i.test(pathPart)) return true;
  return false;
}

/**
 * Safely inspects a hotel's official website for a public Open Graph preview image (og:image / twitter:image)
 * and verifies that the candidate actually responds with an image content-type.
 */
async function extractWebsiteOgImage(websiteUrl, timeoutMs = 4500) {
  const safeSiteUrl = await validatePublicUrl(websiteUrl);
  if (!safeSiteUrl) return null;

  const host = safeSiteUrl.hostname.toLowerCase();
  if (SKIP_OG_HOSTS.some(blocked => host === blocked || host.endsWith('.' + blocked))) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(safeSiteUrl.href, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; UrlaubAufMadagaskarBot/1.0)',
        'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
      }
    });

    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return null;
    }

    // Read only the first ~256 KB of HTML (head/meta tags live at the top)
    let html = '';
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let bytes = 0;
      while (bytes < 256 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.toLowerCase().includes('</head>')) break;
      }
      try { await reader.cancel(); } catch { /* ignore */ }
    } else {
      html = (await res.text()).slice(0, 256 * 1024);
    }

    const baseUrl = res.url || safeSiteUrl.href;
    const candidates = extractMetaImageCandidates(html);

    for (const rawCandidate of candidates) {
      let resolved;
      try {
        resolved = new URL(rawCandidate, baseUrl).href;
      } catch {
        continue;
      }

      if (looksLikeJunkImageUrl(resolved)) continue;
      const safeImgUrl = await validatePublicUrl(resolved);
      if (!safeImgUrl) continue;

      // Verify image URL is reachable and returns an image MIME type
      try {
        const imgCheck = await fetch(safeImgUrl.href, {
          method: 'HEAD',
          redirect: 'follow',
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; UrlaubAufMadagaskarBot/1.0)' }
        });
        if (imgCheck.ok) {
          const imgType = (imgCheck.headers.get('content-type') || '').toLowerCase();
          if (imgType.startsWith('image/') && !imgType.includes('svg') && !imgType.includes('icon')) {
            return safeImgUrl.href;
          }
        } else if (imgCheck.status === 405 || imgCheck.status === 403) {
          // Some servers block HEAD; try lightweight Range GET
          const getCheck = await fetch(safeImgUrl.href, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; UrlaubAufMadagaskarBot/1.0)',
              'Range': 'bytes=0-1023'
            }
          });
          if (getCheck.ok || getCheck.status === 206) {
            const imgType = (getCheck.headers.get('content-type') || '').toLowerCase();
            if (imgType.startsWith('image/') && !imgType.includes('svg') && !imgType.includes('icon')) {
              try { await getCheck.body?.cancel(); } catch { /* ignore */ }
              return safeImgUrl.href;
            }
          }
        }
      } catch {
        // Try next candidate
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses and validates a base64 data URL (e.g., data:image/webp;base64,...) for storage in MongoDB.
 */
function parseAndValidateImageDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return { error: 'Image data is required' };
  }
  const match = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return { error: 'Invalid image format. Only WebP, JPEG, and PNG uploads are supported.' };
  }

  const contentType = match[1];
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    return { error: 'Unsupported image content type.' };
  }

  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length) {
    return { error: 'Image file is empty.' };
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { error: `Compressed image exceeds the ${Math.round(MAX_UPLOAD_BYTES / 1024)} KB limit.` };
  }

  const etag = `"${crypto.createHash('sha1').update(buffer).digest('hex')}"`;
  return { buffer, contentType, size: buffer.length, etag };
}

module.exports = {
  MAX_UPLOAD_BYTES,
  isTemporaryGooglePhotoUrl,
  validatePublicUrl,
  extractWebsiteOgImage,
  parseAndValidateImageDataUrl
};
