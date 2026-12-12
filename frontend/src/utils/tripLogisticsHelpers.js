import {
  resolveItineraryDayKey,
  getScheduledDriversForDay,
  getUniqueTripDrivers,
  getDriverType,
} from './driverHelpers';
import { resolveDayTransportMode } from './flightHelpers';

export const MEAL_PLAN_OPTIONS = [
  {
    id: 'Bed & Breakfast',
    label: 'Bed & Breakfast',
    shortLabel: 'B&B',
    description: 'Breakfast included',
    meals: { breakfast: 'OUI', lunch: 'NON', dinner: 'NON' },
  },
  {
    id: 'Half Board',
    label: 'Half Board',
    shortLabel: 'HB',
    description: 'Breakfast & dinner included',
    meals: { breakfast: 'OUI', lunch: 'NON', dinner: 'OUI' },
  },
  {
    id: 'Full Board',
    label: 'Full Board',
    shortLabel: 'FB',
    description: 'All meals included',
    meals: { breakfast: 'OUI', lunch: 'OUI', dinner: 'OUI' },
  },
  {
    id: 'Room Only',
    label: 'Room Only',
    shortLabel: 'RO',
    description: 'Accommodation only',
    meals: { breakfast: 'NON', lunch: 'NON', dinner: 'NON' },
  },
  {
    id: 'All Inclusive',
    label: 'All Inclusive',
    shortLabel: 'AI',
    description: 'All meals & drinks included',
    meals: { breakfast: 'OUI', lunch: 'OUI', dinner: 'OUI' },
  },
];

export const MEAL_PLAN_PRESET_IDS = new Set(MEAL_PLAN_OPTIONS.map((opt) => opt.id));

/**
 * Resolves the active meal plan for a trip:
 * 1. Explicit trip.mealPlan if set
 * 2. Smart inference from trip.inclusions for legacy trips
 * 3. Default 'Bed & Breakfast'
 */
export function resolveTripMealPlan(trip) {
  if (trip && typeof trip.mealPlan === 'string' && trip.mealPlan.trim()) {
    return trip.mealPlan.trim();
  }

  const inclusions = Array.isArray(trip?.inclusions) ? trip.inclusions : [];
  const joined = inclusions
    .filter((item) => typeof item === 'string')
    .map((item) => item.toLowerCase())
    .join(' | ');

  if (joined) {
    if (joined.includes('all inclusive') || joined.includes('tout compris')) {
      return 'All Inclusive';
    }
    if (
      joined.includes('full board') ||
      joined.includes('vollpension') ||
      joined.includes('pension complète') ||
      joined.includes('pension complete')
    ) {
      return 'Full Board';
    }
    if (
      joined.includes('half board') ||
      joined.includes('halbpension') ||
      joined.includes('demi-pension') ||
      joined.includes('demi pension')
    ) {
      return 'Half Board';
    }
    if (
      joined.includes('breakfast') ||
      joined.includes('frühstück') ||
      joined.includes('fruhstuck') ||
      joined.includes('petit déjeuner') ||
      joined.includes('petit dejeuner')
    ) {
      return 'Bed & Breakfast';
    }
  }

  return 'Bed & Breakfast';
}

/**
 * Maps a meal plan label (English, French, German, or custom) to structured
 * OUI / NON flags for the Hotel Voucher ("Bon d'échange") document.
 */
export function getMealPlanFlags(mealPlanText) {
  const label = typeof mealPlanText === 'string' && mealPlanText.trim()
    ? mealPlanText.trim()
    : 'Bed & Breakfast';
  const lower = label.toLowerCase();

  if (
    lower === 'room only' ||
    lower === 'ro' ||
    lower.includes('chambre seule') ||
    lower.includes('logement seul') ||
    lower.includes('nur übernachtung') ||
    lower.includes('ohne verpflegung')
  ) {
    return { type: label, breakfast: 'NON', lunch: 'NON', dinner: 'NON' };
  }

  if (
    lower.includes('all inclusive') ||
    lower === 'ai' ||
    lower.includes('tout compris') ||
    lower.includes('full board') ||
    lower === 'fb' ||
    lower.includes('pension complète') ||
    lower.includes('pension complete') ||
    lower.includes('vollpension')
  ) {
    return { type: label, breakfast: 'OUI', lunch: 'OUI', dinner: 'OUI' };
  }

  if (
    lower.includes('half board') ||
    lower === 'hb' ||
    lower.includes('demi-pension') ||
    lower.includes('demi pension') ||
    lower.includes('halbpension')
  ) {
    return { type: label, breakfast: 'OUI', lunch: 'NON', dinner: 'OUI' };
  }

  // Bed & Breakfast or custom default
  return { type: label, breakfast: 'OUI', lunch: 'NON', dinner: 'NON' };
}

