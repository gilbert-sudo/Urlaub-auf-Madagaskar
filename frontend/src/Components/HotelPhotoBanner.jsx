import React, { useState, useEffect, useRef } from 'react';
import { Bed } from 'lucide-react';
import { resolveStoredHotelPhotoUrl } from '../utils/hotelPhoto';
import { fetchFreshGooglePlacePhoto } from '../services/googlePlaces';

/**
 * 3-tier $0/month hotel photo banner:
 *  1. Permanent stored photo (uploaded WebP in MongoDB, hotel website og:image, or pasted URL) -> 0 Google calls
 *  2. Viewport-lazy on-demand Google Places photo via saved placeId (in-memory only, Google ToS compliant)
 *  3. Graceful Atelier Retreat gradient fallback (never displays broken/expired red-X tiles)
 */
export function HotelPhotoBanner({ hotel, isGoogleLoaded }) {
  const containerRef = useRef(null);
  const storedUrl = resolveStoredHotelPhotoUrl(hotel);

  const [storedFailed, setStoredFailed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [liveGoogleUrl, setLiveGoogleUrl] = useState('');
  const [googleFailed, setGoogleFailed] = useState(false);
  const [isFetchingGoogle, setIsFetchingGoogle] = useState(false);

  // Reset failure states whenever the hotel's stored photoUrl or id changes
  useEffect(() => {
    setStoredFailed(false);
  }, [hotel?._id, storedUrl]);

  useEffect(() => {
    setLiveGoogleUrl('');
    setGoogleFailed(false);
  }, [hotel?._id, hotel?.placeId]);

  const hasWorkingStoredPhoto = Boolean(storedUrl && !storedFailed);
  const needsGoogleFallback = !hasWorkingStoredPhoto && Boolean(hotel?.placeId) && !googleFailed;

  // Only trigger lazy Google Places photo lookup once the card is near the viewport
  useEffect(() => {
    if (!needsGoogleFallback || isVisible) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [needsGoogleFallback, isVisible]);

  // Fetch a fresh Google Places photo on-demand (session-cached in RAM, never saved to DB)
  useEffect(() => {
    if (!needsGoogleFallback || !isVisible || !isGoogleLoaded || liveGoogleUrl) return;

    let cancelled = false;
    setIsFetchingGoogle(true);

    fetchFreshGooglePlacePhoto(hotel.placeId, { maxWidth: 480, maxHeight: 320 })
      .then((freshUrl) => {
        if (cancelled) return;
        if (freshUrl) {
          setLiveGoogleUrl(freshUrl);
        } else {
          setGoogleFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setGoogleFailed(true);
      })
      .finally(() => {
        if (!cancelled) setIsFetchingGoogle(false);
      });

    return () => {
      cancelled = true;
    };
  }, [needsGoogleFallback, isVisible, isGoogleLoaded, hotel?.placeId, liveGoogleUrl]);

  const activeSrc = hasWorkingStoredPhoto ? storedUrl : (!googleFailed ? liveGoogleUrl : '');

  const handleImageError = () => {
    if (hasWorkingStoredPhoto) {
      setStoredFailed(true);
    } else {
      setGoogleFailed(true);
      setLiveGoogleUrl('');
    }
  };

  return (
    <div ref={containerRef} className="w-full h-full relative">
      {activeSrc ? (
        <>
          <img
            src={activeSrc}
            alt={hotel?.name || 'Hotel'}
            onError={handleImageError}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/20" />
        </>
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-slate-900 via-[#261510] to-[#3a1b14] dark:from-slate-950 dark:via-[#1c110e] dark:to-slate-900 flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#f59e0b_1px,transparent_1px)] [background-size:12px_12px]" />
          <div className="absolute -right-3 -bottom-3 w-20 h-20 rounded-full bg-brand-primary/20 blur-xl pointer-events-none" />
          {isFetchingGoogle && (
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent animate-pulse pointer-events-none" />
          )}
          <div className="flex flex-col items-center justify-center text-center z-0 opacity-60 group-hover:opacity-80 transition-opacity">
            <Bed size={24} className="text-amber-300/80 mb-0.5" />
            <span className="text-[9px] uppercase font-black tracking-widest text-amber-100/80">
              {isFetchingGoogle ? 'Loading Preview' : 'Atelier Retreat'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
