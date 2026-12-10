import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  Search,
  Plus,
  X,
  BookOpen,
  Sparkles,
  ArrowUp,
  ArrowDown,
  StickyNote,
  MapPin,
  Navigation,
  Check,
  SlidersHorizontal,
  Loader2
} from 'lucide-react';
import { fetchActivities, createActivity } from '../store/slices/activitiesSlice';
import { ActivityLibraryModal } from './ActivityLibraryModal';
import {
  getCategoryConfig,
  getTimeSlotConfig,
  getNextTimeSlot,
  inferActivityCategory,
  normalizeDayActivities,
  serializeActivitiesToText,
  detectDayRegionContext,
  scoreActivityForContext
} from '../utils/activityHelpers';

export function ActivityBuilder({
  activityItems,
  activitiesText = '',
  onChange,
  hotelObj = null,
  locationDetails = '',
  onApplyCoordinates = null,
  compact = false,
  dropdownZIndex = 'z-[100075]',
  modalZIndex = 'z-[100085]'
}) {
  const dispatch = useDispatch();
  const { items: libraryActivities, status: activitiesStatus } = useSelector((state) => state.activities);

  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [isCreatingInline, setIsCreatingInline] = useState(false);
  const [editingNoteIdx, setEditingNoteIdx] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');

  // Library Modal State
  const [libraryModal, setLibraryModal] = useState({
    isOpen: false,
    mode: 'browse',
    initialSearch: ''
  });

  // Portal dropdown anchor measurement
  const inputWrapperRef = useRef(null);
  const dropdownRef = useRef(null);
  const [dropdownRect, setDropdownRect] = useState(null);

  // Auto-load library if not yet fetched
  useEffect(() => {
    if (activitiesStatus === 'idle') {
      dispatch(fetchActivities());
    }
  }, [activitiesStatus, dispatch]);

  // Normalize current day's items (supports legacy plain-string days seamlessly)
  const items = useMemo(() => {
    if (Array.isArray(activityItems)) {
      if (activityItems.length > 0) return activityItems;
      if (activitiesText && activitiesText.trim()) {
        return normalizeDayActivities({ activities: activitiesText });
      }
      return [];
    }
    return normalizeDayActivities({ activities: activitiesText });
  }, [activityItems, activitiesText]);

  // Quick lookup from activity ID / title to library metadata (e.g., coordinates)
  const libraryLookup = useMemo(() => {
    const byId = new Map();
    const byTitle = new Map();
    libraryActivities.forEach((act) => {
      if (act._id) byId.set(String(act._id), act);
      if (act.title) byTitle.set(act.title.trim().toLowerCase(), act);
    });
    return { byId, byTitle };
  }, [libraryActivities]);

  // Detect destination region from day's hotel & locationDetails
  const regionContext = useMemo(
    () => detectDayRegionContext({ hotelObj, locationDetails }),
    [hotelObj, locationDetails]
  );

  // Set of titles/ids already added to this day
  const addedKeys = useMemo(() => {
    const ids = new Set();
    const titles = new Set();
    items.forEach((it) => {
      if (it.activity) ids.add(String(it.activity));
      if (it.title) titles.add(it.title.trim().toLowerCase());
    });
    return { ids, titles };
  }, [items]);

  const isAlreadyAdded = useCallback(
    (act) => {
      if (!act) return false;
      if (act._id && addedKeys.ids.has(String(act._id))) return true;
      return addedKeys.titles.has((act.title || '').trim().toLowerCase());
    },
    [addedKeys]
  );

  const emitChange = useCallback(
    (nextItems) => {
      if (!onChange) return;
      const clean = nextItems.filter((it) => it && it.title && it.title.trim());
      onChange(clean, serializeActivitiesToText(clean));
    },
    [onChange]
  );

  // Add a library activity object to the current day
  const addLibraryActivity = useCallback(
    (act) => {
      if (!act || !act.title) return;
      if (isAlreadyAdded(act)) {
        toast.info(`"${act.title}" is already on this day`);
        return;
      }
      const nextItem = {
        activity: act._id || undefined,
        title: act.title.trim(),
        category: act.category || inferActivityCategory(act.title),
        region: act.region || '',
        timeSlot: act.defaultTimeSlot || '',
        notes: ''
      };
      emitChange([...items, nextItem]);
    },
    [items, isAlreadyAdded, emitChange]
  );

  // Toggle selection from the Library Modal
  const handleToggleFromModal = useCallback(
    (act) => {
      if (!act) return;
      const existingIndex = items.findIndex(
        (it) =>
          (act._id && it.activity && String(it.activity) === String(act._id)) ||
          it.title.trim().toLowerCase() === (act.title || '').trim().toLowerCase()
      );
      if (existingIndex !== -1) {
        emitChange(items.filter((_, i) => i !== existingIndex));
      } else {
        addLibraryActivity(act);
      }
    },
    [items, emitChange, addLibraryActivity]
  );

  // Keep embedded item metadata in sync if user edits an activity inside Library Modal
  const handleLibraryActivityUpdated = useCallback(
    (updated) => {
      if (!updated?._id) return;
      let changed = false;
      const next = items.map((it) => {
        if (it.activity && String(it.activity) === String(updated._id)) {
          changed = true;
          return {
            ...it,
            title: updated.title,
            category: updated.category,
            region: updated.region || ''
          };
        }
        return it;
      });
      if (changed) emitChange(next);
    },
    [items, emitChange]
  );

  // Instant-create from search bar (saves to MongoDB library + adds to day)
  const handleInstantCreate = async (rawTitle) => {
    const cleanTitle = (rawTitle || searchTerm).trim();
    if (!cleanTitle || isCreatingInline) return;

    // Check if an exact match exists in library already
    const existing = libraryLookup.byTitle.get(cleanTitle.toLowerCase());
    if (existing) {
      addLibraryActivity(existing);
      setSearchTerm('');
      setIsDropdownOpen(false);
      return;
    }

    setIsCreatingInline(true);
    try {
      const created = await dispatch(
        createActivity({
          title: cleanTitle,
          category: inferActivityCategory(cleanTitle),
          region: regionContext?.label || ''
        })
      ).unwrap();

      addLibraryActivity(created);
      toast.success(`Created & added "${created.title}"`);
      setSearchTerm('');
      setIsDropdownOpen(false);
    } catch {
      // Fallback: still add locally so user is never blocked even if network hiccups
      const fallbackItem = {
        title: cleanTitle,
        category: inferActivityCategory(cleanTitle),
        region: regionContext?.label || '',
        timeSlot: '',
        notes: ''
      };
      emitChange([...items, fallbackItem]);
      setSearchTerm('');
      setIsDropdownOpen(false);
    } finally {
      setIsCreatingInline(false);
    }
  };

  // Reorder, cycle timeSlot, update note, remove
  const handleRemoveItem = (idx) => {
    if (editingNoteIdx === idx) setEditingNoteIdx(null);
    emitChange(items.filter((_, i) => i !== idx));
  };

  const handleMoveItem = (idx, direction) => {
    const target = idx + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    emitChange(next);
  };

  const handleCycleTimeSlot = (idx) => {
    const next = items.map((it, i) =>
      i === idx ? { ...it, timeSlot: getNextTimeSlot(it.timeSlot) } : it
    );
    emitChange(next);
  };

  const handleStartEditNote = (idx) => {
    setEditingNoteIdx(idx);
    setNoteDraft(items[idx]?.notes || '');
  };

  const handleCommitNote = (idx) => {
    const trimmed = noteDraft.trim();
    const next = items.map((it, i) => (i === idx ? { ...it, notes: trimmed } : it));
    emitChange(next);
    setEditingNoteIdx(null);
    setNoteDraft('');
  };

  // Filtered dropdown results
  const dropdownMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return libraryActivities
      .map((act) => {
        const ctxScore = scoreActivityForContext(act, regionContext);
        let matchScore = 0;
        if (q) {
          const t = (act.title || '').toLowerCase();
          const r = (act.region || '').toLowerCase();
          const c = (act.category || '').toLowerCase();
          if (t === q) matchScore = 200;
          else if (t.startsWith(q)) matchScore = 120;
          else if (t.includes(q)) matchScore = 80;
          else if (r.includes(q)) matchScore = 60;
          else if (c.includes(q)) matchScore = 40;
          else return null;
        }
        return {
          ...act,
          _ctxScore: ctxScore,
          _rank: matchScore + ctxScore + Math.min(act.usageCount || 0, 20)
        };
      })
      .filter(Boolean)
      .sort((a, b) => b._rank - a._rank)
      .slice(0, 8);
  }, [libraryActivities, searchTerm, regionContext]);

  const hasExactMatch = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return libraryActivities.some((a) => (a.title || '').trim().toLowerCase() === q);
  }, [libraryActivities, searchTerm]);

  // Context-aware quick suggestion chips (unselected items matching current region or top classics)
  const quickSuggestions = useMemo(() => {
    const unselected = libraryActivities.filter((act) => !isAlreadyAdded(act));
    const scored = unselected.map((act) => ({
      ...act,
      _ctxScore: scoreActivityForContext(act, regionContext)
    }));

    const regionalMatches = scored
      .filter((a) => a._ctxScore >= 40)
      .sort((a, b) => b._ctxScore - a._ctxScore || (b.usageCount || 0) - (a.usageCount || 0));

    const limit = compact ? 4 : 5;
    if (regionalMatches.length > 0) {
      return {
        isRegional: true,
        label: regionContext.label || 'This Stop',
        items: regionalMatches.slice(0, limit)
      };
    }

    // Fallback to popular / iconic Madagascar essentials
    const fallback = scored
      .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0))
      .slice(0, limit);

    return {
      isRegional: false,
      label: 'Quick Add',
      items: fallback
    };
  }, [libraryActivities, isAlreadyAdded, regionContext, compact]);

  // Measure & update portal dropdown coordinates anchored to the full search + Library row
  const updateDropdownPosition = useCallback(() => {
    if (!inputWrapperRef.current) return;
    const rect = inputWrapperRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < 270 && rect.top > 280;
    const targetWidth = Math.min(window.innerWidth - 24, Math.max(rect.width, 360));
    const maxLeft = Math.max(12, window.innerWidth - targetWidth - 12);
    setDropdownRect({
      left: Math.min(rect.left, maxLeft),
      width: targetWidth,
      top: openUpward ? undefined : rect.bottom + 6,
      bottom: openUpward ? window.innerHeight - rect.top + 6 : undefined,
      maxHeight: Math.min(320, Math.max(180, openUpward ? rect.top - 24 : spaceBelow - 24))
    });
  }, []);

  useEffect(() => {
    if (!isDropdownOpen) return;
    updateDropdownPosition();

    const handleScrollOrResize = () => updateDropdownPosition();
    const handleClickOutside = (e) => {
      if (
        inputWrapperRef.current &&
        !inputWrapperRef.current.contains(e.target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target)
      ) {
        setIsDropdownOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen, updateDropdownPosition]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [searchTerm, isDropdownOpen]);

  const handleInputKeyDown = (e) => {
    const showCreateOption = Boolean(searchTerm.trim() && !hasExactMatch);
    const totalOptions = (showCreateOption ? 1 : 0) + dropdownMatches.length;

    if (e.key === 'Escape') {
      setIsDropdownOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isDropdownOpen) setIsDropdownOpen(true);
      if (totalOptions > 0) setHighlightedIdx((prev) => (prev + 1) % totalOptions);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalOptions > 0) setHighlightedIdx((prev) => (prev - 1 + totalOptions) % totalOptions);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showCreateOption && highlightedIdx === 0) {
        handleInstantCreate(searchTerm);
        return;
      }
      const matchIndex = showCreateOption ? highlightedIdx - 1 : highlightedIdx;
      const chosen = dropdownMatches[matchIndex];
      if (chosen) {
        if (isAlreadyAdded(chosen)) {
          handleToggleFromModal(chosen);
        } else {
          addLibraryActivity(chosen);
        }
        setSearchTerm('');
        setIsDropdownOpen(false);
      } else if (searchTerm.trim()) {
        handleInstantCreate(searchTerm);
      }
    }
  };

  const showCreateRow = Boolean(searchTerm.trim() && !hasExactMatch);

  return (
    <div className={`flex flex-col min-h-0 ${compact ? 'gap-2.5' : 'flex-1 gap-3 w-full xl:w-1/2'}`}>
      {/* Top Row: Inline Search/Create Combobox + Browse Library Trigger */}
      <div ref={inputWrapperRef} className="flex items-center gap-2 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search
            size={compact ? 14 : 15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchTerm}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              if (!isDropdownOpen) setIsDropdownOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={
              compact
                ? 'Search or type new activity + Enter...'
                : 'Search saved activities or type a new one...'
            }
            className={`w-full pl-9 pr-8 rounded-2xl border-2 border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 focus:border-brand-primary/50 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 ${
              compact ? 'py-2 text-xs' : 'py-2.5 text-xs sm:text-sm'
            }`}
          />
          {isCreatingInline ? (
            <Loader2 size={14} className="animate-spin text-brand-primary absolute right-3 top-1/2 -translate-y-1/2" />
          ) : searchTerm ? (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-slate-400"
            >
              <X size={12} />
            </button>
          ) : null}
        </div>

        {/* Browse Full Library Button */}
        <button
          type="button"
          onClick={() => setLibraryModal({ isOpen: true, mode: 'browse', initialSearch: searchTerm })}
          title="Browse & manage reusable Activity Library"
          className={`inline-flex items-center gap-1.5 rounded-2xl bg-stone-900 hover:bg-brand-primary dark:bg-white dark:text-stone-900 dark:hover:bg-brand-primary dark:hover:text-white text-white font-extrabold transition-all shrink-0 shadow-sm active:scale-95 ${
            compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
          }`}
        >
          <BookOpen size={compact ? 13 : 14} />
          <span className="hidden sm:inline">Library</span>
          {libraryActivities.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-white/20 dark:bg-stone-900/15">
              {libraryActivities.length}
            </span>
          )}
        </button>
      </div>

      {/* Selected Activities Stack */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 ${
          compact ? 'max-h-56' : 'min-h-[120px] max-h-[260px]'
        }`}
      >
        {items.length > 0 ? (
          <AnimatePresence initial={false}>
            {items.map((item, idx) => {
              const catCfg = getCategoryConfig(item.category, item.title);
              const CatIcon = catCfg.icon;
              const slotCfg = getTimeSlotConfig(item.timeSlot);
              const SlotIcon = slotCfg.icon;
              const linkedAct =
                (item.activity && libraryLookup.byId.get(String(item.activity))) ||
                libraryLookup.byTitle.get((item.title || '').trim().toLowerCase());
              const hasCoords = Boolean(
                onApplyCoordinates &&
                linkedAct?.coordinates &&
                !isNaN(Number(linkedAct.coordinates.lat)) &&
                !isNaN(Number(linkedAct.coordinates.lng))
              );

              return (
                <motion.div
                  key={`${item.activity || item.title}-${idx}`}
                  layout
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="group bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-700 p-2.5 shadow-xs hover:border-slate-300 dark:hover:border-slate-600 transition-all"
                >
                  <div className="flex items-start gap-2.5">
                    {/* Solid Category Icon Block */}
                    <div
                      className={`w-8 h-8 rounded-xl ${catCfg.solidBg} text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5`}
                      title={catCfg.label}
                    >
                      <CatIcon size={15} />
                    </div>

                    {/* Title & Controls */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-extrabold text-xs sm:text-[13px] text-slate-900 dark:text-white leading-snug block break-words">
                            {item.title}
                          </span>
                        </div>

                        {/* Reorder + Remove Cluster */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          {items.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveItem(idx, -1)}
                                title="Move up"
                                className="w-6 h-6 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center disabled:opacity-25 transition-colors"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === items.length - 1}
                                onClick={() => handleMoveItem(idx, 1)}
                                title="Move down"
                                className="w-6 h-6 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-white flex items-center justify-center disabled:opacity-25 transition-colors"
                              >
                                <ArrowDown size={12} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            title="Remove activity"
                            className="w-6 h-6 rounded-full hover:bg-red-500 hover:text-white text-slate-400 flex items-center justify-center transition-colors"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Tactile Pill Metadata Row */}
                      <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                        {/* Clickable Time-Slot Pill */}
                        <button
                          type="button"
                          onClick={() => handleCycleTimeSlot(idx)}
                          title="Click to cycle time of day (Morning / Afternoon / Evening / Full Day)"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold transition-all active:scale-95 ${slotCfg.solidBadge}`}
                        >
                          <SlotIcon size={10} />
                          {slotCfg.shortLabel}
                        </button>

                        {item.region && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">
                            <MapPin size={9} /> {item.region}
                          </span>
                        )}

                        {/* Day-Specific Note Trigger */}
                        <button
                          type="button"
                          onClick={() => handleStartEditNote(idx)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                            item.notes
                              ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 hover:bg-amber-200'
                              : 'bg-slate-100 dark:bg-slate-700/80 text-slate-500 dark:text-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          <StickyNote size={9} />
                          <span className="max-w-[140px] truncate">{item.notes || '+ Note'}</span>
                        </button>

                        {/* Optional 1-click Map Pin Sync */}
                        {hasCoords && (
                          <button
                            type="button"
                            onClick={() => {
                              onApplyCoordinates(
                                {
                                  lat: Number(linkedAct.coordinates.lat),
                                  lng: Number(linkedAct.coordinates.lng)
                                },
                                item.title
                              );
                            }}
                            title="Move this day's map marker to this activity's location"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-700 text-brand-primary dark:text-amber-400 hover:bg-brand-primary hover:text-white transition-colors"
                          >
                            <Navigation size={9} />
                            Pin map
                          </button>
                        )}
                      </div>

                      {/* Inline Note Editor */}
                      {editingNoteIdx === idx && (
                        <div className="mt-2 flex items-center gap-1.5">
                          <input
                            autoFocus
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCommitNote(idx);
                              } else if (e.key === 'Escape') {
                                setEditingNoteIdx(null);
                              }
                            }}
                            onBlur={() => handleCommitNote(idx)}
                            placeholder="Add day-specific note (e.g. Private local guide, 7:30 AM start)..."
                            className="flex-1 px-2.5 py-1.5 rounded-xl border border-brand-primary/40 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-brand-primary/15"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleCommitNote(idx);
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-brand-primary text-white text-[10px] font-black"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-800/80 border-2 border-dashed border-slate-200/80 dark:border-slate-700 p-4 flex flex-col items-center justify-center text-center h-full min-h-[96px]">
            <div className="w-9 h-9 rounded-xl bg-brand-primary text-white flex items-center justify-center mb-2 shadow-sm shadow-brand-primary/20">
              <Sparkles size={16} />
            </div>
            <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              No activities planned yet
            </p>
            <p className="text-[11px] font-medium text-slate-400 mt-0.5 max-w-xs">
              Search or type a new activity above, open the Library, or tap a suggestion below.
            </p>
          </div>
        )}
      </div>

      {/* Context-Aware Regional Quick Suggestion Chips */}
      {quickSuggestions.items.length > 0 && (
        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 shrink-0">
          <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Sparkles size={10} className="text-amber-500" />
              {quickSuggestions.isRegional ? `Suggested for ${quickSuggestions.label}` : 'Popular Madagascar Activities'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {quickSuggestions.items.map((act) => {
              const catCfg = getCategoryConfig(act.category, act.title);
              return (
                <button
                  key={act._id}
                  type="button"
                  onClick={() => addLibraryActivity(act)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 hover:bg-stone-900 hover:text-white dark:hover:bg-white dark:hover:text-stone-900 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 text-[11px] font-bold transition-all shadow-2xs active:scale-95 max-w-full group"
                >
                  <span className={`w-2 h-2 rounded-full ${catCfg.dotClass} shrink-0`} />
                  <span className="truncate max-w-[185px]">{act.title}</span>
                  <Plus size={11} className="text-slate-400 group-hover:text-current shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Portal Autocomplete / Instant-Create Dropdown */}
      {isDropdownOpen && dropdownRect && typeof window !== 'undefined' && document.body && createPortal(
        <div
          ref={dropdownRef}
          style={{
            position: 'fixed',
            left: `${dropdownRect.left}px`,
            width: `${dropdownRect.width}px`,
            top: dropdownRect.top !== undefined ? `${dropdownRect.top}px` : undefined,
            bottom: dropdownRect.bottom !== undefined ? `${dropdownRect.bottom}px` : undefined,
            maxHeight: `${dropdownRect.maxHeight}px`
          }}
          className={`${dropdownZIndex} bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/90 dark:border-slate-700 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150`}
        >
          <div className="overflow-y-auto p-1.5 space-y-1">
            {/* Instant Create Action Row */}
            {showCreateRow && (
              <div
                className={`flex items-center justify-between gap-2 p-2 rounded-xl transition-colors ${
                  highlightedIdx === 0
                    ? 'bg-brand-primary text-white'
                    : 'bg-stone-900 text-white hover:bg-brand-primary'
                }`}
              >
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleInstantCreate(searchTerm);
                  }}
                  className="flex items-center gap-2 text-left flex-1 min-w-0"
                >
                  <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                    <Plus size={15} strokeWidth={2.8} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-black block truncate">
                      Create & add "{searchTerm.trim()}"
                    </span>
                    <span className="text-[10px] font-semibold opacity-80 block">
                      Press Enter • Saves to Activity Library
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsDropdownOpen(false);
                    setLibraryModal({ isOpen: true, mode: 'create', initialSearch: searchTerm.trim() });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10px] font-extrabold shrink-0 transition-colors"
                >
                  <SlidersHorizontal size={10} />
                  With details
                </button>
              </div>
            )}

            {/* Matching Library Items */}
            {dropdownMatches.length > 0 ? (
              dropdownMatches.map((act, mIdx) => {
                const optionIdx = showCreateRow ? mIdx + 1 : mIdx;
                const isHighlighted = highlightedIdx === optionIdx;
                const alreadyAdded = isAlreadyAdded(act);
                const catCfg = getCategoryConfig(act.category, act.title);
                const CatIcon = catCfg.icon;

                return (
                  <button
                    key={act._id}
                    type="button"
                    onMouseEnter={() => setHighlightedIdx(optionIdx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (alreadyAdded) {
                        handleToggleFromModal(act);
                      } else {
                        addLibraryActivity(act);
                      }
                      setSearchTerm('');
                      setIsDropdownOpen(false);
                    }}
                    className={`w-full text-left p-2 rounded-xl flex items-center justify-between gap-2.5 transition-colors ${
                      isHighlighted
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-7 h-7 rounded-lg ${catCfg.solidBg} text-white flex items-center justify-center shrink-0`}>
                        <CatIcon size={13} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {act.title}
                          </span>
                          {act._ctxScore >= 40 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-500 text-white shrink-0">
                              Nearby
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400 whitespace-nowrap truncate">
                          <span>{catCfg.label}</span>
                          {act.region && <span>• {act.region}</span>}
                          {act.duration && <span>• {act.duration}</span>}
                        </div>
                      </div>
                    </div>

                    {alreadyAdded ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-brand-primary text-white shrink-0">
                        <Check size={10} strokeWidth={3} /> Added
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <Plus size={12} />
                      </span>
                    )}
                  </button>
                );
              })
            ) : !showCreateRow ? (
              <div className="py-5 text-center text-xs font-semibold text-slate-400">
                Start typing to search or create an activity
              </div>
            ) : null}
          </div>

          {/* Dropdown Footer */}
          <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-400">
              {libraryActivities.length} saved in library
            </span>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setIsDropdownOpen(false);
                setLibraryModal({ isOpen: true, mode: 'browse', initialSearch: searchTerm });
              }}
              className="font-extrabold text-brand-primary hover:underline flex items-center gap-1"
            >
              <BookOpen size={11} /> Browse all & manage
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Full Activity Library Modal */}
      <ActivityLibraryModal
        isOpen={libraryModal.isOpen}
        onClose={() => setLibraryModal((prev) => ({ ...prev, isOpen: false }))}
        selectedItems={items}
        onToggleActivity={handleToggleFromModal}
        onActivityUpdated={handleLibraryActivityUpdated}
        initialMode={libraryModal.mode}
        initialSearch={libraryModal.initialSearch}
        regionContext={regionContext}
        modalZIndex={modalZIndex}
      />
    </div>
  );
}
