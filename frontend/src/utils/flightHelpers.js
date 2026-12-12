import { Car, Plane, Ship, Compass } from 'lucide-react';
import { toCalendarDayKey, resolveItineraryDayKey } from './driverHelpers';

export const MADAGASCAR_AIRPORTS = [
  'Antananarivo (TNR)',
  'Nosy Be (NOS)',
  'Tulear (TLE)',
  'Diego Suarez (DIE)',
  'Morondava (MOQ)',
  'Sainte-Marie (SMS)',
  'Fort Dauphin (FTU)',
  'Toamasina (TMM)',
  'Mahajanga (MJN)',
  'Sambava (SVB)',
  'Maroantsetra (WMN)',
  'Antalaha (ANM)',
];

export const MADAGASCAR_AIRPORT_COORDS = [
  { code: 'TNR', aliases: ['tnr', 'antananarivo', 'tana', 'ivato'], lat: -18.7969, lng: 47.4788 },
  { code: 'NOS', aliases: ['nos', 'nosy be', 'nosy-be', 'fascene'], lat: -13.3121, lng: 48.3148 },
  { code: 'TLE', aliases: ['tle', 'tulear', 'tuléar', 'toliara'], lat: -23.3834, lng: 43.7285 },
  { code: 'DIE', aliases: ['die', 'diego', 'antsiranana', 'arrachart'], lat: -12.3494, lng: 49.2917 },
  { code: 'MOQ', aliases: ['moq', 'morondava'], lat: -20.2847, lng: 44.3176 },
  { code: 'SMS', aliases: ['sms', 'sainte-marie', 'sainte marie', 'nosy boraha'], lat: -17.0939, lng: 49.8158 },
  { code: 'FTU', aliases: ['ftu', 'fort dauphin', 'fort-dauphin', 'tolagnaro', 'taolagnaro'], lat: -25.0381, lng: 46.9561 },
  { code: 'TMM', aliases: ['tmm', 'toamasina', 'tamatave'], lat: -18.1095, lng: 49.3925 },
  { code: 'MJN', aliases: ['mjn', 'mahajanga', 'majunga'], lat: -15.6671, lng: 46.3518 },
  { code: 'SVB', aliases: ['svb', 'sambava'], lat: -14.2786, lng: 50.1747 },
  { code: 'WMN', aliases: ['wmn', 'maroantsetra'], lat: -15.4367, lng: 49.6883 },
  { code: 'ANM', aliases: ['anm', 'antalaha'], lat: -14.9994, lng: 50.3202 },
];

export const MADAGASCAR_AIRLINES = [
  'Madagascar Airlines',
  'Tsaradia',
  'Air Madagascar',
  'Charter / Private',
];

export const TRANSPORT_MODES = [
  {
    id: 'car',
    label: 'Car / 4x4',
    shortLabel: 'Car',
    description: 'Road transfer or expedition by vehicle',
    icon: Car,
    solidBadgeClass: 'bg-stone-900 text-white dark:bg-slate-100 dark:text-slate-900',
    pillActiveClass: 'bg-brand-primary text-white shadow-sm',
  },
  {
    id: 'flight',
    label: 'National Flight',
    shortLabel: 'Flight',
    description: 'Domestic flight within Madagascar',
    icon: Plane,
    solidBadgeClass: 'bg-indigo-600 text-white dark:bg-indigo-500 dark:text-white',
    pillActiveClass: 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25',
  },
  {
    id: 'boat',
    label: 'Boat / Ferry',
    shortLabel: 'Boat',
    description: 'Island transfer or coastal boat',
    icon: Ship,
    solidBadgeClass: 'bg-sky-600 text-white dark:bg-sky-500 dark:text-white',
    pillActiveClass: 'bg-sky-600 text-white shadow-sm shadow-sky-600/25',
  },
  {
    id: 'none',
    label: 'On-Site / Leisure',
    shortLabel: 'On-Site',
    description: 'Stay in place, beach, or free day',
    icon: Compass,
    solidBadgeClass: 'bg-emerald-700 text-white dark:bg-emerald-600 dark:text-white',
    pillActiveClass: 'bg-emerald-700 text-white shadow-sm shadow-emerald-700/25',
  },
];

export const TRANSPORT_MODE_MAP = TRANSPORT_MODES.reduce((acc, m) => {
  acc[m.id] = m;
  return acc;
}, {});

export function getTransportModeConfig(mode = 'car') {
  return TRANSPORT_MODE_MAP[mode] || TRANSPORT_MODE_MAP.car;
}

const DOMESTIC_FLIGHT_TEXT_RE = /\b(inlandsflug|domestic flight|national flight|vol int[eé]rieur|vol national|vol domestique)\b/i;

