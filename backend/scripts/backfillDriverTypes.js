require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const Driver = require('../models/Driver');

async function backfillDriverTypes() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    const drivers = await Driver.collection.find().toArray();
    let updatedCount = 0;

    for (const driver of drivers) {
      if (!driver.driverType) {
        const lowerName = (driver.name || '').trim().toLowerCase();
        let inferredType = 'Normal';
        if (lowerName === 'transfer') {
          inferredType = 'Transfer';
        } else if (lowerName === 'hotelbetreuung') {
          inferredType = 'Hotelbetreuung';
        }

        await Driver.collection.updateOne(
          { _id: driver._id },
          { $set: { driverType: inferredType } }
        );
        console.log(`Updated driver "${driver.name}" (${driver._id}) -> driverType: ${inferredType}`);
        updatedCount++;
      }
    }

    console.log(`Backfill complete. Updated ${updatedCount} of ${drivers.length} driver(s).`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Backfill failed:', err);
    process.exit(1);
  }
}

backfillDriverTypes();
