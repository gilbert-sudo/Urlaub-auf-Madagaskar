import { startOfDay } from 'date-fns';
import { normalizeDayActivities } from './activityHelpers';
import { formatStopLocation } from '../services/googlePlaces';

const DEFAULT_COORDS = { lat: -18.8792, lng: 47.5079 };
const MAX_STAY_SPAN_DAYS = 90;

/**
 * Extracts a clean hotel ObjectId string from either a populated Hotel object or raw ID string.
 */
export function getHotelId(hotel) {
  if (!hotel) return '';
  if (typeof hotel === 'object') {
    return hotel._id ? String(hotel._id) : '';
  }
  return String(hotel).trim();
}

/**
 * Resolves a Hotel object from either a populated itinerary.hotel reference or the Redux hotels list.
 */
export function resolveHotelObject(hotelRef, hotels = []) {
  if (!hotelRef) return null;
  const hotelId = getHotelId(hotelRef);
  const fromStore = hotelId ? hotels.find((h) => String(h._id) === hotelId) : null;
  if (typeof hotelRef === 'object' && hotelRef.name) {
    return fromStore ? { ...hotelRef, ...fromStore } : hotelRef;
  }
  return fromStore || (typeof hotelRef === 'object' ? hotelRef : null);
}

/**
 * Timezone-safe YYYY-MM-DD formatting.
 * - Pure YYYY-MM-DD strings stay untouched.
 * - Exact UTC-midnight strings (e.g. from MongoDB ISO Date) preserve their YYYY-MM-DD prefix.
 * - Local Date instances or local-offset timestamps use local calendar components.
 */
