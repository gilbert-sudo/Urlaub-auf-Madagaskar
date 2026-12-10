import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Camera,
  Upload,
  Link2,
  Globe,
  Trash2,
  X,
  Check,
  Loader2,
  Sparkles,
  AlertCircle,
  Image as ImageIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { saveHotelPhoto, removeHotelPhoto } from '../store/slices/hotelsSlice';
import {
  compressImageToWebP,
  isTemporaryGooglePhotoUrl,
  resolveStoredHotelPhotoUrl
} from '../utils/hotelPhoto';

export function HotelPhotoModal({ hotel, onClose }) {
  const dispatch = useDispatch();
  const fileInputRef = useRef(null);

  const [mode, setMode] = useState('upload'); // 'upload' | 'url'
  const [compressedUpload, setCompressedUpload] = useState(null); // { dataUrl, sizeKB, width, height, mimeType }
  const [isCompressing, setIsCompressing] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlPreviewError, setUrlPreviewError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingWebsite, setIsFetchingWebsite] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const currentPermanentUrl = resolveStoredHotelPhotoUrl(hotel);

  const hotelId = hotel?._id;
  const hotelPhotoUrl = hotel?.photoUrl || '';
  const hotelPhotoSource = hotel?.photoSource || '';

  useEffect(() => {
    if (!hotelId) return;
    setMode('upload');
    setCompressedUpload(null);
    setUrlInput(hotelPhotoSource === 'url' || hotelPhotoSource === 'website' ? hotelPhotoUrl : '');
    setUrlPreviewError(false);
  }, [hotelId, hotelPhotoUrl, hotelPhotoSource]);

  useEffect(() => {
    if (!hotelId) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isSaving && !isFetchingWebsite && !isClearing) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hotelId, onClose, isSaving, isFetchingWebsite, isClearing]);

  if (!hotel || typeof window === 'undefined') return null;

  const handleFileSelect = async (file) => {
    if (!file) return;
    setIsCompressing(true);
    try {
      const result = await compressImageToWebP(file, {
        maxWidth: 640,
        maxHeight: 420,
        quality: 0.82
      });
      setCompressedUpload(result);
    } catch (err) {
      toast.error(err.message || 'Could not process image file');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelect(file);
  };

  const handleSaveUpload = async () => {
    if (!compressedUpload?.dataUrl) {
      toast.error('Please choose an image file first');
      return;
    }
    setIsSaving(true);
    try {
      await dispatch(saveHotelPhoto({
        id: hotel._id,
        payload: { mode: 'upload', imageData: compressedUpload.dataUrl }
      })).unwrap();
      toast.success(`Saved permanent photo for "${hotel.name}" (${compressedUpload.sizeKB} KB)`);
      onClose();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : (err?.message || 'Failed to save photo'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveUrl = async (e) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      toast.error('Please paste an image URL');
      return;
    }
    if (isTemporaryGooglePhotoUrl(trimmed)) {
      toast.error('Google Places photo URLs expire quickly and cannot be saved. Please upload the image or use a website image URL.');
      return;
    }

    setIsSaving(true);
    try {
      await dispatch(saveHotelPhoto({
        id: hotel._id,
        payload: { mode: 'url', photoUrl: trimmed }
      })).unwrap();
      toast.success(`Saved permanent photo URL for "${hotel.name}"`);
      onClose();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : (err?.message || 'Failed to save photo URL'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleFetchFromWebsite = async () => {
    setIsFetchingWebsite(true);
    try {
      await dispatch(saveHotelPhoto({
        id: hotel._id,
        payload: { mode: 'website' }
      })).unwrap();
      toast.success(`Pulled permanent photo from "${hotel.name}" website`);
      onClose();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : (err?.message || 'No preview photo found on website'));
    } finally {
      setIsFetchingWebsite(false);
    }
  };

  const handleClearPhoto = async () => {
    setIsClearing(true);
    try {
      await dispatch(removeHotelPhoto(hotel._id)).unwrap();
      toast.success(`Cleared stored photo for "${hotel.name}"`);
      onClose();
    } catch (err) {
      toast.error(typeof err === 'string' ? err : (err?.message || 'Failed to clear photo'));
    } finally {
      setIsClearing(false);
    }
  };

  const isBusy = isSaving || isFetchingWebsite || isClearing || isCompressing;
  const previewSrc = mode === 'upload'
    ? (compressedUpload?.dataUrl || currentPermanentUrl)
    : ((!urlPreviewError && urlInput.trim() && !isTemporaryGooglePhotoUrl(urlInput)) ? urlInput.trim() : currentPermanentUrl);

  const sourceLabel =
    hotel.photoSource === 'uploaded' ? 'Permanent Upload (Stored in DB)'
    : hotel.photoSource === 'website' ? 'Official Website Photo'
    : hotel.photoSource === 'url' ? 'Permanent Custom URL'
    : hotel.placeId ? 'Live Google Preview (On-Demand)'
    : 'No Custom Photo';

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !isBusy && onClose()}
          className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          className="relative bg-white dark:bg-slate-900 rounded-3xl sm:rounded-4xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200/80 dark:border-slate-800 z-10 flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="p-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-brand-primary via-[#9b1908] to-brand-secondary text-white flex items-center justify-center shadow-lg shadow-brand-primary/25 shrink-0">
                <Camera size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-brand-primary/10 text-brand-primary border border-brand-primary/20">
                    <Sparkles size={9} className="text-brand-accent" />
                    Permanent Cover Photo
                  </span>
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white font-display truncate">
                  {hotel.name}
                </h3>
              </div>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center transition-colors shrink-0"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-6 space-y-5 overflow-y-auto">
            {/* Live Preview Card */}
            <div className="relative h-40 w-full rounded-2xl overflow-hidden bg-gradient-to-br from-slate-900 via-[#261510] to-[#3a1b14] border border-slate-200/80 dark:border-slate-800 shadow-inner flex items-center justify-center">
              {previewSrc ? (
                <>
                  <img
                    src={previewSrc}
                    alt={hotel.name}
                    onError={() => mode === 'url' && setUrlPreviewError(true)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-amber-100/70 gap-1.5">
                  <ImageIcon size={28} className="text-amber-300/70" />
                  <span className="text-[10px] font-black uppercase tracking-widest">No Permanent Photo Set</span>
                </div>
              )}

              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white border border-white/15 truncate">
                  {compressedUpload ? `Ready: ${compressedUpload.sizeKB} KB WebP (${compressedUpload.width}×${compressedUpload.height})` : sourceLabel}
                </span>
              </div>
            </div>

            {/* Mode Switcher Pills */}
            <div className="bg-slate-100 dark:bg-slate-800/80 p-1 rounded-full flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMode('upload')}
                className={`flex-1 py-2 px-4 rounded-full text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'upload'
                    ? 'bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Upload size={13} />
                <span>Upload Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('url')}
                className={`flex-1 py-2 px-4 rounded-full text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                  mode === 'url'
                    ? 'bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Link2 size={13} />
                <span>Image URL</span>
              </button>
            </div>

            {/* Mode 1: Direct Upload (Auto-compressed to tiny WebP in MongoDB) */}
            {mode === 'upload' && (
              <div className="space-y-3">
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
                    isDragging
                      ? 'border-brand-primary bg-brand-primary/5'
                      : 'border-slate-200 dark:border-slate-700 hover:border-brand-primary/50 bg-slate-50/60 dark:bg-slate-800/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileSelect(e.target.files?.[0])}
                  />
                  {isCompressing ? (
                    <div className="flex flex-col items-center gap-2 text-brand-primary">
                      <Loader2 size={24} className="animate-spin" />
                      <span className="text-xs font-bold">Compressing to WebP...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="w-10 h-10 rounded-xl bg-brand-primary/10 text-brand-primary flex items-center justify-center mb-1">
                        <Upload size={18} />
                      </div>
                      <p className="text-xs font-black text-slate-800 dark:text-white">
                        Drop a hotel photo here or click to browse
                      </p>
                      <p className="text-[11px] font-medium text-slate-400">
                        Auto-compressed to ~25 KB WebP • Never expires • $0/month storage
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!compressedUpload || isBusy}
                  onClick={handleSaveUpload}
                  className="w-full py-3 rounded-full font-bold text-xs text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-lg shadow-brand-primary/25 hover:shadow-brand-primary/40 transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{isSaving ? 'Saving...' : 'Save Permanent Photo'}</span>
                </button>
              </div>
            )}

            {/* Mode 2: Permanent Image URL */}
            {mode === 'url' && (
              <form onSubmit={handleSaveUrl} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                    Permanent Image URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setUrlPreviewError(false);
                    }}
                    placeholder="https://example-hotel.mg/images/exterior.jpg"
                    className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200/80 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-brand-primary/60 focus:ring-4 focus:ring-brand-primary/10 transition-all"
                  />
                  {isTemporaryGooglePhotoUrl(urlInput) && (
                    <p className="text-[11px] font-semibold text-red-600 flex items-center gap-1.5 mt-1">
                      <AlertCircle size={13} className="shrink-0" />
                      <span>Temporary Google Places URLs expire and cannot be saved.</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!urlInput.trim() || isTemporaryGooglePhotoUrl(urlInput) || isBusy}
                  className="w-full py-3 rounded-full font-bold text-xs text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-lg shadow-brand-primary/25 hover:shadow-brand-primary/40 transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{isSaving ? 'Saving...' : 'Save Image URL'}</span>
                </button>
              </form>
            )}

            {/* Quick Utilities Row: Auto-fetch from Official Website + Remove Stored Photo */}
            {(hotel.website || currentPermanentUrl) && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                {hotel.website ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleFetchFromWebsite}
                    className="px-4 py-2 rounded-full text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isFetchingWebsite ? <Loader2 size={13} className="animate-spin" /> : <Globe size={13} className="text-brand-primary" />}
                    <span>Auto-fetch from Website</span>
                  </button>
                ) : <div />}

                {currentPermanentUrl && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleClearPhoto}
                    className="px-4 py-2 rounded-full text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isClearing ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    <span>Remove Photo</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
