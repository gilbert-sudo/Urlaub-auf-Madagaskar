const mongoose = require('mongoose');

const DRIVER_TYPES = ['Normal', 'Transfer', 'Hotelbetreuung'];

const driverSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  driverType: {
    type: String,
    enum: DRIVER_TYPES,
    default: 'Normal',
    required: true
  },
  email: { type: String, trim: true },
  phone: { type: String, trim: true },
  languages: [String], // e.g., ['French', 'Malagasy', 'German', 'English']
  vehicleType: { type: String, trim: true },
  status: { type: String, enum: ['Available', 'On Trip', 'Leave'], default: 'Available' },
  avatar: { type: String, default: '' }
}, { timestamps: true });

driverSchema.statics.DRIVER_TYPES = DRIVER_TYPES;

module.exports = mongoose.model('Driver', driverSchema);