export function formatLocalDayKey(d) {
  if (!d) return '';
  if (typeof d === 'string') {
    const trimmed = d.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  const dateObj = d instanceof Date ? d : new Date(d);
  if (isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDayKeyLocal(dayKey) {
  if (!dayKey) return null;
  const clean = formatLocalDayKey(dayKey);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

export function parseDayKeyEndOfDay(dayKey) {
  if (!dayKey) return null;
  const clean = formatLocalDayKey(dayKey);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
}

/**
 * DST-safe day difference between two YYYY-MM-DD strings (endKey - startKey).
 */
export function diffDayKeys(endKey, startKey) {
  const eClean = formatLocalDayKey(endKey);
  const sClean = formatLocalDayKey(startKey);
  if (!eClean || !sClean) return 0;
  const [ey, em, ed] = eClean.split('-').map(Number);
  const [sy, sm, sd] = sClean.split('-').map(Number);
  const eUtc = Date.UTC(ey, em - 1, ed);
  const sUtc = Date.UTC(sy, sm - 1, sd);
  return Math.round((eUtc - sUtc) / 86400000);
}

/**
 * DST-safe day addition on a YYYY-MM-DD key.
 */
export function addDaysToKey(dayKey, deltaDays) {
  const clean = formatLocalDayKey(dayKey);
  if (!clean) return '';
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(deltaDays || 0)));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Enumerates all YYYY-MM-DD keys from startKey to endKey inclusive.
 */
export function enumerateDayKeys(startKey, endKey) {
  const s = formatLocalDayKey(startKey);
  const e = formatLocalDayKey(endKey || startKey);
  if (!s) return [];
  if (!e || e < s) return [s];
  const diff = Math.min(diffDayKeys(e, s), MAX_STAY_SPAN_DAYS - 1);
  const keys = [];
  for (let i = 0; i <= diff; i++) {
    keys.push(addDaysToKey(s, i));
  }
  return keys;
}

/**
 * Normalizes a calendar slot selection from either YearView (inclusive 23:59:59.999)
 * or react-big-calendar Month/Week views (exclusive 00:00:00.000 next day).
 */
export function normalizeInclusiveSlotRange(start, end) {
  const sDate = start instanceof Date ? start : new Date(start || Date.now());
  const eDate = end ? (end instanceof Date ? end : new Date(end)) : sDate;

  const startKey = formatLocalDayKey(sDate);
  let endKey = formatLocalDayKey(eDate) || startKey;

  const isExactMidnight =
    eDate.getHours() === 0 &&
    eDate.getMinutes() === 0 &&
    eDate.getSeconds() === 0 &&
    eDate.getMilliseconds() === 0;

  if (isExactMidnight && eDate.getTime() > startOfDay(sDate).getTime()) {
    endKey = addDaysToKey(endKey, -1);
  }

  if (endKey < startKey) {
    endKey = startKey;
  }

  return {
    startKey,
    endKey,
    startDate: parseDayKeyLocal(startKey),
    endDate: parseDayKeyEndOfDay(endKey),
    dayCount: Math.max(1, diffDayKeys(endKey, startKey) + 1)
  };
}

export function generateStayGroupId() {
  return `stay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function hasPlannedActivities(item) {
  if (!item) return false;
  if (Array.isArray(item.activityItems) && item.activityItems.length > 0) return true;
  if (typeof item.activities === 'string' && item.activities.trim().length > 0) return true;
  return false;
}

export function sanitizeCoordinates(coords) {
  if (!coords) return undefined;
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  if (isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) return undefined;
  return { lat, lng };
}

/**
 * Sanitizes a single itinerary item into a backend-ready payload object.
 */
export function cleanItineraryItemForPayload(day, fallbackDayNumber = 1) {
  const normalizedActs = Array.isArray(day.activityItems)
    ? day.activityItems
    : normalizeDayActivities(day);
  const hotelId = getHotelId(day.hotel);
  const stayGroupId = typeof day.stayGroupId === 'string' ? day.stayGroupId.trim() : '';

  const payload = {
    dayNumber: Number(day.dayNumber) || fallbackDayNumber,
    date: formatLocalDayKey(day.date) || undefined,
    activities: day.activities || '',
    activityItems: normalizedActs,
    hotel: hotelId || undefined,
    locationDetails: day.locationDetails || '',
    coordinates: sanitizeCoordinates(day.coordinates)
  };

  if (stayGroupId && !hotelId) {
    payload.stayGroupId = stayGroupId;
  }

  return payload;
}

/**
 * Sorts itinerary items chronologically by date (undated items kept in relative order at end)
 * and assigns sequential dayNumbers (1..N).
 */
export function sortAndNormalizeItinerary(items = []) {
  const indexed = items.map((item, idx) => ({
    item,
    idx,
    dayKey: formatLocalDayKey(item.date)
  }));

  indexed.sort((a, b) => {
    if (a.dayKey && b.dayKey) {
      if (a.dayKey !== b.dayKey) return a.dayKey.localeCompare(b.dayKey);
      const dayDiff = (Number(a.item.dayNumber) || 0) - (Number(b.item.dayNumber) || 0);
      if (dayDiff !== 0) return dayDiff;
      return a.idx - b.idx;
    }
    if (a.dayKey && !b.dayKey) return -1;
    if (!a.dayKey && b.dayKey) return 1;
    return a.idx - b.idx;
  });

  return indexed.map(({ item }, idx) => ({
    ...cleanItineraryItemForPayload(item, idx + 1),
    dayNumber: idx + 1
  }));
}

/**
 * Groups consecutive calendar days sharing the same hotel (or the same explicit stayGroupId
 * when no hotel has been chosen yet) into unified stay objects.
 */
export function groupItineraryStays(itinerary = [], hotels = [], options = {}) {
  const { tripStartDate = null, allowFallbackDate = false } = options;
  if (!Array.isArray(itinerary) || itinerary.length === 0) return [];

  const tripStartKey = tripStartDate ? formatLocalDayKey(tripStartDate) : '';

  const entries = itinerary.map((item, index) => {
    let dayKey = item?.date ? formatLocalDayKey(item.date) : '';
    if (!dayKey && allowFallbackDate && tripStartKey) {
      const offset = Math.max(0, (Number(item?.dayNumber) || index + 1) - 1);
      dayKey = addDaysToKey(tripStartKey, offset);
    }

    const hotelId = getHotelId(item?.hotel);
    const hotelObj = resolveHotelObject(item?.hotel, hotels);
    const stayGroupId = typeof item?.stayGroupId === 'string' ? item.stayGroupId.trim() : '';

    return {
      item,
      index,
      dayKey,
      dayNumber: Number(item?.dayNumber) || index + 1,
      hotelId,
      hotelObj,
      stayGroupId,
      activityItems: normalizeDayActivities(item)
    };
  });

  // Sort dated entries chronologically for grouping; keep undated entries separate at end
  const dated = entries
    .filter((e) => Boolean(e.dayKey))
    .sort((a, b) => {
      if (a.dayKey !== b.dayKey) return a.dayKey.localeCompare(b.dayKey);
      if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
      return a.index - b.index;
    });
  const undated = entries.filter((e) => !e.dayKey);

  const rawGroups = [];

  for (const entry of dated) {
    const currentGroup = rawGroups[rawGroups.length - 1];
    if (currentGroup) {
      const prev = currentGroup[currentGroup.length - 1];
      const isConsecutive = diffDayKeys(entry.dayKey, prev.dayKey) === 1;
      const sameHotel = Boolean(prev.hotelId && entry.hotelId && prev.hotelId === entry.hotelId);
      const sameUnnamedGroup = Boolean(
        !prev.hotelId &&
        !entry.hotelId &&
        prev.stayGroupId &&
        entry.stayGroupId &&
        prev.stayGroupId === entry.stayGroupId
      );

      if (isConsecutive && (sameHotel || sameUnnamedGroup)) {
        currentGroup.push(entry);
        continue;
      }
    }
    rawGroups.push([entry]);
  }

  for (const entry of undated) {
    rawGroups.push([entry]);
  }

  return rawGroups.map((group) => {
    const first = group[0];
    const last = group[group.length - 1];
    const startKey = first.dayKey;
    const endKey = last.dayKey;
    const dayCount = group.length;
    const isMultiDay = dayCount > 1;
    const startDayNumber = first.dayNumber;
    const endDayNumber = last.dayNumber;
    const dayRangeLabel = isMultiDay
      ? `D${startDayNumber}–D${endDayNumber}`
      : `D${startDayNumber}`;

    const hotelId = first.hotelId;
    const hotelObj = group.find((g) => g.hotelObj)?.hotelObj || first.hotelObj || null;
    const hotelName = hotelObj?.name || (typeof first.item?.hotel === 'object' ? first.item.hotel?.name : '') || '';
    const stayGroupId = first.stayGroupId || '';

    const firstCoords =
      group.map((g) => sanitizeCoordinates(g.item?.coordinates)).find(Boolean) ||
      sanitizeCoordinates(hotelObj?.coordinates) ||
      null;

    const firstLoc =
      group.map((g) => (g.item?.locationDetails || '').trim()).find(Boolean) ||
      (hotelObj ? formatStopLocation(hotelObj) : '') ||
      hotelName ||
      '';

    const displayName = hotelName
      ? (isMultiDay ? hotelName : (first.item?.locationDetails || `Hotel: ${hotelName}`))
      : (firstLoc || first.item?.activities || `Day ${startDayNumber} Stop`);

    return {
      id: `tour-stay-${first.item?._id || first.index}-${startKey || 'undated'}`,
      startKey,
      endKey,
      checkoutKey: endKey ? addDaysToKey(endKey, 1) : '',
      hasDate: Boolean(startKey),
      dayCount,
      isMultiDay,
      startDayNumber,
      endDayNumber,
      dayRangeLabel,
      hotelId,
      hotelObj,
      hotelName,
      stayGroupId,
      locationDetails: firstLoc,
      displayName,
      coordinates: firstCoords,
      days: group,
      indices: group.map((g) => g.index)
    };
  });
}

/**
 * Returns quick hotel suggestions from the current trip so the user can effortlessly
 * stay in the same hotel as the previous day or return to another hotel used in the trip.
 */
export function getQuickHotelSuggestions(itinerary = [], targetStartKey = '', hotels = [], excludeHotelId = '') {
  if (!Array.isArray(itinerary) || itinerary.length === 0) {
    return { previousHotel: null, tripHotels: [] };
  }

  const normalizedTarget = formatLocalDayKey(targetStartKey);
  const datedWithHotels = itinerary
    .map((item, idx) => {
      const hotelId = getHotelId(item?.hotel);
      if (!hotelId) return null;
      const hotelObj = resolveHotelObject(item?.hotel, hotels);
      const dayKey = formatLocalDayKey(item?.date);
      return {
        hotelId,
        hotelObj,
        name: hotelObj?.name || 'Hotel',
        city: hotelObj?.city || hotelObj?.location || '',
        dayKey,
        dayNumber: Number(item?.dayNumber) || idx + 1,
        index: idx
      };
    })
    .filter(Boolean);

  if (datedWithHotels.length === 0) {
    return { previousHotel: null, tripHotels: [] };
  }

  // Find the closest preceding stop before targetStartKey (or the last hotel stop if no target date)
  let previousHotel = null;
  if (normalizedTarget) {
    const earlier = datedWithHotels
      .filter((entry) => entry.dayKey && entry.dayKey < normalizedTarget)
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey));
    if (earlier.length > 0) {
      const prev = earlier[0];
      previousHotel = {
        ...prev,
        isConsecutive: diffDayKeys(normalizedTarget, prev.dayKey) === 1
      };
    }
  }
  if (!previousHotel) {
    const sorted = [...datedWithHotels].sort((a, b) => {
      if (a.dayKey && b.dayKey) return b.dayKey.localeCompare(a.dayKey);
      return b.dayNumber - a.dayNumber;
    });
    if (sorted.length > 0) {
      const prev = sorted[0];
      previousHotel = {
        ...prev,
        isConsecutive: Boolean(normalizedTarget && prev.dayKey && diffDayKeys(normalizedTarget, prev.dayKey) === 1)
      };
    }
  }

  // Collect all unique hotels used across the trip
  const seenMap = new Map();
  for (const entry of datedWithHotels) {
    if (!seenMap.has(entry.hotelId)) {
      seenMap.set(entry.hotelId, {
        hotelId: entry.hotelId,
        hotelObj: entry.hotelObj,
        name: entry.name,
        city: entry.city,
        dayNumbers: [entry.dayNumber],
        totalDays: 1,
        isPrevious: previousHotel ? previousHotel.hotelId === entry.hotelId : false
      });
    } else {
      const existing = seenMap.get(entry.hotelId);
      existing.dayNumbers.push(entry.dayNumber);
      existing.totalDays += 1;
    }
  }

  const tripHotels = Array.from(seenMap.values()).filter((h) => !excludeHotelId || h.hotelId !== excludeHotelId);
  if (previousHotel && excludeHotelId && previousHotel.hotelId === excludeHotelId) {
    previousHotel = null;
  }

  return { previousHotel, tripHotels };
}

/**
 * Adds a 1-day stop or multi-day hotel stay across [startDate..endDate].
 * Merges cleanly into any existing stop on overlapping dates without wiping existing activities.
 */
export function buildItineraryAfterAddStay(currentItinerary = [], formData = {}, hotels = []) {
  const startKey = formatLocalDayKey(formData.startDate || formData.date);
  const rawEndKey = formatLocalDayKey(formData.endDate || startKey);
  const endKey = rawEndKey && rawEndKey >= startKey ? rawEndKey : startKey;
  const targetKeys = enumerateDayKeys(startKey, endKey);

  const hotelId = getHotelId(formData.hotel);
  const hotelObj = resolveHotelObject(formData.hotel, hotels);
  const defaultLoc = (formData.locationDetails || '').trim() || (hotelObj ? formatStopLocation(hotelObj) : '');
  const resolvedCoords =
    sanitizeCoordinates(formData.coordinates) ||
    sanitizeCoordinates(hotelObj?.coordinates) ||
    DEFAULT_COORDS;

  const groupId = !hotelId && targetKeys.length > 1 ? generateStayGroupId() : '';

  const workingList = currentItinerary.map((item, idx) => ({
    ...cleanItineraryItemForPayload(item, idx + 1)
  }));

  let addedCount = 0;
  let mergedCount = 0;

  targetKeys.forEach((dayKey, offset) => {
    const existingIdx = workingList.findIndex((item) => item.date === dayKey);
    const isFirstDay = offset === 0;
    const incomingActs = isFirstDay && Array.isArray(formData.activityItems) ? formData.activityItems : [];
    const incomingActText = isFirstDay ? (formData.activities || '') : '';

    if (existingIdx !== -1) {
      const existing = workingList[existingIdx];
      const mergedItems = incomingActs.length > 0
        ? [...(existing.activityItems || []), ...incomingActs]
        : (existing.activityItems || []);
      const mergedText = incomingActText
        ? (existing.activities ? `${existing.activities} • ${incomingActText}` : incomingActText)
        : existing.activities;

      workingList[existingIdx] = {
        ...existing,
        hotel: hotelId || existing.hotel || undefined,
        stayGroupId: hotelId ? undefined : (groupId || existing.stayGroupId),
        locationDetails: defaultLoc || existing.locationDetails || '',
        coordinates: resolvedCoords || existing.coordinates,
        activityItems: mergedItems,
        activities: mergedText
      };
      mergedCount += 1;
    } else {
      workingList.push({
        dayNumber: workingList.length + 1,
        date: dayKey,
        hotel: hotelId || undefined,
        stayGroupId: groupId || undefined,
        locationDetails: defaultLoc,
        coordinates: resolvedCoords,
        activities: incomingActText,
        activityItems: incomingActs
      });
      addedCount += 1;
    }
  });

  return {
    itinerary: sortAndNormalizeItinerary(workingList),
    dayCount: targetKeys.length,
    addedCount,
    mergedCount,
    startKey,
    endKey
  };
}

/**
 * Moves all days of a stay together by (newStartKey - stay.startKey),
 * preserving every individual day's activities, hotel, locationDetails, and coordinates.
 */
export function buildItineraryAfterMoveStay(currentItinerary = [], stay, newStartKey) {
  const targetStart = formatLocalDayKey(newStartKey);
  if (!stay || !targetStart || !stay.startKey) {
    return {
      itinerary: sortAndNormalizeItinerary(currentItinerary),
      startKey: stay?.startKey || '',
      endKey: stay?.endKey || '',
      dayCount: stay?.dayCount || 1
    };
  }

  const deltaDays = diffDayKeys(targetStart, stay.startKey);
  const stayIndexSet = new Set(stay.indices);

  const updatedList = currentItinerary.map((item, idx) => {
    const cleaned = cleanItineraryItemForPayload(item, idx + 1);
    if (stayIndexSet.has(idx) && cleaned.date) {
      return {
        ...cleaned,
        date: addDaysToKey(cleaned.date, deltaDays)
      };
    }
    return cleaned;
  });

  return {
    itinerary: sortAndNormalizeItinerary(updatedList),
    startKey: targetStart,
    endKey: addDaysToKey(stay.endKey, deltaDays),
    dayCount: stay.dayCount
  };
}

/**
 * Resizes a stay (extending or shrinking on either the left or right edge).
 * - Kept dates preserve all existing per-day activities & details.
 * - Extended dates adopt the stay's hotel/coords (merging into existing days without losing their activities).
 * - Shrunk dates with no activities are removed; shrunk dates that DO have activities are kept with hotel cleared.
 */
export function buildItineraryAfterResizeStay(currentItinerary = [], stay, newStartKey, newEndKey, hotels = []) {
  const startKey = formatLocalDayKey(newStartKey);
  const rawEnd = formatLocalDayKey(newEndKey || startKey);
  const endKey = rawEnd && rawEnd >= startKey ? rawEnd : startKey;
  const targetKeys = enumerateDayKeys(startKey, endKey);
  const targetKeySet = new Set(targetKeys);

  const stayIndexSet = new Set(stay.indices);
  const hotelId = stay.hotelId || '';
  const hotelObj = stay.hotelObj || resolveHotelObject(hotelId, hotels);
  const groupId = !hotelId && targetKeys.length > 1
    ? (stay.stayGroupId || generateStayGroupId())
    : '';

  const defaultLoc = hotelObj
    ? (formatStopLocation(hotelObj) || stay.locationDetails || '')
    : (stay.locationDetails || '');
  const defaultCoords =
    sanitizeCoordinates(stay.coordinates) ||
    sanitizeCoordinates(hotelObj?.coordinates) ||
    DEFAULT_COORDS;

  const workingList = [];
  const handledDateSet = new Set();
  let preservedActivityDays = 0;

  // 1. Process existing items
  currentItinerary.forEach((item, idx) => {
    const cleaned = cleanItineraryItemForPayload(item, idx + 1);
    const itemKey = cleaned.date;

    if (stayIndexSet.has(idx)) {
      if (itemKey && targetKeySet.has(itemKey)) {
        // Day stays within resized range
        workingList.push({
          ...cleaned,
          hotel: hotelId || undefined,
          stayGroupId: !hotelId && targetKeys.length > 1 ? groupId : undefined
        });
        handledDateSet.add(itemKey);
      } else {
        // Day was trimmed off by shrinking the stay
        if (hasPlannedActivities(cleaned)) {
          workingList.push({
            ...cleaned,
            hotel: undefined,
            stayGroupId: undefined
          });
          preservedActivityDays += 1;
        }
        // Otherwise omit (cleanly removes extra empty hotel night)
      }
      return;
    }

    // Item outside the stay: check if the extended stay now covers this date
    if (itemKey && targetKeySet.has(itemKey) && !handledDateSet.has(itemKey)) {
      workingList.push({
        ...cleaned,
        hotel: hotelId || cleaned.hotel || undefined,
        stayGroupId: !hotelId && targetKeys.length > 1 ? groupId : undefined,
        locationDetails: cleaned.locationDetails || defaultLoc,
        coordinates: cleaned.coordinates || defaultCoords
      });
      handledDateSet.add(itemKey);
      return;
    }

    workingList.push(cleaned);
  });

  // 2. Create new items for any target dates not yet present
  targetKeys.forEach((dayKey) => {
    if (!handledDateSet.has(dayKey)) {
      workingList.push({
        dayNumber: workingList.length + 1,
        date: dayKey,
        hotel: hotelId || undefined,
        stayGroupId: groupId || undefined,
        locationDetails: defaultLoc,
        coordinates: defaultCoords,
        activities: '',
        activityItems: []
      });
      handledDateSet.add(dayKey);
    }
  });

  return {
    itinerary: sortAndNormalizeItinerary(workingList),
    startKey,
    endKey,
    dayCount: targetKeys.length,
    preservedActivityDays
  };
}

/**
 * Builds the edited stayForm.days array whenever startDate or endDate changes inside the Edit Drawer,
 * preserving each day's draft edits and pre-loading activities from any overlapping existing trip day.
 */
export function syncStayFormDaysForRange(currentDays = [], startKey, endKey, allTripItinerary = [], stayIndexSet = new Set(), defaults = {}) {
  const sKey = formatLocalDayKey(startKey);
  const eKey = formatLocalDayKey(endKey || sKey);
  const safeEnd = eKey && eKey >= sKey ? eKey : sKey;
  const keys = enumerateDayKeys(sKey, safeEnd);

  const byDateDraft = new Map();
  currentDays.forEach((d) => {
    const k = formatLocalDayKey(d.date);
    if (k && !byDateDraft.has(k)) byDateDraft.set(k, d);
  });

  const externalByDate = new Map();
  allTripItinerary.forEach((item, idx) => {
    if (stayIndexSet.has(idx)) return;
    const k = formatLocalDayKey(item?.date);
    if (k && !externalByDate.has(k)) {
      externalByDate.set(k, { item, idx });
    }
  });

  return keys.map((dayKey, offset) => {
    const existingDraft = byDateDraft.get(dayKey);
    if (existingDraft) {
      return {
        ...existingDraft,
        date: dayKey
      };
    }

    const externalMatch = externalByDate.get(dayKey);
    if (externalMatch) {
      const ext = externalMatch.item;
      return {
        origIndex: externalMatch.idx,
        _id: ext._id,
        dayNumber: Number(ext.dayNumber) || (defaults.startDayNumber || 1) + offset,
        date: dayKey,
        locationDetails: ext.locationDetails || defaults.locationDetails || '',
        activities: ext.activities || '',
        activityItems: normalizeDayActivities(ext),
        coordinates: sanitizeCoordinates(ext.coordinates) || defaults.coordinates || DEFAULT_COORDS
      };
    }

    return {
      origIndex: null,
      _id: null,
      dayNumber: (defaults.startDayNumber || 1) + offset,
      date: dayKey,
      locationDetails: defaults.locationDetails || '',
      activities: '',
      activityItems: [],
      coordinates: defaults.coordinates || DEFAULT_COORDS
    };
  });
}

/**
 * Applies full Edit Stay Drawer changes (dates, shared hotel, and per-day activities/locations/coords)
 * back onto the trip's itinerary.
 */
export function buildItineraryAfterEditStay(currentItinerary = [], stay, stayForm, hotels = []) {
  const startKey = formatLocalDayKey(stayForm.startDate);
  const rawEnd = formatLocalDayKey(stayForm.endDate || startKey);
  const endKey = rawEnd && rawEnd >= startKey ? rawEnd : startKey;
  const targetKeys = enumerateDayKeys(startKey, endKey);
  const targetKeySet = new Set(targetKeys);

  const hotelId = getHotelId(stayForm.hotel);
  const hotelObj = resolveHotelObject(hotelId, hotels);
  const isMultiDay = targetKeys.length > 1;
  const groupId = !hotelId && isMultiDay
    ? (stay?.stayGroupId || generateStayGroupId())
    : '';

  const stayIndexSet = new Set(stay?.indices || []);
  const formOrigIndexSet = new Set();
  (stayForm.days || []).forEach((d) => {
    if (d.origIndex !== null && d.origIndex !== undefined) {
      formOrigIndexSet.add(d.origIndex);
    }
  });
  const touchedOrigIndices = new Set([...stayIndexSet, ...formOrigIndexSet]);

  const workingList = [];
  let preservedActivityDays = 0;

  // Keep untouched items from outside this stay (plus any trimmed stay days that still hold planned activities)
  currentItinerary.forEach((item, idx) => {
    const cleaned = cleanItineraryItemForPayload(item, idx + 1);
    const itemKey = cleaned.date;

    if (stayIndexSet.has(idx)) {
      // Only preserve as a detached day if it was trimmed out (not carried/moved inside stayForm.days)
      if (!formOrigIndexSet.has(idx) && (!itemKey || !targetKeySet.has(itemKey)) && hasPlannedActivities(cleaned)) {
        workingList.push({
          ...cleaned,
          hotel: undefined,
          stayGroupId: undefined
        });
        preservedActivityDays += 1;
      }
      return;
    }

    if (touchedOrigIndices.has(idx)) {
      return;
    }

    if (itemKey && targetKeySet.has(itemKey)) {
      // Avoid creating duplicate entries for the same date; handled below
      return;
    }

    workingList.push(cleaned);
  });

  const formDaysByDate = new Map();
  (stayForm.days || []).forEach((d) => {
    const k = formatLocalDayKey(d.date);
    if (k) formDaysByDate.set(k, d);
  });

  const defaultLoc = hotelObj ? formatStopLocation(hotelObj) : (stay?.locationDetails || '');
  const defaultCoords =
    sanitizeCoordinates(stayForm.coordinates) ||
    sanitizeCoordinates(hotelObj?.coordinates) ||
    sanitizeCoordinates(stay?.coordinates) ||
    DEFAULT_COORDS;

  targetKeys.forEach((dayKey, offset) => {
    const draft = formDaysByDate.get(dayKey) || {};
    const draftActs = Array.isArray(draft.activityItems) ? draft.activityItems : [];
    const draftActText = draftActs.length > 0
      ? draftActs.map((a) => a.title).join(' • ')
      : (draft.activities || '');

    workingList.push({
      dayNumber: Number(draft.dayNumber) || (stay?.startDayNumber || 1) + offset,
      date: dayKey,
      hotel: hotelId || undefined,
      stayGroupId: groupId || undefined,
      locationDetails: draft.locationDetails !== undefined ? draft.locationDetails : defaultLoc,
      activities: draftActText,
      activityItems: draftActs,
      coordinates: sanitizeCoordinates(draft.coordinates) || defaultCoords
    });
  });

  // For single-day undated stop edits, handle gracefully if targetKeys is empty
  if (targetKeys.length === 0 && stayForm.days?.[0]) {
    const draft = stayForm.days[0];
    workingList.push({
      dayNumber: Number(draft.dayNumber) || 1,
      date: undefined,
      hotel: hotelId || undefined,
      locationDetails: draft.locationDetails || '',
      activities: draft.activities || '',
      activityItems: Array.isArray(draft.activityItems) ? draft.activityItems : [],
      coordinates: sanitizeCoordinates(draft.coordinates) || defaultCoords
    });
  }

  return {
    itinerary: sortAndNormalizeItinerary(workingList),
    startKey,
    endKey,
    dayCount: Math.max(1, targetKeys.length),
    preservedActivityDays
  };
}

/**
 * Splits a single day out of a multi-day stay so it can be assigned a different hotel independently.
 */
export function buildItineraryAfterSplitDayFromStay(currentItinerary = [], stay, dayOffsetToSplit) {
  if (!stay || !stay.days || dayOffsetToSplit < 0 || dayOffsetToSplit >= stay.days.length) {
    return sortAndNormalizeItinerary(currentItinerary);
  }

  const targetDayEntry = stay.days[dayOffsetToSplit];
  const beforeGroupId = !stay.hotelId ? generateStayGroupId() : '';
  const afterGroupId = !stay.hotelId ? generateStayGroupId() : '';
  const beforeIndices = new Set(stay.days.slice(0, dayOffsetToSplit).map((d) => d.index));
  const afterIndices = new Set(stay.days.slice(dayOffsetToSplit + 1).map((d) => d.index));

  const updated = currentItinerary.map((item, idx) => {
    const cleaned = cleanItineraryItemForPayload(item, idx + 1);
    if (idx === targetDayEntry.index) {
      return {
        ...cleaned,
        hotel: undefined,
        stayGroupId: undefined
      };
    }
    if (!stay.hotelId) {
      if (beforeIndices.has(idx)) {
        return { ...cleaned, stayGroupId: beforeIndices.size > 1 ? beforeGroupId : undefined };
      }
      if (afterIndices.has(idx)) {
        return { ...cleaned, stayGroupId: afterIndices.size > 1 ? afterGroupId : undefined };
      }
    }
    return cleaned;
  });

  return sortAndNormalizeItinerary(updated);
}

/**
 * Deletes either a single itinerary day or every day belonging to a stay.
 */
export function buildItineraryAfterDeleteStay(currentItinerary = [], stay, onlyOrigIndex = null) {
  const removeSet = onlyOrigIndex !== null && onlyOrigIndex !== undefined
    ? new Set([onlyOrigIndex])
    : new Set(stay?.indices || []);

  const remaining = currentItinerary
    .filter((_, idx) => !removeSet.has(idx))
    .map((item, idx) => cleanItineraryItemForPayload(item, idx + 1));

  return sortAndNormalizeItinerary(remaining);
}

/**
 * Computes stay metadata for each day index in a raw itinerary array
 * (used by ItineraryManager timeline to show "Night 1/3", "Night 2/3", etc.).
 */
export function buildDayStayLookupMap(itinerary = [], hotels = [], tripStartDate = null) {
  const stays = groupItineraryStays(itinerary, hotels, {
    tripStartDate,
    allowFallbackDate: true
  });
  const map = new Map();
  stays.forEach((stay) => {
    stay.days.forEach((entry, offset) => {
      map.set(entry.index, {
        stay,
        nightIndex: offset + 1,
        totalNights: stay.dayCount,
        isMultiDay: stay.isMultiDay,
        isFirstNight: offset === 0,
        isLastNight: offset === stay.dayCount - 1
      });
    });
  });
  return map;
}