/**
 * Resolves the driver logistics fields (Location, Gasoil, Hotels) for either the
 * full tour (focusDriverId = null) or a specific focused driver.
 * Falls back to full-tour values when a driver does not have a custom override yet.
 */
export function getDriverLogisticsForScope(trip, focusDriverId = null) {
  const root = trip?.driverLogistics || {};
  const globalEntry = {
    location: typeof root.location === 'string' ? root.location.trim() : '',
    gasoil: typeof root.gasoil === 'string' ? root.gasoil.trim() : '',
    hotels: typeof root.hotels === 'string' ? root.hotels.trim() : '',
  };
  const hasGlobal = Boolean(globalEntry.location || globalEntry.gasoil || globalEntry.hotels);

  if (focusDriverId) {
    const byDriver = Array.isArray(root.byDriver) ? root.byDriver : [];
    const match = byDriver.find((entry) => {
      const id = typeof entry?.driverId === 'object' ? entry.driverId?._id : entry?.driverId;
      return id && String(id) === String(focusDriverId);
    });

    if (match) {
      const driverEntry = {
        location: typeof match.location === 'string' ? match.location.trim() : '',
        gasoil: typeof match.gasoil === 'string' ? match.gasoil.trim() : '',
        hotels: typeof match.hotels === 'string' ? match.hotels.trim() : '',
      };
      if (driverEntry.location || driverEntry.gasoil || driverEntry.hotels) {
        return { ...driverEntry, source: 'driver' };
      }
    }

    if (hasGlobal) {
      return { ...globalEntry, source: 'inherited' };
    }
    return { location: '', gasoil: '', hotels: '', source: 'empty' };
  }

  return {
    ...globalEntry,
    source: hasGlobal ? 'global' : 'empty',
  };
}

/**
 * Checks whether a specific driver has a dedicated override stored in trip.driverLogistics.byDriver.
 */
export function hasDriverSpecificLogistics(trip, driverId) {
  if (!driverId) return false;
  const byDriver = Array.isArray(trip?.driverLogistics?.byDriver) ? trip.driverLogistics.byDriver : [];
  return byDriver.some((entry) => {
    const id = typeof entry?.driverId === 'object' ? entry.driverId?._id : entry?.driverId;
    if (!id || String(id) !== String(driverId)) return false;
    return Boolean(
      (entry.location && entry.location.trim()) ||
      (entry.gasoil && entry.gasoil.trim()) ||
      (entry.hotels && entry.hotels.trim())
    );
  });
}

/**
 * Builds the full driverLogistics object ready to PUT to /api/trips/:id without
 * clobbering unrelated global or per-driver entries.
 */
