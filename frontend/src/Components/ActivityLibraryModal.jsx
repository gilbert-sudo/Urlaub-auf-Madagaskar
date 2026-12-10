import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  Search,
  Plus,
  X,
  Check,
  Sparkles,
  MapPin,
  Clock,
  Pencil,
  Trash2,
  Navigation,
  ArrowLeft,
  BookOpen,
  Loader2
} from 'lucide-react';
import { GoogleMap, MarkerF, useJsApiLoader } from '@react-google-maps/api';
import {
  createActivity,
  updateActivity,
  deleteActivity
} from '../store/slices/activitiesSlice';
import {
  ACTIVITY_CATEGORIES,
  TIME_SLOT_OPTIONS,
  MADAGASCAR_REGIONS,
  DURATION_PRESETS,
  getCategoryConfig,
  inferActivityCategory,
  scoreActivityForContext
} from '../utils/activityHelpers';

const GOOGLE_MAPS_LIBRARIES = ['places'];

const EMPTY_FORM = {
  title: '',
  category: 'Excursion',
  region: '',
  duration: '',
  defaultTimeSlot: '',
  description: '',
  lat: '',
  lng: ''
};

export function ActivityLibraryModal({
  isOpen,
  onClose,
  selectedItems = [],
  onToggleActivity,
  onActivityUpdated,
  initialMode = 'browse',
  initialSearch = '',
  regionContext = null,
  modalZIndex = 'z-[100020]'
}) {
  const dispatch = useDispatch();
  const { items: libraryActivities, loading } = useSelector((state) => state.activities);

  const { isLoaded: isGoogleLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
    libraries: GOOGLE_MAPS_LIBRARIES
  });

  const [mode, setMode] = useState(initialMode); // 'browse' | 'create' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [onlyNearby, setOnlyNearby] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [formData, setFormData] = useState(EMPTY_FORM);

  const searchInputRef = useRef(null);

  // Sync open state & initial parameters
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setEditingId(null);
      setConfirmDeleteId(null);
      setShowMapPicker(false);
      setActiveCategory('All');
      setOnlyNearby(false);

      if (initialMode === 'create') {
        const prefillTitle = (initialSearch || '').trim();
        setFormData({
          ...EMPTY_FORM,
          title: prefillTitle,
          category: prefillTitle ? inferActivityCategory(prefillTitle) : 'Excursion',
          region: regionContext?.label || ''
        });
        setSearchTerm('');
      } else {
        setSearchTerm(initialSearch || '');
        setFormData(EMPTY_FORM);
        setTimeout(() => {
          searchInputRef.current?.focus();
        }, 120);
      }
    }
  }, [isOpen, initialMode, initialSearch, regionContext?.label]);

  // Escape key handling
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (mode !== 'browse') {
          setMode('browse');
          setEditingId(null);
          setShowMapPicker(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, mode, onClose]);

  // Body scroll lock (preserving prior overflow if opened inside another modal)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const selectedIdSet = useMemo(() => {
    const ids = new Set();
    const titles = new Set();
    (selectedItems || []).forEach((item) => {
      if (item.activity) ids.add(String(item.activity));
      if (item.title) titles.add(item.title.trim().toLowerCase());
    });
    return { ids, titles };
  }, [selectedItems]);

  const isActivitySelected = (act) => {
    if (!act) return false;
    if (act._id && selectedIdSet.ids.has(String(act._id))) return true;
    return selectedIdSet.titles.has((act.title || '').trim().toLowerCase());
  };

  const nearbyCount = useMemo(() => {
    if (!regionContext?.label && !(regionContext?.matchedRegions?.length > 0)) return 0;
    return libraryActivities.filter((act) => scoreActivityForContext(act, regionContext) >= 40).length;
  }, [libraryActivities, regionContext]);

  const filteredActivities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return libraryActivities
      .map((act) => ({
        ...act,
        _contextScore: regionContext ? scoreActivityForContext(act, regionContext) : 0
      }))
      .filter((act) => {
        if (activeCategory !== 'All' && act.category !== activeCategory) return false;
        if (onlyNearby && act._contextScore < 40) return false;
        if (!q) return true;
        return (
          (act.title || '').toLowerCase().includes(q) ||
          (act.region || '').toLowerCase().includes(q) ||
          (act.category || '').toLowerCase().includes(q) ||
          (act.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b._contextScore !== a._contextScore) return b._contextScore - a._contextScore;
        if ((b.usageCount || 0) !== (a.usageCount || 0)) return (b.usageCount || 0) - (a.usageCount || 0);
        return (a.title || '').localeCompare(b.title || '');
      });
  }, [libraryActivities, searchTerm, activeCategory, onlyNearby, regionContext]);

  const openCreateForm = (prefillTitle = '') => {
    const clean = (prefillTitle || '').trim();
    setEditingId(null);
    setShowMapPicker(false);
    setFormData({
      ...EMPTY_FORM,
      title: clean,
      category: clean ? inferActivityCategory(clean) : 'Excursion',
      region: regionContext?.label || ''
    });
    setMode('create');
  };

  const openEditForm = (act, e) => {
    if (e) e.stopPropagation();
    setEditingId(act._id);
    setShowMapPicker(false);
    setFormData({
      title: act.title || '',
      category: act.category || 'Excursion',
      region: act.region || '',
      duration: act.duration || '',
      defaultTimeSlot: act.defaultTimeSlot || '',
      description: act.description || '',
      lat: act.coordinates?.lat !== undefined && act.coordinates?.lat !== null ? String(act.coordinates.lat) : '',
      lng: act.coordinates?.lng !== undefined && act.coordinates?.lng !== null ? String(act.coordinates.lng) : ''
    });
    setMode('edit');
  };

  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error('Activity title is required');
      return;
    }

    const latNum = parseFloat(formData.lat);
    const lngNum = parseFloat(formData.lng);
    const hasCoords = formData.lat !== '' && formData.lng !== '' && !isNaN(latNum) && !isNaN(lngNum);

    const payload = {
      title: formData.title.trim(),
      category: formData.category,
      region: formData.region.trim(),
      duration: formData.duration.trim(),
      defaultTimeSlot: formData.defaultTimeSlot,
      description: formData.description.trim(),
      coordinates: hasCoords ? { lat: latNum, lng: lngNum } : undefined
    };

    setIsSubmitting(true);
    try {
      if (mode === 'edit' && editingId) {
        const updated = await dispatch(updateActivity({ id: editingId, data: payload })).unwrap();
        toast.success(`Updated "${updated.title}"`);
        if (onActivityUpdated) onActivityUpdated(updated);
        setMode('browse');
        setEditingId(null);
      } else {
        const created = await dispatch(createActivity(payload)).unwrap();
        toast.success(`Added "${created.title}" to library & day`);
        if (onToggleActivity && !isActivitySelected(created)) {
          onToggleActivity(created);
        }
        setMode('browse');
        setSearchTerm('');
      }
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Failed to save activity');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async (act, e) => {
    if (e) e.stopPropagation();
    try {
      await dispatch(deleteActivity(act._id)).unwrap();
      toast.success(`Removed "${act.title}" from library`);
      setConfirmDeleteId(null);
    } catch (err) {
      toast.error(typeof err === 'string' ? err : err?.message || 'Failed to delete activity');
    }
  };

  if (typeof window === 'undefined' || !document.body) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className={`fixed inset-0 ${modalZIndex} flex items-center justify-center p-3 sm:p-6 md:p-8`}>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (mode === 'browse') onClose();
            }}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
          />

          {/* Modal Shell */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[88vh] border border-slate-200/80 dark:border-slate-800"
          >
            {mode === 'browse' ? (
              <>
                {/* Header */}
                <div className="p-5 sm:p-6 pb-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
                  <div className="flex items-start sm:items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-brand-primary to-brand-secondary text-white flex items-center justify-center shadow-lg shadow-brand-primary/25 shrink-0">
                        <BookOpen size={20} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-black text-xl text-slate-900 dark:text-white tracking-tight">
                            Activity Library
                          </h3>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-stone-900 text-white dark:bg-white dark:text-stone-900">
                            {libraryActivities.length} Reusable
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                          Select one or multiple experiences for this day, or curate your Madagascar catalog.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openCreateForm(searchTerm)}
                        className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-md shadow-brand-primary/25 hover:shadow-lg transition-all active:scale-95"
                      >
                        <Plus size={14} strokeWidth={2.8} />
                        New Activity
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-300 transition-colors"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Search Bar */}
                  <div className="relative">
                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search parks, transfers, wildlife walks, regions (e.g. Ranomafana, Baobabs, Isalo)..."
                      className="w-full pl-11 pr-10 py-3 bg-slate-50 dark:bg-slate-800/80 border-2 border-slate-100 dark:border-slate-700 rounded-2xl text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-brand-primary/50 focus:bg-white dark:focus:bg-slate-800 focus:ring-4 focus:ring-brand-primary/10 transition-all placeholder:text-slate-400"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-400"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {/* Category & Nearby Filter Bar */}
                  <div className="flex items-center gap-1.5 mt-3.5 overflow-x-auto no-scrollbar pb-1">
                    {nearbyCount > 0 && regionContext?.label && (
                      <button
                        type="button"
                        onClick={() => setOnlyNearby((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all shrink-0 ${
                          onlyNearby
                            ? 'bg-amber-500 text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-amber-500 hover:text-white'
                        }`}
                      >
                        <Sparkles size={12} />
                        Near {regionContext.label} ({nearbyCount})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveCategory('All')}
                      className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all shrink-0 ${
                        activeCategory === 'All'
                          ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900 shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      All
                    </button>

                    {ACTIVITY_CATEGORIES.map((cat) => {
                      const Icon = cat.icon;
                      const isActive = activeCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap transition-all shrink-0 ${
                            isActive
                              ? `${cat.solidBadge} shadow-sm`
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          <Icon size={12} />
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Activity List */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50/60 dark:bg-slate-950/40">
                  {loading && libraryActivities.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-3">
                      <Loader2 size={28} className="animate-spin text-brand-primary" />
                      <span className="text-xs font-bold uppercase tracking-wider">Loading Madagascar catalog...</span>
                    </div>
                  ) : filteredActivities.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredActivities.map((act) => {
                        const catCfg = getCategoryConfig(act.category, act.title);
                        const CatIcon = catCfg.icon;
                        const selected = isActivitySelected(act);
                        const isNearby = act._contextScore >= 40;
                        const isDeletingThis = confirmDeleteId === act._id;

                        return (
                          <div
                            key={act._id}
                            onClick={() => {
                              if (!isDeletingThis && onToggleActivity) {
                                onToggleActivity(act);
                              }
                            }}
                            className={`group relative p-3.5 rounded-2xl transition-all cursor-pointer flex flex-col justify-between gap-2.5 border-2 ${
                              selected
                                ? 'bg-white dark:bg-slate-800 border-brand-primary shadow-md shadow-brand-primary/10'
                                : 'bg-white dark:bg-slate-800/90 border-slate-200/70 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-sm'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              {/* Solid Category Icon Block */}
                              <div className={`w-10 h-10 rounded-xl ${catCfg.solidBg} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                                <CatIcon size={18} />
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className={`font-extrabold text-sm leading-snug ${selected ? 'text-brand-primary dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                                    {act.title}
                                  </h4>
                                  <div
                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all ${
                                      selected
                                        ? 'bg-brand-primary text-white shadow-sm'
                                        : 'bg-slate-100 dark:bg-slate-700 text-slate-400 group-hover:bg-stone-900 group-hover:text-white'
                                    }`}
                                  >
                                    {selected ? <Check size={13} strokeWidth={3} /> : <Plus size={13} strokeWidth={2.8} />}
                                  </div>
                                </div>

                                {act.description && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                                    {act.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Bottom Metadata & Manage Row */}
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${catCfg.solidBadge}`}>
                                  {catCfg.label}
                                </span>
                                {act.region && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200">
                                    <MapPin size={9} />
                                    {act.region}
                                  </span>
                                )}
                                {isNearby && (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white">
                                    <Sparkles size={9} /> Nearby
                                  </span>
                                )}
                                {act.duration && (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">
                                    <Clock size={9} /> {act.duration}
                                  </span>
                                )}
                                {act.usageCount > 0 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-stone-900 text-white dark:bg-white dark:text-stone-900">
                                    {act.usageCount}× used
                                  </span>
                                )}
                              </div>

                              {/* Inline Edit / Delete Controls */}
                              {isDeletingThis ? (
                                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={(e) => handleConfirmDelete(act, e)}
                                    className="px-2.5 py-1 rounded-full bg-red-600 hover:bg-red-700 text-white text-[10px] font-black transition-colors"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={(e) => openEditForm(act, e)}
                                    title="Edit activity in library"
                                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-stone-900 hover:text-white dark:bg-slate-700 dark:hover:bg-white dark:hover:text-stone-900 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConfirmDeleteId(act._id);
                                    }}
                                    title="Delete from library"
                                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-red-600 hover:text-white dark:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-12 px-6 bg-white dark:bg-slate-800 rounded-3xl border border-dashed border-slate-200 dark:border-slate-700 space-y-3">
                      <div className="w-14 h-14 rounded-2xl bg-brand-primary text-white flex items-center justify-center mx-auto shadow-md shadow-brand-primary/20">
                        <Search size={24} />
                      </div>
                      <h4 className="font-black text-base text-slate-900 dark:text-white">
                        No matching activities found
                      </h4>
                      <p className="text-xs font-semibold text-slate-500 max-w-sm mx-auto">
                        Create "{searchTerm || 'a new activity'}" once and reuse it across all future Madagascar itineraries.
                      </p>
                      <button
                        type="button"
                        onClick={() => openCreateForm(searchTerm)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-md shadow-brand-primary/25 transition-all active:scale-95"
                      >
                        <Plus size={14} /> Create "{searchTerm || 'New Activity'}"
                      </button>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <span className="px-3 py-1 rounded-full text-xs font-black bg-stone-900 text-white dark:bg-white dark:text-stone-900">
                      {selectedItems.length} {selectedItems.length === 1 ? 'activity' : 'activities'} on this day
                    </span>
                    <button
                      type="button"
                      onClick={() => openCreateForm(searchTerm)}
                      className="sm:hidden inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      <Plus size={13} /> New
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className="px-6 py-2.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-lg shadow-brand-primary/25 hover:shadow-brand-primary/40 transition-all active:scale-95"
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              /* CREATE OR EDIT ACTIVITY FORM */
              <>
                <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('browse');
                        setEditingId(null);
                      }}
                      className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <div>
                      <h3 className="font-display font-black text-xl text-slate-900 dark:text-white tracking-tight">
                        {mode === 'edit' ? 'Edit Activity' : 'Create Reusable Activity'}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {mode === 'edit'
                          ? 'Update details in your Madagascar Activity Library'
                          : 'Saved permanently to your library and added to this day'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500 transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form id="activity-library-form" onSubmit={handleSaveForm} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                  {/* Title */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                      Activity Title <span className="text-brand-primary">*</span>
                    </label>
                    <input
                      autoFocus
                      type="text"
                      required
                      value={formData.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          title: val,
                          category: mode === 'create' && !prev._manualCat ? inferActivityCategory(val) : prev.category
                        }));
                      }}
                      placeholder="e.g. Ranomafana National Park Guided Hike"
                      className="w-full px-4 py-3 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-brand-primary/50 focus:ring-4 focus:ring-brand-primary/10 transition-all"
                    />
                  </div>

                  {/* Category Picker */}
                  <div className="space-y-2">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                      Category
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ACTIVITY_CATEGORIES.map((cat) => {
                        const Icon = cat.icon;
                        const active = formData.category === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, category: cat.id, _manualCat: true }))}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-extrabold transition-all active:scale-95 ${
                              active
                                ? `${cat.solidBadge} shadow-md`
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            <Icon size={13} />
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Region + Duration */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                        Region / Destination
                      </label>
                      <input
                        type="text"
                        value={formData.region}
                        onChange={(e) => setFormData((prev) => ({ ...prev, region: e.target.value }))}
                        placeholder="e.g. Ranomafana, Isalo, Morondava..."
                        className="w-full px-4 py-2.5 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none focus:bg-white focus:border-brand-primary/50"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {MADAGASCAR_REGIONS.slice(0, 10).map((reg) => (
                          <button
                            key={reg}
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, region: reg }))}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors ${
                              formData.region === reg
                                ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {reg}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-2">
                        <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                          Typical Duration
                        </label>
                        <input
                          type="text"
                          value={formData.duration}
                          onChange={(e) => setFormData((prev) => ({ ...prev, duration: e.target.value }))}
                          placeholder="e.g. Half Day, 2-3 hours..."
                          className="w-full px-4 py-2.5 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-bold text-slate-900 dark:text-white outline-none focus:bg-white focus:border-brand-primary/50"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {DURATION_PRESETS.map((dur) => (
                            <button
                              key={dur}
                              type="button"
                              onClick={() => setFormData((prev) => ({ ...prev, duration: dur }))}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors ${
                                formData.duration === dur
                                  ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-200'
                              }`}
                            >
                              {dur}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                          Default Time Slot
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {TIME_SLOT_OPTIONS.map((slot) => {
                            const active = formData.defaultTimeSlot === slot.id;
                            return (
                              <button
                                key={slot.id || 'any'}
                                type="button"
                                onClick={() => setFormData((prev) => ({ ...prev, defaultTimeSlot: slot.id }))}
                                className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all ${
                                  active
                                    ? `${slot.solidBadge} shadow-sm`
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-200'
                                }`}
                              >
                                {slot.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1">
                      Description / Highlights (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={formData.description}
                      onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="Short highlights for your team or future reference..."
                      className="w-full px-4 py-3 rounded-2xl border-2 border-slate-100 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:bg-white focus:border-brand-primary/50 resize-none"
                    />
                  </div>

                  {/* Optional Map Pin */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-brand-primary text-white flex items-center justify-center">
                          <Navigation size={13} />
                        </div>
                        <div>
                          <span className="text-xs font-extrabold text-slate-800 dark:text-white block">
                            Optional Map Coordinates
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Allows 1-click route pinning when this activity is added to a day
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowMapPicker((prev) => !prev)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-stone-900 text-white dark:bg-white dark:text-stone-900 hover:bg-brand-primary dark:hover:bg-brand-primary dark:hover:text-white transition-colors"
                      >
                        {showMapPicker ? 'Hide Map' : formData.lat ? 'Adjust Pin' : 'Pin on Map'}
                      </button>
                    </div>

                    {(formData.lat || formData.lng) && (
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
                          {Number(formData.lat).toFixed(4)}, {Number(formData.lng).toFixed(4)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, lat: '', lng: '' }))}
                          className="text-[11px] font-bold text-red-500 hover:underline"
                        >
                          Clear Pin
                        </button>
                      </div>
                    )}

                    {showMapPicker && isGoogleLoaded && (
                      <div className="h-44 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700">
                        <GoogleMap
                          mapContainerStyle={{ width: '100%', height: '100%' }}
                          center={
                            formData.lat && formData.lng
                              ? { lat: parseFloat(formData.lat), lng: parseFloat(formData.lng) }
                              : { lat: -18.8792, lng: 47.5079 }
                          }
                          zoom={formData.lat && formData.lng ? 9 : 6}
                          options={{ disableDefaultUI: true, zoomControl: true }}
                          onClick={(e) => {
                            if (e?.latLng) {
                              setFormData((prev) => ({
                                ...prev,
                                lat: e.latLng.lat().toFixed(6),
                                lng: e.latLng.lng().toFixed(6)
                              }));
                            }
                          }}
                        >
                          {formData.lat && formData.lng && (
                            <MarkerF position={{ lat: parseFloat(formData.lat), lng: parseFloat(formData.lng) }} />
                          )}
                        </GoogleMap>
                      </div>
                    )}
                  </div>

                </form>

                {/* Sticky Form Footer Actions */}
                <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('browse');
                      setEditingId(null);
                    }}
                    className="px-5 py-2.5 rounded-full text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
                  >
                    Back to Library
                  </button>
                  <button
                    type="submit"
                    form="activity-library-form"
                    disabled={isSubmitting || !formData.title.trim()}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary shadow-lg shadow-brand-primary/25 hover:shadow-brand-primary/45 transition-all disabled:opacity-50 active:scale-95"
                  >
                    {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                    {mode === 'edit' ? 'Save Changes' : 'Create & Add to Day'}
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
