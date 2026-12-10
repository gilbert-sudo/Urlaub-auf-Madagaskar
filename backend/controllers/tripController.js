const crypto = require('crypto');
const Trip = require('../models/Trip');
const ItineraryItem = require('../models/ItineraryItem');
const DriverEvent = require('../models/DriverEvent');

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
  return sanitized;
};

const VALID_TIME_SLOTS = new Set(['', 'Morning', 'Afternoon', 'Evening', 'Full Day']);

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
    
    // Generate a secure random token if one doesn't exist
    if (!trip.shareToken) {
      trip.shareToken = crypto.randomBytes(16).toString('hex');
      await trip.save();
    }
    
    res.json({ shareToken: trip.shareToken });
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
          { path: 'hotel', select: 'name address city coordinates photoData photoMimeType photoUrl placeId' }
        ]
      });
      
    if (!trip) return res.status(404).json({ message: 'Trip not found or link invalid' });

    const driverEvents = await DriverEvent.find({ tripId: trip._id })
      .populate('driverId', 'name avatar driverType vehicleType languages')
      .sort({ start: 1 });

    const tripObj = trip.toObject();
    delete tripObj.driverLogistics; // Keep internal driver expense/logistics private from client share links
    tripObj.driverEvents = driverEvents;
    
    res.json(tripObj);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
