const mongoose = require('mongoose');

const driverLogisticsEntrySchema = new mongoose.Schema({
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
  location: { type: String, trim: true, default: '' }, // Vehicle rental (Location de voiture)
  gasoil: { type: String, trim: true, default: '' },   // Diesel / Fuel budget
  hotels: { type: String, trim: true, default: '' }    // Driver accommodation / hotel budget
}, { _id: false });

const domesticFlightSchema = new mongoose.Schema({
  date: { type: Date },
  dayNumber: { type: Number },
  from: { type: String, trim: true, default: '' },
  to: { type: String, trim: true, default: '' },
  airline: { type: String, trim: true, default: '' },
  flightNumber: { type: String, trim: true, default: '' },
  details: { type: String, trim: true, default: '' }
});

const tripSchema = new mongoose.Schema({
  title: { type: String, required: true },
  client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
  duration: { type: Number, default: 1 }, // in days
  startDate: { type: Date },
  endDate: { type: Date },
  guestType: { type: String }, // e.g., Honeymoon
  mealPlan: { type: String, trim: true, default: '' }, // e.g., Bed & Breakfast, Half Board, Full Board, Room Only
  totalPrice: { type: Number },
  status: { type: String, enum: ['Inquiry', 'Proposal', 'Booked', 'Active', 'Completed'], default: 'Inquiry' },
  itinerary: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ItineraryItem' }],
  shareToken: { type: String, unique: true, sparse: true },
  shareSettings: {
    template: { type: String, enum: ['brochure', 'classic'], default: 'brochure' },
    language: { type: String, enum: ['de', 'en', 'fr'], default: 'de' },
    showPrice: { type: Boolean, default: true },
    includeQrCode: { type: Boolean, default: true },
    includeMap: { type: Boolean, default: true },
    customMessage: { type: String, trim: true, default: '' }
  },
  flights: {
    arrival: { date: Date, flightNumber: String, details: String },
    departure: { date: Date, flightNumber: String, details: String },
    domestic: { type: [domesticFlightSchema], default: [] }
  },
  driverLogistics: {
    location: { type: String, trim: true, default: '' },
    gasoil: { type: String, trim: true, default: '' },
    hotels: { type: String, trim: true, default: '' },
    byDriver: { type: [driverLogisticsEntrySchema], default: [] }
  },
  inclusions: [String],
  exclusions: [String],
  omittedServices: { type: [String], default: [] }
}, { timestamps: true });

module.exports = mongoose.model('Trip', tripSchema);