export function buildUpdatedDriverLogisticsPayload(currentLogistics = {}, focusDriverId = null, values = {}) {
  const existing = currentLogistics && typeof currentLogistics === 'object' ? currentLogistics : {};
  const existingByDriver = Array.isArray(existing.byDriver)
    ? existing.byDriver
        .map((entry) => {
          const id = typeof entry?.driverId === 'object' ? entry.driverId?._id : entry?.driverId;
          if (!id) return null;
          return {
            driverId: String(id),
            location: typeof entry.location === 'string' ? entry.location.trim() : '',
            gasoil: typeof entry.gasoil === 'string' ? entry.gasoil.trim() : '',
            hotels: typeof entry.hotels === 'string' ? entry.hotels.trim() : '',
          };
        })
        .filter((entry) => entry && (entry.location || entry.gasoil || entry.hotels))
    : [];

  const nextLocation = typeof values.location === 'string' ? values.location.trim() : '';
  const nextGasoil = typeof values.gasoil === 'string' ? values.gasoil.trim() : '';
  const nextHotels = typeof values.hotels === 'string' ? values.hotels.trim() : '';

  if (!focusDriverId) {
    return {
      location: nextLocation,
      gasoil: nextGasoil,
      hotels: nextHotels,
      byDriver: existingByDriver,
    };
  }

  const targetId = String(focusDriverId);
  const filtered = existingByDriver.filter((entry) => entry.driverId !== targetId);

  if (nextLocation || nextGasoil || nextHotels) {
    filtered.push({
      driverId: targetId,
      location: nextLocation,
      gasoil: nextGasoil,
      hotels: nextHotels,
    });
  }

  return {
    location: typeof existing.location === 'string' ? existing.location.trim() : '',
    gasoil: typeof existing.gasoil === 'string' ? existing.gasoil.trim() : '',
    hotels: typeof existing.hotels === 'string' ? existing.hotels.trim() : '',
    byDriver: filtered,
  };
}

/**
 * Computes smart auto-fill suggestions for vehicle rental days (Location) and
 * accommodation nights (Hotels) from the trip's live itinerary & driver schedule.
 */
export function computeLogisticsSuggestions(trip, tripEvents = [], drivers = [], focusDriverId = null) {
  const itinerary = Array.isArray(trip?.itinerary) ? trip.itinerary : [];
  const uniqueDrivers = getUniqueTripDrivers(tripEvents, drivers);
  const focusedEntry = focusDriverId
    ? uniqueDrivers.find((d) => String(d.driver?._id) === String(focusDriverId))
    : null;

  let rentalDays = 0;
  let hotelNights = 0;

  if (itinerary.length > 0) {
    let normalDriverDays = 0;
    let explicitLocationDays = 0;
    let roadTransportDays = 0;
    const domesticFlights = Array.isArray(trip?.flights?.domestic) ? trip.flights.domestic : [];

    itinerary.forEach((item, idx) => {
      const dayKey = resolveItineraryDayKey(item, idx, trip?.startDate);
      const dayMatches = getScheduledDriversForDay(dayKey, tripEvents, drivers);
      const dayMode = resolveDayTransportMode(item, domesticFlights);

      if (focusedEntry) {
        const coversDay = dayMatches.some(
          (m) => String(m.driver?._id) === String(focusedEntry.driver?._id)
        );
        if (!coversDay) return;

        if (getDriverType(focusedEntry.driver) !== 'Transfer') {
          normalDriverDays += 1;
        }
        if (item.hotel) {
          hotelNights += 1;
        }
      } else {
        if (dayMode === 'car') {
          roadTransportDays += 1;
        }
        if (dayMatches.some((m) => m.driverType === 'Normal')) {
          normalDriverDays += 1;
        }
        if (typeof item.locationDetails === 'string' && /location/i.test(item.locationDetails)) {
          explicitLocationDays += 1;
        }
        if (item.hotel) {
          hotelNights += 1;
        }
      }
    });

    if (focusedEntry) {
      rentalDays = normalDriverDays > 0 ? normalDriverDays : focusedEntry.totalDays;
    } else if (normalDriverDays > 0) {
      rentalDays = normalDriverDays;
    } else if (explicitLocationDays > 0) {
      rentalDays = explicitLocationDays;
    } else {
      rentalDays = roadTransportDays > 0 ? roadTransportDays : itinerary.length;
    }
  } else if (focusedEntry) {
    rentalDays = focusedEntry.totalDays;
  } else if (trip?.duration) {
    rentalDays = Number(trip.duration) || 0;
  }

  return {
    rentalDays,
    hotelNights,
    location: rentalDays > 0 ? `${rentalDays} ${rentalDays > 1 ? 'jours' : 'jour'}` : '',
    hotels: hotelNights > 0 ? `${hotelNights} ${hotelNights > 1 ? 'nuits' : 'nuit'}` : '',
  };
}
