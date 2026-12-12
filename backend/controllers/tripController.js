const crypto = require('crypto');
const Trip = require('../models/Trip');
const ItineraryItem = require('../models/ItineraryItem');
const DriverEvent = require('../models/DriverEvent');
const { isTemporaryGooglePhotoUrl } = require('../utils/photoHelper');

const DEFAULT_SHARE_SETTINGS = {
  template: 'brochure',
  language: 'de',
  showPrice: true,
  includeQrCode: true,
  includeMap: true,
  customMessage: ''
};

const VALID_SHARE_TEMPLATES = new Set(['brochure', 'classic']);
const VALID_SHARE_LANGUAGES = new Set(['de', 'en', 'fr']);

const sanitizeShareSettings = (raw, existing = {}) => {
  const base = {
    ...DEFAULT_SHARE_SETTINGS,
    ...(existing && typeof existing === 'object' ? existing : {})
  };
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  return {
    template: VALID_SHARE_TEMPLATES.has(raw.template) ? raw.template : base.template,
    language: VALID_SHARE_LANGUAGES.has(raw.language) ? raw.language : base.language,
    showPrice: typeof raw.showPrice === 'boolean' ? raw.showPrice : base.showPrice,
    includeQrCode: typeof raw.includeQrCode === 'boolean' ? raw.includeQrCode : base.includeQrCode,
    includeMap: typeof raw.includeMap === 'boolean' ? raw.includeMap : base.includeMap,
    customMessage: typeof raw.customMessage === 'string'
      ? raw.customMessage.trim().slice(0, 1000)
      : (base.customMessage || '')
  };
};

