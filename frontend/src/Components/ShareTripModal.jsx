import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch } from 'react-redux';
import { toast } from 'sonner';
import {
  X,
  FileText,
  Globe,
  Download,
  Copy,
  Check,
  Mail,
  MessageCircle,
  ExternalLink,
  Share2,
  Euro,
  Map as MapIcon,
  QrCode,
  RefreshCw,
  Table2,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Link2,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { shareTrip } from '../store/slices/tripsSlice';
import {
  normalizeShareSettings,
  generateClientTripPdf,
  buildShareMessage,
} from '../utils/clientTripPdf';

const LANGUAGE_OPTIONS = [
  { id: 'de', label: 'Deutsch', flag: 'DE' },
  { id: 'en', label: 'English', flag: 'EN' },
  { id: 'fr', label: 'Français', flag: 'FR' },
];

function sanitizeWhatsAppPhone(phone = '') {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  return digits.length >= 7 ? digits : '';
}

export function ShareTripModal({
  isOpen,
  onClose,
  trip,
  tripEvents = [],
  drivers = [],
  initialTab = 'pdf', // 'pdf' | 'link'
}) {
  if (!isOpen || !trip) return null;
  return (
    <ShareTripModalContent
      key={`${trip._id || 'trip'}-${initialTab}`}
      onClose={onClose}
      trip={trip}
      tripEvents={tripEvents}
      drivers={drivers}
      initialTab={initialTab}
    />
  );
}

function ShareTripModalContent({
  onClose,
  trip,
  tripEvents = [],
  drivers = [],
  initialTab = 'pdf',
}) {
  const dispatch = useDispatch();

  const [activeMode, setActiveMode] = useState(initialTab || 'pdf');
  const [mobilePane, setMobilePane] = useState('controls'); // 'controls' | 'preview' on < lg screens
  const [settings, setSettings] = useState(() => normalizeShareSettings(trip?.shareSettings));
  const [showNoteInput, setShowNoteInput] = useState(() =>
    Boolean(normalizeShareSettings(trip?.shareSettings).customMessage)
  );

  const [shareToken, setShareToken] = useState(() => trip?.shareToken || '');
  const [isEnsuringToken, setIsEnsuringToken] = useState(() => Boolean(trip?._id && !trip?.shareToken));
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [preview, setPreview] = useState(null); // { blobUrl, file, fileName, pageCount, doc }
  const [isGenerating, setIsGenerating] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [copiedKey, setCopiedKey] = useState('');
  const [canNativeShareFile, setCanNativeShareFile] = useState(false);

  const activeBlobUrlRef = useRef('');
  const generationIdRef = useRef(0);

  // Lock body scroll cleanly while modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Ensure a share token exists immediately when the modal opens so QR & links are ready
  useEffect(() => {
    if (!trip?._id || shareToken) return;
    let cancelled = false;
    dispatch(shareTrip({ id: trip._id }))
      .unwrap()
      .then((res) => {
        if (!cancelled && res?.shareToken) {
          setShareToken(res.shareToken);
        }
      })
      .catch(() => {
        // Non-fatal: PDF can still be generated without QR code
      })
      .finally(() => {
        if (!cancelled) setIsEnsuringToken(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trip?._id, shareToken, dispatch]);

  const shareUrl = useMemo(() => {
    if (!shareToken) return '';
    return `${window.location.origin}/shared/trip/${shareToken}`;
  }, [shareToken]);

  const directPdfUrl = useMemo(() => {
    if (!shareUrl) return '';
    const params = new URLSearchParams({
      download: 'pdf',
      template: settings.template,
      lang: settings.language,
    });
    return `${shareUrl}?${params.toString()}`;
  }, [shareUrl, settings.template, settings.language]);

  // Generate live vector A4 PDF preview (debounced on settings changes)
  const buildPdfPreview = useCallback(async () => {
    if (!trip) return;
    const currentGenId = ++generationIdRef.current;
    setIsGenerating(true);
    setPreviewError('');

    try {
      const result = await generateClientTripPdf({
        trip,
        tripEvents,
        drivers,
        shareUrl,
        options: settings,
      });

      if (currentGenId !== generationIdRef.current) {
        if (result.blobUrl) URL.revokeObjectURL(result.blobUrl);
        return;
      }

      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
      }
      activeBlobUrlRef.current = result.blobUrl;
      setPreview(result);

      if (
        result.file &&
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function'
      ) {
        try {
          setCanNativeShareFile(navigator.canShare({ files: [result.file] }));
        } catch {
          setCanNativeShareFile(false);
        }
      } else {
        setCanNativeShareFile(false);
      }
    } catch (err) {
      if (currentGenId === generationIdRef.current) {
        console.error('Failed to generate client PDF:', err);
        setPreviewError('Could not render PDF preview. You can retry below.');
      }
    } finally {
      if (currentGenId === generationIdRef.current) {
        setIsGenerating(false);
      }
    }
  }, [trip, tripEvents, drivers, shareUrl, settings]);

  useEffect(() => {
    const timer = setTimeout(() => {
      buildPdfPreview();
    }, 220);
    return () => clearTimeout(timer);
  }, [buildPdfPreview]);

  // Cleanup active blob URL on unmount
  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = '';
      }
    };
  }, []);

  // Persist current share/PDF settings to the trip so the live client portal stays in sync
  const persistShareSettings = useCallback(
    async (showSuccessToast = false) => {
      const tripId = trip?._id;
      if (!tripId) return shareToken;
      try {
        setIsSavingSettings(true);
        const res = await dispatch(
          shareTrip({
            id: tripId,
            shareSettings: settings,
          })
        ).unwrap();
        if (res?.shareToken) {
          setShareToken(res.shareToken);
        }
        if (showSuccessToast) {
          toast.success('Share preferences synced to client link');
        }
        return res?.shareToken || shareToken;
      } catch {
        return shareToken;
      } finally {
        setIsSavingSettings(false);
      }
    },
    [dispatch, trip, settings, shareToken]
  );

  const ensureReadyPdf = async () => {
    if (preview && !isGenerating) return preview;
    const fresh = await generateClientTripPdf({
      trip,
      tripEvents,
      drivers,
      shareUrl,
      options: settings,
    });
    return fresh;
  };

  const handleDownloadPdf = async () => {
    try {
      const pdfObj = await ensureReadyPdf();
      pdfObj.doc.save(pdfObj.fileName);
      toast.success(`Downloaded ${pdfObj.fileName}`);
      persistShareSettings(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate PDF');
    }
  };

  const handleNativeSharePdf = async () => {
    try {
      const pdfObj = await ensureReadyPdf();
      if (!pdfObj.file || !navigator.share) {
        handleDownloadPdf();
        return;
      }
      const { subject, body } = buildShareMessage({
        trip,
        shareUrl,
        language: settings.language,
        mode: 'pdf',
      });
      await navigator.share({
        title: subject,
        text: body,
        files: [pdfObj.file],
      });
      persistShareSettings(false);
      toast.success('PDF shared successfully');
    } catch (err) {
      if (err?.name !== 'AbortError') {
        toast.error('Native share unavailable — downloading PDF instead');
        handleDownloadPdf();
      }
    }
  };

  const handleEmailShare = async (mode = 'pdf') => {
    const token = await persistShareSettings(false);
    const activeUrl = token ? `${window.location.origin}/shared/trip/${token}` : shareUrl;

    if (mode === 'pdf') {
      try {
        const pdfObj = await ensureReadyPdf();
        pdfObj.doc.save(pdfObj.fileName);
        toast.success(`PDF downloaded (${pdfObj.fileName}) — attach it to the email!`, {
          duration: 5000,
        });
      } catch {
        toast.error('Could not download PDF before opening email');
      }
    }

    const { subject, body } = buildShareMessage({
      trip,
      shareUrl: activeUrl,
      language: settings.language,
      mode,
    });
    const recipient = trip?.client?.email ? encodeURIComponent(trip.client.email.trim()) : '';
    const mailtoHref = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailtoHref;
  };

  const handleWhatsAppShare = async (mode = 'pdf') => {
    const token = await persistShareSettings(false);
    const activeUrl = token ? `${window.location.origin}/shared/trip/${token}` : shareUrl;

    if (mode === 'pdf') {
      try {
        const pdfObj = await ensureReadyPdf();
        pdfObj.doc.save(pdfObj.fileName);
        toast.success(`PDF downloaded (${pdfObj.fileName}) — drop it into WhatsApp!`, {
          duration: 5000,
        });
      } catch {
        toast.error('Could not download PDF before opening WhatsApp');
      }
    }

    const { body } = buildShareMessage({
      trip,
      shareUrl: activeUrl,
      language: settings.language,
      mode,
    });
    const cleanPhone = sanitizeWhatsAppPhone(trip?.client?.phone);
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(body)}`
      : `https://wa.me/?text=${encodeURIComponent(body)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyUrl = async (urlToCopy, key, label) => {
    const token = await persistShareSettings(false);
    const finalUrl = urlToCopy || (token ? `${window.location.origin}/shared/trip/${token}` : '');
    if (!finalUrl) {
      toast.error('Unable to generate share link');
      return;
    }
    try {
      await navigator.clipboard.writeText(finalUrl);
      setCopiedKey(key);
      toast.success(label);
      setTimeout(() => setCopiedKey(''), 2400);
    } catch {
      toast.error('Clipboard copy failed');
    }
  };

  const toggleSetting = (key) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-0 sm:p-2.5 lg:p-3.5 xl:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share expedition with client"
    >
      {/* Frosted Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Full-Screen Responsive Modal Shell */}
      <div
        className="relative z-10 w-full h-[100dvh] sm:h-full bg-white dark:bg-slate-900 rounded-none sm:rounded-3xl xl:rounded-[2rem] border-0 sm:border border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 fade-in duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header (Compact so vertical space maximizes the PDF studio preview) */}
        <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
              <Share2 size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                <span>Client Delivery</span>
                {trip.client?.name && trip.client.name.toLowerCase() !== (trip.title || '').toLowerCase() && (
                  <span className="truncate hidden sm:inline">• {trip.client.name}</span>
                )}
              </div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white font-display tracking-tight truncate">
                {trip.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Mobile/Tablet Pane Switcher (< lg) */}
            <div className="flex lg:hidden items-center bg-slate-200/80 dark:bg-slate-800 rounded-full p-1">
              <button
                type="button"
                onClick={() => setMobilePane('controls')}
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold transition-all ${
                  mobilePane === 'controls'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Options
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('preview')}
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold transition-all ${
                  mobilePane === 'preview'
                    ? 'bg-brand-primary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Preview PDF
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body: Dynamic Full-Height Studio Workspace (Fluid sidebar + Expanding PDF preview) */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT PANEL: Calm, Minimalist Delivery Controls */}
          <div
            className={`${
              mobilePane === 'preview' ? 'hidden lg:flex' : 'flex'
            } flex-col w-full lg:w-[355px] xl:w-[395px] 2xl:w-[420px] lg:shrink-0 flex-1 lg:flex-initial min-h-0 overflow-y-auto p-4 sm:p-5 xl:p-6 space-y-5 lg:border-r border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900`}
          >
            {/* Calm Neutral Mode Switcher: Share PDF vs Interactive Link */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveMode('pdf')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  activeMode === 'pdf'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <FileText size={13} className={activeMode === 'pdf' ? 'text-brand-primary' : ''} />
                <span>Share PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('link')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  activeMode === 'link'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Globe size={13} className={activeMode === 'link' ? 'text-brand-primary' : ''} />
                <span>Interactive Link</span>
              </button>
            </div>

            {/* Soft Customization Controls */}
            <div className="space-y-4">
              {/* Document Style — Soft Neutral Segmented Control */}
              <div>
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 block mb-1.5">
                  Document Style
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100/90 dark:bg-slate-800/70 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, template: 'brochure' }))}
                    className={`p-2.5 rounded-xl text-left transition-all ${
                      settings.template === 'brochure'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <BookOpen
                        size={13}
                        className={settings.template === 'brochure' ? 'text-brand-primary' : 'text-slate-400'}
                      />
                      <span className="text-xs font-bold">Luxury Brochure</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 dark:text-slate-400 leading-snug">
                      Editorial cover & photos
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, template: 'classic' }))}
                    className={`p-2.5 rounded-xl text-left transition-all ${
                      settings.template === 'classic'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <Table2
                        size={13}
                        className={settings.template === 'classic' ? 'text-brand-primary' : 'text-slate-400'}
                      />
                      <span className="text-xs font-bold">Reiseplanung</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 dark:text-slate-400 leading-snug">
                      Compact A4 table
                    </p>
                  </button>
                </div>
              </div>

              {/* Language — Soft Neutral Segmented Track */}
              <div>
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 block mb-1.5">
                  Language
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/70 rounded-xl">
                  {LANGUAGE_OPTIONS.map((lang) => {
                    const isActive = settings.language === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, language: lang.id }))}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          isActive
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <span className="text-[10px] font-bold opacity-55">{lang.flag}</span>
                        <span>{lang.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Included Details — Quiet Settings List with Calm Toggle Switches */}
              <div>
                <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 block mb-1.5">
                  Included in Document
                </label>
                <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 divide-y divide-slate-200/60 dark:divide-slate-700/50 overflow-hidden">
                  {[
                    { key: 'showPrice', label: 'Package Price', icon: Euro, visible: true },
                    { key: 'includeMap', label: 'Madagascar Route Map', icon: MapIcon, visible: settings.template === 'brochure' },
                    { key: 'includeQrCode', label: 'Interactive Map QR Code', icon: QrCode, visible: true },
                  ]
                    .filter((item) => item.visible)
                    .map((item) => {
                      const Icon = item.icon;
                      const isOn = Boolean(settings[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="switch"
                          aria-checked={isOn}
                          onClick={() => toggleSetting(item.key)}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <Icon size={14} className="text-slate-400 shrink-0" />
                            <span>{item.label}</span>
                          </span>
                          <span
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                              isOn
                                ? 'bg-slate-800 dark:bg-slate-200'
                                : 'bg-slate-300/80 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-slate-900 shadow-sm transition-transform ${
                                isOn ? 'translate-x-[18px]' : 'translate-x-[3px]'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Optional Personal Note */}
              <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowNoteInput((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <span>Personal Welcome Note (optional)</span>
                  {showNoteInput ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                </button>
                {showNoteInput && (
                  <div className="px-3.5 pb-3">
                    <textarea
                      rows={2}
                      value={settings.customMessage}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, customMessage: e.target.value }))
                      }
                      placeholder="e.g. Anbei unsere erste Planung für Ihre Hochzeitsreise — wir passen alles gerne nach Ihren Wünschen an."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-slate-400 resize-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* ACTION SECTION — Single Signature Primary CTA + Calm Secondary Row */}
            <div className="mt-auto pt-4 border-t border-slate-200/60 dark:border-slate-800 space-y-3">
              {activeMode === 'pdf' ? (
                <>
                  {/* Sole Signature Crimson Primary CTA */}
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={isGenerating}
                    className="w-full py-3 px-5 rounded-full font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary hover:from-brand-secondary hover:to-[#2A0A05] shadow-lg shadow-brand-primary/20 hover:shadow-brand-primary/35 transition-all flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-60"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Preparing PDF...</span>
                      </>
                    ) : (
                      <>
                        <Download size={15} />
                        <span>Download Client PDF</span>
                      </>
                    )}
                  </button>

                  {/* Quiet Monochrome Secondary Delivery Row */}
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 text-center mb-2">
                      Or share directly
                    </div>
                    <div className={`grid gap-1.5 ${canNativeShareFile ? 'grid-cols-4' : 'grid-cols-3'}`}>
                      <button
                        type="button"
                        onClick={() => handleEmailShare('pdf')}
                        disabled={isGenerating}
                        className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                        title={trip.client?.email ? `Email to ${trip.client.email}` : 'Download PDF & open Email'}
                      >
                        <Mail size={14} className="text-slate-500 dark:text-slate-300" />
                        <span>Email</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleWhatsAppShare('pdf')}
                        disabled={isGenerating}
                        className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                        title={trip.client?.phone ? `WhatsApp ${trip.client.phone}` : 'Download PDF & open WhatsApp'}
                      >
                        <MessageCircle size={14} className="text-slate-500 dark:text-slate-300" />
                        <span>WhatsApp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopyUrl(directPdfUrl, 'pdf-link', 'Direct PDF download link copied!')
                        }
                        disabled={isEnsuringToken}
                        className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                        title="Copy direct PDF download link"
                      >
                        {copiedKey === 'pdf-link' ? (
                          <Check size={14} className="text-slate-900 dark:text-white" />
                        ) : (
                          <Link2 size={14} className="text-slate-500 dark:text-slate-300" />
                        )}
                        <span>{copiedKey === 'pdf-link' ? 'Copied' : 'PDF Link'}</span>
                      </button>

                      {canNativeShareFile && (
                        <button
                          type="button"
                          onClick={handleNativeSharePdf}
                          disabled={isGenerating}
                          className="flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                          title="Share PDF file via OS share sheet"
                        >
                          <Share2 size={14} className="text-slate-500 dark:text-slate-300" />
                          <span>Share</span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Interactive Link Copy Box */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 block">
                      Client Interactive Portal URL
                    </label>
                    <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80">
                      <input
                        type="text"
                        readOnly
                        value={isEnsuringToken ? 'Generating secure link...' : shareUrl || 'Ready to generate'}
                        className="flex-1 min-w-0 bg-transparent px-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(shareUrl, 'web-link', 'Interactive link copied to clipboard!')}
                        disabled={isEnsuringToken}
                        className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-brand-primary to-brand-secondary text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm shrink-0"
                      >
                        {copiedKey === 'web-link' ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedKey === 'web-link' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quiet Monochrome Link Actions Row */}
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyUrl(directPdfUrl, 'pdf-link', 'Direct PDF download link copied!')
                      }
                      disabled={!directPdfUrl}
                      className="flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                    >
                      {copiedKey === 'pdf-link' ? <Check size={14} /> : <FileText size={14} className="text-slate-500" />}
                      <span>{copiedKey === 'pdf-link' ? 'Copied' : 'PDF Link'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const token = await persistShareSettings(false);
                        const url = token ? `${window.location.origin}/shared/trip/${token}` : shareUrl;
                        if (url) window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      disabled={!shareUrl}
                      className="flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                    >
                      <ExternalLink size={14} className="text-slate-500" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEmailShare('link')}
                      className="flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors"
                    >
                      <Mail size={14} className="text-slate-500" />
                      <span>Email</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleWhatsAppShare('link')}
                      className="flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors"
                    >
                      <MessageCircle size={14} className="text-slate-500" />
                      <span>WhatsApp</span>
                    </button>
                  </div>

                  {/* Quiet Privacy Sync Row */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <ShieldCheck size={14} className="text-slate-400 shrink-0" />
                      <span>
                        Price {settings.showPrice ? 'visible' : 'hidden'} on link
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => persistShareSettings(true)}
                      disabled={isSavingSettings}
                      className="text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:text-brand-primary transition-colors shrink-0"
                    >
                      {isSavingSettings ? 'Saving...' : 'Sync'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* RIGHT PANEL: Full-Height Real-Time Embedded A4 Vector PDF Preview */}
          <div
            className={`${
              mobilePane === 'controls' ? 'hidden lg:flex' : 'flex'
            } flex-1 min-w-0 min-h-0 flex-col bg-slate-100/90 dark:bg-slate-950/70`}
          >
            {/* Preview Toolbar */}
            <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText size={15} className="text-brand-primary shrink-0" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {preview?.fileName || 'Client_PDF_Preview.pdf'}
                </span>
                {preview?.pageCount && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {preview.pageCount} {preview.pageCount === 1 ? 'page' : 'pages'} • A4
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={buildPdfPreview}
                  disabled={isGenerating}
                  className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                  title="Refresh PDF preview"
                >
                  <RefreshCw size={14} className={isGenerating ? 'animate-spin' : ''} />
                </button>
                {preview?.blobUrl && (
                  <button
                    type="button"
                    onClick={() => window.open(preview.blobUrl, '_blank', 'noopener,noreferrer')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors"
                    title="Open PDF in new browser tab"
                  >
                    <ExternalLink size={12} />
                    <span className="hidden sm:inline">Open Tab</span>
                  </button>
                )}
              </div>
            </div>

            {/* Full-Height Preview Viewport */}
            <div className="flex-1 relative min-h-0 p-2 sm:p-3 lg:p-4 flex items-center justify-center">
              {previewError ? (
                <div className="text-center p-6 max-w-sm">
                  <p className="text-sm font-bold text-red-600 mb-3">{previewError}</p>
                  <button
                    type="button"
                    onClick={buildPdfPreview}
                    className="px-4 py-2 rounded-full bg-brand-primary text-white text-xs font-bold"
                  >
                    Retry Preview
                  </button>
                </div>
              ) : preview?.blobUrl ? (
                <iframe
                  key={preview.blobUrl}
                  src={`${preview.blobUrl}#view=Fit`}
                  title="Client PDF Preview"
                  className="w-full h-full rounded-xl sm:rounded-2xl bg-white shadow-xl border border-slate-200/80 dark:border-slate-800"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-slate-400">
                  <Loader2 size={28} className="text-brand-primary animate-spin" />
                  <span className="text-xs font-bold">Curating editorial A4 brochure & real photos...</span>
                </div>
              )}

              {/* Updating overlay pill while regenerating */}
              {isGenerating && preview?.blobUrl && (
                <div className="absolute top-5 right-6 px-3 py-1.5 rounded-full bg-slate-900/85 text-white text-[11px] font-bold flex items-center gap-2 shadow-lg backdrop-blur-md">
                  <Loader2 size={12} className="animate-spin text-brand-accent" />
                  <span>Updating PDF...</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
