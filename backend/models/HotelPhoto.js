const mongoose = require('mongoose');

const hotelPhotoSchema = new mongoose.Schema({
  hotel: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hotel',
    required: true,
    unique: true,
    index: true
  },
  data: {
    type: Buffer,
    required: true
  },
  contentType: {
    type: String,
    required: true,
    enum: ['image/webp', 'image/jpeg', 'image/png'],
    default: 'image/webp'
  },
  size: {
    type: Number,
    required: true
  },
  etag: {
    type: String,
    required: true
  }
}, { timestamps: true });

module.exports = mongoose.model('HotelPhoto', hotelPhotoSchema);