export function resolveAirportInfo(text = '') {
  const lower = String(text || '').toLowerCase();
  if (!lower) return null;
  return (
    MADAGASCAR_AIRPORT_COORDS.find((ap) =>
      ap.aliases.some((alias) => lower.includes(alias))
    ) || null
  );
}

/**
 * Resolves the effective transport mode for an itinerary day.
 * Priority:
 * 1. Explicit non-default mode ('flight' | 'boat' | 'none')
 * 2. Linked domestic flight on this dayNumber
 * 3. Explicit domestic-flight keywords in activities or locationDetails (e.g. "Inlandsflug")
 * 4. Default 'car'
 */
export function resolveDayTransportMode(day, domesticFlights = []) {
  if (day?.transportMode && day.transportMode !== 'car' && TRANSPORT_MODE_MAP[day.transportMode]) {
    return day.transportMode;
  }
  if (day?.dayNumber && Array.isArray(domesticFlights)) {
    const linked = domesticFlights.some(
      (f) => f && Number(f.dayNumber) === Number(day.dayNumber)
    );
    if (linked) return 'flight';
  }
  const textBlob = [
    day?.locationDetails,
    day?.activities,
    ...(Array.isArray(day?.activityItems) ? day.activityItems.map((a) => a?.title) : []),
  ]
    .filter(Boolean)
    .join(' ');
  if (DOMESTIC_FLIGHT_TEXT_RE.test(textBlob)) {
    return 'flight';
  }
  return 'car';
}

/**
 * Finds the domestic flight associated with a specific itinerary day (by dayNumber first, then calendar date).
 */
export function findDomesticFlightForDay(day, domesticFlights = [], index = 0, tripStartDate = null) {
  if (!Array.isArray(domesticFlights) || domesticFlights.length === 0 || !day) return null;
  const dayNum = Number(day.dayNumber) || index + 1;
  const byDayNum = domesticFlights.find((f) => f && Number(f.dayNumber) === dayNum);
  if (byDayNum) return byDayNum;

  const dayKey = resolveItineraryDayKey(day, index, tripStartDate);
  if (dayKey) {
    const byDate = domesticFlights.find((f) => f?.date && toCalendarDayKey(f.date) === dayKey);
    if (byDate) return byDate;
  }
  return null;
}

export function formatDomesticRoute(flight = {}) {
  const from = (flight.from || '').trim();
  const to = (flight.to || '').trim();
  if (from && to) return `${from} - ${to}`;
  if (from || to) return from || to;
  return 'Domestic Flight';
}

export function formatDomesticCarrier(flight = {}) {
  const parts = [(flight.airline || '').trim(), (flight.flightNumber || '').trim()].filter(Boolean);
  return parts.join(' ');
}

