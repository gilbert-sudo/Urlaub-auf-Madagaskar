import { Car, ArrowLeftRight, Building2 } from 'lucide-react';
import { differenceInDays } from 'date-fns';

export const DRIVER_TYPES = ['Normal', 'Transfer', 'Hotelbetreuung'];

export const DRIVER_TYPE_CONFIG = {
  Normal: {
    id: 'Normal',
    label: 'Normal Driver',
    shortLabel: 'Normal',
    description: 'Full expedition & multi-day tour chauffeur',
    icon: Car,
    // Solid contrasting blocks (per workspace no-single-border design rule)
    solidBadgeClass: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
    activeCardClass: 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100 shadow-lg',
    dotClass: 'bg-emerald-500',
    calendarBg: '#059669',
    calendarBorder: '#047857',
    calendarText: '#ffffff',
  },
  Transfer: {
    id: 'Transfer',
    label: 'Transfer',
    shortLabel: 'Transfer',
    description: 'Airport pickups, drop-offs & city shuttle transfers',
    icon: ArrowLeftRight,
    solidBadgeClass: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-white',
    activeCardClass: 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500 shadow-lg shadow-sky-600/25',
    dotClass: 'bg-sky-500',
    calendarBg: '#0284c7',
    calendarBorder: '#0369a1',
    calendarText: '#ffffff',
  },
  Hotelbetreuung: {
    id: 'Hotelbetreuung',
    label: 'Hotelbetreuung',
    shortLabel: 'Hotelbetreuung',
    description: 'On-site hotel assistance & local guest care',
    icon: Building2,
    solidBadgeClass: 'bg-violet-600 text-white dark:bg-violet-500 dark:text-white',
    activeCardClass: 'bg-violet-600 text-white border-violet-600 dark:bg-violet-500 dark:border-violet-500 shadow-lg shadow-violet-600/25',
    dotClass: 'bg-violet-500',
    calendarBg: '#7c3aed',
    calendarBorder: '#6d28d9',
    calendarText: '#ffffff',
  },
};

export const VALID_DRIVER_TYPE_SET = new Set(DRIVER_TYPES);

/**
 * Safely resolves a driver's type ('Normal' | 'Transfer' | 'Hotelbetreuung'),
 * with graceful fallback for legacy records created before driverType existed.
 */
export function getDriverType(driver) {
  if (!driver) return 'Normal';
  if (typeof driver === 'string') {
    return VALID_DRIVER_TYPE_SET.has(driver) ? driver : 'Normal';
  }
  if (driver.driverType && VALID_DRIVER_TYPE_SET.has(driver.driverType)) {
    return driver.driverType;
  }
  const lowerName = (driver.name || '').trim().toLowerCase();
  if (lowerName === 'transfer') return 'Transfer';
  if (lowerName === 'hotelbetreuung') return 'Hotelbetreuung';
  return 'Normal';
}

export function getDriverTypeConfig(driverOrType) {
  const type = typeof driverOrType === 'string' && VALID_DRIVER_TYPE_SET.has(driverOrType)
    ? driverOrType
    : getDriverType(driverOrType);
  return DRIVER_TYPE_CONFIG[type] || DRIVER_TYPE_CONFIG.Normal;
}

export function isTransferDriver(driver) {
  return getDriverType(driver) === 'Transfer';
}

/**
 * Resolves a driver reference (populated object or ObjectId string) against the Redux drivers list,
 * merging fields so driverType, avatar, vehicleType, phone, and languages are always up to date.
 */
export function resolveDriverObject(driverRef, drivers = []) {
  if (!driverRef) return null;
  const driverId = typeof driverRef === 'object' ? driverRef._id : driverRef;
  const fromStore = driverId ? drivers.find((d) => String(d._id) === String(driverId)) : null;

  if (typeof driverRef === 'object') {
    return fromStore ? { ...driverRef, ...fromStore } : driverRef;
  }
  return fromStore || { _id: driverId, name: 'Assigned Driver', driverType: 'Normal' };
}

/**
 * Converts a date string or Date object into a timezone-safe YYYY-MM-DD calendar day key.
 * - Pure YYYY-MM-DD strings stay as-is.
 * - Exact UTC-midnight strings (YYYY-MM-DDT00:00:00.000Z) preserve their date prefix across timezones.
 * - Local-offset ISO strings (e.g. from startOfDay().toISOString()) resolve in local timezone.
 */
