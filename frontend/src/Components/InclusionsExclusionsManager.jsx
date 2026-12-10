import React, { useState, useEffect, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { updateTrip } from '../store/slices/tripsSlice';
import { toast } from 'sonner';
import {
  Check,
  Coffee,
  Utensils,
  Bed,
  Car,
  UserCheck,
  Ticket,
  Fuel,
  Plane,
  Receipt,
  FileText,
  Shield,
  CreditCard,
  Coins,
  Wine,
  Map,
  ListChecks,
  Save,
  Edit2,
  CheckCircle2,
  MinusCircle,
  Plus,
  X,
  Minus,
  Sparkles,
  Compass,
  RotateCcw
} from 'lucide-react';

const PREDEFINED_FEATURES = [
  { id: 'accommodation', label: 'Accommodation', icon: Bed },
  { id: 'breakfast', label: 'Breakfast', icon: Coffee },
  { id: 'lunch', label: 'Lunch', icon: Utensils },
  { id: 'half_board', label: 'Half Board (Breakfast & Dinner)', icon: Utensils },
  { id: 'full_board', label: 'Full Board (All Meals)', icon: Utensils },
  { id: 'drinks', label: 'Drinks & Alcohol', icon: Wine },
  { id: 'airport_transfer', label: 'Airport Transfers', icon: Car },
  { id: 'local_flights', label: 'Local Flights', icon: Plane },
  { id: 'intl_flights', label: 'International Flights', icon: Plane },
  { id: 'vehicle', label: '4x4 Vehicle & Driver', icon: Car },
  { id: 'fuel', label: 'Fuel', icon: Fuel },
  { id: 'guide', label: 'English Speaking Guide', icon: UserCheck },
  { id: 'park_fees', label: 'Park Entrance Fees', icon: Ticket },
  { id: 'optional_activities', label: 'Optional Activities', icon: Map },
  { id: 'taxes', label: 'Taxes & Fees', icon: Receipt },
  { id: 'visa', label: 'Visa Fees', icon: FileText },
  { id: 'insurance', label: 'Travel Insurance', icon: Shield },
  { id: 'personal', label: 'Personal Expenses', icon: CreditCard },
  { id: 'tips', label: 'Tips & Gratuities', icon: Coins },
];

const PREDEFINED_LABELS = PREDEFINED_FEATURES.map((f) => f.label);
const PREDEFINED_LABEL_SET = new Set(PREDEFINED_LABELS);

const MEAL_LABELS = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  half_board: 'Half Board (Breakfast & Dinner)',
  full_board: 'Full Board (All Meals)',
};

// When selecting a meal tier as Included, remove overlapping/conflicting meal tiers from Included
const MEAL_CONFLICTS_ON_SELECT = {
  [MEAL_LABELS.full_board]: [MEAL_LABELS.breakfast, MEAL_LABELS.lunch, MEAL_LABELS.half_board],
  [MEAL_LABELS.half_board]: [MEAL_LABELS.breakfast, MEAL_LABELS.full_board],
  [MEAL_LABELS.breakfast]: [MEAL_LABELS.half_board, MEAL_LABELS.full_board],
  [MEAL_LABELS.lunch]: [MEAL_LABELS.full_board],
};

/**
 * Returns predefined meal labels that are superseded/contradicted by the currently
 * included meal selection, so they are automatically omitted from Excluded.
 */
function getSupersededMealLabels(includedSet) {
  const superseded = new Set();
  const hasFull = includedSet.has(MEAL_LABELS.full_board);
  const hasHalf = includedSet.has(MEAL_LABELS.half_board);
  const hasBreakfast = includedSet.has(MEAL_LABELS.breakfast);
  const hasLunch = includedSet.has(MEAL_LABELS.lunch);

  if (hasFull) {
    superseded.add(MEAL_LABELS.breakfast);
    superseded.add(MEAL_LABELS.lunch);
    superseded.add(MEAL_LABELS.half_board);
  } else if (hasHalf) {
    superseded.add(MEAL_LABELS.breakfast);
    superseded.add(MEAL_LABELS.full_board);
  } else if (hasBreakfast || hasLunch) {
    superseded.add(MEAL_LABELS.half_board);
    superseded.add(MEAL_LABELS.full_board);
  }

  return superseded;
}

function findPredefinedByLabel(text) {
  if (!text || typeof text !== 'string') return null;
  const normalized = text.trim().toLowerCase();
  return PREDEFINED_FEATURES.find((f) => f.label.toLowerCase() === normalized) || null;
}