export function formatFlightTimeHHMM(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  if (typeof dateVal === 'string' && /^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(dateVal.trim())) {
    return '';
  }
  const hh = d.getHours();
  const mm = d.getMinutes();
  // Omit midnight 00:00 placeholder from date-only selection
  if (hh === 0 && mm === 0) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Builds a unified, chronologically ordered list of all flights (International Arrival,
 * Domestic/National flights, International Departure) for documents, PDFs, and shared views.
 */
export function buildUnifiedTripFlights(trip, options = {}) {
  const {
    arrivalLabel = 'Ankunft',
    departureLabel = 'Rückflug',
    domesticFallbackLabel = 'Inlandsflug',
    formatDate = (d) => new Date(d).toLocaleDateString(),
  } = options;

  const list = [];
  const arrival = trip?.flights?.arrival;
  if (arrival && (arrival.date || arrival.flightNumber || arrival.details)) {
    const timeStr = formatFlightTimeHHMM(arrival.date);
    const detailsText = [arrival.details, timeStr && !String(arrival.details || '').includes(timeStr) ? timeStr : '']
      .filter(Boolean)
      .join(' • ');
    list.push({
      id: 'intl-arrival',
      kind: 'arrival',
      isDomestic: false,
      sortOrder: 0,
      timestamp: arrival.date ? new Date(arrival.date).getTime() : -Infinity,
      rawDate: arrival.date || null,
      date: arrival.date ? formatDate(arrival.date) : '—',
      route: arrivalLabel,
      flightNo: arrival.flightNumber || '—',
      details: detailsText || '—',
    });
  }

  const domestic = Array.isArray(trip?.flights?.domestic) ? trip.flights.domestic : [];
  domestic.forEach((f, idx) => {
    if (!f) return;
    const hasContent = Boolean(f.date || f.from || f.to || f.airline || f.flightNumber || f.details);
    if (!hasContent) return;

    const route = formatDomesticRoute(f) || domesticFallbackLabel;
    const carrier = formatDomesticCarrier(f) || '—';
    const timeStr = formatFlightTimeHHMM(f.date);
    const detailsParts = [
      timeStr && !String(f.details || '').includes(timeStr) ? timeStr : '',
      (f.details || '').trim(),
    ].filter(Boolean);

    list.push({
      id: f._id || `domestic-${idx}`,
      kind: 'domestic',
      isDomestic: true,
      dayNumber: f.dayNumber || null,
      sortOrder: 1,
      timestamp: f.date ? new Date(f.date).getTime() : (Number(f.dayNumber) || idx + 1) * 1000,
      rawDate: f.date || null,
      date: f.date ? formatDate(f.date) : (f.dayNumber ? `Day ${f.dayNumber}` : '—'),
      route,
      from: f.from || '',
      to: f.to || '',
      airline: f.airline || '',
      flightNumber: f.flightNumber || '',
      flightNo: carrier,
      details: detailsParts.join(' • ') || '—',
    });
  });

  const departure = trip?.flights?.departure;
  if (departure && (departure.date || departure.flightNumber || departure.details)) {
    const timeStr = formatFlightTimeHHMM(departure.date);
    const detailsText = [departure.details, timeStr && !String(departure.details || '').includes(timeStr) ? timeStr : '']
      .filter(Boolean)
      .join(' • ');
    list.push({
      id: 'intl-departure',
      kind: 'departure',
      isDomestic: false,
      sortOrder: 2,
      timestamp: departure.date ? new Date(departure.date).getTime() : Infinity,
      rawDate: departure.date || null,
      date: departure.date ? formatDate(departure.date) : '—',
      route: departureLabel,
      flightNo: departure.flightNumber || '—',
      details: detailsText || '—',
    });
  }

  return list.sort((a, b) => {
    if (a.rawDate && b.rawDate) {
      const diff = a.timestamp - b.timestamp;
      if (diff !== 0) return diff;
    }
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return (a.dayNumber || 0) - (b.dayNumber || 0);
  });
}

function coordsDistanceDeg(a, b) {
  if (!a || !b) return Infinity;
  return Math.hypot(Number(a.lat) - Number(b.lat), Number(a.lng) - Number(b.lng));
}

/**
 * Builds map route segments (car, flight, boat) from itinerary stops + domestic flights.
 * Correctly preserves flight/boat flags across consecutive same-coordinate hotel stays AND
 * handles flights marked on EITHER the departure day (end of stay) OR arrival day (next stop),
 * plus standalone domestic flights resolved via Madagascar airport coordinates.
 */
export function buildMapRouteSegments(itinerary = [], domesticFlights = []) {
  const safeItinerary = Array.isArray(itinerary) ? itinerary : [];
  const safeDomestic = Array.isArray(domesticFlights) ? domesticFlights : [];

  // 1. Cluster consecutive itinerary days at the same coordinates without dropping transport flags
  const clusters = [];
  safeItinerary.forEach((day, idx) => {
    const lat = Number(day?.coordinates?.lat);
    const lng = Number(day?.coordinates?.lng);
    if (isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) {
      return;
    }
    const dayNumber = Number(day.dayNumber) || idx + 1;
    const mode = resolveDayTransportMode(day, safeDomestic);
    const prev = clusters[clusters.length - 1];

    if (prev && Math.abs(prev.lat - lat) <= 0.005 && Math.abs(prev.lng - lng) <= 0.005) {
      prev.endDay = dayNumber;
      prev.dayNumbers.push(dayNumber);
      prev.lastMode = mode;
      if (mode === 'flight') prev.hasFlight = true;
      if (mode === 'boat') prev.hasBoat = true;
    } else {
      clusters.push({
        lat,
        lng,
        startDay: dayNumber,
        endDay: dayNumber,
        dayNumbers: [dayNumber],
        firstMode: mode,
        lastMode: mode,
        hasFlight: mode === 'flight',
        hasBoat: mode === 'boat',
      });
    }
  });

  // Track which domestic flights get matched to an itinerary leg
  const matchedDomesticIdx = new Set();
  const segments = [];
  let prevSegmentWasFlight = false;

  for (let i = 0; i < clusters.length - 1; i += 1) {
    const fromCluster = clusters[i];
    const toCluster = clusters[i + 1];
    const segDist = coordsDistanceDeg(fromCluster, toCluster);

    // Check if a domestic flight explicitly matches this leg by dayNumber or airport proximity
    let matchedFlight = null;
    if (segDist >= 0.25) {
      safeDomestic.forEach((f, fIdx) => {
        if (matchedFlight) return;
        const dn = Number(f?.dayNumber);
        const fromAp = resolveAirportInfo(f?.from);
        const toAp = resolveAirportInfo(f?.to);

        const matchesByDay =
          dn && (fromCluster.dayNumbers.includes(dn) || toCluster.dayNumbers.includes(dn));
        const matchesByAirports =
          fromAp &&
          toAp &&
          coordsDistanceDeg(fromCluster, fromAp) < 1.3 &&
          coordsDistanceDeg(toCluster, toAp) < 1.3;

        if (matchesByAirports || (matchesByDay && (!fromAp || !toAp || coordsDistanceDeg(fromCluster, fromAp) < 2.0))) {
          matchedFlight = f;
          matchedDomesticIdx.add(fIdx);
        }
      });
    }

    const fromStartsOutboundFlight =
      fromCluster.lastMode === 'flight' &&
      !(prevSegmentWasFlight && fromCluster.dayNumbers.length === 1);

    let mode = 'car';
    if (
      segDist >= 0.25 &&
      (matchedFlight || toCluster.firstMode === 'flight' || fromStartsOutboundFlight)
    ) {
      mode = 'flight';
    } else if (toCluster.firstMode === 'boat' || fromCluster.lastMode === 'boat') {
      mode = 'boat';
    }

    prevSegmentWasFlight = mode === 'flight';

    const fromAp = matchedFlight ? resolveAirportInfo(matchedFlight.from) : null;
    const toAp = matchedFlight ? resolveAirportInfo(matchedFlight.to) : null;
    const shortLabel =
      fromAp && toAp
        ? `${fromAp.code} → ${toAp.code}`
        : matchedFlight
          ? formatDomesticRoute(matchedFlight)
          : '';

    segments.push({
      origin: { lat: fromCluster.lat, lng: fromCluster.lng },
      destination: { lat: toCluster.lat, lng: toCluster.lng },
      mode,
      label: shortLabel,
      flight: matchedFlight,
    });
  }

  // 2. Any domestic flight in trip.flights.domestic NOT already matched to an itinerary leg
  //    still renders directly from Departure Airport -> Arrival Airport!
  safeDomestic.forEach((f, fIdx) => {
    if (matchedDomesticIdx.has(fIdx)) return;
    const fromAp = resolveAirportInfo(f?.from);
    const toAp = resolveAirportInfo(f?.to);
    if (!fromAp || !toAp) return;
    if (coordsDistanceDeg(fromAp, toAp) < 0.05) return;

    segments.push({
      origin: { lat: fromAp.lat, lng: fromAp.lng },
      destination: { lat: toAp.lat, lng: toAp.lng },
      mode: 'flight',
      label: `${fromAp.code} → ${toAp.code}`,
      flight: f,
      isStandalone: true,
    });
  });

  return segments;
}

/**
 * Generates a smooth quadratic Bezier arc between two geographic points for map flight routes.
 * Curves cleanly to the open west side of north-south Madagascar corridors so it never overlaps RN7.
 */
export function buildCurvedFlightPath(origin, destination, numPoints = 36, curvature = 0.24) {
  if (!origin || !destination) return [];
  const lat1 = Number(origin.lat);
  const lng1 = Number(origin.lng);
  const lat2 = Number(destination.lat);
  const lng2 = Number(destination.lng);
  if ([lat1, lng1, lat2, lng2].some((v) => isNaN(v) || !isFinite(v))) return [];

  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.hypot(dLat, dLng);
  if (dist < 0.0001) return [{ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 }];

  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  // Bend consistently toward the west/northwest for clear separation from inland highway routes
  const sign = dLat >= 0 ? 1 : -1;
  const ctrlLat = midLat + sign * dLng * curvature;
  const ctrlLng = midLng - sign * dLat * curvature;

  const path = [];
  for (let i = 0; i <= numPoints; i += 1) {
    const t = i / numPoints;
    const inv = 1 - t;
    path.push({
      lat: inv * inv * lat1 + 2 * inv * t * ctrlLat + t * t * lat2,
      lng: inv * inv * lng1 + 2 * inv * t * ctrlLng + t * t * lng2,
    });
  }
  return path;
}

/**
 * Returns the midpoint & bearing angle (degrees clockwise from north) of a flight path for a plane marker.
 */
export function getFlightPathMidpoint(path = []) {
  if (!Array.isArray(path) || path.length < 2) return null;
  const midIdx = Math.floor(path.length / 2);
  const prev = path[Math.max(0, midIdx - 1)];
  const next = path[Math.min(path.length - 1, midIdx + 1)];
  const mid = path[midIdx];
  const dLat = next.lat - prev.lat;
  const dLng = next.lng - prev.lng;
  const rad = Math.atan2(dLng, dLat);
  const bearingDeg = (rad * 180) / Math.PI;
  return { position: mid, bearingDeg };
}