exports.getAllTrips = async (req, res) => {
  try {
    const trips = await Trip.find()
      .populate('client')
      .populate({
        path: 'itinerary',
        populate: [
          { path: 'hotel' }
        ]
      });
    res.json(trips);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getTripById = async (req, res) => {
  try {
    const trip = await Trip.findById(req.params.id)
      .populate('client')
      .populate({
        path: 'itinerary',
        populate: [
          { path: 'hotel' }
        ]
      });
    if (!trip) return res.status(404).json({ message: 'Trip not found' });
    res.json(trip);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const sanitizeTripData = (data) => {
  const sanitized = { ...data };
  if (!sanitized.startDate) delete sanitized.startDate;
  if (!sanitized.endDate) delete sanitized.endDate;
  if (sanitized.totalPrice === '' || sanitized.totalPrice === null || sanitized.totalPrice === undefined || isNaN(sanitized.totalPrice)) {
    delete sanitized.totalPrice;
  }
  if (!sanitized.client) {
    delete sanitized.client;
  }
  if (sanitized.flights) {
    const flights = { ...sanitized.flights };
    if (flights.arrival) {
      flights.arrival = { ...flights.arrival };
      if (!flights.arrival.date) delete flights.arrival.date;
    }
    if (flights.departure) {
      flights.departure = { ...flights.departure };
      if (!flights.departure.date) delete flights.departure.date;
    }
    if (Array.isArray(flights.domestic)) {
      flights.domestic = flights.domestic
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const cleaned = {
            from: typeof entry.from === 'string' ? entry.from.trim() : '',
            to: typeof entry.to === 'string' ? entry.to.trim() : '',
            airline: typeof entry.airline === 'string' ? entry.airline.trim() : '',
            flightNumber: typeof entry.flightNumber === 'string' ? entry.flightNumber.trim() : '',
            details: typeof entry.details === 'string' ? entry.details.trim() : ''
          };
          if (entry.date) {
            const parsedDate = new Date(entry.date);
            if (!isNaN(parsedDate.getTime())) {
              cleaned.date = parsedDate;
            }
          }
          if (entry.dayNumber !== undefined && entry.dayNumber !== null && entry.dayNumber !== '' && !isNaN(Number(entry.dayNumber))) {
            const dn = Math.max(1, Math.round(Number(entry.dayNumber)));
            cleaned.dayNumber = dn;
          }
          const hasAnyField = Boolean(
            cleaned.date || cleaned.from || cleaned.to || cleaned.airline || cleaned.flightNumber || cleaned.details
          );
          return hasAnyField ? cleaned : null;
        })
        .filter(Boolean);
    }
    sanitized.flights = flights;
  }
  if (sanitized.mealPlan !== undefined) {
    sanitized.mealPlan = typeof sanitized.mealPlan === 'string' ? sanitized.mealPlan.trim() : '';
  }
  if (sanitized.driverLogistics && typeof sanitized.driverLogistics === 'object') {
    const raw = sanitized.driverLogistics;
    const cleanedByDriver = [];
    const seenDriverIds = new Set();

    if (Array.isArray(raw.byDriver)) {
      for (const entry of raw.byDriver) {
        if (!entry || typeof entry !== 'object') continue;
        const rawId = typeof entry.driverId === 'object' && entry.driverId?._id
          ? entry.driverId._id
          : entry.driverId;
        const driverIdStr = rawId ? String(rawId) : '';
        if (!/^[a-fA-F0-9]{24}$/.test(driverIdStr) || seenDriverIds.has(driverIdStr)) continue;

        const location = typeof entry.location === 'string' ? entry.location.trim() : '';
        const gasoil = typeof entry.gasoil === 'string' ? entry.gasoil.trim() : '';
        const hotels = typeof entry.hotels === 'string' ? entry.hotels.trim() : '';

        // Only keep per-driver entries that have at least one value set
        if (!location && !gasoil && !hotels) continue;

        seenDriverIds.add(driverIdStr);
        cleanedByDriver.push({
          driverId: driverIdStr,
          location,
          gasoil,
          hotels
        });
      }
    }

    sanitized.driverLogistics = {
      location: typeof raw.location === 'string' ? raw.location.trim() : '',
      gasoil: typeof raw.gasoil === 'string' ? raw.gasoil.trim() : '',
      hotels: typeof raw.hotels === 'string' ? raw.hotels.trim() : '',
      byDriver: cleanedByDriver
    };
  }
  if (sanitized.shareSettings && typeof sanitized.shareSettings === 'object') {
    sanitized.shareSettings = sanitizeShareSettings(sanitized.shareSettings);
  }
  return sanitized;
};

const VALID_TIME_SLOTS = new Set(['', 'Morning', 'Afternoon', 'Evening', 'Full Day']);
const VALID_TRANSPORT_MODES = new Set(['car', 'flight', 'boat', 'none']);

const sanitizeActivityItems = (items) => {
  if (!Array.isArray(items)) return undefined;
  return items
    .map((entry) => {
      if (!entry) return null;
      const title = typeof entry.title === 'string' ? entry.title.trim() : '';
      if (!title) return null;
      const cleaned = {
        title,
        category: typeof entry.category === 'string' && entry.category.trim() ? entry.category.trim() : 'Excursion',
        region: typeof entry.region === 'string' ? entry.region.trim() : '',
        timeSlot: VALID_TIME_SLOTS.has(entry.timeSlot) ? entry.timeSlot : '',
        notes: typeof entry.notes === 'string' ? entry.notes.trim() : ''
      };
      const actId = typeof entry.activity === 'object' && entry.activity?._id
        ? entry.activity._id
        : entry.activity;
      if (actId && /^[a-fA-F0-9]{24}$/.test(String(actId))) {
        cleaned.activity = actId;
      }
      return cleaned;
    })
    .filter(Boolean);
};

const sanitizeItinerary = (itinerary) => {
  if (!Array.isArray(itinerary)) return [];
  return itinerary.map(item => {
    const copy = { ...item };
    delete copy._id;
    if (!copy.date) delete copy.date;
    if (!copy.hotel) delete copy.hotel;
    if (!copy.driver) delete copy.driver;
    if (typeof copy.stayGroupId === 'string') {
      copy.stayGroupId = copy.stayGroupId.trim();
      if (!copy.stayGroupId) delete copy.stayGroupId;
    } else {
      delete copy.stayGroupId;
    }
    copy.transportMode = VALID_TRANSPORT_MODES.has(copy.transportMode) ? copy.transportMode : 'car';

    if (Array.isArray(copy.activityItems)) {
      const cleanedItems = sanitizeActivityItems(copy.activityItems) || [];
      copy.activityItems = cleanedItems;
      if (cleanedItems.length > 0) {
        copy.activities = cleanedItems.map((a) => a.title).join(' • ');
      } else if (copy.activities === undefined || copy.activities === null) {
        copy.activities = '';
      }
    }

    return copy;
  });
};

exports.createTrip = async (req, res) => {
  const { itinerary, ...tripData } = req.body;
  const sanitizedTripData = sanitizeTripData(tripData);
  const trip = new Trip(sanitizedTripData);
  try {
    const newTrip = await trip.save();
    
    if (itinerary && itinerary.length > 0) {
      const sanitizedItinerary = sanitizeItinerary(itinerary);
      const itineraryDocs = sanitizedItinerary.map(item => ({
        ...item,
        trip: newTrip._id
      }));
      const insertedItems = await ItineraryItem.insertMany(itineraryDocs);
      newTrip.itinerary = insertedItems.map(item => item._id);
      await newTrip.save();
    }

    await newTrip.populate([
      { path: 'client' },
      { path: 'itinerary', populate: [{ path: 'hotel' }] }
    ]);
    res.status(201).json(newTrip);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateTrip = async (req, res) => {
  const { itinerary, ...tripData } = req.body;
  const sanitizedTripData = sanitizeTripData(tripData);
  try {
    const existingTrip = sanitizedTripData.flights !== undefined && itinerary === undefined
      ? await Trip.findById(req.params.id).select('flights')
      : null;

    let trip = await Trip.findByIdAndUpdate(req.params.id, sanitizedTripData, { new: true });
    if (!trip) return res.status(404).json({ message: 'Trip not found' });

    if (itinerary !== undefined) {
      // Remove old itinerary items for this trip
      await ItineraryItem.deleteMany({ trip: trip._id });
      
      // Insert new itinerary items
      if (itinerary.length > 0) {
        const sanitizedItinerary = sanitizeItinerary(itinerary);
        const itineraryDocs = sanitizedItinerary.map(item => ({
          ...item,
          trip: trip._id
        }));
        const insertedItems = await ItineraryItem.insertMany(itineraryDocs);
        trip.itinerary = insertedItems.map(item => item._id);
      } else {
        trip.itinerary = [];
      }
      await trip.save();
    } else if (sanitizedTripData.flights !== undefined && Array.isArray(sanitizedTripData.flights.domestic)) {
      // Keep ItineraryItem.transportMode in sync when domestic flights are added/edited/removed from Flight Manager
      const prevDomestic = Array.isArray(existingTrip?.flights?.domestic) ? existingTrip.flights.domestic : [];
      const nextDomestic = sanitizedTripData.flights.domestic;

      const prevLinkedDays = new Set(
        prevDomestic.map((f) => Number(f?.dayNumber)).filter((n) => Number.isFinite(n) && n > 0)
      );
      const nextLinkedDays = new Set(
        nextDomestic.map((f) => Number(f?.dayNumber)).filter((n) => Number.isFinite(n) && n > 0)
      );

      if (nextDomestic.length === 0) {
        // All domestic flights removed -> reset any flight-mode itinerary days back to car
        await ItineraryItem.updateMany(
          { trip: trip._id, transportMode: 'flight' },
          { $set: { transportMode: 'car' } }
        );
      } else {
        const removedDays = Array.from(prevLinkedDays).filter((n) => !nextLinkedDays.has(n));
        if (removedDays.length > 0) {
          await ItineraryItem.updateMany(
            { trip: trip._id, dayNumber: { $in: removedDays }, transportMode: 'flight' },
            { $set: { transportMode: 'car' } }
          );
        }
        const linkedDaysArr = Array.from(nextLinkedDays);
        if (linkedDaysArr.length > 0) {
          await ItineraryItem.updateMany(
            { trip: trip._id, dayNumber: { $in: linkedDaysArr } },
            { $set: { transportMode: 'flight' } }
          );
        }
      }
    }

    await trip.populate([
      { path: 'client' },
      { path: 'itinerary', populate: [{ path: 'hotel' }] }
    ]);
    res.json(trip);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.deleteTrip = async (req, res) => {
  try {
    const trip = await Trip.findByIdAndDelete(req.params.id);
    if (!trip) return res.status(404).json({ message: 'Trip not found' });
    await ItineraryItem.deleteMany({ trip: trip._id });
    res.json({ message: 'Trip deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.generateShareToken = async (req, res) => {
  try {
    const trip = await Trip.findById(req.params.id);
    if (!trip) return res.status(404).json({ message: 'Trip not found' });

    let shouldSave = false;

    // Generate a secure random token if one doesn't exist
    if (!trip.shareToken) {
      trip.shareToken = crypto.randomBytes(16).toString('hex');
      shouldSave = true;
    }

    // Persist optional client share / PDF preferences alongside the token
    if (req.body && req.body.shareSettings && typeof req.body.shareSettings === 'object') {
      const existingObj = trip.shareSettings && typeof trip.shareSettings.toObject === 'function'
        ? trip.shareSettings.toObject()
        : (trip.shareSettings || {});
      trip.shareSettings = sanitizeShareSettings(req.body.shareSettings, existingObj);
      shouldSave = true;
    }

    if (shouldSave) {
      await trip.save();
    }

    const savedSettings = trip.shareSettings && typeof trip.shareSettings.toObject === 'function'
      ? trip.shareSettings.toObject()
      : (trip.shareSettings || {});

    res.json({
      shareToken: trip.shareToken,
      shareSettings: sanitizeShareSettings(savedSettings)
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getSharedTrip = async (req, res) => {
  try {
    // Populate client, hotel, and attach scheduled driver events for this trip
    const trip = await Trip.findOne({ shareToken: req.params.token })
      .populate('client', 'name paxAdults paxChildren')
      .populate({
        path: 'itinerary',
        populate: [
          { path: 'hotel', select: 'name address city coordinates photoUrl placeId' }
        ]
      });

    if (!trip) return res.status(404).json({ message: 'Trip not found or link invalid' });

    const tripObj = trip.toObject();
    const resolvedShareSettings = sanitizeShareSettings(tripObj.shareSettings);
    tripObj.shareSettings = resolvedShareSettings;

    // Keep internal driver expense/logistics private from client share links
    delete tripObj.driverLogistics;

    // Respect agency privacy toggles for client share links
    if (resolvedShareSettings.showPrice === false) {
      delete tripObj.totalPrice;
    }

    // Sanitize any legacy expiring Google hotel photo URLs
    if (Array.isArray(tripObj.itinerary)) {
      tripObj.itinerary = tripObj.itinerary.map((day) => {
        if (day?.hotel && isTemporaryGooglePhotoUrl(day.hotel.photoUrl)) {
          return { ...day, hotel: { ...day.hotel, photoUrl: '' } };
        }
        return day;
      });
    }

    // Keep driver assignments private from client-facing shared links
    tripObj.driverEvents = [];

    res.json(tripObj);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