export function toCalendarDayKey(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  const dateObj = value instanceof Date ? value : new Date(value);
  if (isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDayKeyToLocalDate(dayKey, endOfDayFlag = false) {
  if (!dayKey) return null;
  const parts = String(dayKey).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return endOfDayFlag
    ? new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999)
    : new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

/**
 * Resolves the YYYY-MM-DD calendar day key for an itinerary item, falling back to
 * tripStartDate + (dayNumber - 1) if the itinerary item doesn't have an explicit date yet.
 */
export function resolveItineraryDayKey(day, index = 0, tripStartDate = null) {
  if (day?.date) {
    const explicitKey = toCalendarDayKey(day.date);
    if (explicitKey) return explicitKey;
  }
  if (tripStartDate) {
    const baseKey = toCalendarDayKey(tripStartDate);
    const baseDate = parseDayKeyToLocalDate(baseKey);
    if (baseDate) {
      const offset = Math.max(0, (Number(day?.dayNumber) || index + 1) - 1);
      baseDate.setDate(baseDate.getDate() + offset);
      return toCalendarDayKey(baseDate);
    }
  }
  return '';
}

const TYPE_SORT_ORDER = { Normal: 0, Transfer: 1, Hotelbetreuung: 2 };

/**
 * Returns all scheduled driver events covering a specific YYYY-MM-DD calendar day.
 */
export function getScheduledDriversForDay(dayKey, tripEvents = [], drivers = []) {
  if (!dayKey || !Array.isArray(tripEvents) || tripEvents.length === 0) return [];

  const matches = [];
  for (const event of tripEvents) {
    if (!event?.start) continue;
    const startKey = toCalendarDayKey(event.start);
    const endKey = toCalendarDayKey(event.end || event.start) || startKey;
    if (!startKey) continue;

    const minKey = startKey <= endKey ? startKey : endKey;
    const maxKey = startKey <= endKey ? endKey : startKey;

    if (dayKey >= minKey && dayKey <= maxKey) {
      const driver = resolveDriverObject(event.driverId, drivers);
      if (!driver) continue;
      const driverType = getDriverType(driver);
      const startDate = parseDayKeyToLocalDate(minKey);
      const endDate = parseDayKeyToLocalDate(maxKey);
      const durationDays = startDate && endDate
        ? Math.max(1, differenceInDays(endDate, startDate) + 1)
        : 1;

      matches.push({
        event,
        driver,
        driverType,
        typeConfig: getDriverTypeConfig(driverType),
        startKey: minKey,
        endKey: maxKey,
        durationDays,
      });
    }
  }

  return matches.sort((a, b) => {
    const orderDiff = (TYPE_SORT_ORDER[a.driverType] ?? 9) - (TYPE_SORT_ORDER[b.driverType] ?? 9);
    if (orderDiff !== 0) return orderDiff;
    return (a.driver?.name || '').localeCompare(b.driver?.name || '');
  });
}

/**
 * Formats a concise human-readable driver string for itinerary documents & tables.
 * Avoids redundant labels like "Transfer (Transfer)" when legacy names match the type.
 */
export function formatDriverNameWithType(driver) {
  if (!driver) return '';
  const name = (driver.name || 'Driver').trim();
  const type = getDriverType(driver);
  if (type === 'Normal') return name;
  if (name.toLowerCase() === type.toLowerCase()) return type;
  return `${name} (${type})`;
}

export function formatDayDriversSummary(dayMatches = [], fallback = 'Unassigned') {
  if (!Array.isArray(dayMatches) || dayMatches.length === 0) return fallback;
  const seen = new Set();
  const labels = [];
  for (const match of dayMatches) {
    const key = String(match.driver?._id || match.driver?.name || '');
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(formatDriverNameWithType(match.driver));
  }
  return labels.length > 0 ? labels.join(' • ') : fallback;
}

/**
 * Returns deduplicated drivers assigned to a trip along with their event list & total days.
 */
export function getUniqueTripDrivers(tripEvents = [], drivers = []) {
  const map = new Map();
  for (const event of tripEvents) {
    const driver = resolveDriverObject(event.driverId, drivers);
    if (!driver) continue;
    const key = String(driver._id || driver.name);
    const startKey = toCalendarDayKey(event.start);
    const endKey = toCalendarDayKey(event.end || event.start) || startKey;
    const sDate = parseDayKeyToLocalDate(startKey);
    const eDate = parseDayKeyToLocalDate(endKey);
    const days = sDate && eDate ? Math.max(1, differenceInDays(eDate, sDate) + 1) : 1;

    if (!map.has(key)) {
      const driverType = getDriverType(driver);
      map.set(key, {
        driver,
        driverType,
        typeConfig: getDriverTypeConfig(driverType),
        events: [event],
        totalDays: days,
      });
    } else {
      const entry = map.get(key);
      entry.events.push(event);
      entry.totalDays += days;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const orderDiff = (TYPE_SORT_ORDER[a.driverType] ?? 9) - (TYPE_SORT_ORDER[b.driverType] ?? 9);
    if (orderDiff !== 0) return orderDiff;
    return (a.driver?.name || '').localeCompare(b.driver?.name || '');
  });
}

export function formatEventDurationDays(event) {
  if (!event?.start) return 1;
  const s = parseDayKeyToLocalDate(toCalendarDayKey(event.start));
  const e = parseDayKeyToLocalDate(toCalendarDayKey(event.end || event.start));
  if (!s || !e) return 1;
  return Math.max(1, differenceInDays(e, s) + 1);
}
