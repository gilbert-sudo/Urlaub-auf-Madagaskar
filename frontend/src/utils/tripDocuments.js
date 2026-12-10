import { normalizeDayActivities } from './activityHelpers';
import {
  resolveItineraryDayKey,
  getScheduledDriversForDay,
  formatDayDriversSummary,
  getUniqueTripDrivers,
  formatDriverNameWithType,
} from './driverHelpers';
import {
  groupItineraryStays,
  parseDayKeyLocal
} from './itineraryStayHelpers';
import {
  resolveTripMealPlan,
  getMealPlanFlags,
  getDriverLogisticsForScope,
} from './tripLogisticsHelpers';

/**
 * Builds document data objects for ClientItineraryDoc, DriverItineraryDoc,
 * ReservationsDoc, and HotelVoucherDoc with live driver schedule linkage.
 */
export function buildTripDocumentsData(trip, tripEvents = [], drivers = [], options = {}) {
  if (!trip) return null;

  const {
    focusDriverId = null,
    draftMealPlan = null,
    draftDriverLogistics = null,
  } = options;
  const uniqueDrivers = getUniqueTripDrivers(tripEvents, drivers);
  const resolvedMealPlan = (typeof draftMealPlan === 'string' && draftMealPlan.trim())
    ? draftMealPlan.trim()
    : resolveTripMealPlan(trip);
  const mealFlags = getMealPlanFlags(resolvedMealPlan);
  const resolvedLogistics = draftDriverLogistics
    ? {
        location: typeof draftDriverLogistics.location === 'string' ? draftDriverLogistics.location.trim() : '',
        gasoil: typeof draftDriverLogistics.gasoil === 'string' ? draftDriverLogistics.gasoil.trim() : '',
        hotels: typeof draftDriverLogistics.hotels === 'string' ? draftDriverLogistics.hotels.trim() : '',
      }
    : getDriverLogisticsForScope(trip, focusDriverId);

  // Separate primary/normal tour leaders from transfer/hotelbetreuung for clean document headers
  const normalDrivers = uniqueDrivers.filter((d) => d.driverType === 'Normal');
  const tourLeaderNames = (normalDrivers.length > 0 ? normalDrivers : uniqueDrivers)
    .map((d) => d.driver?.name)
    .filter(Boolean);
  const allDriverLabels = uniqueDrivers
    .map((d) => formatDriverNameWithType(d.driver))
    .filter(Boolean);

  const focusedDriverEntry = focusDriverId
    ? uniqueDrivers.find((d) => String(d.driver?._id) === String(focusDriverId))
    : null;

  const baseItineraryRows = (trip.itinerary || []).map((item, idx) => {
    const dayKey = resolveItineraryDayKey(item, idx, trip.startDate);
    const dayMatches = getScheduledDriversForDay(dayKey, tripEvents, drivers);
    const scheduledDriverText = formatDayDriversSummary(dayMatches, '');
    const isFocusedDriverDay = focusedDriverEntry
      ? dayMatches.some((m) => String(m.driver?._id) === String(focusedDriverEntry.driver?._id))
      : true;

    return {
      id: item.dayNumber || idx + 1,
      dayKey,
      date: item.date ? new Date(item.date).toLocaleDateString() : '',
      activity: item.activities || '',
      activityItems: normalizeDayActivities(item),
      hotel: item.hotel?.name || 'N/A',
      locationDetails: item.locationDetails || '',
      dayMatches,
      scheduledDriverText,
      isFocusedDriverDay,
    };
  });

  const flights = [
    trip.flights?.arrival?.date
      ? {
          id: 1,
          date: new Date(trip.flights.arrival.date).toLocaleDateString(),
          route: 'Ankunft',
          flightNo: trip.flights.arrival.flightNumber,
          details: trip.flights.arrival.details,
        }
      : null,
    trip.flights?.departure?.date
      ? {
          id: 2,
          date: new Date(trip.flights.departure.date).toLocaleDateString(),
          route: 'Rückflug',
          flightNo: trip.flights.departure.flightNumber,
          details: trip.flights.departure.details,
        }
      : null,
  ].filter(Boolean);

  const formattedClientDoc = {
    agency: 'Urlaub auf Madagaskar',
    client: trip.client?.name || 'Client',
    tourLeader: tourLeaderNames.length > 0 ? tourLeaderNames.join(', ') : 'TBD',
    driver: allDriverLabels.length > 0 ? allDriverLabels.join(', ') : 'TBD',
    duration: `${trip.duration} Tage`,
    guests: `${(trip.client?.paxAdults || 0) + (trip.client?.paxChildren || 0)} (${trip.guestType || 'Standard'})`,
    mealPlan: resolvedMealPlan,
    price: trip.totalPrice !== undefined && trip.totalPrice !== null ? `${trip.totalPrice} €` : 'Auf Anfrage',
    itinerary: baseItineraryRows.map((row) => ({
      ...row,
      driver: row.scheduledDriverText || 'TBD',
    })),
    flights,
    inclusions: trip.inclusions || [],
    exclusions: trip.exclusions || [],
  };

  const driverDocRows = focusedDriverEntry
    ? baseItineraryRows.filter((row) => row.isFocusedDriverDay)
    : baseItineraryRows;

  const formattedDriverDoc = {
    ...formattedClientDoc,
    tourLeader: focusedDriverEntry
      ? focusedDriverEntry.driver?.name || formattedClientDoc.tourLeader
      : formattedClientDoc.tourLeader,
    driver: focusedDriverEntry
      ? formatDriverNameWithType(focusedDriverEntry.driver)
      : formattedClientDoc.driver,
    betreuung: 'Deutschsprachige Betreuung',
    mealPlan: resolvedMealPlan,
    logistics: {
      location: resolvedLogistics.location,
      gasoil: resolvedLogistics.gasoil,
      hotels: resolvedLogistics.hotels,
    },
    itinerary: (driverDocRows.length > 0 ? driverDocRows : baseItineraryRows).map((row) => {
      const driverPart = row.scheduledDriverText;
      const locPart = row.locationDetails;
      let combined = 'Unassigned';
      if (driverPart && locPart && locPart.toLowerCase() !== driverPart.toLowerCase()) {
        combined = `${driverPart} — ${locPart}`;
      } else if (driverPart) {
        combined = driverPart;
      } else if (locPart) {
        combined = locPart;
      }
      return {
        ...row,
        driver: combined,
      };
    }),
  };

  // Group consecutive nights at the same hotel for clean Reservations & Hotel Voucher documents
  const hotelStays = groupItineraryStays(trip.itinerary || [], [], {
    tripStartDate: trip.startDate,
    allowFallbackDate: true,
  }).filter((stay) => Boolean(stay.hotelName));

  const paxCount = (trip.client?.paxAdults || 0) + (trip.client?.paxChildren || 0);
  const clientLabel = trip.client?.name || 'Client';

  const formatDocDayKey = (dayKey) => {
    const dt = parseDayKeyLocal(dayKey);
    return dt ? dt.toLocaleDateString() : 'TBD';
  };

  // Merge non-consecutive stays at the same hotel (e.g. Day 1 & Day 9 at Relais des Plateaux) into one request card
  const reservationByHotelMap = new Map();
  hotelStays.forEach((stay) => {
    const hotelKey = stay.hotelId || stay.hotelName.toLowerCase();
    const dateRangeLine = stay.hasDate
      ? (stay.isMultiDay
          ? `${formatDocDayKey(stay.startKey)} au ${formatDocDayKey(stay.checkoutKey)} (${stay.dayCount} nuits)`
          : `${formatDocDayKey(stay.startKey)} (1 nuit)`)
      : 'TBD';
    const reservationLine = `${clientLabel} - ${paxCount} Pax - ${dateRangeLine} - 1 chambre standard`;

    if (!reservationByHotelMap.has(hotelKey)) {
      const reservationTags = [];
      const addUniqueTag = (val) => {
        if (!val || typeof val !== 'string') return;
        const trimmed = val.trim();
        if (!trimmed) return;
        if (!reservationTags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
          reservationTags.push(trimmed);
        }
      };
      if (trip.guestType && trip.guestType.toLowerCase() !== 'standard') {
        addUniqueTag(trip.guestType);
      }
      addUniqueTag(resolvedMealPlan);

      reservationByHotelMap.set(hotelKey, {
        id: reservationByHotelMap.size + 1,
        hotel: stay.hotelName,
        greetings: 'Bonjour,',
        instruction:
          'Pouvez-vous confirmer par retour de mail + envoyer la facture au tarif agence la réservation suivante:',
        reservations: [reservationLine],
        tags: reservationTags,
      });
    } else {
      reservationByHotelMap.get(hotelKey).reservations.push(reservationLine);
    }
  });

  const formattedReservationsDoc = {
    title: `Reservation pour ${clientLabel}`,
    requests: Array.from(reservationByHotelMap.values()),
  };

  const primaryHotelStay = hotelStays[0] || null;
  const voucherArrival = primaryHotelStay?.hasDate
    ? formatDocDayKey(primaryHotelStay.startKey)
    : (trip.startDate ? new Date(trip.startDate).toLocaleDateString() : 'TBD');
  const voucherDeparture = primaryHotelStay?.hasDate
    ? formatDocDayKey(primaryHotelStay.checkoutKey)
    : (trip.endDate ? new Date(trip.endDate).toLocaleDateString() : 'TBD');
  const voucherNights = primaryHotelStay
    ? primaryHotelStay.dayCount
    : (trip.duration || 1);

  const formattedVoucherDoc = {
    agency: {
      name: 'Urlaub auf Madagaskar',
      address: 'Villa Sibylle\nAntananarivo',
      phone: '+261 33 12 048 92',
      email: 'kontakt@urlaub-auf-madagaskar.com',
    },
    hotel: primaryHotelStay?.hotelName || trip.itinerary?.find((i) => i.hotel)?.hotel?.name || 'Hotel',
    paymentMode: 'Au comptant : oui',
    responsable: 'Klaus Konnerth',
    travelers: {
      names: clientLabel,
      pax: paxCount,
      adults: trip.client?.paxAdults || 0,
      children: trip.client?.paxChildren || 0,
    },
    dates: {
      arrival: voucherArrival,
      departure: voucherDeparture,
      nights: voucherNights,
      dayUse: '',
    },
    rooms: {
      double: 1,
      twin: '',
      triple: '',
      family: '',
    },
    meals: mealFlags,
    particularities: trip.guestType || '',
    signatures: {
      director: 'Klaus Konnerth',
      guide: tourLeaderNames.length > 0 ? tourLeaderNames.join(', ') : 'TBD',
      driver: allDriverLabels.length > 0 ? allDriverLabels.join(', ') : 'TBD',
    },
  };

  return {
    uniqueDrivers,
    formattedClientDoc,
    formattedDriverDoc,
    formattedReservationsDoc,
    formattedVoucherDoc,
  };
}
