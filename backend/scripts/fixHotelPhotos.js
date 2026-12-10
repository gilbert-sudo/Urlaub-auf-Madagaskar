/**
 * One-time / repeatable maintenance script:
 * 1. Removes expired temporary Google Places photo URLs (PhotoService.GetPhoto) from Hotel docs
 *    (keeping permanent placeId intact for ToS-compliant lazy on-demand fallback).
 * 2. For hotels with an official website and no permanent photo, attempts to extract
 *    a verified permanent Open Graph image (og:image / twitter:image).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Hotel = require('../models/Hotel');
const { isTemporaryGooglePhotoUrl, extractWebsiteOgImage } = require('../utils/photoHelper');

async function run() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    const hotels = await Hotel.find();
    console.log(`Inspecting ${hotels.length} hotels...`);

    let clearedExpired = 0;
    let fetchedFromWebsite = 0;
    let keptPermanent = 0;
    let awaitingPhoto = 0;

    for (const hotel of hotels) {
      let dirty = false;

      if (
        (hotel.photoUrl && isTemporaryGooglePhotoUrl(hotel.photoUrl)) ||
        (hotel.photoSource === 'website' && /(?:^|[/_-])logo(?:[/_.-]|$)/i.test((hotel.photoUrl || '').split('?')[0]))
      ) {
        hotel.photoUrl = '';
        hotel.photoSource = '';
        hotel.photoUpdatedAt = null;
        clearedExpired++;
        dirty = true;
        console.log(`  [CLEARED INVALID/EXPIRED URL] ${hotel.name}`);
      } else if (hotel.photoUrl && hotel.photoUrl.trim()) {
        if (!hotel.photoSource) {
          hotel.photoSource = hotel.photoUrl.startsWith('/api/hotels/') ? 'uploaded' : 'url';
          dirty = true;
        }
        keptPermanent++;
        if (dirty) await hotel.save();
        continue;
      }

      // If no permanent photo yet and hotel has a website, try extracting a verified og:image
      if (!hotel.photoUrl && hotel.website) {
        const ogImage = await extractWebsiteOgImage(hotel.website, 6000);
        if (ogImage) {
          hotel.photoUrl = ogImage;
          hotel.photoSource = 'website';
          hotel.photoUpdatedAt = new Date();
          fetchedFromWebsite++;
          dirty = true;
          console.log(`  [WEBSITE OG:IMAGE FOUND]     ${hotel.name} -> ${ogImage}`);
        } else {
          awaitingPhoto++;
          console.log(`  [NO WEBSITE OG:IMAGE]        ${hotel.name} (${hotel.website}) -> will use lazy placeId fallback`);
        }
      } else if (!hotel.photoUrl) {
        awaitingPhoto++;
      }

      if (dirty) {
        await hotel.save();
      }
    }

    console.log('\n--- Summary ---');
    console.log(`Total hotels inspected:       ${hotels.length}`);
    console.log(`Expired Google URLs cleared:  ${clearedExpired}`);
    console.log(`Permanent website og:images:  ${fetchedFromWebsite}`);
    console.log(`Already permanent:            ${keptPermanent}`);
    console.log(`Lazy placeId / fallback only: ${awaitingPhoto}`);
    process.exit(0);
  } catch (err) {
    console.error('Failed to process hotel photos:', err);
    process.exit(1);
  }
}

run();