function arraysEqual(a = [], b = []) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function orderInclusions(items) {
  const set = new Set(items);
  const orderedPredefined = PREDEFINED_LABELS.filter((label) => set.has(label));
  const custom = items.filter((item) => !PREDEFINED_LABEL_SET.has(item));
  return [...orderedPredefined, ...custom];
}

function buildEditState(trip) {
  const savedInclusions = Array.isArray(trip?.inclusions)
    ? trip.inclusions.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  const savedExclusions = Array.isArray(trip?.exclusions)
    ? trip.exclusions.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  const savedOmitted = Array.isArray(trip?.omittedServices)
    ? trip.omittedServices.filter((label) => PREDEFINED_LABEL_SET.has(label))
    : [];

  const hasPredefinedInclusions = savedInclusions.some((i) => PREDEFINED_LABEL_SET.has(i));
  const hasPredefinedExclusions = savedExclusions.some((e) => PREDEFINED_LABEL_SET.has(e));
  const isEmptyTrip = savedInclusions.length === 0 && savedExclusions.length === 0;

  // Auto-exclude is active by default for empty trips and any trip using the predefined catalog.
  // Legacy custom-only trips (e.g. German-only seed data) preserve their custom lists untouched
  // until the admin activates the predefined catalog.
  const autoExcludeActive =
    isEmptyTrip || hasPredefinedInclusions || hasPredefinedExclusions || savedOmitted.length > 0;

  const customExclusions = savedExclusions.filter(
    (e) => !PREDEFINED_LABEL_SET.has(e) && !savedInclusions.includes(e)
  );

  return {
    inclusions: savedInclusions,
    customExclusions,
    dismissed: savedOmitted,
    autoExcludeActive,
  };
}

/**
 * Intelligent icon resolver based on label or multilingual travel keywords (DE / EN / FR)
 */
function getItemIcon(itemText, isIncluded = true) {
  if (!itemText || typeof itemText !== 'string') {
    return isIncluded ? CheckCircle2 : MinusCircle;
  }

  const exact = findPredefinedByLabel(itemText);
  if (exact) return exact.icon;

  const t = itemText.toLowerCase();

  if (t.includes('flug') || t.includes('flüge') || t.includes('flight') || t.includes('vol') || t.includes('airport')) {
    return Plane;
  }
  if (t.includes('hotel') || t.includes('übernachtung') || t.includes('accommodation') || t.includes('lodge') || t.includes('zimmer') || t.includes('nächte')) {
    return Bed;
  }
  if (t.includes('frühstück') || t.includes('breakfast') || t.includes('petit-déjeuner')) {
    return Coffee;
  }
  if (t.includes('mittag') || t.includes('abendessen') || t.includes('lunch') || t.includes('dinner') || t.includes('essen') || t.includes('meal') || t.includes('verpflegung') || t.includes('halbpension') || t.includes('vollpension')) {
    return Utensils;
  }
  if (t.includes('getränk') || t.includes('drink') || t.includes('wein') || t.includes('wine') || t.includes('bier') || t.includes('alkohol') || t.includes('boisson')) {
    return Wine;
  }
  if (t.includes('auto') || t.includes('allrad') || t.includes('vehicle') || t.includes('car') || t.includes('transfer') || t.includes('fahrzeug') || t.includes('transport') || t.includes('jeep') || t.includes('4x4')) {
    return Car;
  }
  if (t.includes('treibstoff') || t.includes('benzin') || t.includes('fuel') || t.includes('diesel') || t.includes('carburant')) {
    return Fuel;
  }
  if (t.includes('fahrer') || t.includes('reiseleiter') || t.includes('guide') || t.includes('driver') || t.includes('begleitung') || t.includes('chauffeur')) {
    return UserCheck;
  }
  if (t.includes('park') || t.includes('nationalpark') || t.includes('eintritt') || t.includes('ticket') || t.includes('gebühr') || t.includes('fee') || t.includes('permit') || t.includes('entrée')) {
    return Ticket;
  }
  if (t.includes('versicherung') || t.includes('insurance') || t.includes('assurance') || t.includes('reiserücktritt') || t.includes('krankenversicherung')) {
    return Shield;
  }
  if (t.includes('visum') || t.includes('visa') || t.includes('dokument') || t.includes('passport') || t.includes('pass')) {
    return FileText;
  }
  if (t.includes('trinkgeld') || t.includes('tip') || t.includes('gratuities') || t.includes('pourboire')) {
    return Coins;
  }
  if (t.includes('persönlich') || t.includes('personal') || t.includes('ausgaben') || t.includes('expenses') || t.includes('kreditkarte')) {
    return CreditCard;
  }
  if (t.includes('aufpreis') || t.includes('einzelbelegung') || t.includes('steuer') || t.includes('tax') || t.includes('kosten') || t.includes('zuschlag') || t.includes('surcharge')) {
    return Receipt;
  }
  if (t.includes('ausflug') || t.includes('freizeit') || t.includes('aktivität') || t.includes('activity') || t.includes('excursion') || t.includes('besichtigung') || t.includes('tour') || t.includes('safari')) {
    return Compass;
  }
  if (t.includes('logistik') || t.includes('organisation')) {
    return Sparkles;
  }

  return isIncluded ? CheckCircle2 : MinusCircle;
}

