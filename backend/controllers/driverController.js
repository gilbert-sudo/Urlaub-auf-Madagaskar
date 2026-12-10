const Driver = require('../models/Driver');

const VALID_DRIVER_TYPES = new Set(['Normal', 'Transfer', 'Hotelbetreuung']);

const normalizeDriverPayload = (body = {}, { requireType = false } = {}) => {
  const payload = { ...body };

  if (payload.driverType !== undefined) {
    const cleanedType = String(payload.driverType).trim();
    if (!VALID_DRIVER_TYPES.has(cleanedType)) {
      const err = new Error('Invalid driverType. Must be Normal, Transfer, or Hotelbetreuung.');
      err.statusCode = 400;
      throw err;
    }
    payload.driverType = cleanedType;
  } else if (requireType) {
    const err = new Error('Driver type is required (Normal, Transfer, or Hotelbetreuung).');
    err.statusCode = 400;
    throw err;
  }

  if (Array.isArray(payload.languages)) {
    payload.languages = [...new Set(payload.languages.map(l => String(l).trim()).filter(Boolean))];
  }

  return payload;
};

exports.getAllDrivers = async (req, res) => {
  try {
    const filter = {};
    if (req.query.driverType && VALID_DRIVER_TYPES.has(req.query.driverType)) {
      filter.driverType = req.query.driverType;
    }
    const drivers = await Driver.find(filter);
    res.json(drivers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getDriverById = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ message: 'Driver not found' });
    res.json(driver);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createDriver = async (req, res) => {
  try {
    const payload = normalizeDriverPayload(req.body, { requireType: true });
    const driver = new Driver(payload);
    const newDriver = await driver.save();
    res.status(201).json(newDriver);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message });
  }
};

exports.updateDriver = async (req, res) => {
  try {
    const payload = normalizeDriverPayload(req.body, { requireType: false });
    const driver = await Driver.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    if (!driver) return res.status(404).json({ message: 'Driver not found' });
    res.json(driver);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message });
  }
};

exports.deleteDriver = async (req, res) => {
  try {
    const driver = await Driver.findByIdAndDelete(req.params.id);
    if (!driver) return res.status(404).json({ message: 'Driver not found' });
    res.json({ message: 'Driver deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
