import {
  Trees,
  Footprints,
  Car,
  Compass,
  Landmark,
  Waves,
  Plane,
  Utensils,
  Sun,
  Sunrise,
  Moon,
  Clock
} from 'lucide-react';

export const ACTIVITY_CATEGORIES = [
  {
    id: 'National Park',
    label: 'National Park',
    icon: Trees,
    solidBg: 'bg-emerald-700',
    solidBadge: 'bg-emerald-700 text-white',
    dotClass: 'bg-emerald-600'
  },
  {
    id: 'Wildlife',
    label: 'Wildlife',
    icon: Footprints,
    solidBg: 'bg-amber-600',
    solidBadge: 'bg-amber-600 text-white',
    dotClass: 'bg-amber-500'
  },
  {
    id: 'Transfer',
    label: 'Transfer',
    icon: Car,
    solidBg: 'bg-slate-800',
    solidBadge: 'bg-slate-800 text-white',
    dotClass: 'bg-slate-700'
  },
  {
    id: 'Excursion',
    label: 'Excursion',
    icon: Compass,
    solidBg: 'bg-brand-primary',
    solidBadge: 'bg-brand-primary text-white',
    dotClass: 'bg-brand-primary'
  },
  {
    id: 'Culture',
    label: 'Culture',
    icon: Landmark,
    solidBg: 'bg-violet-700',
    solidBadge: 'bg-violet-700 text-white',
    dotClass: 'bg-violet-600'
  },
  {
    id: 'Beach & Leisure',
    label: 'Beach & Leisure',
    icon: Waves,
    solidBg: 'bg-sky-600',
    solidBadge: 'bg-sky-600 text-white',
    dotClass: 'bg-sky-500'
  },
  {
    id: 'Flight',
    label: 'Flight',
    icon: Plane,
    solidBg: 'bg-indigo-700',
    solidBadge: 'bg-indigo-700 text-white',
    dotClass: 'bg-indigo-600'
  },
  {
    id: 'Dining',
    label: 'Dining',
    icon: Utensils,
    solidBg: 'bg-rose-700',
    solidBadge: 'bg-rose-700 text-white',
    dotClass: 'bg-rose-600'
  }
];

export const CATEGORY_MAP = ACTIVITY_CATEGORIES.reduce((acc, cat) => {
  acc[cat.id] = cat;
  return acc;
}, {});