export function InclusionsExclusionsManager({ trip }) {
  const dispatch = useDispatch();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const initialState = useMemo(() => buildEditState(trip), [trip?._id]);
  const [inclusions, setInclusions] = useState(initialState.inclusions);
  const [customExclusions, setCustomExclusions] = useState(initialState.customExclusions);
  const [dismissed, setDismissed] = useState(initialState.dismissed);
  const [autoExcludeActive, setAutoExcludeActive] = useState(initialState.autoExcludeActive);

  const [customIncInput, setCustomIncInput] = useState('');
  const [customExcInput, setCustomExcInput] = useState('');

  // Keep draft synchronized with external trip updates when not editing
  useEffect(() => {
    if (!isEditing) {
      const next = buildEditState(trip);
      setInclusions(next.inclusions);
      setCustomExclusions(next.customExclusions);
      setDismissed(next.dismissed);
      setAutoExcludeActive(next.autoExcludeActive);
    }
  }, [trip?._id, trip?.inclusions, trip?.exclusions, trip?.omittedServices, isEditing]);

  // Saved (persisted) lists for Read-Only View
  const savedInclusions = useMemo(
    () => (Array.isArray(trip?.inclusions) ? trip.inclusions.filter(Boolean) : []),
    [trip?.inclusions]
  );
  const savedExclusions = useMemo(
    () => (Array.isArray(trip?.exclusions) ? trip.exclusions.filter(Boolean) : []),
    [trip?.exclusions]
  );
  const savedOmitted = useMemo(
    () => (Array.isArray(trip?.omittedServices) ? trip.omittedServices.filter((l) => PREDEFINED_LABEL_SET.has(l)) : []),
    [trip?.omittedServices]
  );

  // Derived Edit-Mode Sets & Effective Exclusions
  const includedSet = useMemo(() => new Set(inclusions), [inclusions]);
  const dismissedSet = useMemo(() => new Set(dismissed), [dismissed]);
  const supersededSet = useMemo(() => getSupersededMealLabels(includedSet), [includedSet]);

  const autoExcludedPredefined = useMemo(() => {
    if (!autoExcludeActive) return [];
    return PREDEFINED_LABELS.filter(
      (label) => !includedSet.has(label) && !supersededSet.has(label) && !dismissedSet.has(label)
    );
  }, [autoExcludeActive, includedSet, supersededSet, dismissedSet]);

  const effectiveExclusions = useMemo(() => {
    const cleanCustom = customExclusions.filter(
      (item) => !includedSet.has(item) && !PREDEFINED_LABEL_SET.has(item)
    );
    return [...autoExcludedPredefined, ...cleanCustom];
  }, [autoExcludedPredefined, customExclusions, includedSet]);

  const activeDismissed = useMemo(
    () =>
      dismissed.filter(
        (label) => PREDEFINED_LABEL_SET.has(label) && !includedSet.has(label) && !supersededSet.has(label)
      ),
    [dismissed, includedSet, supersededSet]
  );

  const supersededList = useMemo(
    () => PREDEFINED_LABELS.filter((label) => supersededSet.has(label)),
    [supersededSet]
  );

  const hasChanges = useMemo(() => {
    return (
      !arraysEqual(inclusions, savedInclusions) ||
      !arraysEqual(effectiveExclusions, savedExclusions) ||
      !arraysEqual(activeDismissed, savedOmitted)
    );
  }, [inclusions, savedInclusions, effectiveExclusions, savedExclusions, activeDismissed, savedOmitted]);

  // Handlers
  const handleStartEdit = () => {
    const next = buildEditState(trip);
    setInclusions(next.inclusions);
    setCustomExclusions(next.customExclusions);
    setDismissed(next.dismissed);
    setAutoExcludeActive(next.autoExcludeActive);
    setCustomIncInput('');
    setCustomExcInput('');
    setIsEditing(true);
  };

  const handleCancel = () => {
    const next = buildEditState(trip);
    setInclusions(next.inclusions);
    setCustomExclusions(next.customExclusions);
    setDismissed(next.dismissed);
    setAutoExcludeActive(next.autoExcludeActive);
    setCustomIncInput('');
    setCustomExcInput('');
    setIsEditing(false);
  };

  const handleUpdate = async () => {
    try {
      setIsSaving(true);
      await dispatch(
        updateTrip({
          id: trip._id,
          data: {
            inclusions,
            exclusions: effectiveExclusions,
            omittedServices: activeDismissed,
          },
        })
      ).unwrap();
      toast.success('Inclusions and exclusions updated successfully!');
      setIsEditing(false);
    } catch (err) {
      toast.error('Failed to update: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePredefined = (label) => {
    setAutoExcludeActive(true);
    if (includedSet.has(label)) {
      // Unselect -> moves automatically to Excluded
      setInclusions((prev) => prev.filter((item) => item !== label));
      setDismissed((prev) => prev.filter((item) => item !== label));
    } else {
      // Select -> moves to Included, resolving any conflicting meal plan tier
      const conflicts = MEAL_CONFLICTS_ON_SELECT[label] || [];
      setInclusions((prev) => {
        const cleaned = prev.filter((item) => !conflicts.includes(item) && item !== label);
        return orderInclusions([...cleaned, label]);
      });
      setDismissed((prev) => prev.filter((item) => item !== label));
    }
  };

  const handleRemoveIncluded = (itemLabel) => {
    setInclusions((prev) => prev.filter((item) => item !== itemLabel));
    if (PREDEFINED_LABEL_SET.has(itemLabel)) {
      setAutoExcludeActive(true);
      setDismissed((prev) => prev.filter((item) => item !== itemLabel));
    }
  };

  const handleDismissExclusion = (itemLabel) => {
    if (PREDEFINED_LABEL_SET.has(itemLabel)) {
      setDismissed((prev) => (prev.includes(itemLabel) ? prev : [...prev, itemLabel]));
    } else {
      setCustomExclusions((prev) => prev.filter((item) => item !== itemLabel));
    }
  };

  const handleRestoreOmitted = (label) => {
    setAutoExcludeActive(true);
    setDismissed((prev) => prev.filter((item) => item !== label));
  };

  const handleRestoreAllOmitted = () => {
    setAutoExcludeActive(true);
    setDismissed([]);
  };

  const handleSelectAllCatalog = () => {
    setAutoExcludeActive(true);
    setDismissed([]);
    // Pick Full Board (All Meals) instead of redundant narrower meal tiers
    const nonRedundantCatalog = PREDEFINED_LABELS.filter(
      (label) =>
        label !== MEAL_LABELS.breakfast &&
        label !== MEAL_LABELS.lunch &&
        label !== MEAL_LABELS.half_board
    );
    setInclusions((prev) => {
      const custom = prev.filter((item) => !PREDEFINED_LABEL_SET.has(item));
      return [...nonRedundantCatalog, ...custom];
    });
  };

  const handleClearCatalogInclusions = () => {
    setAutoExcludeActive(true);
    setDismissed([]);
    setInclusions((prev) => prev.filter((item) => !PREDEFINED_LABEL_SET.has(item)));
  };

  const handleAddCustom = (targetList) => {
    const rawVal = targetList === 'inclusions' ? customIncInput : customExcInput;
    const val = rawVal.trim();
    if (!val) return;

    const predefinedMatch = findPredefinedByLabel(val);

    if (targetList === 'inclusions') {
      if (predefinedMatch) {
        if (includedSet.has(predefinedMatch.label)) {
          toast.info(`"${predefinedMatch.label}" is already included.`);
          setCustomIncInput('');
          return;
        }
        handleTogglePredefined(predefinedMatch.label);
        setCustomIncInput('');
        toast.success(`Added "${predefinedMatch.label}" to Included.`);
        return;
      }

      const dupInc = inclusions.find((i) => i.toLowerCase() === val.toLowerCase());
      if (dupInc) {
        toast.info(`"${dupInc}" is already included.`);
        return;
      }

      const existingExc = customExclusions.find((e) => e.toLowerCase() === val.toLowerCase());
      if (existingExc) {
        setCustomExclusions((prev) => prev.filter((e) => e !== existingExc));
        toast.success(`Moved "${existingExc}" from Excluded to Included.`);
      }

      setInclusions((prev) => [...prev, existingExc || val]);
      setCustomIncInput('');
    } else {
      if (predefinedMatch) {
        setAutoExcludeActive(true);
        if (supersededSet.has(predefinedMatch.label)) {
          toast.info(`"${predefinedMatch.label}" is already covered by your selected meal plan.`);
          setCustomExcInput('');
          return;
        }
        if (includedSet.has(predefinedMatch.label)) {
          setInclusions((prev) => prev.filter((i) => i !== predefinedMatch.label));
          setDismissed((prev) => prev.filter((d) => d !== predefinedMatch.label));
          toast.success(`Moved "${predefinedMatch.label}" to Excluded.`);
          setCustomExcInput('');
          return;
        }
        if (dismissedSet.has(predefinedMatch.label)) {
          setDismissed((prev) => prev.filter((d) => d !== predefinedMatch.label));
          toast.success(`Restored "${predefinedMatch.label}" to Excluded.`);
          setCustomExcInput('');
          return;
        }
        toast.info(`"${predefinedMatch.label}" is already excluded.`);
        setCustomExcInput('');
        return;
      }

      const dupExc = customExclusions.find((e) => e.toLowerCase() === val.toLowerCase());
      if (dupExc) {
        toast.info(`"${dupExc}" is already excluded.`);
        return;
      }

      const existingInc = inclusions.find((i) => i.toLowerCase() === val.toLowerCase());
      if (existingInc) {
        setInclusions((prev) => prev.filter((i) => i !== existingInc));
        toast.success(`Moved "${existingInc}" from Included to Excluded.`);
      }

      setCustomExclusions((prev) => [...prev, existingInc || val]);
      setCustomExcInput('');
    }
  };

  const displayIncCount = isEditing ? inclusions.length : savedInclusions.length;
  const displayExcCount = isEditing ? effectiveExclusions.length : savedExclusions.length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] p-6 sm:p-8 shadow-sm border border-stone-200/80 dark:border-slate-800 mb-8 transition-all relative overflow-hidden">
      {/* Header bar */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100 dark:border-slate-800 mb-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0 border border-stone-200/60 dark:border-slate-700">
            <ListChecks size={20} strokeWidth={2.2} className="text-brand-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Inclusions & Exclusions
              </h3>
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-stone-900 text-white dark:bg-white dark:text-stone-900">
                  <Check size={10} strokeWidth={3} className="text-brand-accent dark:text-brand-primary" />
                  {displayIncCount} Included
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-stone-200/70 dark:border-slate-700">
                  <Minus size={10} strokeWidth={3} className="text-slate-400" />
                  {displayExcCount} Excluded
                </span>
              </div>
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              Clear breakdown of covered tour services and client out-of-pocket expenses
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          {!isEditing ? (
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-2 px-4 py-2 bg-stone-100 hover:bg-stone-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm rounded-full border border-stone-200/60 dark:border-slate-700 transition-all shadow-sm active:scale-95"
            >
              <Edit2 size={14} /> Edit Services
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs sm:text-sm rounded-full transition-all active:scale-95"
              >
                <X size={14} /> Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdate}
                disabled={isSaving || !hasChanges}
                className="inline-flex items-center gap-2 px-5 py-2 bg-brand-primary hover:bg-brand-secondary text-white font-bold text-xs sm:text-sm rounded-full shadow-md shadow-brand-primary/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Save size={14} /> {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {!isEditing ? (
        /* COMPACT READ-ONLY VIEW (2-Column Pill Cloud) */
        savedInclusions.length === 0 && savedExclusions.length === 0 ? (
          <div className="text-center py-10 px-6 rounded-[2rem] bg-stone-50/70 dark:bg-slate-800/40 border border-stone-200/60 dark:border-slate-800">
            <div className="w-11 h-11 mx-auto rounded-full bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center mb-3 border border-stone-200/60 dark:border-slate-700">
              <ListChecks size={20} className="text-brand-primary" />
            </div>
            <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">
              No Services Specified Yet
            </h4>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-4">
              Pick included tour services and all remaining applicable items will automatically populate as excluded.
            </p>
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-primary text-white text-xs sm:text-sm font-bold rounded-full shadow-sm hover:bg-brand-secondary transition-all active:scale-95"
            >
              <Plus size={14} /> Configure Services
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 relative z-10">
            {/* COLUMN 1: INCLUDED IN PACKAGE */}
            <div className="flex flex-col bg-stone-50/80 dark:bg-slate-800/40 rounded-[2rem] border border-stone-200/70 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-3 pb-3.5 mb-3.5 border-b border-stone-200/60 dark:border-slate-700/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-brand-primary text-white flex items-center justify-center shrink-0 shadow-sm shadow-brand-primary/20">
                    <Check size={15} strokeWidth={3} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider truncate">
                      Included in Package
                    </h4>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block truncate">
                      Covered in total booking price
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-stone-900 text-white dark:bg-white dark:text-stone-900 shrink-0">
                  {savedInclusions.length}
                </span>
              </div>

              {savedInclusions.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                  No inclusions listed for this package.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 content-start">
                  {savedInclusions.map((item, index) => {
                    const Icon = getItemIcon(item, true);
                    return (
                      <span
                        key={`inc-pill-${index}-${item}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-stone-900 text-white dark:bg-white dark:text-stone-900 text-xs font-bold shadow-sm max-w-full"
                      >
                        <Icon size={13} strokeWidth={2.2} className="text-brand-accent dark:text-brand-primary shrink-0" />
                        <span className="leading-snug break-words">{item}</span>
                        <Check size={11} strokeWidth={3} className="opacity-70 shrink-0 ml-0.5" />
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* COLUMN 2: NOT INCLUDED / EXCLUDED */}
            <div className="flex flex-col bg-stone-50/80 dark:bg-slate-800/40 rounded-[2rem] border border-stone-200/70 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-3 pb-3.5 mb-3.5 border-b border-stone-200/60 dark:border-slate-700/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-stone-200/90 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Minus size={15} strokeWidth={3} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider truncate">
                      Not Included / Excluded
                    </h4>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block truncate">
                      Paid on-site or arranged individually
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-stone-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                  {savedExclusions.length}
                </span>
              </div>

              {savedExclusions.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-400 dark:text-slate-500 italic">
                  No exclusions listed for this package.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 content-start">
                  {savedExclusions.map((item, index) => {
                    const Icon = getItemIcon(item, false);
                    return (
                      <span
                        key={`exc-pill-${index}-${item}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-white dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border border-stone-200/90 dark:border-slate-700/80 text-xs font-semibold max-w-full"
                      >
                        <Icon size={12} strokeWidth={2} className="text-slate-400 dark:text-slate-500 shrink-0" />
                        <span className="leading-snug break-words">{item}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* EDIT MODE VIEW (Single Unified Catalog + Compact Live Preview & Custom Inputs) */
        <div className="space-y-5 relative z-10">
          {/* 1. UNIFIED CATALOG SELECTOR */}
          <div className="bg-stone-50/80 dark:bg-slate-800/40 rounded-[2rem] border border-stone-200/70 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/60 dark:border-slate-700/60 mb-4">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  Select Included Services
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Click any service to mark it <span className="font-bold text-slate-700 dark:text-slate-200">Included</span> — all other applicable services are automatically listed as <span className="font-bold text-slate-700 dark:text-slate-200">Excluded</span>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!autoExcludeActive && (
                  <button
                    type="button"
                    onClick={() => setAutoExcludeActive(true)}
                    className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-brand-primary text-white hover:bg-brand-secondary transition-all active:scale-95"
                  >
                    Auto-Exclude Unselected
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSelectAllCatalog}
                  className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-stone-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-stone-200 dark:border-slate-700 transition-all active:scale-95"
                >
                  Include All
                </button>
                <button
                  type="button"
                  onClick={handleClearCatalogInclusions}
                  className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 hover:bg-stone-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 border border-stone-200 dark:border-slate-700 transition-all active:scale-95"
                >
                  Clear Catalog
                </button>
              </div>
            </div>

            {/* Unified Interactive Chips */}
            <div className="flex flex-wrap gap-2">
              {PREDEFINED_FEATURES.map((item) => {
                const isIncluded = includedSet.has(item.label);
                const isSuperseded = supersededSet.has(item.label);
                const isDismissed = !isIncluded && !isSuperseded && dismissedSet.has(item.label);
                const Icon = item.icon;

                let chipStyle =
                  'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700 hover:border-brand-primary/60 hover:text-slate-900 dark:hover:text-white';
                let titleText = autoExcludeActive
                  ? 'Auto-excluded — click to mark as Included'
                  : 'Click to mark as Included';

                if (isIncluded) {
                  chipStyle =
                    'bg-stone-900 text-white dark:bg-white dark:text-stone-900 border border-stone-900 dark:border-white shadow-sm';
                  titleText = 'Included in package — click to move to Excluded';
                } else if (isSuperseded) {
                  chipStyle =
                    'bg-stone-100/80 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border border-dashed border-stone-300 dark:border-slate-700 hover:border-brand-primary/50 hover:text-slate-700 dark:hover:text-slate-200';
                  titleText = 'Covered or superseded by your selected meal plan (omitted from Excluded) — click to switch meal plan';
                } else if (isDismissed) {
                  chipStyle =
                    'bg-stone-100/80 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border border-dashed border-stone-300 dark:border-slate-700 line-through decoration-slate-300 dark:decoration-slate-600 hover:no-underline hover:border-brand-primary/50 hover:text-slate-700 dark:hover:text-slate-200';
                  titleText = 'Omitted from both lists — click to mark as Included';
                }

                return (
                  <button
                    key={`catalog-${item.id}`}
                    type="button"
                    onClick={() => handleTogglePredefined(item.label)}
                    title={titleText}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-bold transition-all active:scale-95 ${chipStyle}`}
                  >
                    <Icon
                      size={13}
                      className={
                        isIncluded
                          ? 'text-brand-accent dark:text-brand-primary shrink-0'
                          : 'text-slate-400 dark:text-slate-500 shrink-0'
                      }
                    />
                    <span>{item.label}</span>
                    {isIncluded ? (
                      <Check size={11} strokeWidth={3} className="ml-0.5 text-white dark:text-stone-900 shrink-0" />
                    ) : !isSuperseded && !isDismissed && autoExcludeActive ? (
                      <Minus size={11} strokeWidth={2.5} className="ml-0.5 text-slate-300 dark:text-slate-600 shrink-0" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Subtle Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-4 pt-3 border-t border-stone-200/50 dark:border-slate-700/50 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-stone-900 dark:bg-white inline-block" />
                Included
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-white dark:bg-slate-800 border border-stone-300 dark:border-slate-600 inline-block" />
                Auto-Excluded
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-stone-100 dark:bg-slate-800 border border-dashed border-stone-400 dark:border-slate-600 inline-block" />
                Meal-covered or Omitted
              </span>
            </div>
          </div>

          {/* 2. LIVE 2-COLUMN SUMMARY & CUSTOM ITEMS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* LIVE INCLUDED PANEL */}
            <div className="flex flex-col bg-stone-50/80 dark:bg-slate-800/40 rounded-[2rem] border border-stone-200/70 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-stone-200/60 dark:border-slate-700/60">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-brand-primary text-white flex items-center justify-center shrink-0">
                    <Check size={13} strokeWidth={3} />
                  </div>
                  <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    Included ({inclusions.length})
                  </h4>
                </div>
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Click × to move out
                </span>
              </div>

              <div className="flex-1 mb-4">
                {inclusions.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 italic py-3">
                    No services selected as included yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 content-start">
                    {inclusions.map((item, index) => {
                      const Icon = getItemIcon(item, true);
                      const isCustom = !PREDEFINED_LABEL_SET.has(item);
                      return (
                        <span
                          key={`live-inc-${index}-${item}`}
                          className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-2xl bg-stone-900 text-white dark:bg-white dark:text-stone-900 text-xs font-bold shadow-sm max-w-full"
                        >
                          <Icon size={12} className="text-brand-accent dark:text-brand-primary shrink-0" />
                          <span className="leading-snug break-words">{item}</span>
                          {isCustom && (
                            <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/15 dark:bg-stone-900/10 text-stone-200 dark:text-stone-600 font-black shrink-0">
                              Custom
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveIncluded(item)}
                            title={isCustom ? 'Remove custom inclusion' : 'Move to Excluded'}
                            className="w-4 h-4 rounded-full hover:bg-white/20 dark:hover:bg-stone-900/15 flex items-center justify-center transition-colors shrink-0 ml-0.5"
                          >
                            <X size={11} strokeWidth={2.5} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add Custom Inclusion */}
              <div className="pt-3.5 border-t border-stone-200/60 dark:border-slate-700/60">
                <div className="flex gap-2">
                  <input
                    id="custom-inclusion-input"
                    name="customInclusion"
                    aria-label="Add custom inclusion"
                    type="text"
                    value={customIncInput}
                    onChange={(e) => setCustomIncInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustom('inclusions');
                      }
                    }}
                    placeholder="Add custom inclusion..."
                    className="flex-1 min-w-0 px-4 py-2 rounded-full text-xs sm:text-sm bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all text-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustom('inclusions')}
                    className="px-4 py-2 rounded-full text-xs font-bold bg-stone-900 hover:bg-stone-800 dark:bg-white dark:text-stone-900 text-white shadow-sm transition-all active:scale-95 shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            {/* LIVE EXCLUDED PANEL */}
            <div className="flex flex-col bg-stone-50/80 dark:bg-slate-800/40 rounded-[2rem] border border-stone-200/70 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-stone-200/60 dark:border-slate-700/60">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-stone-200/90 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                    <Minus size={13} strokeWidth={3} />
                  </div>
                  <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    Excluded ({effectiveExclusions.length})
                  </h4>
                </div>
                {activeDismissed.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleRestoreAllOmitted}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white dark:bg-slate-800 text-brand-primary border border-stone-200 dark:border-slate-700 hover:border-brand-primary/50 transition-all active:scale-95"
                  >
                    <RotateCcw size={10} /> Restore {activeDismissed.length} omitted
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Click × to omit item
                  </span>
                )}
              </div>

              <div className="flex-1 mb-4 space-y-3">
                {effectiveExclusions.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 italic py-3">
                    No exclusions listed.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 content-start">
                    {effectiveExclusions.map((item, index) => {
                      const Icon = getItemIcon(item, false);
                      const isCustom = !PREDEFINED_LABEL_SET.has(item);
                      return (
                        <span
                          key={`live-exc-${index}-${item}`}
                          className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-2xl bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-stone-200/90 dark:border-slate-700 text-xs font-semibold max-w-full"
                        >
                          <Icon size={12} className="text-slate-400 dark:text-slate-500 shrink-0" />
                          <span className="leading-snug break-words">{item}</span>
                          {isCustom && (
                            <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-stone-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 font-black shrink-0">
                              Custom
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDismissExclusion(item)}
                            title={isCustom ? 'Remove custom exclusion' : 'Omit from Excluded list'}
                            className="w-4 h-4 rounded-full text-slate-400 hover:text-brand-primary hover:bg-stone-100 dark:hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0 ml-0.5"
                          >
                            <X size={11} strokeWidth={2.5} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Smart meal plan info */}
                {autoExcludeActive && supersededList.length > 0 && (
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-stone-100/80 dark:bg-slate-800/60 px-3 py-2 rounded-2xl">
                    <span className="font-bold text-slate-700 dark:text-slate-300">Smart meal filter:</span>{' '}
                    {supersededList.join(', ')} hidden from Excluded to avoid contradicting your included meal plan.
                  </p>
                )}

                {/* Omitted items restore tray */}
                {activeDismissed.length > 0 && (
                  <div className="pt-2.5 border-t border-stone-200/50 dark:border-slate-700/50">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                      Omitted from both lists (click to restore to Excluded)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDismissed.map((label) => (
                        <button
                          key={`omitted-${label}`}
                          type="button"
                          onClick={() => handleRestoreOmitted(label)}
                          title="Restore to Excluded list"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-2xl text-[11px] font-semibold bg-stone-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border border-dashed border-stone-300 dark:border-slate-600 hover:border-brand-primary/50 hover:text-slate-800 dark:hover:text-white transition-all"
                        >
                          <RotateCcw size={10} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Add Custom Exclusion */}
              <div className="pt-3.5 border-t border-stone-200/60 dark:border-slate-700/60">
                <div className="flex gap-2">
                  <input
                    id="custom-exclusion-input"
                    name="customExclusion"
                    aria-label="Add custom exclusion"
                    type="text"
                    value={customExcInput}
                    onChange={(e) => setCustomExcInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustom('exclusions');
                      }
                    }}
                    placeholder="Add custom exclusion..."
                    className="flex-1 min-w-0 px-4 py-2 rounded-full text-xs sm:text-sm bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all text-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustom('exclusions')}
                    className="px-4 py-2 rounded-full text-xs font-bold bg-stone-900 hover:bg-stone-800 dark:bg-white dark:text-stone-900 text-white shadow-sm transition-all active:scale-95 shrink-0"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Save & Cancel Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-5 border-t border-stone-100 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {hasChanges ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-brand-primary animate-pulse" />
                  <span>Unsaved changes — {inclusions.length} included, {effectiveExclusions.length} excluded</span>
                </>
              ) : (
                <span>All services match saved trip settings</span>
              )}
            </div>
            <div className="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                type="button"
                onClick={handleCancel}
                className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-stone-100 hover:bg-stone-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300 transition-all active:scale-95"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUpdate}
                disabled={isSaving || !hasChanges}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-brand-primary hover:bg-brand-secondary text-white shadow-md shadow-brand-primary/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                <Save size={14} /> {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
