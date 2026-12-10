import React, { useState, useEffect, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { updateTrip } from '../store/slices/tripsSlice';
import { toast } from 'sonner';
import {
  Car,
  Fuel,
  BedDouble,
  Utensils,
  Coffee,
  Save,
  Edit2,
  X,
  RotateCcw,
  Sparkles,
  Check,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { getUniqueTripDrivers } from '../utils/driverHelpers';
import {
  MEAL_PLAN_OPTIONS,
  MEAL_PLAN_PRESET_IDS,
  resolveTripMealPlan,
  getMealPlanFlags,
  getDriverLogisticsForScope,
  hasDriverSpecificLogistics,
  buildUpdatedDriverLogisticsPayload,
  computeLogisticsSuggestions,
} from '../utils/tripLogisticsHelpers';

const INPUT_CLASS =
  'w-full px-4 py-2.5 rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-stone-300 dark:hover:border-slate-600 focus:border-brand-primary/60 dark:focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-slate-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500';

const LABEL_CLASS =
  'text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1.5';

export function DriverLogisticsManager({
  trip,
  tripEvents = [],
  drivers = [],
  variant = 'card',
  focusDriverId = null,
  onDraftChange = null,
}) {
  const dispatch = useDispatch();
  const isBar = variant === 'bar';

  const uniqueDrivers = useMemo(
    () => getUniqueTripDrivers(tripEvents, drivers),
    [tripEvents, drivers]
  );

  // In 'card' mode (Overview), allow switching scope inside the card;
  // in 'bar' mode (Planung für Fahrer), follow the parent's focusDriverId.
  const [cardScopeDriverId, setCardScopeDriverId] = useState(null);
  const activeScopeDriverId = isBar ? focusDriverId : cardScopeDriverId;

  const focusedDriverEntry = useMemo(
    () =>
      activeScopeDriverId
        ? uniqueDrivers.find((d) => String(d.driver?._id) === String(activeScopeDriverId))
        : null,
    [uniqueDrivers, activeScopeDriverId]
  );

  const savedMealPlan = useMemo(() => resolveTripMealPlan(trip), [trip]);
  const savedLogistics = useMemo(
    () => getDriverLogisticsForScope(trip, activeScopeDriverId),
    [trip, activeScopeDriverId]
  );
  const suggestions = useMemo(
    () => computeLogisticsSuggestions(trip, tripEvents, drivers, activeScopeDriverId),
    [trip, tripEvents, drivers, activeScopeDriverId]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [isBarExpanded, setIsBarExpanded] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [mealPlan, setMealPlan] = useState(savedMealPlan);
  const [isCustomMealPlan, setIsCustomMealPlan] = useState(
    !MEAL_PLAN_PRESET_IDS.has(savedMealPlan)
  );
  const [location, setLocation] = useState(savedLogistics.location);
  const [gasoil, setGasoil] = useState(savedLogistics.gasoil);
  const [hotels, setHotels] = useState(savedLogistics.hotels);
  const [touchedLogistics, setTouchedLogistics] = useState(false);

  // Sync local inputs whenever trip or active driver scope changes
  useEffect(() => {
    setMealPlan(savedMealPlan);
    setIsCustomMealPlan(!MEAL_PLAN_PRESET_IDS.has(savedMealPlan));
    setLocation(savedLogistics.location);
    setGasoil(savedLogistics.gasoil);
    setHotels(savedLogistics.hotels);
    setTouchedLogistics(false);
    if (onDraftChange) {
      onDraftChange(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trip?._id,
    savedMealPlan,
    savedLogistics.location,
    savedLogistics.gasoil,
    savedLogistics.hotels,
    activeScopeDriverId,
  ]);

  // Clear parent draft when unmounting
  useEffect(() => {
    return () => {
      if (onDraftChange) onDraftChange(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasMealPlanChange = mealPlan.trim() !== savedMealPlan.trim();
  const hasLogisticsChange =
    location.trim() !== savedLogistics.location.trim() ||
    gasoil.trim() !== savedLogistics.gasoil.trim() ||
    hotels.trim() !== savedLogistics.hotels.trim();
  const hasChanges = hasMealPlanChange || hasLogisticsChange;

  // Broadcast live draft changes to parent so the PDF preview updates instantaneously
  useEffect(() => {
    if (!onDraftChange) return;
    if (!hasChanges) {
      onDraftChange(null);
      return;
    }
    onDraftChange({
      focusDriverId: activeScopeDriverId,
      mealPlan: mealPlan.trim() || savedMealPlan,
      logistics: {
        location: location.trim(),
        gasoil: gasoil.trim(),
        hotels: hotels.trim(),
      },
    });
  }, [
    onDraftChange,
    hasChanges,
    activeScopeDriverId,
    mealPlan,
    savedMealPlan,
    location,
    gasoil,
    hotels,
  ]);

  const mealFlags = useMemo(
    () => getMealPlanFlags(mealPlan || savedMealPlan),
    [mealPlan, savedMealPlan]
  );

  const handleSelectMealPreset = (presetId) => {
    setIsCustomMealPlan(false);
    setMealPlan(presetId);
  };

  const handleEnableCustomMeal = () => {
    setIsCustomMealPlan(true);
  };

  const handleApplySuggestions = () => {
    let applied = false;
    if (suggestions.location && !location.trim()) {
      setLocation(suggestions.location);
      setTouchedLogistics(true);
      applied = true;
    }
    if (suggestions.hotels && !hotels.trim()) {
      setHotels(suggestions.hotels);
      setTouchedLogistics(true);
      applied = true;
    }
    if (!applied && (suggestions.location || suggestions.hotels)) {
      if (suggestions.location) setLocation(suggestions.location);
      if (suggestions.hotels) setHotels(suggestions.hotels);
      setTouchedLogistics(true);
    }
  };

  const handleResetForm = () => {
    setMealPlan(savedMealPlan);
    setIsCustomMealPlan(!MEAL_PLAN_PRESET_IDS.has(savedMealPlan));
    setLocation(savedLogistics.location);
    setGasoil(savedLogistics.gasoil);
    setHotels(savedLogistics.hotels);
    setTouchedLogistics(false);
    if (onDraftChange) onDraftChange(null);
    if (!isBar) setIsEditing(false);
  };

  const handleSave = async () => {
    if (!trip?._id) return;
    try {
      setIsSaving(true);
      const nextMealPlan = mealPlan.trim() || 'Bed & Breakfast';
      const payload = { mealPlan: nextMealPlan };

      // Only write driverLogistics if logistics fields were changed or already customized in this scope
      if (hasLogisticsChange || touchedLogistics) {
        payload.driverLogistics = buildUpdatedDriverLogisticsPayload(
          trip.driverLogistics,
          activeScopeDriverId,
          { location, gasoil, hotels }
        );
      }

      await dispatch(updateTrip({ id: trip._id, data: payload })).unwrap();
      if (onDraftChange) onDraftChange(null);
      setTouchedLogistics(false);
      if (!isBar) setIsEditing(false);
      toast.success(
        focusedDriverEntry
          ? `Logistics updated for ${focusedDriverEntry.driver.name}`
          : 'Meal plan & driver logistics saved'
      );
    } catch (err) {
      toast.error('Failed to save logistics: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearDriverOverride = async () => {
    if (!trip?._id || !activeScopeDriverId) return;
    try {
      setIsSaving(true);
      const clearedPayload = buildUpdatedDriverLogisticsPayload(
        trip.driverLogistics,
        activeScopeDriverId,
        { location: '', gasoil: '', hotels: '' }
      );
      await dispatch(
        updateTrip({ id: trip._id, data: { driverLogistics: clearedPayload } })
      ).unwrap();
      if (onDraftChange) onDraftChange(null);
      toast.success('Driver override cleared (now using Full Tour defaults)');
    } catch (err) {
      toast.error('Failed to reset driver override: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const scopeLabel = focusedDriverEntry
    ? focusedDriverEntry.driver.name
    : 'Full Tour';

  const perDriverOverridesCount = useMemo(() => {
    return uniqueDrivers.filter((d) =>
      hasDriverSpecificLogistics(trip, d.driver?._id)
    ).length;
  }, [uniqueDrivers, trip]);

  const hasAnySavedLogistics = Boolean(
    savedLogistics.location || savedLogistics.gasoil || savedLogistics.hotels
  );

  // =========================================================================
  // VARIANT 1: INLINE LIVE CONTROL BAR ("Planung für Fahrer" document tab)
  // =========================================================================
  if (isBar) {
    return (
      <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
        {/* Top Row: Title, Scope Badge, Auto-fill & Collapse Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-8 h-8 rounded-xl bg-brand-primary text-white flex items-center justify-center shadow-sm shrink-0">
              <SlidersHorizontal size={15} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                  Board & Driver Logistics
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                  {scopeLabel}
                </span>
                {activeScopeDriverId && savedLogistics.source === 'driver' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white">
                    Driver Override
                  </span>
                )}
                {activeScopeDriverId && savedLogistics.source === 'inherited' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    Inherited from Full Tour
                  </span>
                )}
                {hasChanges && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-brand-primary text-white">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
                    Unsaved Preview
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Live-syncs with Planung für Fahrer, Reiseplanung, Réservations & Bon d&apos;échange
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeScopeDriverId && savedLogistics.source === 'driver' && (
              <button
                type="button"
                onClick={handleClearDriverOverride}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all"
                title="Clear custom values for this driver and fall back to Full Tour"
              >
                <RotateCcw size={12} /> Use Full Tour
              </button>
            )}
            {(suggestions.location || suggestions.hotels) && isBarExpanded && (
              <button
                type="button"
                onClick={handleApplySuggestions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-all shadow-xs"
                title="Auto-fill vehicle rental days and hotel nights from the itinerary"
              >
                <Sparkles size={12} className="text-amber-400 dark:text-brand-primary" />
                Auto-fill Days
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsBarExpanded((prev) => !prev)}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
              title={isBarExpanded ? 'Collapse logistics bar' : 'Expand logistics bar'}
            >
              {isBarExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </div>
        </div>

        {isBarExpanded && (
          <div className="space-y-4 pt-3 border-t border-slate-200/70 dark:border-slate-800">
            {/* Meal Plan Solid Pill Selector */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mr-1">
                <Utensils size={13} className="text-brand-primary" />
                Board / Meal Plan:
              </span>
              {MEAL_PLAN_OPTIONS.map((opt) => {
                const isSelected = !isCustomMealPlan && mealPlan === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectMealPreset(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-brand-primary text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                    title={opt.description}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleEnableCustomMeal}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                  isCustomMealPlan
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Custom
              </button>
              {isCustomMealPlan && (
                <input
                  type="text"
                  value={mealPlan}
                  onChange={(e) => setMealPlan(e.target.value)}
                  placeholder="e.g. Demi-pension + Pique-nique"
                  className="px-3.5 py-1.5 rounded-full border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-primary/60 focus:ring-2 focus:ring-brand-primary/15 min-w-[210px]"
                />
              )}
            </div>

            {/* 3 Driver Logistics Inputs + Save/Reset */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Location (Vehicle Rental) */}
              <div>
                <label className={LABEL_CLASS}>
                  <Car size={13} className="text-brand-primary" />
                  Location (Vehicle Rental)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder={suggestions.location ? `e.g. ${suggestions.location} — 315 €` : 'e.g. 7 jours — 315 €'}
                  className={INPUT_CLASS}
                />
                {suggestions.location && !location.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocation(suggestions.location);
                      setTouchedLogistics(true);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    <Sparkles size={10} className="text-amber-500" /> Use {suggestions.location}
                  </button>
                )}
              </div>

              {/* Gasoil (Diesel / Fuel) */}
              <div>
                <label className={LABEL_CLASS}>
                  <Fuel size={13} className="text-brand-primary" />
                  Gasoil (Fuel Budget)
                </label>
                <input
                  type="text"
                  value={gasoil}
                  onChange={(e) => {
                    setGasoil(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder="e.g. 250 000 Ar / Inclus"
                  className={INPUT_CLASS}
                />
              </div>

              {/* Hotels (Driver Lodging) */}
              <div>
                <label className={LABEL_CLASS}>
                  <BedDouble size={13} className="text-brand-primary" />
                  Hotels (Driver Lodging)
                </label>
                <input
                  type="text"
                  value={hotels}
                  onChange={(e) => {
                    setHotels(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder={suggestions.hotels ? `e.g. ${suggestions.hotels}` : 'e.g. 6 nuits — 180 000 Ar'}
                  className={INPUT_CLASS}
                />
                {suggestions.hotels && !hotels.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setHotels(suggestions.hotels);
                      setTouchedLogistics(true);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    <Sparkles size={10} className="text-amber-500" /> Use {suggestions.hotels}
                  </button>
                )}
              </div>
            </div>

            {/* Footer Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/60 dark:border-slate-800">
              <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
                <span className="text-slate-400 uppercase tracking-wider">Voucher Meals:</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full ${
                    mealFlags.breakfast === 'OUI'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  Petit déj: {mealFlags.breakfast}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full ${
                    mealFlags.lunch === 'OUI'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  Midi: {mealFlags.lunch}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full ${
                    mealFlags.dinner === 'OUI'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  Soir: {mealFlags.dinner}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {hasChanges && (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-all"
                  >
                    <X size={13} /> Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !hasChanges}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold text-white bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary hover:from-brand-secondary hover:to-[#2A0A05] shadow-md shadow-brand-primary/25 transition-all disabled:opacity-45 disabled:cursor-not-allowed active:scale-95"
                >
                  <Save size={13} />
                  {isSaving ? 'Saving...' : 'Save Logistics'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VARIANT 2: OVERVIEW SECTION CARD (matches FlightInformationManager style)
  // =========================================================================
  return (
    <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] p-6 sm:p-8 shadow-sm border border-stone-200/80 dark:border-slate-800 mb-8 transition-all relative overflow-hidden">
      {/* Header Bar */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-100 dark:border-slate-800 mb-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0 border border-stone-200/60 dark:border-slate-700">
            <SlidersHorizontal size={20} strokeWidth={2.2} className="text-brand-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Board & Driver Logistics
              </h3>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-brand-primary text-white shadow-xs">
                <Coffee size={12} />
                {savedMealPlan}
              </span>
              {perDriverOverridesCount > 0 && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                  {perDriverOverridesCount} per-driver {perDriverOverridesCount > 1 ? 'budgets' : 'budget'}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              Meal plan across all trip documents & driver expense budget (Location, Gasoil, Hotels)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-stone-100 hover:bg-stone-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm rounded-full border border-stone-200/60 dark:border-slate-700 transition-all shadow-xs active:scale-95"
            >
              <Edit2 size={14} /> Edit Logistics
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs sm:text-sm rounded-full transition-all active:scale-95"
              >
                <X size={14} /> Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || !hasChanges}
                className="inline-flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-brand-primary via-[#9b1908] to-brand-secondary hover:from-brand-secondary hover:to-[#2A0A05] text-white font-bold text-xs sm:text-sm rounded-full shadow-md shadow-brand-primary/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Save size={14} /> {isSaving ? 'Saving...' : 'Save Logistics'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scope Switcher (Full Tour vs Assigned Drivers) */}
      {uniqueDrivers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
            Budget Scope:
          </span>
          <button
            type="button"
            onClick={() => setCardScopeDriverId(null)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
              !cardScopeDriverId
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                : 'bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700'
            }`}
          >
            Full Tour (Default)
          </button>
          {uniqueDrivers.map((entry) => {
            const isSelected =
              cardScopeDriverId && String(cardScopeDriverId) === String(entry.driver._id);
            const hasOverride = hasDriverSpecificLogistics(trip, entry.driver._id);
            return (
              <button
                key={entry.driver._id}
                type="button"
                onClick={() => setCardScopeDriverId(entry.driver._id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                  isSelected
                    ? 'bg-brand-primary text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-stone-200 dark:hover:bg-slate-700'
                }`}
              >
                <span>{entry.driver.name}</span>
                {hasOverride && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSelected ? 'bg-amber-300' : 'bg-brand-primary'
                    }`}
                    title="Custom driver logistics set"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {!isEditing ? (
        /* READ-ONLY VIEW */
        <div className="space-y-5">
          {/* Meal Plan Summary Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-[1.75rem] bg-stone-50/80 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-primary text-white flex items-center justify-center shrink-0 shadow-sm">
                <Utensils size={18} />
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Trip Board / Meal Plan
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white">
                  {savedMealPlan}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black ${
                  mealFlags.breakfast === 'OUI'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-stone-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {mealFlags.breakfast === 'OUI' && <Check size={12} />}
                Petit déjeuner: {mealFlags.breakfast}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black ${
                  mealFlags.lunch === 'OUI'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-stone-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {mealFlags.lunch === 'OUI' && <Check size={12} />}
                Midi: {mealFlags.lunch}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black ${
                  mealFlags.dinner === 'OUI'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-stone-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {mealFlags.dinner === 'OUI' && <Check size={12} />}
                Soir: {mealFlags.dinner}
              </span>
            </div>
          </div>

          {/* 3 Driver Logistics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-[1.75rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="w-9 h-9 rounded-2xl bg-white dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700 flex items-center justify-center text-brand-primary shadow-2xs">
                  <Car size={16} />
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Vehicle Rental
                  </div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">
                    Location
                  </div>
                </div>
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {savedLogistics.location || (
                  <span className="text-xs font-medium text-slate-400 italic">
                    Not set {suggestions.location ? `(suggested: ${suggestions.location})` : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="p-5 rounded-[1.75rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="w-9 h-9 rounded-2xl bg-white dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700 flex items-center justify-center text-brand-primary shadow-2xs">
                  <Fuel size={16} />
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Fuel / Diesel
                  </div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">
                    Gasoil
                  </div>
                </div>
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {savedLogistics.gasoil || (
                  <span className="text-xs font-medium text-slate-400 italic">
                    Not set
                  </span>
                )}
              </div>
            </div>

            <div className="p-5 rounded-[1.75rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="w-9 h-9 rounded-2xl bg-white dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700 flex items-center justify-center text-brand-primary shadow-2xs">
                  <BedDouble size={16} />
                </div>
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Driver Accommodation
                  </div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">
                    Hotels
                  </div>
                </div>
              </div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {savedLogistics.hotels || (
                  <span className="text-xs font-medium text-slate-400 italic">
                    Not set {suggestions.hotels ? `(suggested: ${suggestions.hotels})` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          {activeScopeDriverId && savedLogistics.source === 'inherited' && hasAnySavedLogistics && (
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Showing Full Tour defaults for <strong className="text-slate-700 dark:text-slate-200">{scopeLabel}</strong>. Click <strong>Edit Logistics</strong> to set a custom budget for this driver.
            </p>
          )}
        </div>
      ) : (
        /* EDIT MODE VIEW */
        <div className="space-y-6">
          {/* Meal Plan Section */}
          <div className="p-5 sm:p-6 rounded-[2rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/80 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                <Utensils size={15} className="text-brand-primary" />
                Trip Board / Meal Plan (Synced to all 4 documents)
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {MEAL_PLAN_OPTIONS.map((opt) => {
                const isSelected = !isCustomMealPlan && mealPlan === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectMealPreset(opt.id)}
                    className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-brand-primary text-white shadow-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-stone-200/80 dark:border-slate-700 hover:bg-stone-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleEnableCustomMeal}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                  isCustomMealPlan
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-stone-200/80 dark:border-slate-700 hover:bg-stone-100 dark:hover:bg-slate-700'
                }`}
              >
                Custom
              </button>
            </div>
            {isCustomMealPlan && (
              <input
                type="text"
                value={mealPlan}
                onChange={(e) => setMealPlan(e.target.value)}
                placeholder="Enter custom meal plan (e.g. Demi-pension + Pique-nique)"
                className={INPUT_CLASS}
              />
            )}
          </div>

          {/* Driver Budget Inputs Section */}
          <div className="p-5 sm:p-6 rounded-[2rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/80 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Driver Expense Budget — {scopeLabel}
                </span>
                {activeScopeDriverId && savedLogistics.source === 'driver' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white">
                    Driver Override
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeScopeDriverId && savedLogistics.source === 'driver' && (
                  <button
                    type="button"
                    onClick={handleClearDriverOverride}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-stone-200 hover:bg-stone-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <RotateCcw size={12} /> Revert to Full Tour
                  </button>
                )}
                {(suggestions.location || suggestions.hotels) && (
                  <button
                    type="button"
                    onClick={handleApplySuggestions}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition-all"
                  >
                    <Sparkles size={12} className="text-amber-400 dark:text-brand-primary" />
                    Auto-fill Days ({suggestions.rentalDays}d / {suggestions.hotelNights}n)
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={LABEL_CLASS}>
                  <Car size={13} className="text-brand-primary" />
                  Location (Vehicle Rental)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder={suggestions.location ? `e.g. ${suggestions.location} — 315 €` : 'e.g. 7 jours — 315 €'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS}>
                  <Fuel size={13} className="text-brand-primary" />
                  Gasoil (Fuel Budget)
                </label>
                <input
                  type="text"
                  value={gasoil}
                  onChange={(e) => {
                    setGasoil(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder="e.g. 250 000 Ar / Inclus"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS}>
                  <BedDouble size={13} className="text-brand-primary" />
                  Hotels (Driver Lodging)
                </label>
                <input
                  type="text"
                  value={hotels}
                  onChange={(e) => {
                    setHotels(e.target.value);
                    setTouchedLogistics(true);
                  }}
                  placeholder={suggestions.hotels ? `e.g. ${suggestions.hotels}` : 'e.g. 6 nuits — 180 000 Ar'}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
