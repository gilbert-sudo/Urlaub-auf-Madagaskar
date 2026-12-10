const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

/**
 * Returns true if the URL is an expiring Google Places photo URL that should
 * never be treated as a permanent stored image.
 */
export function isTemporaryGooglePhotoUrl(url) {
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
 * Resolves a hotel's stored permanent photo URL (either backend-served MongoDB WebP
 * thumbnail or a permanent external / website og:image URL).
 * Returns '' if none exists or if the stored URL is a legacy expired Google URL.
 */
export function resolveStoredHotelPhotoUrl(hotel) {
  if (!hotel || !hotel.photoUrl || typeof hotel.photoUrl !== 'string') return '';
  const trimmed = hotel.photoUrl.trim();
  if (!trimmed || isTemporaryGooglePhotoUrl(trimmed)) return '';

  if (trimmed.startsWith('/api/')) {
    return `${API_URL.replace(/\/$/, '')}${trimmed}`;
  }
  return trimmed;
}

/**
 * Compresses an uploaded image File in the browser using HTML5 Canvas into a
 * crisp, lightweight WebP (or JPEG fallback) thumbnail (~15-45 KB) suitable for
 * permanent $0/month storage in MongoDB Atlas.
 */
export function compressImageToWebP(file, options = {}) {
  const { maxWidth = 640, maxHeight = 420, quality = 0.82 } = options;

  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode this image file.'));
      img.onload = () => {
        try {
          let { width, height } = img;
          const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Try WebP first; fall back to JPEG if the browser doesn't encode WebP
          let dataUrl = canvas.toDataURL('image/webp', quality);
          let mimeType = 'image/webp';
          if (!dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            mimeType = 'image/jpeg';
          }

          // If still large (> 350 KB), compress a bit more tightly
          let byteSize = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
          if (byteSize > 350 * 1024) {
            dataUrl = canvas.toDataURL(mimeType, 0.65);
            byteSize = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
          }

          resolve({
            dataUrl,
            mimeType,
            width,
            height,
            byteSize,
            sizeKB: Math.max(1, Math.round(byteSize / 1024))
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}
