const mongoose = require('mongoose');

const ACTIVITY_CATEGORIES = [
  'National Park',
  'Wildlife',
  'Transfer',
  'Excursion',
  'Culture',
  'Beach & Leisure',
  'Flight',
  'Dining'
];

const TIME_SLOTS = ['', 'Morning', 'Afternoon', 'Evening', 'Full Day'];

const activitySchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  category: {
    type: String,
    enum: ACTIVITY_CATEGORIES,
    default: 'Excursion'
  },
  region: { type: String, trim: true, default: '' },
  duration: { type: String, trim: true, default: '' },
  defaultTimeSlot: {
    type: String,
    enum: TIME_SLOTS,
    default: ''
  },
  description: { type: String, trim: true, default: '' },
  coordinates: {
    lat: { type: Number },
    lng: { type: Number }
  },
  isPredefined: { type: Boolean, default: false },
  isCustom: { type: Boolean, default: false }
}, { timestamps: true });

activitySchema.index({ title: 1 });
activitySchema.index({ region: 1 });
activitySchema.index({ category: 1 });

const Activity = mongoose.model('Activity', activitySchema);
Activity.ACTIVITY_CATEGORIES = ACTIVITY_CATEGORIES;
Activity.TIME_SLOTS = TIME_SLOTS;

module.exports = Activity;