export const TIME_SLOT_OPTIONS = [
  { id: '', label: 'Anytime', shortLabel: '+ Time', icon: Clock, solidBadge: 'bg-stone-200 text-stone-700 dark:bg-slate-700 dark:text-slate-200' },
  { id: 'Morning', label: 'Morning', shortLabel: 'Morning', icon: Sunrise, solidBadge: 'bg-amber-500 text-white' },
  { id: 'Afternoon', label: 'Afternoon', shortLabel: 'Afternoon', icon: Sun, solidBadge: 'bg-orange-600 text-white' },
  { id: 'Evening', label: 'Evening', shortLabel: 'Evening', icon: Moon, solidBadge: 'bg-indigo-900 text-white' },
  { id: 'Full Day', label: 'Full Day', shortLabel: 'Full Day', icon: Clock, solidBadge: 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' }
];

export const TIME_SLOT_MAP = TIME_SLOT_OPTIONS.reduce((acc, slot) => {
  acc[slot.id] = slot;
  return acc;
}, {});

export const MADAGASCAR_REGIONS = [
  'Antananarivo',
  'Antsirabe',
  'Ambositra',
  'Ranomafana',
  'Sahambavy',
  'Ambalavao',
  'Isalo',
  'Tulear',
  'Sarondrano',
  'Ifaty',
  'Morondava',
  'Tsingy',
  'Andasibe',
  'Sainte-Marie',
  'Nosy Be',
  'Ankarana',
  'Diego Suarez',
  'General'
];

export const DURATION_PRESETS = ['1 hour', '1-2 hours', '2-3 hours', 'Half Day', 'Full Day', 'Evening'];

/**
 * Infers the best matching category from an English, German, or French activity title.
 */
export function inferActivityCategory(title = '') {
  const t = String(title || '').toLowerCase();
  if (!t) return 'Excursion';

  if (/\b(flight|flug|inlandsflug|rückflug|ruckflug|vol|airport|flughafen|departure|abflug)\b/.test(t)) {
    return 'Flight';
  }
  if (/\b(transfer|drive|fahrt|ankunft|arrival|pickup|drop-off|route|rn7|rn2)\b/.test(t) || /\s[–-]\s/.test(t)) {
    return 'Transfer';
  }
  if (/\b(national park|np\b|rainforest|tsingy|trek|hike|canyon|spiny forest|amber mountain|lokobe|ankarana|isalo|ranomafana|andasibe)\b/.test(t)) {
    return 'National Park';
  }
  if (/\b(lemur|wildlife|safari|night walk|nocturnal|fossa|whale|chameleon|reptile|anja|vakona|kirindy|indri)\b/.test(t)) {
    return 'Wildlife';
  }
  if (/\b(beach|lagoon|snorkel|snorkeling|pirogue|island|boat|nosy|sarondrano|ifaty|relax|relaxation|strand|diving)\b/.test(t)) {
    return 'Beach & Leisure';
  }
  if (/\b(city tour|palace|rova|workshop|artisan|village|foundry|woodcarving|silk|paper|market|museum|culture|royal|heritage)\b/.test(t)) {
    return 'Culture';
  }
  if (/\b(dinner|lunch|breakfast|tasting|picnic|restaurant|culinary|dining|essen)\b/.test(t)) {
    return 'Dining';
  }

  return 'Excursion';
}

export function getCategoryConfig(category, fallbackTitle = '') {
  if (category && CATEGORY_MAP[category]) {
    return CATEGORY_MAP[category];
  }
  const inferred = inferActivityCategory(fallbackTitle);
  return CATEGORY_MAP[inferred] || CATEGORY_MAP.Excursion;
}

export function getTimeSlotConfig(timeSlot = '') {
  return TIME_SLOT_MAP[timeSlot] || TIME_SLOT_MAP[''];
}

export function getNextTimeSlot(current = '') {
  const order = ['', 'Morning', 'Afternoon', 'Evening', 'Full Day'];
  const idx = order.indexOf(current || '');
  return order[(idx + 1) % order.length];
}

/**
 * Serializes structured activityItems into the backward-compatible `activities` summary string.
 */
export function serializeActivitiesToText(activityItems = []) {
  if (!Array.isArray(activityItems) || activityItems.length === 0) return '';
  return activityItems
    .map((item) => (typeof item?.title === 'string' ? item.title.trim() : ''))
    .filter(Boolean)
    .join(' • ');
}

/**
 * Normalizes a day object (supporting both new structured `activityItems` and legacy `activities` string)
 * into a clean array of structured items suitable for editing or display.
 */
export function normalizeDayActivities(day) {
  if (!day) return [];

  if (Array.isArray(day.activityItems) && day.activityItems.length > 0) {
    return day.activityItems
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .map((item) => ({
        activity: typeof item.activity === 'object' && item.activity?._id ? item.activity._id : (item.activity || undefined),
        title: item.title.trim(),
        category: item.category && CATEGORY_MAP[item.category] ? item.category : inferActivityCategory(item.title),
        region: item.region || '',
        timeSlot: TIME_SLOT_MAP[item.timeSlot] ? item.timeSlot : '',
        notes: item.notes || ''
      }));
  }

  // Backward compatibility: parse legacy plain string
  if (typeof day.activities === 'string' && day.activities.trim()) {
    const raw = day.activities.trim();
    const parts = raw.includes(' • ')
      ? raw.split(' • ')
      : raw.includes('\n')
        ? raw.split('\n')
        : [raw];

    return parts
      .map((p) => p.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean)
      .map((title) => ({
        title,
        category: inferActivityCategory(title),
        region: '',
        timeSlot: '',
        notes: ''
      }));
  }

  return [];
}

/**
 * Extracts normalized keywords from a day's hotel and locationDetails to detect the destination region.
 */
export function detectDayRegionContext({ hotelObj, locationDetails } = {}) {
  const combined = [
    hotelObj?.city,
    hotelObj?.location,
    hotelObj?.name,
    hotelObj?.address,
    locationDetails
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!combined) return { label: '', tokens: [] };

  // Check against known Madagascar regions first for a clean label
  const regionAliases = [
    { region: 'Antananarivo', aliases: ['antananarivo', 'tana', 'ivato'] },
    { region: 'Antsirabe', aliases: ['antsirabe', 'ambatolampy'] },
    { region: 'Ambositra', aliases: ['ambositra'] },
    { region: 'Ranomafana', aliases: ['ranomafana'] },
    { region: 'Sahambavy', aliases: ['sahambavy', 'fianarantsoa'] },
    { region: 'Ambalavao', aliases: ['ambalavao', 'anja'] },
    { region: 'Isalo', aliases: ['isalo', 'ranohira'] },
    { region: 'Sarondrano', aliases: ['sarondrano'] },
    { region: 'Ifaty', aliases: ['ifaty', 'mangily'] },
    { region: 'Tulear', aliases: ['tulear', 'toliara', 'tuléar'] },
    { region: 'Morondava', aliases: ['morondava', 'baobab', 'kirindy'] },
    { region: 'Tsingy', aliases: ['tsingy', 'bekopaka', 'bemaraha'] },
    { region: 'Andasibe', aliases: ['andasibe', 'perinet', 'mantadia', 'vakona', 'moramanga'] },
    { region: 'Sainte-Marie', aliases: ['sainte-marie', 'sainte marie', 'nosy boraha'] },
    { region: 'Nosy Be', aliases: ['nosy be', 'nosy-be', 'nosy komba', 'hell-ville', 'ampondrahazo'] },
    { region: 'Ankarana', aliases: ['ankarana', 'mahamasina'] },
    { region: 'Diego Suarez', aliases: ['diego', 'antsiranana', 'amber mountain', 'montagne d\'ambre', 'ramena'] }
  ];

  const matchedRegions = [];
  for (const entry of regionAliases) {
    if (entry.aliases.some((alias) => combined.includes(alias))) {
      matchedRegions.push(entry.region);
    }
  }

  const tokens = combined
    .split(/[\s,–\-/|•()]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !['hotel', 'lodge', 'resort', 'park', 'national', 'madagascar', 'route', 'location'].includes(w));

  return {
    label: matchedRegions[0] || hotelObj?.city || '',
    matchedRegions,
    tokens: Array.from(new Set(tokens))
  };
}

/**
 * Scores an activity against the active day's hotel/location context for smart suggestions.
 */
export function scoreActivityForContext(activity, context) {
  if (!activity || !context) return 0;
  let score = 0;

  const actRegion = (activity.region || '').toLowerCase();
  const actTitle = (activity.title || '').toLowerCase();
  const actDesc = (activity.description || '').toLowerCase();

  if (context.matchedRegions?.length > 0) {
    for (const r of context.matchedRegions) {
      const rl = r.toLowerCase();
      if (actRegion && actRegion === rl) score += 100;
      else if (actRegion && (actRegion.includes(rl) || rl.includes(actRegion))) score += 75;
      if (actTitle.includes(rl)) score += 60;
      if (actDesc.includes(rl)) score += 20;
    }
  }

  if (context.tokens?.length > 0) {
    for (const tok of context.tokens) {
      if (actRegion.includes(tok)) score += 40;
      if (actTitle.includes(tok)) score += 25;
    }
  }

  return score;
}
