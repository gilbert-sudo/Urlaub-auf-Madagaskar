const Activity = require('../models/Activity');
const ItineraryItem = require('../models/ItineraryItem');
const DEFAULT_MADAGASCAR_ACTIVITIES = require('../utils/defaultActivities');

let seedInFlightPromise = null;

/**
 * Ensures the Activity collection is pre-populated with Madagascar essentials
 * the very first time it is queried (idempotent & concurrency-safe).
 */
async function ensureDefaultActivitiesSeeded() {
  if (seedInFlightPromise) {
    return seedInFlightPromise;
  }

  seedInFlightPromise = (async () => {
    const count = await Activity.countDocuments();
    if (count === 0) {
      await Activity.insertMany(DEFAULT_MADAGASCAR_ACTIVITIES);
    }
  })().finally(() => {
    seedInFlightPromise = null;
  });

  return seedInFlightPromise;
}

exports.getAllActivities = async (req, res) => {
  try {
    await ensureDefaultActivitiesSeeded();

    const activities = await Activity.find().sort({ isCustom: -1, title: 1 });

    try {
      const counts = await ItineraryItem.aggregate([
        { $unwind: '$activityItems' },
        { $match: { 'activityItems.activity': { $ne: null } } },
        { $group: { _id: '$activityItems.activity', count: { $sum: 1 } } }
      ]);

      const countMap = {};
      counts.forEach((c) => {
        if (c._id) countMap[c._id.toString()] = c.count;
      });

      const withStats = activities
        .map((a) => {
          const obj = a.toObject();
          obj.usageCount = countMap[a._id.toString()] || 0;
          return obj;
        })
        .sort((a, b) => {
          if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
          if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
          return (a.title || '').localeCompare(b.title || '');
        });

      return res.json(withStats);
    } catch (aggErr) {
      return res.json(activities);
    }
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.createActivity = async (req, res) => {
  try {
    const {
      title,
      category,
      region,
      duration,
      defaultTimeSlot,
      description,
      coordinates
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Activity title is required' });
    }

    const cleanTitle = title.trim();
    const escaped = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await Activity.findOne({
      title: { $regex: new RegExp(`^${escaped}$`, 'i') }
    });

    if (existing) {
      let hasChanges = false;
      if (category && Activity.ACTIVITY_CATEGORIES.includes(category) && !existing.category) {
        existing.category = category;
        hasChanges = true;
      }
      if (region && !existing.region) { existing.region = region.trim(); hasChanges = true; }
      if (duration && !existing.duration) { existing.duration = duration.trim(); hasChanges = true; }
      if (defaultTimeSlot && !existing.defaultTimeSlot) { existing.defaultTimeSlot = defaultTimeSlot; hasChanges = true; }
      if (description && !existing.description) { existing.description = description.trim(); hasChanges = true; }
      if (coordinates && !isNaN(Number(coordinates.lat)) && !isNaN(Number(coordinates.lng))) {
        if (!existing.coordinates || existing.coordinates.lat === undefined) {
          existing.coordinates = { lat: Number(coordinates.lat), lng: Number(coordinates.lng) };
          hasChanges = true;
        }
      }
      if (hasChanges) {
        await existing.save();
      }
      return res.status(200).json({ ...existing.toObject(), usageCount: 0 });
    }

    const validCategory = Activity.ACTIVITY_CATEGORIES.includes(category) ? category : 'Excursion';
    const validTimeSlot = Activity.TIME_SLOTS.includes(defaultTimeSlot) ? defaultTimeSlot : '';
    const hasCoords = coordinates && coordinates.lat !== '' && coordinates.lng !== '' && !isNaN(Number(coordinates.lat)) && !isNaN(Number(coordinates.lng));

    const activity = new Activity({
      title: cleanTitle,
      category: validCategory,
      region: (region || '').trim(),
      duration: (duration || '').trim(),
      defaultTimeSlot: validTimeSlot,
      description: (description || '').trim(),
      coordinates: hasCoords ? { lat: Number(coordinates.lat), lng: Number(coordinates.lng) } : undefined,
      isPredefined: false,
      isCustom: true
    });

    const saved = await activity.save();
    res.status(201).json({ ...saved.toObject(), usageCount: 0 });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.updateActivity = async (req, res) => {
  try {
    const {
      title,
      category,
      region,
      duration,
      defaultTimeSlot,
      description,
      coordinates
    } = req.body;

    const updateBody = {};
    if (title !== undefined) {
      if (!title.trim()) {
        return res.status(400).json({ message: 'Activity title cannot be empty' });
      }
      updateBody.title = title.trim();
    }
    if (category !== undefined && Activity.ACTIVITY_CATEGORIES.includes(category)) {
      updateBody.category = category;
    }
    if (region !== undefined) updateBody.region = String(region).trim();
    if (duration !== undefined) updateBody.duration = String(duration).trim();
    if (defaultTimeSlot !== undefined && Activity.TIME_SLOTS.includes(defaultTimeSlot)) {
      updateBody.defaultTimeSlot = defaultTimeSlot;
    }
    if (description !== undefined) updateBody.description = String(description).trim();
    if (coordinates !== undefined) {
      if (coordinates && coordinates.lat !== '' && coordinates.lng !== '' && !isNaN(Number(coordinates.lat)) && !isNaN(Number(coordinates.lng))) {
        updateBody.coordinates = { lat: Number(coordinates.lat), lng: Number(coordinates.lng) };
      } else {
        updateBody.coordinates = undefined;
      }
    }

    const updated = await Activity.findByIdAndUpdate(req.params.id, updateBody, { new: true });
    if (!updated) return res.status(404).json({ message: 'Activity not found' });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

exports.deleteActivity = async (req, res) => {
  try {
    const deleted = await Activity.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Activity not found' });
    res.json({ message: 'Activity deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
