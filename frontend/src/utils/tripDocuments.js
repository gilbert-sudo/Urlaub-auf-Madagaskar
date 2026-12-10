import { normalizeDayActivities } from './activityHelpers';
import {
  resolveItineraryDayKey,
  getScheduledDriversForDay,
  formatDayDriversSummary,
  getUniqueTripDrivers,
  formatDriverNameWithType,
} from './driverHelpers';

/**
 * Builds document data objects for ClientItineraryDoc, DriverItineraryDoc,
 * ReservationsDoc, and HotelVoucherDoc with live driver schedule linkage.
 */
export function buildTripDocumentsData(trip, tripEvents = [], drivers = [], options = {}) {
  if (!trip) return null;

  const { focusDriverId = null } = options;
  const uniqueDrivers = getUniqueTripDrivers(tripEvents, drivers);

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

  const formattedReservationsDoc = {
    title: `Reservation pour ${trip.client?.name || 'Client'}`,
    requests:
      trip.itinerary
        ?.filter((i) => i.hotel)
        .map((item, index) => ({
          id: index + 1,
          hotel: item.hotel.name,
          greetings: 'Bonjour,',
          instruction:
            'Pouvez-vous confirmer par retour de mail + envoyer la facture au tarif agence la réservation suivante:',
          reservations: [
            `${trip.client?.name || 'Client'} - ${(trip.client?.paxAdults || 0) + (trip.client?.paxChildren || 0)} Pax - ${
              item.date ? new Date(item.date).toLocaleDateString() : 'TBD'
            } - 1 chambre standard`,
          ],
          tags: [trip.guestType || 'Bed & Breakfast', 'Bed & Breakfast'],
        })) || [],
  };

  const formattedVoucherDoc = {
    agency: {
      name: 'Urlaub auf Madagaskar',
      address: 'Villa Sibylle\nAntananarivo',
      phone: '+261 33 12 048 92',
      email: 'kontakt@urlaub-auf-madagaskar.com',
    },
    hotel: trip.itinerary?.find((i) => i.hotel)?.hotel?.name || 'Hotel',
    paymentMode: 'Au comptant : oui',
    responsable: 'Klaus Konnerth',
    travelers: {
      names: trip.client?.name || 'Client',
      pax: (trip.client?.paxAdults || 0) + (trip.client?.paxChildren || 0),
      adults: trip.client?.paxAdults || 0,
      children: trip.client?.paxChildren || 0,
    },
    dates: {
      arrival: trip.startDate ? new Date(trip.startDate).toLocaleDateString() : 'TBD',
      departure: trip.endDate ? new Date(trip.endDate).toLocaleDateString() : 'TBD',
      nights: trip.duration || 1,
      dayUse: '',
    },
    rooms: {
      double: 1,
      twin: '',
      triple: '',
      family: '',
    },
    meals: {
      type: 'Bed & Breakfast',
      breakfast: 'OUI',
      lunch: 'NON',
      dinner: 'NON',
    },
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
