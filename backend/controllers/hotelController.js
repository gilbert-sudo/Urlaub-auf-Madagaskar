const Hotel = require('../models/Hotel');
const HotelPhoto = require('../models/HotelPhoto');
const ItineraryItem = require('../models/ItineraryItem');
const {
  isTemporaryGooglePhotoUrl,
  validatePublicUrl,
  extractWebsiteOgImage,
  parseAndValidateImageDataUrl
} = require('../utils/photoHelper');

/**
 * Ensures responses never expose expired/temporary Google Places photo URLs.
 */
function sanitizeHotelOutput(doc) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (isTemporaryGooglePhotoUrl(obj.photoUrl)) {
    obj.photoUrl = '';
    obj.photoSource = '';
  }
  return obj;
}

exports.getAllHotels = async (req, res) => {
  try {
    const hotels = await Hotel.find().sort({ createdAt: -1 });

    // Calculate usage count dynamically across itinerary items
    try {
      const counts = await ItineraryItem.aggregate([
        { $match: { hotel: { $ne: null } } },
        { $group: { _id: '$hotel', count: { $sum: 1 } } }
      ]);
      const countMap = {};
      counts.forEach(c => {
        if (c._id) countMap[c._id.toString()] = c.count;
      });

      const hotelsWithStats = hotels.map(h => {
        const doc = sanitizeHotelOutput(h);
        doc.usageCount = countMap[h._id.toString()] || 0;
        return doc;
      });
      return res.json(hotelsWithStats);
    } catch (aggErr) {
      // Fallback if aggregation fails
      return res.json(hotels.map(sanitizeHotelOutput));
    }
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createHotel = async (req, res) => {
  try {
    const {
      placeId,
      name,
      location,
      city,
      address,
      coordinates,
      email,
      phone,
      standardRate,
      notes,
      rating,
      userRatingsTotal,
      website,
      photoUrl,
      isCustom
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Hotel name is required' });
    }

    // Never persist expiring Google Places photo URLs (ToS §3.2.3(b) & expiration prevention)
    let cleanPhotoUrl = photoUrl && !isTemporaryGooglePhotoUrl(photoUrl) ? photoUrl.trim() : '';
    let photoSource = cleanPhotoUrl ? 'url' : '';

    let existingHotel = null;

    // 1. Try finding by Google placeId if provided
    if (placeId) {
      existingHotel = await Hotel.findOne({ placeId });
    }

    // 2. Fallback to case-insensitive name match if placeId not found
    if (!existingHotel && name) {
      existingHotel = await Hotel.findOne({
        name: { $regex: new RegExp(`^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
    }

    if (existingHotel) {
      let hasChanges = false;
      if (placeId && !existingHotel.placeId) { existingHotel.placeId = placeId; hasChanges = true; }
      if (coordinates && coordinates.lat && coordinates.lng) {
        if (!existingHotel.coordinates || !existingHotel.coordinates.lat) {
          existingHotel.coordinates = coordinates;
          hasChanges = true;
        }
      }
      if (address && !existingHotel.address) { existingHotel.address = address; hasChanges = true; }
      if (city && !existingHotel.city) { existingHotel.city = city; hasChanges = true; }
      if (location && !existingHotel.location) { existingHotel.location = location; hasChanges = true; }
      if (rating && !existingHotel.rating) { existingHotel.rating = rating; hasChanges = true; }
      if (userRatingsTotal && !existingHotel.userRatingsTotal) { existingHotel.userRatingsTotal = userRatingsTotal; hasChanges = true; }
      if (website && !existingHotel.website) { existingHotel.website = website; hasChanges = true; }

      // Clear any legacy expired Google photo URL stored previously
      if (isTemporaryGooglePhotoUrl(existingHotel.photoUrl)) {
        existingHotel.photoUrl = '';
        existingHotel.photoSource = '';
        hasChanges = true;
      }

      if (cleanPhotoUrl && !existingHotel.photoUrl) {
        existingHotel.photoUrl = cleanPhotoUrl;
        existingHotel.photoSource = photoSource;
        existingHotel.photoUpdatedAt = new Date();
        hasChanges = true;
      } else if (!existingHotel.photoUrl && (existingHotel.website || website)) {
        const ogImage = await extractWebsiteOgImage(existingHotel.website || website, 3500);
        if (ogImage) {
          existingHotel.photoUrl = ogImage;
          existingHotel.photoSource = 'website';
          existingHotel.photoUpdatedAt = new Date();
          hasChanges = true;
        }
      }

      if (email && !existingHotel.email) { existingHotel.email = email; hasChanges = true; }
      if (phone && !existingHotel.phone) { existingHotel.phone = phone; hasChanges = true; }
      if (standardRate !== undefined && standardRate !== null && !existingHotel.standardRate) {
        existingHotel.standardRate = standardRate;
        hasChanges = true;
      }

      if (hasChanges) {
        await existingHotel.save();
      }
      return res.status(200).json(sanitizeHotelOutput(existingHotel));
    }

    // Auto-discover permanent Open Graph photo from the hotel's official website if available
    if (!cleanPhotoUrl && website) {
      const ogImage = await extractWebsiteOgImage(website, 3500);
      if (ogImage) {
        cleanPhotoUrl = ogImage;
        photoSource = 'website';
      }
    }

    // 3. Otherwise create new hotel
    const hotel = new Hotel({
      name: name.trim(),
      placeId: placeId || undefined,
      location: location || '',
      city: city || '',
      address: address || '',
      coordinates: (coordinates && coordinates.lat && coordinates.lng) ? coordinates : undefined,
      email: email || '',
      phone: phone || '',
      standardRate: standardRate ? Number(standardRate) : undefined,
      notes: notes || '',
      rating: rating || undefined,
      userRatingsTotal: userRatingsTotal || undefined,
      website: website || '',
      photoUrl: cleanPhotoUrl,
      photoSource: photoSource,
      photoUpdatedAt: cleanPhotoUrl ? new Date() : undefined,
      isCustom: Boolean(isCustom)
    });

    const newHotel = await hotel.save();
    res.status(201).json(sanitizeHotelOutput(newHotel));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateHotel = async (req, res) => {
  try {
    const updateBody = { ...req.body };
    if (updateBody.photoUrl && isTemporaryGooglePhotoUrl(updateBody.photoUrl)) {
      delete updateBody.photoUrl;
    }
    const updated = await Hotel.findByIdAndUpdate(req.params.id, updateBody, { new: true });
    if (!updated) return res.status(404).json({ message: 'Hotel not found' });
    res.json(sanitizeHotelOutput(updated));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.deleteHotel = async (req, res) => {
  try {
    const deleted = await Hotel.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Hotel not found' });
    // Remove stored binary thumbnail if any to keep MongoDB free tier lean
    await HotelPhoto.deleteOne({ hotel: req.params.id }).catch(() => {});
    res.json({ message: 'Hotel deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * Streams a hotel's permanently stored compressed thumbnail from MongoDB Atlas
 * with aggressive immutable browser caching (survives Render ephemeral redeploys, $0/month).
 */
exports.getHotelPhoto = async (req, res) => {
  try {
    const photo = await HotelPhoto.findOne({ hotel: req.params.id });
    if (!photo || !photo.data) {
      return res.status(404).json({ message: 'No uploaded photo found for this hotel' });
    }

    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('ETag', photo.etag);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');

    if (req.headers['if-none-match'] === photo.etag) {
      return res.status(304).end();
    }

    res.set('Content-Type', photo.contentType);
    res.set('Content-Length', String(photo.data.length));
    return res.send(photo.data);
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/**
 * Saves a permanent hotel photo via:
 *   - mode: 'upload'  -> compressed WebP/JPEG/PNG data URL stored in MongoDB HotelPhoto collection
 *   - mode: 'url'     -> permanent external image URL (blocks expiring Google Places URLs)
 *   - mode: 'website' -> auto-extracts public og:image / twitter:image from hotel.website
 */
exports.saveHotelPhoto = async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id);
    if (!hotel) return res.status(404).json({ message: 'Hotel not found' });

    const { mode = 'upload', imageData, photoUrl, websiteUrl } = req.body;

    if (mode === 'upload') {
      const parsed = parseAndValidateImageDataUrl(imageData);
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }

      await HotelPhoto.findOneAndUpdate(
        { hotel: hotel._id },
        {
          hotel: hotel._id,
          data: parsed.buffer,
          contentType: parsed.contentType,
          size: parsed.size,
          etag: parsed.etag
        },
        { upsert: true, returnDocument: 'after' }
      );

      const version = Date.now();
      hotel.photoUrl = `/api/hotels/${hotel._id}/photo?v=${version}`;
      hotel.photoSource = 'uploaded';
      hotel.photoUpdatedAt = new Date(version);
      await hotel.save();

      return res.json(sanitizeHotelOutput(hotel));
    }

    if (mode === 'url') {
      const rawUrl = (photoUrl || '').trim();
      if (!rawUrl) {
        return res.status(400).json({ message: 'Image URL is required' });
      }
      if (isTemporaryGooglePhotoUrl(rawUrl)) {
        return res.status(400).json({
          message: 'Temporary Google Places photo URLs expire quickly and cannot be saved. Upload the image or paste a permanent website URL instead.'
        });
      }
      const safeUrl = await validatePublicUrl(rawUrl);
      if (!safeUrl) {
        return res.status(400).json({ message: 'Please enter a valid public http:// or https:// image URL.' });
      }

      // Free up any previously uploaded binary thumbnail
      await HotelPhoto.deleteOne({ hotel: hotel._id }).catch(() => {});

      hotel.photoUrl = safeUrl.href;
      hotel.photoSource = 'url';
      hotel.photoUpdatedAt = new Date();
      await hotel.save();

      return res.json(sanitizeHotelOutput(hotel));
    }

    if (mode === 'website') {
      const targetWebsite = (websiteUrl || hotel.website || '').trim();
      if (!targetWebsite) {
        return res.status(400).json({ message: 'This hotel does not have a website URL on record.' });
      }

      const ogImage = await extractWebsiteOgImage(targetWebsite, 6000);
      if (!ogImage) {
        return res.status(404).json({
          message: 'No usable public preview photo (og:image) was found on this hotel website. You can upload a photo directly instead.'
        });
      }

      await HotelPhoto.deleteOne({ hotel: hotel._id }).catch(() => {});

      if (websiteUrl && !hotel.website) {
        hotel.website = targetWebsite;
      }
      hotel.photoUrl = ogImage;
      hotel.photoSource = 'website';
      hotel.photoUpdatedAt = new Date();
      await hotel.save();

      return res.json(sanitizeHotelOutput(hotel));
    }

    return res.status(400).json({ message: `Unsupported photo mode: ${mode}` });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/**
 * Clears a hotel's stored permanent photo (reverts to lazy Google Places preview if placeId exists, or default banner).
 */
exports.deleteHotelPhoto = async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id);
    if (!hotel) return res.status(404).json({ message: 'Hotel not found' });

    await HotelPhoto.deleteOne({ hotel: hotel._id }).catch(() => {});

    hotel.photoUrl = '';
    hotel.photoSource = '';
    hotel.photoUpdatedAt = null;
    await hotel.save();

    return res.json(sanitizeHotelOutput(hotel));
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};
