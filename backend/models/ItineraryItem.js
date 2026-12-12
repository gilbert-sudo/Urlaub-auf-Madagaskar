const mongoose = require('mongoose');

const itineraryActivitySchema = new mongoose.Schema({
  activity: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity' },
  title: { type: String, required: true, trim: true },
  category: { type: String, trim: true, default: 'Excursion' },
  region: { type: String, trim: true, default: '' },
  timeSlot: {
    type: String,
    enum: ['', 'Morning', 'Afternoon', 'Evening', 'Full Day'],
    default: ''
  },
  notes: { type: String, trim: true, default: '' }
}, { _id: false });

const itineraryItemSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  dayNumber: Number,
  date: Date,
  activities: String,
  activityItems: { type: [itineraryActivitySchema], default: [] },
  hotel: { type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' },
  stayGroupId: { type: String, trim: true, default: '' },
  transportMode: {
    type: String,
    enum: ['car', 'flight', 'boat', 'none'],
    default: 'car'
  },
  locationDetails: String, // For the driver's specific logistic location (e.g., Location N°3)
  coordinates: {
    lat: Number,
    lng: Number
  }
}, { timestamps: true });

module.exports = mongoose.model('ItineraryItem', itineraryItemSchema);
