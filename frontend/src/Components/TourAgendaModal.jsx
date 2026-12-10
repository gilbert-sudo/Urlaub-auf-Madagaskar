import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { updateDriverEvent, deleteDriverEvent, addDriverEvent, fetchDriverEventsByTrip } from '../store/slices/driverEventsSlice';
import { updateTrip, fetchTripById } from '../store/slices/tripsSlice';
import { fetchHotels } from '../store/slices/hotelsSlice';
import { fetchActivities } from '../store/slices/activitiesSlice';
import { format, differenceInDays, startOfDay, endOfDay, addDays } from 'date-fns';
import { 
  Users, 
  Car, 
  Plus, 
  Minus,
  Trash2, 
  X, 
  Clock, 
  ExternalLink, 
  AlertCircle, 
  MapPin,
  CalendarCheck,
  Edit2,
  Bed,
  Check,
  RotateCcw,
  Sparkles,
  Map as MapIcon,
  Maximize2,
  Globe,
  Search,
  ArrowLeftRight,
  Moon,
  Split
} from 'lucide-react';
import { GoogleMap, MarkerF, Autocomplete, useJsApiLoader } from '@react-google-maps/api';
import { toast } from 'sonner';
import { AgendaModal } from './AgendaModal';
import { DriverSelect } from './DriverSelect';
import { HotelSelect } from './HotelSelect';
import { ActivityBuilder } from './ActivityBuilder';
import { TransferDriversListPanel } from './TransferDriversListPanel';
import { formatStopLocation } from '../services/googlePlaces';
import { normalizeDayActivities } from '../utils/activityHelpers';
import {
  getDriverType,
  getDriverTypeConfig,
  isTransferDriver,
  resolveDriverObject,
  toCalendarDayKey,
  parseDayKeyToLocalDate,
  resolveItineraryDayKey,
  getScheduledDriversForDay
} from '../utils/driverHelpers';
import {
  resolveHotelObject,
  formatLocalDayKey,
  parseDayKeyLocal,
  parseDayKeyEndOfDay,
  diffDayKeys,
  addDaysToKey,
  normalizeInclusiveSlotRange,
  groupItineraryStays,
  getQuickHotelSuggestions,
  buildItineraryAfterAddStay,
  buildItineraryAfterMoveStay,
  buildItineraryAfterResizeStay,
  syncStayFormDaysForRange,
  buildItineraryAfterEditStay,
  buildItineraryAfterSplitDayFromStay,
  buildItineraryAfterDeleteStay
} from '../utils/itineraryStayHelpers';

const GOOGLE_MAPS_LIBRARIES = ['places'];

const DRIVER_PALETTES = [
  { bg: '#059669', border: '#047857', text: '#ffffff', lightBg: 'bg-emerald-50 dark:bg-emerald-950/40', borderLight: 'border-emerald-200 dark:border-emerald-800', badgeBg: 'bg-emerald-500', textColor: 'text-emerald-700 dark:text-emerald-300' },
  { bg: '#4f46e5', border: '#4338ca', text: '#ffffff', lightBg: 'bg-indigo-50 dark:bg-indigo-950/40', borderLight: 'border-indigo-200 dark:border-indigo-800', badgeBg: 'bg-indigo-500', textColor: 'text-indigo-700 dark:text-indigo-300' },
  { bg: '#d97706', border: '#b45309', text: '#ffffff', lightBg: 'bg-amber-50 dark:bg-amber-950/40', borderLight: 'border-amber-200 dark:border-amber-800', badgeBg: 'bg-amber-500', textColor: 'text-amber-700 dark:text-amber-300' },
  { bg: '#7c3aed', border: '#6d28d9', text: '#ffffff', lightBg: 'bg-purple-50 dark:bg-purple-950/40', borderLight: 'border-purple-200 dark:border-purple-800', badgeBg: 'bg-purple-500', textColor: 'text-purple-700 dark:text-purple-300' },
  { bg: '#e11d48', border: '#be123c', text: '#ffffff', lightBg: 'bg-rose-50 dark:bg-rose-950/40', borderLight: 'border-rose-200 dark:border-rose-800', badgeBg: 'bg-rose-500', textColor: 'text-rose-700 dark:text-rose-300' },
  { bg: '#0891b2', border: '#0e7490', text: '#ffffff', lightBg: 'bg-cyan-50 dark:bg-cyan-950/40', borderLight: 'border-cyan-200 dark:border-cyan-800', badgeBg: 'bg-cyan-500', textColor: 'text-cyan-700 dark:text-cyan-300' },
  { bg: '#2563eb', border: '#1d4ed8', text: '#ffffff', lightBg: 'bg-blue-50 dark:bg-blue-950/40', borderLight: 'border-blue-200 dark:border-blue-800', badgeBg: 'bg-blue-500', textColor: 'text-blue-700 dark:text-blue-300' },
  { bg: '#0d9488', border: '#0f766e', text: '#ffffff', lightBg: 'bg-teal-50 dark:bg-teal-950/40', borderLight: 'border-teal-200 dark:border-teal-800', badgeBg: 'bg-teal-500', textColor: 'text-teal-700 dark:text-teal-300' },
];

// Helper: safe date formatting without timezone shift
const formatLocalDate = (d) => {
  if (!d) return '';
  if (typeof d === 'string') {
    const clean = d.split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  }
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Helper: safe date parsing to local midnight
const parseLocalDate = (d) => {
  if (!d) return new Date();
  if (d instanceof Date) return startOfDay(d);
  const cleanStr = String(d).split('T')[0];
  const parts = cleanStr.split('-').map(Number);
  if (parts.length === 3 && parts.every(n => !isNaN(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }
  const fallback = new Date(d);
  return isNaN(fallback.getTime()) ? new Date() : startOfDay(fallback);
};

// Helper: safe date parsing to end of day (23:59:59.999) for inclusive calendar ranges
const parseLocalDateEndOfDay = (d) => {
  if (!d) return endOfDay(new Date());
  if (d instanceof Date) return endOfDay(d);
  const cleanStr = String(d).split('T')[0];
  const parts = cleanStr.split('-').map(Number);
  if (parts.length === 3 && parts.every(n => !isNaN(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
  }
  const fallback = new Date(d);
  return isNaN(fallback.getTime()) ? endOfDay(new Date()) : endOfDay(fallback);
};

export function TourAgendaModal({
  isOpen,
  onClose,
  trip,
  tripEvents = [],
  drivers = [],
  onOpenDriverAgenda
}) {
  const dispatch = useDispatch();

  // Keep trip state synchronized with Redux store
  const reduxTrip = useSelector((state) => 
    state.trips?.currentTrip?._id === trip?._id 
      ? state.trips.currentTrip 
      : (state.trips?.items?.find(t => t._id === trip?._id) || trip)
  );
  const activeTrip = reduxTrip || trip;
  const hotels = useSelector((state) => state.hotels?.items || []);

  // Active staged modification on an event (via drag or resize)
  const [modifiedEvent, setModifiedEvent] = useState(null);

  // Saving state indicator
  const [isSaving, setIsSaving] = useState(false);

  // Selected event for side drawer inspection / editing
  const [selectedEvent, setSelectedEvent] = useState(null);

  // Form states for side drawer editing
  const [tourForm, setTourForm] = useState({
    title: '',
    startDate: '',
    endDate: '',
    status: 'Inquiry',
    guestType: ''
  });

  const [itineraryForm, setItineraryForm] = useState({
    stayId: '',
    startDate: '',
    endDate: '',
    hotel: '',
    coordinates: null,
    activeDayOffset: 0,
    days: []
  });

  const [driverForm, setDriverForm] = useState({
    driverId: '',
    title: '',
    start: '',
    end: '',
    notes: ''
  });

  // Toggle for showing daily itinerary stops on calendar
  const [showItineraryDays, setShowItineraryDays] = useState(true);

  // Transfer-only filter & list UI state
  const [transferOnlyMode, setTransferOnlyMode] = useState(false);
  const [selectedTransferDriverId, setSelectedTransferDriverId] = useState(null);
  const [assignDefaultTypeFilter, setAssignDefaultTypeFilter] = useState('ALL');

  // Modal for assigning a new driver
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    driverId: '',
    start: '',
    end: '',
    notes: '',
    title: ''
  });

  // Modal for adding a new itinerary stop / multi-day hotel stay
  const [isAddStopModalOpen, setIsAddStopModalOpen] = useState(false);
  const [newStopForm, setNewStopForm] = useState({
    startDate: '',
    endDate: '',
    locationDetails: '',
    hotel: '',
    activities: '',
    activityItems: [],
    coordinates: { lat: -18.8792, lng: 47.5079 }
  });

  // Expanded Google Map modal state: 'new' | 'edit' | null
  const [expandedMapMode, setExpandedMapMode] = useState(null);
  const searchBoxRef = useRef(null);

  // Load Google Maps API safely
  const { isLoaded: isGoogleMapsLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
    libraries: GOOGLE_MAPS_LIBRARIES
  });

  // Modal for slot click quick chooser
  const [slotActionModal, setSlotActionModal] = useState(null);

  // Active day entry inside the Edit Stay drawer
  const activeEditStayDay = itineraryForm.days[itineraryForm.activeDayOffset] || itineraryForm.days[0] || null;

  // Active coordinates for the expanded map
  const activeMapCoordinates = expandedMapMode === 'new'
    ? (newStopForm.coordinates || { lat: -18.8792, lng: 47.5079 })
    : (activeEditStayDay?.coordinates || itineraryForm.coordinates || { lat: -18.8792, lng: 47.5079 });

  // Helper to update a field on the currently active day tab inside the Edit Stay drawer
  const updateActiveEditDay = (patch) => {
    setItineraryForm((prev) => {
      const idx = Math.min(prev.activeDayOffset || 0, Math.max(0, prev.days.length - 1));
      const nextDays = prev.days.map((d, i) => (i === idx ? { ...d, ...patch } : d));
      return {
        ...prev,
        ...(patch.coordinates ? { coordinates: patch.coordinates } : {}),
        days: nextDays
      };
    });
  };

  // Handle Autocomplete Place selection in expanded map
  const onMapPlaceChanged = () => {
    if (searchBoxRef.current) {
      const place = searchBoxRef.current.getPlace();
      if (place && place.geometry && place.geometry.location) {
        const location = place.geometry.location;
        const newCoords = {
          lat: location.lat(),
          lng: location.lng()
        };
        const resolvedName = place.name || place.formatted_address || '';

        if (expandedMapMode === 'new') {
          setNewStopForm(prev => ({
            ...prev,
            coordinates: newCoords,
            locationDetails: prev.locationDetails ? prev.locationDetails : resolvedName
          }));
        } else if (expandedMapMode === 'edit') {
          setItineraryForm(prev => {
            const idx = Math.min(prev.activeDayOffset || 0, Math.max(0, prev.days.length - 1));
            const nextDays = prev.days.map((d, i) => (
              i === idx
                ? {
                    ...d,
                    coordinates: newCoords,
                    locationDetails: d.locationDetails ? d.locationDetails : resolvedName
                  }
                : d
            ));
            return {
              ...prev,
              coordinates: newCoords,
              days: nextDays
            };
          });
        }
      }
    }
  };

  // Handle direct map click to set pinpoint coordinates
  const handleMapLocationClick = (e) => {
    if (e && e.latLng) {
      const newCoords = {
        lat: e.latLng.lat(),
        lng: e.latLng.lng()
      };
      if (expandedMapMode === 'new') {
        setNewStopForm(prev => ({ ...prev, coordinates: newCoords }));
      } else if (expandedMapMode === 'edit') {
        updateActiveEditDay({ coordinates: newCoords });
      }
    }
  };

  // Lock body and html scroll when expanded map mode is active to prevent background scrolling
  useEffect(() => {
    if (expandedMapMode) {
      const originalBodyOverflow = document.body.style.overflow;
      const originalHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalBodyOverflow;
        document.documentElement.style.overflow = originalHtmlOverflow;
      };
    }
  }, [expandedMapMode]);

  // Load hotels & activities and reset states when opened/closed
  useEffect(() => {
    if (isOpen) {
      dispatch(fetchHotels());
      dispatch(fetchActivities());
      setModifiedEvent(null);
      setSelectedEvent(null);
      setIsAssignModalOpen(false);
      setIsAddStopModalOpen(false);
      setSlotActionModal(null);
      setExpandedMapMode(null);
      setTransferOnlyMode(false);
      setSelectedTransferDriverId(null);
      setAssignDefaultTypeFilter('ALL');
    }
  }, [isOpen, dispatch]);

  // Unique driver color palette mapping
  const driverPaletteMap = useMemo(() => {
    const map = new Map();
    let idx = 0;
    tripEvents.forEach(event => {
      const driverId = event.driverId?._id || event.driverId;
      if (driverId && !map.has(driverId)) {
        map.set(driverId, DRIVER_PALETTES[idx % DRIVER_PALETTES.length]);
        idx++;
      }
    });
    return map;
  }, [tripEvents]);

  // Assigned drivers list with stats
  const assignedDriversSummary = useMemo(() => {
    const map = new Map();
    tripEvents.forEach(event => {
      const driverObj = resolveDriverObject(event.driverId, drivers) || { _id: event.driverId, name: 'Assigned Driver', driverType: 'Normal' };
      const driverType = getDriverType(driverObj);
      const typeConfig = getDriverTypeConfig(driverType);
      
      const driverId = driverObj._id || event.driverId;
      const palette = driverPaletteMap.get(driverId) || DRIVER_PALETTES[0];
      const duration = Math.max(1, differenceInDays(new Date(event.end), new Date(event.start)) + 1);

      if (!map.has(driverId)) {
        map.set(driverId, {
          driver: driverObj,
          driverType,
          typeConfig,
          palette,
          totalDays: duration,
          events: [event]
        });
      } else {
        const item = map.get(driverId);
        item.totalDays += duration;
        item.events.push(event);
      }
    });
    return Array.from(map.values());
  }, [tripEvents, drivers, driverPaletteMap]);

  const transferEventsCount = useMemo(() => {
    return tripEvents.filter((ev) => isTransferDriver(resolveDriverObject(ev.driverId, drivers))).length;
  }, [tripEvents, drivers]);

  // Tour duration calculation
  const tourDuration = useMemo(() => {
    if (!activeTrip?.startDate || !activeTrip?.endDate) return 1;
    return Math.max(1, differenceInDays(parseLocalDate(activeTrip.endDate), parseLocalDate(activeTrip.startDate)) + 1);
  }, [activeTrip]);

  // Group consecutive itinerary days at the same hotel (or same stayGroupId) into unified stays
  const itineraryStays = useMemo(() => {
    return groupItineraryStays(activeTrip?.itinerary || [], hotels, {
      tripStartDate: activeTrip?.startDate,
      allowFallbackDate: false
    });
  }, [activeTrip?.itinerary, activeTrip?.startDate, hotels]);

  // Helper to build the initial Edit Stay Drawer state from a stay object
  const buildEditStayFormFromStay = (stay, focusDayOffset = 0) => {
    const startKey = stay.startKey || formatLocalDate(stay.days?.[0]?.item?.date) || '';
    const endKey = stay.endKey || startKey;
    const daysDraft = (stay.days || []).map((entry, offset) => ({
      origIndex: entry.index,
      _id: entry.item?._id || null,
      dayNumber: entry.dayNumber || (stay.startDayNumber + offset),
      date: entry.dayKey || formatLocalDate(entry.item?.date) || '',
      locationDetails: entry.item?.locationDetails || '',
      activities: entry.item?.activities || '',
      activityItems: normalizeDayActivities(entry.item),
      coordinates: entry.item?.coordinates || stay.coordinates || null
    }));
    const clampedOffset = Math.max(0, Math.min(focusDayOffset, Math.max(0, daysDraft.length - 1)));
    return {
      stayId: stay.id,
      startDate: startKey,
      endDate: endKey,
      hotel: stay.hotelId || '',
      coordinates: stay.coordinates || null,
      activeDayOffset: clampedOffset,
      days: daysDraft
    };
  };

  // Update Edit Stay Drawer range (Start Date / End Date / +/- Days) while keeping per-day drafts
  const updateEditStayDateRange = (nextStartDate, nextEndDate) => {
    const stay = selectedEvent?.stay;
    const stayIndexSet = new Set(stay?.indices || []);
    setItineraryForm((prev) => {
      const sKey = formatLocalDayKey(nextStartDate || prev.startDate);
      let eKey = formatLocalDayKey(nextEndDate || sKey);
      if (!sKey) return prev;
      if (!eKey || eKey < sKey) eKey = sKey;

      const selectedHotelObj = resolveHotelObject(prev.hotel, hotels);
      const defaultLoc = selectedHotelObj
        ? formatStopLocation(selectedHotelObj)
        : (prev.days?.[0]?.locationDetails || stay?.locationDetails || '');
      const defaultCoords =
        prev.coordinates ||
        selectedHotelObj?.coordinates ||
        stay?.coordinates ||
        { lat: -18.8792, lng: 47.5079 };

      const syncedDays = syncStayFormDaysForRange(
        prev.days,
        sKey,
        eKey,
        activeTrip?.itinerary || [],
        stayIndexSet,
        {
          startDayNumber: stay?.startDayNumber || prev.days?.[0]?.dayNumber || 1,
          locationDetails: defaultLoc,
          coordinates: defaultCoords
        }
      );

      return {
        ...prev,
        startDate: sKey,
        endDate: eKey,
        activeDayOffset: Math.min(prev.activeDayOffset || 0, Math.max(0, syncedDays.length - 1)),
        days: syncedDays
      };
    });
  };

  // Staged drag and resize handlers
  const handleEventDrop = ({ event, start, end }) => {
    if (event.isReadOnly) {
      toast.info('This event is read-only.');
      return;
    }

    if (event.isTourSchedule) {
      const origStart = (modifiedEvent && modifiedEvent.id === event.id) ? modifiedEvent.initialStart : parseLocalDate(activeTrip.startDate);
      const origEnd = (modifiedEvent && modifiedEvent.id === event.id) ? modifiedEvent.initialEnd : parseLocalDateEndOfDay(activeTrip.endDate);
      setModifiedEvent({
        id: event.id,
        type: 'tour',
        start: startOfDay(start),
        end: endOfDay(end),
        initialStart: origStart,
        initialEnd: origEnd,
        title: activeTrip.title || 'Tour Schedule'
      });
      return;
    }

    if (event.isItineraryDay) {
      const stay = event.stay;
      const origStart = (modifiedEvent && modifiedEvent.id === event.id)
        ? modifiedEvent.initialStart
        : parseLocalDate(stay?.startKey || event.startDate || event.start);
      const origEnd = (modifiedEvent && modifiedEvent.id === event.id)
        ? modifiedEvent.initialEnd
        : parseLocalDateEndOfDay(stay?.endKey || event.endDate || event.end || event.start);

      const durationDays = stay?.dayCount || Math.max(1, differenceInDays(origEnd, origStart) + 1);
      const droppedStart = startOfDay(start);
      const droppedEnd = endOfDay(addDays(droppedStart, durationDays - 1));

      setModifiedEvent({
        id: event.id,
        type: 'itinerary',
        mode: 'move',
        start: droppedStart,
        end: droppedEnd,
        initialStart: origStart,
        initialEnd: origEnd,
        stay,
        title: event.displayTitle || event.title
      });
      return;
    }

    // Driver Event
    const origStart = (modifiedEvent && modifiedEvent.id === event._id) ? modifiedEvent.initialStart : parseLocalDate(event.start);
    const origEnd = (modifiedEvent && modifiedEvent.id === event._id) ? modifiedEvent.initialEnd : parseLocalDateEndOfDay(event.end);

    setModifiedEvent({
      id: event._id,
      type: 'driver',
      start: startOfDay(start),
      end: endOfDay(end),
      initialStart: origStart,
      initialEnd: origEnd,
      driverName: event.driver?.name || 'Driver',
      title: event.title || 'Driver Assignment'
    });
  };

  const handleEventResize = ({ event, start, end }) => {
    if (event.isReadOnly) {
      toast.info('This event is read-only.');
      return;
    }

    if (event.isTourSchedule) {
      const origStart = (modifiedEvent && modifiedEvent.id === event.id) ? modifiedEvent.initialStart : parseLocalDate(activeTrip.startDate);
      const origEnd = (modifiedEvent && modifiedEvent.id === event.id) ? modifiedEvent.initialEnd : parseLocalDateEndOfDay(activeTrip.endDate);
      setModifiedEvent({
        id: event.id,
        type: 'tour',
        start: startOfDay(start),
        end: endOfDay(end),
        initialStart: origStart,
        initialEnd: origEnd,
        title: activeTrip.title || 'Tour Schedule'
      });
      return;
    }

    if (event.isItineraryDay) {
      const stay = event.stay;
      const origStart = (modifiedEvent && modifiedEvent.id === event.id)
        ? modifiedEvent.initialStart
        : parseLocalDate(stay?.startKey || event.startDate || event.start);
      const origEnd = (modifiedEvent && modifiedEvent.id === event.id)
        ? modifiedEvent.initialEnd
        : parseLocalDateEndOfDay(stay?.endKey || event.endDate || event.end || event.start);

      const nextStart = startOfDay(start);
      const safeEnd = end && end >= nextStart ? endOfDay(end) : endOfDay(nextStart);

      setModifiedEvent({
        id: event.id,
        type: 'itinerary',
        mode: 'resize',
        start: nextStart,
        end: safeEnd,
        initialStart: origStart,
        initialEnd: origEnd,
        stay,
        title: stay?.hotelName || stay?.displayName || event.title
      });
      return;
    }

    // Driver Event
    const origStart = (modifiedEvent && modifiedEvent.id === event._id) ? modifiedEvent.initialStart : parseLocalDate(event.start);
    const origEnd = (modifiedEvent && modifiedEvent.id === event._id) ? modifiedEvent.initialEnd : parseLocalDateEndOfDay(event.end);

    setModifiedEvent({
      id: event._id,
      type: 'driver',
      start: startOfDay(start),
      end: endOfDay(end),
      initialStart: origStart,
      initialEnd: origEnd,
      driverName: event.driver?.name || 'Driver',
      title: event.title || 'Driver Assignment'
    });
  };

  const handleResetModified = () => {
    setModifiedEvent(null);
    toast.info('Schedule reset to initial state');
  };

  const handleCancelModified = () => {
    setModifiedEvent(null);
  };

  // Save modified event from either the floating UI or the header/sidebar save button
  const handleSaveModified = async () => {
    if (!modifiedEvent) return;
    setIsSaving(true);

    if (modifiedEvent.type === 'tour') {
      try {
        const startStr = formatLocalDate(modifiedEvent.start);
        const endStr = formatLocalDate(modifiedEvent.end);
        const duration = Math.max(1, differenceInDays(parseLocalDate(endStr), parseLocalDate(startStr)) + 1);

        const payload = {
          ...activeTrip,
          client: activeTrip.client?._id || activeTrip.client,
          startDate: startStr,
          endDate: endStr,
          duration
        };

        await dispatch(updateTrip({
          id: activeTrip._id,
          data: payload
        })).unwrap();

        toast.success(`Tour dates updated: ${format(parseLocalDate(startStr), 'MMM dd')} – ${format(parseLocalDate(endStr), 'MMM dd, yyyy')}`);
        setModifiedEvent(null);
      } catch (err) {
        toast.error('Failed to update tour dates: ' + (err.message || ''));
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (modifiedEvent.type === 'itinerary') {
      try {
        const currentList = Array.isArray(activeTrip.itinerary) ? [...activeTrip.itinerary] : [];
        const newStartKey = formatLocalDayKey(modifiedEvent.start);
        const newEndKey = formatLocalDayKey(modifiedEvent.end || modifiedEvent.start);

        const result = modifiedEvent.mode === 'move'
          ? buildItineraryAfterMoveStay(currentList, modifiedEvent.stay, newStartKey)
          : buildItineraryAfterResizeStay(currentList, modifiedEvent.stay, newStartKey, newEndKey, hotels);

        const payload = {
          ...activeTrip,
          client: activeTrip.client?._id || activeTrip.client,
          itinerary: result.itinerary
        };

        await dispatch(updateTrip({
          id: activeTrip._id,
          data: payload
        })).unwrap();

        const stayLabel = modifiedEvent.stay?.hotelName || 'Itinerary stop';
        if (result.dayCount > 1) {
          const rangeText = `${format(parseDayKeyLocal(result.startKey), 'MMM dd')} – ${format(parseDayKeyLocal(result.endKey), 'MMM dd, yyyy')}`;
          if (result.preservedActivityDays > 0) {
            toast.success(`${stayLabel}: ${result.dayCount} days (${rangeText}). Kept planned activities on removed day${result.preservedActivityDays > 1 ? 's' : ''}.`);
          } else {
            toast.success(`${stayLabel} scheduled for ${result.dayCount} days (${rangeText})`);
          }
        } else {
          const singleText = format(parseDayKeyLocal(result.startKey), 'MMM dd, yyyy');
          if (result.preservedActivityDays > 0) {
            toast.success(`${stayLabel} updated to ${singleText}. Kept planned activities on removed day${result.preservedActivityDays > 1 ? 's' : ''}.`);
          } else {
            toast.success(`${stayLabel} updated to ${singleText}`);
          }
        }
        setModifiedEvent(null);
      } catch (err) {
        toast.error('Failed to update itinerary stay: ' + (err.message || ''));
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Driver Event
    try {
      await dispatch(updateDriverEvent({
        id: modifiedEvent.id,
        start: startOfDay(modifiedEvent.start).toISOString(),
        end: endOfDay(modifiedEvent.end).toISOString()
      })).unwrap();

      toast.success(`Schedule updated for ${modifiedEvent.driverName}`);
      setModifiedEvent(null);
      if (activeTrip?._id) {
        dispatch(fetchDriverEventsByTrip(activeTrip._id));
      }
    } catch (err) {
      toast.error('Failed to update driver schedule');
    } finally {
      setIsSaving(false);
    }
  };

  // Event Selection for inspection / editing in drawer
  const handleSelectEvent = (event) => {
    if (modifiedEvent) return;

    if (event.isTourSchedule) {
      setSelectedEvent({ ...event, entityType: 'tour' });
      setTourForm({
        title: activeTrip?.title || '',
        startDate: formatLocalDate(activeTrip?.startDate),
        endDate: formatLocalDate(activeTrip?.endDate),
        status: activeTrip?.status || 'Inquiry',
        guestType: activeTrip?.guestType || ''
      });
      return;
    }

    if (event.isItineraryDay && event.stay) {
      handleOpenItineraryStayEditor(event.stay, 0);
      return;
    }

    // Driver event
    const driverId = (typeof event.driverId === 'object' && event.driverId?._id) 
      ? event.driverId._id 
      : (event.driver?._id || event.driverId || '');

    setSelectedEvent({ ...event, entityType: 'driver' });
    setDriverForm({
      driverId,
      title: event.title || '',
      start: formatLocalDate(event.start),
      end: formatLocalDate(event.end),
      notes: event.notes || ''
    });
  };

  // Save Tour Details from Drawer
  const handleSaveTourDrawer = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!tourForm.startDate || !tourForm.endDate) {
      toast.error('Please specify both start and end dates');
      return;
    }
    setIsSaving(true);
    try {
      const s = parseLocalDate(tourForm.startDate);
      const endD = parseLocalDate(tourForm.endDate);
      const duration = Math.max(1, differenceInDays(endD, s) + 1);

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        title: tourForm.title || activeTrip.title,
        startDate: tourForm.startDate,
        endDate: tourForm.endDate,
        duration,
        status: tourForm.status,
        guestType: tourForm.guestType
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      toast.success('Tour schedule & details updated');
      setSelectedEvent(null);
    } catch (err) {
      toast.error('Failed to update tour details: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Save Itinerary Stop / Multi-Day Hotel Stay from Drawer
  const handleSaveItineraryDrawer = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!itineraryForm.startDate) {
      toast.error('Start date is required for this itinerary stop');
      return;
    }
    setIsSaving(true);
    try {
      const currentList = Array.isArray(activeTrip?.itinerary) ? [...activeTrip.itinerary] : [];
      const result = buildItineraryAfterEditStay(
        currentList,
        selectedEvent?.stay,
        itineraryForm,
        hotels
      );

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        itinerary: result.itinerary
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      const hotelName = resolveHotelObject(itineraryForm.hotel, hotels)?.name;
      if (result.dayCount > 1) {
        toast.success(
          hotelName
            ? `Saved ${result.dayCount}-day stay at ${hotelName}`
            : `Saved ${result.dayCount}-day itinerary stay`
        );
      } else {
        toast.success('Itinerary stop updated');
      }
      setSelectedEvent(null);
    } catch (err) {
      toast.error('Failed to save itinerary stay: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Quick "+1 Day" extend stay right from sidebar card
  const handleQuickExtendStay = async (stay, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!stay?.hasDate || !stay.endKey) {
      toast.error('Set a date on this stop first before extending it');
      return;
    }
    setIsSaving(true);
    try {
      const currentList = Array.isArray(activeTrip?.itinerary) ? [...activeTrip.itinerary] : [];
      const nextEndKey = addDaysToKey(stay.endKey, 1);
      const result = buildItineraryAfterResizeStay(currentList, stay, stay.startKey, nextEndKey, hotels);

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        itinerary: result.itinerary
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      const label = stay.hotelName || stay.displayName || 'stop';
      toast.success(`Extended ${label} to ${result.dayCount} days (through ${format(parseDayKeyLocal(result.endKey), 'MMM dd')})`);
      if (selectedEvent?.entityType === 'itinerary' && selectedEvent.stayId === stay.id) {
        setSelectedEvent(null);
      }
    } catch (err) {
      toast.error('Failed to extend stay: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Detach one day out of a multi-day hotel stay so it can use a different hotel
  const handleSplitDayFromStay = async (dayOffsetToSplit) => {
    const stay = selectedEvent?.stay;
    if (!stay || stay.dayCount <= 1) return;
    if (!window.confirm('Separate this day from the multi-day hotel stay so you can assign a different hotel to it?')) {
      return;
    }
    setIsSaving(true);
    try {
      const currentList = Array.isArray(activeTrip?.itinerary) ? [...activeTrip.itinerary] : [];
      const updatedList = buildItineraryAfterSplitDayFromStay(currentList, stay, dayOffsetToSplit);

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        itinerary: updatedList
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      toast.success('Day separated — you can now assign a different hotel to it');
      setSelectedEvent(null);
    } catch (err) {
      toast.error('Failed to separate day: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Delete either one day of a stay or the entire multi-day stay
  const handleDeleteItineraryStay = async (stay, onlyOrigIndex = null) => {
    const isWholeMultiDay = stay?.isMultiDay && onlyOrigIndex === null;
    const confirmMsg = isWholeMultiDay
      ? `Remove all ${stay.dayCount} days of this hotel stay from the tour?`
      : 'Are you sure you want to remove this itinerary day from the tour?';
    if (!window.confirm(confirmMsg)) {
      return;
    }
    setIsSaving(true);
    try {
      const currentList = Array.isArray(activeTrip?.itinerary) ? [...activeTrip.itinerary] : [];
      const updatedList = buildItineraryAfterDeleteStay(currentList, stay, onlyOrigIndex);

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        itinerary: updatedList
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      toast.success(isWholeMultiDay ? `Removed ${stay.dayCount}-day stay` : 'Itinerary day removed');
      setSelectedEvent(null);
    } catch (err) {
      toast.error('Failed to remove itinerary stop: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Save Driver Assignment from Drawer
  const handleSaveDriverDrawer = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!selectedEvent || !driverForm) return;

    if (!driverForm.driverId) {
      toast.error('Please select a driver');
      return;
    }
    setIsSaving(true);

    try {
      await dispatch(updateDriverEvent({
        id: selectedEvent._id,
        driverId: driverForm.driverId,
        title: driverForm.title,
        start: new Date(driverForm.start).toISOString(),
        end: new Date(driverForm.end).toISOString(),
        notes: driverForm.notes
      })).unwrap();

      toast.success('Driver assignment updated');
      setSelectedEvent(null);
      if (activeTrip?._id) {
        dispatch(fetchDriverEventsByTrip(activeTrip._id));
      }
    } catch (err) {
      toast.error('Failed to save driver assignment');
    } finally {
      setIsSaving(false);
    }
  };

  // Delete Driver Assignment
  const handleDeleteAssignment = async (eventId) => {
    if (!eventId) return;
    if (window.confirm('Are you sure you want to remove this driver from the tour?')) {
      try {
        await dispatch(deleteDriverEvent(eventId)).unwrap();
        toast.success('Driver assignment removed');
        setSelectedEvent(null);
        if (activeTrip?._id) {
          dispatch(fetchDriverEventsByTrip(activeTrip._id));
        }
      } catch (err) {
        toast.error('Failed to remove driver assignment');
      }
    }
  };

  // Assign Driver Modal Handlers
  const openAssignModal = (dates = null, defaultType = 'ALL') => {
    const s = dates?.start 
      ? formatLocalDate(dates.start) 
      : (activeTrip?.startDate ? formatLocalDate(activeTrip.startDate) : formatLocalDate(new Date()));
    const e = dates?.end 
      ? formatLocalDate(dates.end) 
      : (activeTrip?.endDate ? formatLocalDate(activeTrip.endDate) : formatLocalDate(new Date()));

    setAssignDefaultTypeFilter(defaultType);
    setAssignForm({
      driverId: '',
      start: s,
      end: e,
      notes: '',
      title: defaultType === 'Transfer'
        ? `${activeTrip?.title || 'Tour'} Transfer`
        : (activeTrip ? `${activeTrip.title} Assignment` : 'Tour Assignment')
    });
    setSlotActionModal(null);
    setIsAssignModalOpen(true);
  };

  const handleAssignSubmit = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!assignForm.driverId) {
      toast.error('Please select a driver');
      return;
    }
    if (!assignForm.start || !assignForm.end) {
      toast.error('Please specify valid start and end dates');
      return;
    }

    try {
      await dispatch(addDriverEvent({
        driverId: assignForm.driverId,
        title: assignForm.title || `${activeTrip?.title || 'Tour'} Assignment`,
        start: new Date(assignForm.start).toISOString(),
        end: new Date(assignForm.end).toISOString(),
        type: 'tour',
        tripId: activeTrip?._id,
        notes: assignForm.notes,
        allDay: true
      })).unwrap();

      toast.success('Driver assigned successfully');
      setIsAssignModalOpen(false);
      if (activeTrip?._id) {
        dispatch(fetchDriverEventsByTrip(activeTrip._id));
      }
    } catch (err) {
      toast.error('Failed to assign driver');
    }
  };

  // Add Itinerary Stop / Multi-Day Hotel Stay Modal Handlers
  const openAddStopModal = (dateOrRange = null) => {
    let startStr = '';
    let endStr = '';

    if (dateOrRange && typeof dateOrRange === 'object' && !(dateOrRange instanceof Date)) {
      startStr = dateOrRange.startKey || formatLocalDayKey(dateOrRange.start || dateOrRange.startDate);
      endStr = dateOrRange.endKey || formatLocalDayKey(dateOrRange.end || dateOrRange.endDate) || startStr;
    } else if (dateOrRange) {
      startStr = formatLocalDayKey(dateOrRange);
      endStr = startStr;
    } else {
      // Smart default: day after the last scheduled stop, or trip startDate, or today
      const datedStays = itineraryStays.filter((s) => s.hasDate && s.endKey);
      if (datedStays.length > 0) {
        startStr = addDaysToKey(datedStays[datedStays.length - 1].endKey, 1);
      } else if (activeTrip?.startDate) {
        startStr = formatLocalDayKey(activeTrip.startDate);
      } else {
        startStr = formatLocalDayKey(new Date());
      }
      endStr = startStr;
    }

    if (endStr < startStr) endStr = startStr;

    setNewStopForm({
      startDate: startStr,
      endDate: endStr,
      locationDetails: '',
      hotel: '',
      activities: '',
      activityItems: [],
      coordinates: { lat: -18.8792, lng: 47.5079 }
    });
    setSlotActionModal(null);
    setExpandedMapMode(null);
    setIsAddStopModalOpen(true);
  };

  const handleAddStopSubmit = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!newStopForm.startDate) {
      toast.error('Start date is required for the itinerary stop');
      return;
    }
    setIsSaving(true);

    try {
      const currentList = Array.isArray(activeTrip?.itinerary) ? [...activeTrip.itinerary] : [];
      const result = buildItineraryAfterAddStay(currentList, newStopForm, hotels);

      const payload = {
        ...activeTrip,
        client: activeTrip.client?._id || activeTrip.client,
        itinerary: result.itinerary
      };

      await dispatch(updateTrip({
        id: activeTrip._id,
        data: payload
      })).unwrap();

      const hotelName = resolveHotelObject(newStopForm.hotel, hotels)?.name;
      if (result.dayCount > 1) {
        toast.success(
          hotelName
            ? `Added ${result.dayCount}-day stay at ${hotelName} (${format(parseDayKeyLocal(result.startKey), 'MMM dd')} – ${format(parseDayKeyLocal(result.endKey), 'MMM dd')})`
            : `Added ${result.dayCount}-day itinerary stay`
        );
      } else {
        toast.success(
          hotelName
            ? `Added stop at ${hotelName} (${format(parseDayKeyLocal(result.startKey), 'MMM dd')})`
            : `Itinerary stop added (${format(parseDayKeyLocal(result.startKey), 'MMM dd')})`
        );
      }
      setIsAddStopModalOpen(false);
      setExpandedMapMode(null);
      setShowItineraryDays(true);
    } catch (err) {
      toast.error('Failed to add itinerary stop: ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  // Slot Selection Handler: normalizes inclusive date range across Year & Month views
  const handleSelectSlot = ({ start, end }) => {
    const normalized = normalizeInclusiveSlotRange(start, end);
    setSlotActionModal({
      start: normalized.startDate,
      end: normalized.endDate,
      startKey: normalized.startKey,
      endKey: normalized.endKey,
      dayCount: normalized.dayCount
    });
  };

  // Construct Calendar Events
  const calendarEvents = useMemo(() => {
    const eventsList = [];

    // 1. Tour's official schedule event (Dominant Dark Luxury & Amber Badge styling)
    if (activeTrip?.startDate && activeTrip?.endDate) {
      const isTourModified = modifiedEvent && modifiedEvent.type === 'tour';
      const isTourSelected = selectedEvent && selectedEvent.entityType === 'tour';

      const tourStart = isTourModified 
        ? startOfDay(modifiedEvent.start) 
        : (isTourSelected && tourForm.startDate ? startOfDay(parseLocalDate(tourForm.startDate)) : startOfDay(parseLocalDate(activeTrip.startDate)));

      const tourEnd = isTourModified 
        ? endOfDay(modifiedEvent.end) 
        : (isTourSelected && tourForm.endDate ? parseLocalDateEndOfDay(tourForm.endDate) : parseLocalDateEndOfDay(activeTrip.endDate));

      eventsList.push({
        id: `tour-schedule-${activeTrip._id || 'main'}`,
        _id: `tour-schedule-${activeTrip._id || 'main'}`,
        isTourSchedule: true,
        priority: 2000, // Row 1: the tour always sits on the very first line
        title: `Tour: ${activeTrip.title || 'Tour Schedule'}`,
        displayTitle: `${activeTrip.title || 'Master Tour'} (${tourDuration}d)`,
        start: tourStart,
        end: tourEnd,
        startDate: activeTrip.startDate,
        endDate: activeTrip.endDate,
        initialStart: isTourModified ? modifiedEvent.initialStart : parseLocalDate(activeTrip.startDate),
        initialEnd: isTourModified ? modifiedEvent.initialEnd : parseLocalDateEndOfDay(activeTrip.endDate),
        allDay: true,
        isReadOnly: false,
        isEditing: isTourModified,
        onSave: isTourModified ? handleSaveModified : undefined,
        onReset: isTourModified ? handleResetModified : undefined,
        onCancel: isTourModified ? handleCancelModified : undefined,
        tripData: activeTrip,
        icon: (
          <div className="w-5 h-5 rounded-md bg-amber-400 text-slate-950 shrink-0 flex items-center justify-center font-black shadow-xs">
            <CalendarCheck size={13} strokeWidth={2.8} />
          </div>
        )
      });
    }

    // 2. Daily Itinerary Stops & Multi-Day Hotel Stays (Grouped consecutively for same hotel)
    if (showItineraryDays && itineraryStays.length > 0) {
      itineraryStays.forEach((stay) => {
        if (!stay.hasDate) return;

        const isThisStayModified = modifiedEvent && modifiedEvent.type === 'itinerary' && modifiedEvent.id === stay.id;
        const isThisStaySelected = selectedEvent && selectedEvent.entityType === 'itinerary' && selectedEvent.stayId === stay.id;

        const stayStart = isThisStayModified
          ? startOfDay(modifiedEvent.start)
          : (isThisStaySelected && itineraryForm.startDate
              ? startOfDay(parseLocalDate(itineraryForm.startDate))
              : parseDayKeyLocal(stay.startKey));

        const stayEnd = isThisStayModified
          ? endOfDay(modifiedEvent.end)
          : (isThisStaySelected && (itineraryForm.endDate || itineraryForm.startDate)
              ? parseLocalDateEndOfDay(itineraryForm.endDate || itineraryForm.startDate)
              : parseDayKeyEndOfDay(stay.endKey));

        const liveDayCount = Math.max(1, diffDayKeys(formatLocalDayKey(stayEnd), formatLocalDayKey(stayStart)) + 1);
        const liveIsMultiDay = liveDayCount > 1;
        const liveHotelObj = isThisStaySelected
          ? resolveHotelObject(itineraryForm.hotel, hotels)
          : stay.hotelObj;
        const liveHotelName = liveHotelObj?.name || (isThisStaySelected ? '' : stay.hotelName);
        const liveRangeLabel = liveIsMultiDay
          ? `D${stay.startDayNumber}–D${stay.startDayNumber + liveDayCount - 1}`
          : `D${stay.startDayNumber}`;

        const labelBody = liveHotelName
          ? (liveIsMultiDay ? liveHotelName : (stay.days[0]?.item?.locationDetails || liveHotelName))
          : (stay.locationDetails || stay.displayName || `Day ${stay.startDayNumber}`);

        const displayTitle = liveIsMultiDay
          ? `${liveRangeLabel}: ${labelBody} (${liveDayCount}d)`
          : `${liveRangeLabel}: ${labelBody}`;

        eventsList.push({
          id: stay.id,
          _id: stay.id,
          stayId: stay.id,
          isItineraryDay: true,
          isMultiDay: liveIsMultiDay,
          dayCount: liveDayCount,
          stay,
          priority: 10, // Last rows: stops & hotel stays always sit below tour & drivers
          isReadOnly: false,
          title: displayTitle,
          displayTitle,
          start: stayStart,
          end: stayEnd,
          startDate: stay.startKey,
          endDate: stay.endKey,
          initialStart: isThisStayModified ? modifiedEvent.initialStart : parseDayKeyLocal(stay.startKey),
          initialEnd: isThisStayModified ? modifiedEvent.initialEnd : parseDayKeyEndOfDay(stay.endKey),
          allDay: true,
          isEditing: isThisStayModified,
          onSave: isThisStayModified ? handleSaveModified : undefined,
          onReset: isThisStayModified ? handleResetModified : undefined,
          onCancel: isThisStayModified ? handleCancelModified : undefined,
          icon: liveIsMultiDay ? (
            <div className="w-4 h-4 rounded-md bg-stone-950 text-amber-300 shrink-0 flex items-center justify-center shadow-2xs">
              <Bed size={10} strokeWidth={2.6} />
            </div>
          ) : (
            <div className="w-4 h-4 rounded-md bg-amber-950 text-amber-300 shrink-0 flex items-center justify-center text-[9px] font-black">
              {stay.startDayNumber}
            </div>
          )
        });
      });
    }

    // 3. Assigned driver events (Filtered when Transfer-Only mode is active)
    const visibleDriverEvents = tripEvents.filter((event) => {
      if (!transferOnlyMode) return true;
      const driverObj = resolveDriverObject(event.driverId, drivers);
      if (!isTransferDriver(driverObj)) return false;
      if (selectedTransferDriverId && String(driverObj?._id) !== String(selectedTransferDriverId)) {
        return false;
      }
      return true;
    });

    const driverEvents = visibleDriverEvents.map(event => {
      const driverObj = resolveDriverObject(event.driverId, drivers) || { _id: event.driverId, name: 'Assigned Driver', driverType: 'Normal' };
      const driverType = getDriverType(driverObj);
      const typeConfig = getDriverTypeConfig(driverType);
      const TypeIcon = typeConfig.icon;

      const driverId = driverObj._id || event.driverId;
      const palette = driverType === 'Transfer'
        ? { ...DRIVER_PALETTES[0], bg: typeConfig.calendarBg, border: typeConfig.calendarBorder, text: '#ffffff' }
        : driverType === 'Hotelbetreuung'
        ? { ...DRIVER_PALETTES[3], bg: typeConfig.calendarBg, border: typeConfig.calendarBorder, text: '#ffffff' }
        : (driverPaletteMap.get(driverId) || DRIVER_PALETTES[0]);

      const isThisModified = modifiedEvent && modifiedEvent.type === 'driver' && modifiedEvent.id === event._id;
      const isThisSelected = selectedEvent && selectedEvent.entityType === 'driver' && selectedEvent._id === event._id && driverForm;

      const startKey = toCalendarDayKey(event.start);
      const endKey = toCalendarDayKey(event.end || event.start) || startKey;
      const parsedStart = parseDayKeyToLocalDate(startKey) || startOfDay(new Date(event.start));
      const parsedEnd = parseDayKeyToLocalDate(endKey, true) || endOfDay(new Date(event.end));

      const eventStart = isThisModified 
        ? startOfDay(modifiedEvent.start) 
        : (isThisSelected ? startOfDay(parseLocalDate(driverForm.start)) : parsedStart);

      const eventEnd = isThisModified 
        ? endOfDay(modifiedEvent.end) 
        : (isThisSelected ? parseLocalDateEndOfDay(driverForm.end) : parsedEnd);

      return {
        ...event,
        id: event._id,
        priority: 1000, // Rows 2+: drivers sit right under the tour (lane index subtracted below)
        title: `Driver: ${driverObj.name} (${event.title || 'Shift'})`,
        displayTitle: driverType === 'Transfer' ? `[Transfer] ${driverObj.name}` : driverObj.name,
        driver: driverObj,
        driverType,
        typeConfig,
        palette,
        start: eventStart,
        end: eventEnd,
        initialStart: isThisModified ? modifiedEvent.initialStart : parsedStart,
        initialEnd: isThisModified ? modifiedEvent.initialEnd : parsedEnd,
        startDate: event.start,
        endDate: event.end,
        isReadOnly: false,
        isEditing: isThisModified,
        onSave: isThisModified ? handleSaveModified : undefined,
        onReset: isThisModified ? handleResetModified : undefined,
        onCancel: isThisModified ? handleCancelModified : undefined,
        icon: (
          <div className="w-4 h-4 rounded-full overflow-hidden bg-white/30 ring-1 ring-white/60 shrink-0 flex items-center justify-center font-extrabold text-[8px] text-white shadow-2xs">
            {driverObj.avatar ? (
              <img src={driverObj.avatar} alt={driverObj.name} className="w-full h-full object-cover" />
            ) : (
              <TypeIcon size={10} strokeWidth={2.5} />
            )}
          </div>
        )
      };
    });

    // 4. Strict row order: Tour -> Drivers -> Stops.
    // react-big-calendar packs events greedily into the first free row, so a stop could slide up into a
    // row left empty by a driver. To prevent it, drivers are split into non-overlapping "lanes" and every
    // lane is padded with invisible spacer events so each driver row is fully occupied across the tour.
    const sortedDrivers = [...driverEvents].sort((a, b) =>
      (a.start.getTime() - b.start.getTime()) || (b.end.getTime() - a.end.getTime())
    );
    const lanes = [];
    sortedDrivers.forEach(ev => {
      let laneIdx = lanes.findIndex(lane => ev.start.getTime() > lane[lane.length - 1].end.getTime());
      if (laneIdx === -1) {
        lanes.push([]);
        laneIdx = lanes.length - 1;
      }
      lanes[laneIdx].push(ev);
      ev.priority = 1000 - laneIdx; // earlier lanes stay higher than later lanes
    });

    const spacers = [];
    if (lanes.length > 0) {
      const allBounds = [...eventsList, ...driverEvents];
      const rangeStart = new Date(Math.min(...allBounds.map(ev => ev.start.getTime())));
      const rangeEnd = new Date(Math.max(...allBounds.map(ev => ev.end.getTime())));

      lanes.forEach((lane, laneIdx) => {
        const pushSpacer = (from, to) => {
          spacers.push({
            id: `lane-spacer-${laneIdx}-${spacers.length}`,
            _id: `lane-spacer-${laneIdx}-${spacers.length}`,
            isSpacer: true,
            isReadOnly: true,
            priority: 1000 - laneIdx,
            title: '',
            displayTitle: '',
            start: startOfDay(from),
            end: endOfDay(to),
            allDay: true
          });
        };

        let cursor = startOfDay(rangeStart);
        lane.forEach(ev => {
          if (ev.start.getTime() > cursor.getTime()) {
            pushSpacer(cursor, addDays(ev.start, -1));
          }
          cursor = startOfDay(addDays(ev.end, 1));
        });
        if (cursor.getTime() <= rangeEnd.getTime()) {
          pushSpacer(cursor, rangeEnd);
        }
      });
    }

    return [...eventsList, ...driverEvents, ...spacers];
  }, [activeTrip, itineraryStays, hotels, tripEvents, drivers, driverPaletteMap, modifiedEvent, selectedEvent, tourForm, itineraryForm, driverForm, showItineraryDays, tourDuration, transferOnlyMode, selectedTransferDriverId]);

  // Event styling
  const eventStyleGetter = (event) => {
    if (event.isSpacer) {
      return {
        style: {
          visibility: 'hidden',
          pointerEvents: 'none',
          background: 'transparent',
          border: '1.5px solid transparent',
          boxShadow: 'none',
          minHeight: '21px',
          height: '21px'
        }
      };
    }

    if (event.isTourSchedule) {
      const isSelected = selectedEvent?._id === event._id;
      const isEditing = event.isEditing;
      return {
        style: {
          backgroundColor: '#09090b',
          border: isEditing ? '2px dashed #f59e0b' : (isSelected ? '2px solid #f59e0b' : '1px solid #27272a'),
          borderRadius: '4px',
          color: '#ffffff',
          fontWeight: '900',
          fontSize: '11px',
          letterSpacing: '0.02em',
          minHeight: '26px',
          height: '26px',
          padding: '0 8px',
          boxShadow: isEditing
            ? '0 10px 25px -3px rgba(0, 0, 0, 0.5), 0 0 15px rgba(245, 158, 11, 0.3)'
            : (isSelected ? '0 0 0 2px rgba(245, 158, 11, 0.45), 0 6px 18px rgba(0, 0, 0, 0.7)' : '0 3px 8px rgba(0, 0, 0, 0.35)'),
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          opacity: 1,
          transition: 'all 0.15s ease',
          cursor: isEditing ? 'grabbing' : 'pointer',
          zIndex: 25
        }
      };
    }

    if (event.isItineraryDay) {
      const isSelected = selectedEvent?.stayId === event.stayId || selectedEvent?._id === event._id;
      const isEditing = event.isEditing;
      const isMultiDay = Boolean(event.isMultiDay);

      if (isMultiDay) {
        return {
          style: {
            backgroundColor: '#d97706',
            border: isEditing ? '2px dashed #ffffff' : (isSelected ? '2px solid #811303' : '1px solid #b45309'),
            borderRadius: '6px',
            color: '#ffffff',
            fontWeight: '900',
            fontSize: '10px',
            minHeight: '22px',
            height: '22px',
            padding: '0 7px',
            boxShadow: isEditing
              ? '0 10px 22px rgba(180, 83, 9, 0.45)'
              : (isSelected ? '0 0 0 2px rgba(129, 19, 3, 0.45), 0 3px 10px rgba(0,0,0,0.22)' : '0 2px 5px rgba(180, 83, 9, 0.3)'),
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            opacity: 1,
            transition: 'all 0.15s ease',
            cursor: isEditing ? 'grabbing' : 'pointer',
            zIndex: 16
          }
        };
      }

      return {
        style: {
          backgroundColor: '#fbbf24',
          border: isEditing ? '2px dashed #811303' : (isSelected ? '2px solid #811303' : '1px solid #d97706'),
          borderRadius: '6px',
          color: '#451a03',
          fontWeight: '800',
          fontSize: '10px',
          minHeight: '20px',
          height: '20px',
          padding: '0 6px',
          boxShadow: isEditing 
            ? '0 8px 18px rgba(217,119,6,0.35)' 
            : (isSelected ? '0 0 0 2px rgba(129, 19, 3, 0.4), 0 2px 6px rgba(0,0,0,0.2)' : '0 1px 3px rgba(0,0,0,0.15)'),
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          opacity: 0.96,
          transition: 'all 0.15s ease',
          cursor: isEditing ? 'grabbing' : 'pointer',
          zIndex: 15
        }
      };
    }

    // Driver Shift
    const palette = event.palette || DRIVER_PALETTES[0];
    const isEditing = event.isEditing;
    const isSelected = selectedEvent?._id === event._id;
    const isTransfer = event.driverType === 'Transfer';

    return {
      style: {
        backgroundColor: palette.bg,
        border: isEditing ? '2px dashed #ffffff' : (isSelected ? '2px solid #ffffff' : `1.5px solid ${palette.border}`),
        borderRadius: isTransfer ? '6px' : '9999px',
        color: palette.text,
        fontWeight: '800',
        fontSize: '10px',
        minHeight: '21px',
        height: '21px',
        padding: '0 8px',
        opacity: 0.96,
        boxShadow: isEditing 
          ? '0 10px 20px -3px rgba(0, 0, 0, 0.4), 0 4px 6px -4px rgba(0, 0, 0, 0.4)' 
          : '0 1px 4px rgba(0,0,0,0.12)',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        transition: 'all 0.15s ease',
        cursor: isEditing ? 'grabbing' : 'pointer',
        zIndex: 10
      }
    };
  };

  // Highlight days falling within the official tour dates
  const dayPropGetter = (date) => {
    if (!activeTrip?.startDate || !activeTrip?.endDate) return {};
    const tripStart = startOfDay(parseLocalDate(activeTrip.startDate));
    const tripEnd = endOfDay(parseLocalDate(activeTrip.endDate));
    const cellDate = startOfDay(date);

    if (cellDate >= tripStart && cellDate <= tripEnd) {
      return {
        className: 'tour-active-day',
        style: {
          backgroundColor: 'rgba(129, 19, 3, 0.04)',
        }
      };
    }
    return {};
  };

  // Open tour editor directly in drawer
  const handleOpenTourEditor = () => {
    setSelectedEvent({
      id: `tour-schedule-${activeTrip?._id || 'main'}`,
      _id: `tour-schedule-${activeTrip?._id || 'main'}`,
      isTourSchedule: true,
      entityType: 'tour'
    });
    setTourForm({
      title: activeTrip?.title || '',
      startDate: formatLocalDate(activeTrip?.startDate),
      endDate: formatLocalDate(activeTrip?.endDate),
      status: activeTrip?.status || 'Inquiry',
      guestType: activeTrip?.guestType || ''
    });
  };

  // Open specific itinerary stay (1-day or multi-day) in drawer
  const handleOpenItineraryStayEditor = (stay, focusDayOffset = 0) => {
    if (!stay) return;
    setSelectedEvent({
      id: stay.id,
      _id: stay.id,
      stayId: stay.id,
      isItineraryDay: true,
      isMultiDay: stay.isMultiDay,
      stay,
      entityType: 'itinerary'
    });
    setItineraryForm(buildEditStayFormFromStay(stay, focusDayOffset));
  };

  // Sidebar content (switches to dedicated Transfer-Only List UI when transferOnlyMode is enabled)
  const sidebarContent = transferOnlyMode ? (
    <TransferDriversListPanel
      drivers={drivers}
      events={tripEvents}
      trips={activeTrip ? [activeTrip] : []}
      selectedDriverId={selectedTransferDriverId}
      onSelectDriverFilter={setSelectedTransferDriverId}
      onSelectEvent={(rawEv) => {
        const driverObj = resolveDriverObject(rawEv.driverId, drivers);
        handleSelectEvent({ ...rawEv, driver: driverObj });
      }}
      onOpenDriverAgenda={onOpenDriverAgenda}
      onAssignTransfer={() => openAssignModal(null, 'Transfer')}
      onClose={() => {
        setTransferOnlyMode(false);
        setSelectedTransferDriverId(null);
      }}
      contextLabel={activeTrip?.title || 'Tour Transfers'}
      emptyEventsMessage="No Transfer driver shifts assigned to this tour yet."
    />
  ) : (
    <div className="h-full flex flex-col justify-between overflow-hidden overscroll-contain">
      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-6 overscroll-contain">
        {/* Unsaved changes alert if an event is staged */}
        {modifiedEvent && (() => {
          const modStartKey = formatLocalDayKey(modifiedEvent.start);
          const modEndKey = formatLocalDayKey(modifiedEvent.end || modifiedEvent.start);
          const modDays = Math.max(1, diffDayKeys(modEndKey, modStartKey) + 1);
          const modDateText = modDays > 1
            ? `${format(modifiedEvent.start, 'MMM dd')} – ${format(modifiedEvent.end, 'MMM dd, yyyy')} (${modDays}d)`
            : format(modifiedEvent.start, 'MMM dd, yyyy');
          return (
            <div className="p-4 bg-amber-500/10 border-2 border-amber-500/40 rounded-2xl animate-in fade-in duration-200">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-black text-xs uppercase mb-1">
                <Sparkles size={15} className="text-amber-500" /> Pending Schedule Modification
              </div>
              <p className="text-xs font-bold text-gray-800 dark:text-slate-200 mb-2">
                {modifiedEvent.title}: {modDateText}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveModified}
                  disabled={isSaving}
                  className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5"
                >
                  <Check size={14} strokeWidth={2.8} /> {isSaving ? 'Saving...' : 'Save Now'}
                </button>
                <button
                  onClick={handleResetModified}
                  className="px-3 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 text-gray-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-all"
                  title="Reset to original date"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>
          );
        })()}

        {/* Tour info header */}
        <div className="bg-gradient-to-br from-gray-950 via-gray-900 to-black text-white p-4 rounded-2xl border border-gray-800 shadow-md relative group">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-2 text-brand-accent font-black text-xs uppercase tracking-wider">
              <CalendarCheck size={16} /> Tour Overview
            </span>
            <button
              onClick={handleOpenTourEditor}
              className="p-1 px-2 bg-white/10 hover:bg-white/20 rounded-lg text-[10px] font-bold text-gray-200 flex items-center gap-1 transition-all"
              title="Edit Tour Schedule & Details"
            >
              <Edit2 size={11} /> Edit
            </button>
          </div>
          <h4 className="font-black text-white text-base leading-snug mb-1">
            {activeTrip?.title}
          </h4>
          <p className="text-xs font-semibold text-gray-300 mb-3">
            {activeTrip?.startDate ? format(parseLocalDate(activeTrip.startDate), 'MMM dd, yyyy') : ''} – {activeTrip?.endDate ? format(parseLocalDate(activeTrip.endDate), 'MMM dd, yyyy') : ''}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/10 rounded-lg text-xs font-black text-gray-200 border border-white/10 shadow-2xs">
              <Clock size={12} className="text-brand-accent" /> {tourDuration} Days Total
            </div>
            {activeTrip?.status && (
              <span className="inline-block px-2.5 py-1 bg-brand-primary/30 rounded-lg text-xs font-black text-brand-accent border border-brand-primary/40">
                {activeTrip.status}
              </span>
            )}
          </div>
        </div>

        {/* Daily Itinerary Stops & Multi-Day Hotel Stays Section */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h5 className="text-xs font-black uppercase tracking-wider text-gray-400 dark:text-slate-500 flex items-center gap-1.5">
              <Bed size={14} className="text-amber-500" /> Stops & Stays ({activeTrip?.itinerary?.length || 0}d)
            </h5>
            <div className="flex items-center gap-1">
              <button
                onClick={() => openAddStopModal()}
                className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-0.5"
                title="Add a new stop or multi-day hotel stay"
              >
                <Plus size={13} /> Add Stop
              </button>
            </div>
          </div>

          {itineraryStays.length > 0 ? (
            <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
              {itineraryStays.map((stay) => {
                const isSelected = selectedEvent?.entityType === 'itinerary' && selectedEvent?.stayId === stay.id;

                // Collect unique scheduled drivers across all days of this stay
                const stayDriverMap = new Map();
                stay.days.forEach((entry) => {
                  const dk = entry.dayKey || resolveItineraryDayKey(entry.item, entry.index, activeTrip?.startDate);
                  getScheduledDriversForDay(dk, tripEvents, drivers).forEach((m) => {
                    if (!stayDriverMap.has(m.event._id)) {
                      stayDriverMap.set(m.event._id, m);
                    }
                  });
                });
                const stayDrivers = Array.from(stayDriverMap.values());

                return (
                  <div 
                    key={stay.id}
                    onClick={() => handleOpenItineraryStayEditor(stay, 0)}
                    className={`p-2.5 rounded-2xl transition-all cursor-pointer flex flex-col gap-1.5 group ${
                      isSelected
                        ? 'bg-slate-900 text-white shadow-md'
                        : stay.isMultiDay
                        ? 'bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50'
                        : 'bg-gray-50 dark:bg-slate-800/60 hover:bg-amber-50/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`px-1.5 h-5 rounded-md font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5 ${
                            stay.isMultiDay
                              ? 'bg-amber-600 text-white'
                              : 'bg-amber-400 text-amber-950'
                          }`}
                        >
                          {stay.dayRangeLabel}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className={`text-xs font-black truncate ${isSelected ? 'text-white' : 'text-gray-900 dark:text-slate-100'}`}>
                              {stay.hotelName || stay.displayName}
                            </p>
                            {stay.isMultiDay && (
                              <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 ${
                                isSelected ? 'bg-amber-500 text-slate-950' : 'bg-stone-900 text-amber-300 dark:bg-amber-500 dark:text-slate-950'
                              }`}>
                                {stay.dayCount}d stay
                              </span>
                            )}
                          </div>
                          {stay.hasDate && (
                            <p className={`text-[10px] font-semibold mt-0.5 ${isSelected ? 'text-slate-300' : 'text-gray-500 dark:text-slate-400'}`}>
                              {stay.isMultiDay
                                ? `${format(parseDayKeyLocal(stay.startKey), 'MMM d')} – ${format(parseDayKeyLocal(stay.endKey), 'MMM d, yyyy')}`
                                : format(parseDayKeyLocal(stay.startKey), 'MMM d, yyyy')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1">
                        {stay.hasDate && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={(e) => handleQuickExtendStay(stay, e)}
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-black transition-all ${
                              isSelected
                                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                : 'bg-slate-900 hover:bg-brand-primary text-white opacity-80 group-hover:opacity-100'
                            }`}
                            title="Stay 1 extra day at this same hotel"
                          >
                            +1d
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Multi-day quick day pills (click any day to jump directly to its tab) */}
                    {stay.isMultiDay && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {stay.days.map((entry, offset) => (
                          <button
                            key={entry.item?._id || `${stay.id}-${offset}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenItineraryStayEditor(stay, offset);
                            }}
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black transition-colors flex items-center gap-1 ${
                              isSelected
                                ? 'bg-white/15 hover:bg-amber-500 hover:text-slate-950 text-white'
                                : 'bg-white dark:bg-slate-900 hover:bg-amber-600 hover:text-white text-slate-700 dark:text-slate-300 shadow-2xs'
                            }`}
                            title={`Edit Day ${entry.dayNumber} (${entry.dayKey ? format(parseDayKeyLocal(entry.dayKey), 'MMM d') : ''})`}
                          >
                            <span>D{entry.dayNumber}</span>
                            {entry.dayKey && (
                              <span className="opacity-75">{format(parseDayKeyLocal(entry.dayKey), 'MMM d')}</span>
                            )}
                            {entry.activityItems?.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Linked Driver(s) for This Stop / Stay */}
                    {stayDrivers.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {stayDrivers.map((m) => (
                          <span
                            key={m.event._id}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-black ${m.typeConfig.solidBadgeClass}`}
                          >
                            <span>{m.driver.name}</span>
                            {m.driverType !== 'Normal' &&
                              (m.driver.name || '').trim().toLowerCase() !== m.typeConfig.shortLabel.toLowerCase() && (
                              <span className="opacity-80">• {m.typeConfig.shortLabel}</span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-3 text-center bg-gray-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-gray-200 dark:border-slate-700 text-xs text-gray-400">
              No itinerary stops yet.
              <button 
                onClick={() => openAddStopModal()} 
                className="block mx-auto mt-1 text-xs font-bold text-brand-primary hover:underline"
              >
                + Add first stop or hotel stay
              </button>
            </div>
          )}
        </div>

        {/* Assigned Drivers Section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h5 className="text-xs font-black uppercase tracking-wider text-gray-400 dark:text-slate-500 flex items-center gap-1.5">
              <Users size={14} /> Assigned Drivers ({assignedDriversSummary.length})
            </h5>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTransferOnlyMode(true)}
                className="px-2 py-0.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-black flex items-center gap-1 transition-colors"
                title="View Transfer-Only Drivers List"
              >
                <ArrowLeftRight size={10} />
                <span>Transfers ({transferEventsCount})</span>
              </button>
              <button
                onClick={() => openAssignModal()}
                className="text-xs font-bold text-brand-primary hover:text-brand-secondary flex items-center gap-1 hover:underline"
              >
                <Plus size={12} /> Assign
              </button>
            </div>
          </div>

          {assignedDriversSummary.length > 0 ? (
            <div className="space-y-2.5">
              {assignedDriversSummary.map(({ driver, typeConfig, palette, totalDays, events }) => (
                <div 
                  key={driver._id} 
                  className={`p-3 rounded-2xl border transition-all ${palette.lightBg} ${palette.borderLight} hover:shadow-md group`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-gray-200 dark:bg-slate-700 shrink-0 border border-white dark:border-slate-600 shadow-xs">
                        {driver.avatar ? (
                          <img src={driver.avatar} alt={driver.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center font-bold text-xs text-gray-600 dark:text-slate-300">
                            {driver.name?.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <div className="font-black text-sm text-gray-900 dark:text-white truncate">
                            {driver.name}
                          </div>
                          {typeConfig && (
                            <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider shrink-0 ${typeConfig.solidBadgeClass}`}>
                              {typeConfig.shortLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-bold text-gray-500 dark:text-slate-400">
                          {events.length} assignment{events.length > 1 ? 's' : ''} • {totalDays}d
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className={`w-3 h-3 rounded-full ${palette.badgeBg} shadow-xs shrink-0`} title="Calendar color" />
                    </div>
                  </div>

                  {/* Quick link to driver's full agenda */}
                  {onOpenDriverAgenda && (
                    <button
                      onClick={() => onOpenDriverAgenda(driver)}
                      className="w-full mt-1 py-1.5 px-2 bg-white/80 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-800 text-[11px] font-bold rounded-xl text-gray-700 dark:text-gray-200 border border-gray-200/50 dark:border-slate-700 flex items-center justify-center gap-1 transition-all shadow-2xs hover:shadow-xs"
                    >
                      <ExternalLink size={11} /> Open Personal Agenda
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 text-center bg-gray-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-gray-200 dark:border-slate-700 text-xs text-gray-500">
              No drivers assigned yet.
            </div>
          )}
        </div>
      </div>

      {/* Calendar Legend sticky at bottom */}
      <div className="p-4 pt-3 border-t border-gray-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs shrink-0 sticky bottom-0 z-10 shadow-[0_-4px_12px_rgba(0,0,0,0.03)] dark:shadow-[0_-4px_12px_rgba(0,0,0,0.2)]">
        <div className="p-3 bg-gray-50/80 dark:bg-slate-800/50 rounded-2xl border border-gray-100 dark:border-slate-700">
          <div className="text-[11px] font-black uppercase tracking-wider text-gray-400 dark:text-slate-500 mb-2">
            Editable Calendar Layers
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-md bg-stone-900 border border-stone-700 flex items-center justify-center text-[10px] text-amber-400 font-black shadow-xs">
                  <CalendarCheck size={10} strokeWidth={2.5} />
                </span>
                <span className="font-bold text-gray-800 dark:text-slate-200 text-xs">Tour Schedule</span>
              </div>
              <span className="text-[10px] text-gray-400">Drag / Click to Edit</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-md bg-amber-400 flex items-center justify-center text-[9px] text-amber-950 font-black shadow-xs">
                  D
                </span>
                <span className="font-bold text-gray-800 dark:text-slate-200 text-xs">Daily Stops</span>
              </div>
              <span className="text-[10px] text-gray-400">Drag / Resize / Edit</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-md bg-amber-600 flex items-center justify-center text-[9px] text-white font-black shadow-xs">
                  <Bed size={10} strokeWidth={2.5} />
                </span>
                <span className="font-bold text-gray-800 dark:text-slate-200 text-xs">Multi-Day Stays</span>
              </div>
              <span className="text-[10px] text-gray-400">Drag edges to extend</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center text-[10px] text-white font-bold shadow-xs">
                  <Car size={10} strokeWidth={2.5} />
                </span>
                <span className="font-bold text-gray-800 dark:text-slate-200 text-xs">Driver Shifts</span>
              </div>
              <span className="text-[10px] text-gray-400">Drag / Click to Edit</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Header Actions with Prominent Save/Reset confirmation whenever changes are staged
  const headerActions = (
    <div className="flex items-center gap-2 flex-wrap">
      {modifiedEvent ? (
        <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/40 px-3 py-1.5 rounded-2xl animate-in fade-in duration-150">
          <span className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Sparkles size={14} className="text-amber-500 animate-spin" />
            {(() => {
              const sKey = formatLocalDayKey(modifiedEvent.start);
              const eKey = formatLocalDayKey(modifiedEvent.end || modifiedEvent.start);
              const daysCount = Math.max(1, diffDayKeys(eKey, sKey) + 1);
              return daysCount > 1
                ? `Schedule Modified: ${format(modifiedEvent.start, 'MMM dd')} – ${format(modifiedEvent.end, 'MMM dd, yyyy')} (${daysCount}d)`
                : `Schedule Modified: ${format(modifiedEvent.start, 'MMM dd, yyyy')}`;
            })()}
          </span>
          <button
            onClick={handleResetModified}
            className="px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 rounded-lg transition-colors flex items-center gap-1"
            title="Reset to original dates"
          >
            <RotateCcw size={12} /> Reset
          </button>
          <button
            onClick={handleCancelModified}
            className="px-2.5 py-1 text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSaveModified}
            disabled={isSaving}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-md transition-all hover:scale-105 flex items-center gap-1.5"
          >
            <Check size={14} strokeWidth={2.8} /> {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setTransferOnlyMode((prev) => {
                if (prev) setSelectedTransferDriverId(null);
                return !prev;
              });
            }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-black rounded-full transition-all shadow-xs ${
              transferOnlyMode
                ? 'bg-sky-600 text-white shadow-sky-600/25'
                : 'bg-slate-900 text-white dark:bg-slate-700 hover:bg-sky-600'
            }`}
            title="Show Transfer-only drivers list and filter calendar to Transfer shifts"
          >
            <ArrowLeftRight size={13} />
            <span>{transferOnlyMode ? 'Transfer Only (Active)' : 'Transfer List'}</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-sky-700">
              {transferEventsCount}
            </span>
          </button>

          <button
            onClick={() => setShowItineraryDays(!showItineraryDays)}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border transition-all ${
              showItineraryDays
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                : 'bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-slate-700 hover:bg-gray-50'
            }`}
            title="Toggle daily itinerary stops on calendar"
          >
            <MapPin size={13} className={showItineraryDays ? "text-amber-600" : "text-gray-400"} />
            {showItineraryDays ? 'Hide Stops' : 'Show Stops'}
          </button>

          <button
            onClick={() => openAddStopModal()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-xs transition-all hover:scale-[1.02]"
            title="Add a new itinerary stop"
          >
            <Plus size={14} /> Add Stop
          </button>

          <button
            onClick={() => openAssignModal()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gray-950 hover:bg-black text-white font-bold text-xs rounded-xl shadow-sm border border-gray-800 transition-all hover:scale-[1.02]"
          >
            <Plus size={14} /> Assign Driver
          </button>
        </>
      )}
    </div>
  );

  return (
    <>
      <AgendaModal
        isOpen={isOpen}
        onClose={onClose}
        title={`${activeTrip?.title || 'Tour'} • Tour Agenda`}
        subtitle={`${activeTrip?.startDate ? format(parseLocalDate(activeTrip.startDate), 'MMM dd') : ''} – ${activeTrip?.endDate ? format(parseLocalDate(activeTrip.endDate), 'MMM dd, yyyy') : ''} (${tourDuration} days) • Fully editable schedule, stops & drivers`}
        icon={CalendarCheck}
        events={calendarEvents}
        defaultDate={activeTrip?.startDate ? parseLocalDate(activeTrip.startDate) : new Date()}
        onEventDrop={handleEventDrop}
        onEventResize={handleEventResize}
        onSelectEvent={handleSelectEvent}
        onSelectSlot={handleSelectSlot}
        eventStyleGetter={eventStyleGetter}
        dayPropGetter={dayPropGetter}
        sidebarContent={sidebarContent}
        headerActions={headerActions}
        availableViews={['year', 'month', 'week', 'agenda']}
        defaultView="year"
      />

      {/* Selected Event Details Drawer / Slide-Over */}
      {selectedEvent && createPortal(
        <div className="fixed inset-y-0 right-0 w-full sm:w-[380px] lg:w-[420px] bg-white dark:bg-slate-900 shadow-2xl z-[100050] border-l border-gray-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between animate-in slide-in-from-right duration-200 overflow-y-auto overscroll-contain">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-slate-800 mb-6">
              <h3 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                {selectedEvent.entityType === 'tour' ? (
                  <>
                    <CalendarCheck size={18} className="text-amber-500" /> Edit Tour Schedule
                  </>
                ) : selectedEvent.entityType === 'itinerary' ? (
                  <>
                    <Bed size={18} className="text-amber-500" /> {itineraryForm.days.length > 1 ? 'Edit Hotel Stay' : 'Edit Itinerary Stop'}
                  </>
                ) : (
                  <>
                    <Car size={18} className="text-brand-primary" /> Edit Driver Assignment
                  </>
                )}
              </h3>
              <button 
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 bg-gray-50 dark:bg-slate-800 rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* 1. TOUR SCHEDULE EDIT FORM */}
            {selectedEvent.entityType === 'tour' && (
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSaveTourDrawer(e);
                }} 
                className="space-y-4"
              >
                <div className="p-3.5 bg-gray-950 text-white rounded-2xl mb-4 border border-gray-800">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-black uppercase text-amber-400">Master Tour Dates</span>
                    <span className="text-xs font-bold text-gray-300">{tourDuration} Days Total</span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Adjusting these dates reschedules the primary tour duration across the agenda.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    Tour Title *
                  </label>
                  <input
                    type="text"
                    value={tourForm.title}
                    onChange={(e) => setTourForm({ ...tourForm, title: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-sm text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Start Date *
                    </label>
                    <input
                      type="date"
                      value={tourForm.startDate}
                      onChange={(e) => setTourForm({ ...tourForm, startDate: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      End Date *
                    </label>
                    <input
                      type="date"
                      value={tourForm.endDate}
                      onChange={(e) => setTourForm({ ...tourForm, endDate: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Status
                    </label>
                    <select
                      value={tourForm.status}
                      onChange={(e) => setTourForm({ ...tourForm, status: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                    >
                      <option value="Inquiry">Inquiry</option>
                      <option value="Proposal">Proposal</option>
                      <option value="Booked">Booked</option>
                      <option value="Active">Active</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Guest Type
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Honeymoon, Family"
                      value={tourForm.guestType}
                      onChange={(e) => setTourForm({ ...tourForm, guestType: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-semibold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleSaveTourDrawer}
                    disabled={isSaving}
                    className="w-full py-2.5 bg-gray-950 hover:bg-black text-white font-bold text-sm rounded-xl shadow-md border border-gray-800 flex items-center justify-center gap-2 transition-all"
                  >
                    <Check size={16} /> {isSaving ? 'Saving...' : 'Save Tour Schedule'}
                  </button>
                </div>
              </form>
            )}

            {/* 2. ITINERARY STOP / MULTI-DAY HOTEL STAY EDIT FORM */}
            {selectedEvent.entityType === 'itinerary' && (() => {
              const editDaysCount = Math.max(1, itineraryForm.days.length || (itineraryForm.startDate && itineraryForm.endDate ? diffDayKeys(itineraryForm.endDate, itineraryForm.startDate) + 1 : 1));
              const isMultiDayEdit = editDaysCount > 1;
              const checkoutDateStr = itineraryForm.endDate ? addDaysToKey(itineraryForm.endDate, 1) : '';
              const activeDayDraft = activeEditStayDay || {
                dayNumber: selectedEvent?.stay?.startDayNumber || 1,
                date: itineraryForm.startDate,
                locationDetails: '',
                activities: '',
                activityItems: [],
                coordinates: itineraryForm.coordinates
              };
              const editHotelSuggestions = getQuickHotelSuggestions(
                activeTrip?.itinerary || [],
                itineraryForm.startDate,
                hotels,
                itineraryForm.hotel
              );
              const selectedHotelObj = resolveHotelObject(itineraryForm.hotel, hotels);

              const applyQuickHotelToEdit = (hotelObj) => {
                if (!hotelObj) return;
                setItineraryForm((prev) => {
                  const formattedLoc = formatStopLocation(hotelObj);
                  const hotelCoords = (hotelObj.coordinates && hotelObj.coordinates.lat && hotelObj.coordinates.lng)
                    ? { lat: Number(hotelObj.coordinates.lat), lng: Number(hotelObj.coordinates.lng) }
                    : prev.coordinates;
                  return {
                    ...prev,
                    hotel: hotelObj._id,
                    coordinates: hotelCoords,
                    days: prev.days.map((d) => ({
                      ...d,
                      coordinates: hotelCoords || d.coordinates,
                      locationDetails: (!d.locationDetails || !d.locationDetails.trim()) && formattedLoc
                        ? formattedLoc
                        : d.locationDetails
                    }))
                  };
                });
              };

              return (
                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSaveItineraryDrawer(e);
                  }} 
                  className="space-y-4"
                >
                  {/* Solid High-Contrast Stay Summary Banner */}
                  <div className={`p-3.5 rounded-2xl flex items-center justify-between gap-2 shadow-sm ${
                    isMultiDayEdit
                      ? 'bg-amber-600 text-white'
                      : 'bg-amber-400 text-amber-950'
                  }`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black uppercase tracking-wider">
                          {isMultiDayEdit
                            ? `Days ${activeDayDraft.dayNumber ? (itineraryForm.days[0]?.dayNumber || 1) : 1}–${(itineraryForm.days[0]?.dayNumber || 1) + editDaysCount - 1} • ${editDaysCount}-Day Stay`
                            : `Day ${activeDayDraft.dayNumber || 1} Stop`}
                        </span>
                      </div>
                      {selectedHotelObj?.name && (
                        <p className={`text-[11px] font-bold truncate mt-0.5 ${isMultiDayEdit ? 'text-amber-100' : 'text-amber-900'}`}>
                          {selectedHotelObj.name}
                          {checkoutDateStr && (
                            <span className="opacity-85"> • Check-out {format(parseDayKeyLocal(checkoutDateStr), 'MMM dd')}</span>
                          )}
                        </p>
                      )}
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-black whitespace-nowrap shrink-0 ${
                      isMultiDayEdit ? 'bg-stone-950 text-amber-300' : 'bg-amber-950 text-amber-200'
                    }`}>
                      {itineraryForm.startDate
                        ? (isMultiDayEdit && itineraryForm.endDate
                            ? `${format(parseDayKeyLocal(itineraryForm.startDate), 'MMM dd')} – ${format(parseDayKeyLocal(itineraryForm.endDate), 'MMM dd')}`
                            : format(parseDayKeyLocal(itineraryForm.startDate), 'EEE, MMM dd'))
                        : 'No date'}
                    </span>
                  </div>

                  {/* Stay Dates & Duration Controls */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                        <Moon size={13} className="text-amber-600" /> Stay Dates & Duration
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!itineraryForm.startDate) return;
                          const baseEnd = itineraryForm.endDate || itineraryForm.startDate;
                          updateEditStayDateRange(itineraryForm.startDate, addDaysToKey(baseEnd, 1));
                        }}
                        className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-brand-primary dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 text-white text-[10px] font-black flex items-center gap-1 transition-colors shadow-2xs"
                        title="Add 1 extra day/night at this same hotel"
                      >
                        <Plus size={11} strokeWidth={3} /> +1 Extra Day
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                          Check-in / Start *
                        </label>
                        <input
                          type="date"
                          value={itineraryForm.startDate}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            if (!nextStart) return;
                            if (itineraryForm.days.length <= 1) {
                              setItineraryForm((prev) => ({
                                ...prev,
                                startDate: nextStart,
                                endDate: nextStart,
                                days: prev.days.length > 0
                                  ? [{ ...prev.days[0], date: nextStart }]
                                  : [{ origIndex: null, _id: null, dayNumber: 1, date: nextStart, locationDetails: '', activities: '', activityItems: [], coordinates: prev.coordinates }]
                              }));
                              return;
                            }
                            if (itineraryForm.endDate && nextStart > itineraryForm.endDate) {
                              const delta = diffDayKeys(nextStart, itineraryForm.startDate);
                              setItineraryForm((prev) => ({
                                ...prev,
                                startDate: nextStart,
                                endDate: addDaysToKey(prev.endDate, delta),
                                days: prev.days.map((d) => ({
                                  ...d,
                                  date: d.date ? addDaysToKey(d.date, delta) : nextStart
                                }))
                              }));
                              return;
                            }
                            updateEditStayDateRange(nextStart, itineraryForm.endDate || nextStart);
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-amber-500"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                          Last Day (Inclusive) *
                        </label>
                        <input
                          type="date"
                          min={itineraryForm.startDate || undefined}
                          value={itineraryForm.endDate || itineraryForm.startDate}
                          onChange={(e) => {
                            const nextEnd = e.target.value;
                            if (!nextEnd || !itineraryForm.startDate) return;
                            updateEditStayDateRange(itineraryForm.startDate, nextEnd < itineraryForm.startDate ? itineraryForm.startDate : nextEnd);
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-amber-500"
                          required
                        />
                      </div>
                    </div>

                    {/* Stepper + Quick Duration Chips */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                      <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          disabled={editDaysCount <= 1 || !itineraryForm.startDate}
                          onClick={() => {
                            if (editDaysCount <= 1 || !itineraryForm.startDate) return;
                            updateEditStayDateRange(itineraryForm.startDate, addDaysToKey(itineraryForm.startDate, editDaysCount - 2));
                          }}
                          className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                          title="Shorten stay by 1 day"
                        >
                          <Minus size={12} strokeWidth={2.8} />
                        </button>
                        <span className="text-xs font-black text-slate-900 dark:text-white px-2">
                          {editDaysCount} {editDaysCount === 1 ? 'Day' : 'Days'}
                        </span>
                        <button
                          type="button"
                          disabled={!itineraryForm.startDate}
                          onClick={() => {
                            if (!itineraryForm.startDate) return;
                            updateEditStayDateRange(itineraryForm.startDate, addDaysToKey(itineraryForm.startDate, editDaysCount));
                          }}
                          className="w-6 h-6 rounded-full bg-slate-900 dark:bg-amber-500 hover:bg-brand-primary text-white dark:text-slate-950 flex items-center justify-center transition-colors"
                          title="Extend stay by 1 day"
                        >
                          <Plus size={12} strokeWidth={2.8} />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4].map((dNum) => (
                          <button
                            key={dNum}
                            type="button"
                            disabled={!itineraryForm.startDate}
                            onClick={() => {
                              if (!itineraryForm.startDate) return;
                              updateEditStayDateRange(itineraryForm.startDate, addDaysToKey(itineraryForm.startDate, dNum - 1));
                            }}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black transition-all ${
                              editDaysCount === dNum
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {dNum}d
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Hotel Accommodation (Shared Across Stay) + Same Hotel Quick-Pick */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                        Hotel Accommodation {isMultiDayEdit && <span className="text-amber-600 dark:text-amber-400 font-black">• All {editDaysCount} Days</span>}
                      </label>
                    </div>

                    {/* Quick Same-Hotel Buttons */}
                    {(editHotelSuggestions.previousHotel || editHotelSuggestions.tripHotels.length > 0) && (
                      <div className="space-y-1.5">
                        {editHotelSuggestions.previousHotel && (
                          <button
                            type="button"
                            onClick={() => applyQuickHotelToEdit(editHotelSuggestions.previousHotel.hotelObj)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-900 hover:bg-brand-primary text-white text-xs font-bold flex items-center justify-between gap-2 transition-colors shadow-2xs"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Bed size={13} className="text-amber-400 shrink-0" />
                              <span className="truncate">
                                Same hotel as Day {editHotelSuggestions.previousHotel.dayNumber}: {editHotelSuggestions.previousHotel.name}
                              </span>
                            </span>
                            {editHotelSuggestions.previousHotel.isConsecutive && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black uppercase shrink-0">
                                Merges Stay
                              </span>
                            )}
                          </button>
                        )}
                        {editHotelSuggestions.tripHotels.filter((h) => !h.isPrevious).length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {editHotelSuggestions.tripHotels
                              .filter((h) => !h.isPrevious)
                              .slice(0, 4)
                              .map((h) => (
                                <button
                                  key={h.hotelId}
                                  type="button"
                                  onClick={() => applyQuickHotelToEdit(h.hotelObj)}
                                  className="px-2.5 py-1 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-amber-600 hover:text-white text-slate-800 dark:text-slate-200 text-[10px] font-black transition-colors flex items-center gap-1 max-w-full"
                                >
                                  <Bed size={10} className="shrink-0" />
                                  <span className="truncate">{h.name}</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    <HotelSelect
                      value={itineraryForm.hotel}
                      onChange={(hotelId, hotelObj) => {
                        setItineraryForm(prev => {
                          const formattedLoc = hotelObj ? formatStopLocation(hotelObj) : '';
                          const hotelCoords = (hotelObj?.coordinates && hotelObj.coordinates.lat && hotelObj.coordinates.lng)
                            ? { lat: Number(hotelObj.coordinates.lat), lng: Number(hotelObj.coordinates.lng) }
                            : prev.coordinates;

                          return {
                            ...prev,
                            hotel: hotelId,
                            coordinates: hotelCoords,
                            days: prev.days.map((d) => ({
                              ...d,
                              coordinates: hotelObj ? (hotelCoords || d.coordinates) : d.coordinates,
                              locationDetails: formattedLoc && (!d.locationDetails || !d.locationDetails.trim())
                                ? formattedLoc
                                : d.locationDetails
                            }))
                          };
                        });
                      }}
                      label=""
                      modalZIndex="z-[100080]"
                    />
                  </div>

                  {/* Per-Day Tabs When Stay Spans Multiple Days */}
                  {isMultiDayEdit && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Daily Plan ({itineraryForm.days.length} Days)
                        </span>
                        {selectedEvent?.stay?.isMultiDay &&
                          activeDayDraft.origIndex !== null &&
                          activeDayDraft.origIndex !== undefined && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSplitDayFromStay(itineraryForm.activeDayOffset)}
                              className="px-2.5 py-1 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-brand-primary hover:text-white text-slate-700 dark:text-slate-200 text-[10px] font-black flex items-center gap-1 transition-colors"
                              title="Detach this day so you can assign a different hotel to it"
                            >
                              <Split size={10} /> Different Hotel on Day {activeDayDraft.dayNumber}
                            </button>
                          )}
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                        {itineraryForm.days.map((dayDraft, offset) => {
                          const isActiveTab = offset === itineraryForm.activeDayOffset;
                          const actCount = Array.isArray(dayDraft.activityItems) ? dayDraft.activityItems.length : 0;
                          return (
                            <button
                              key={`${dayDraft.date}-${offset}`}
                              type="button"
                              onClick={() => setItineraryForm((prev) => ({ ...prev, activeDayOffset: offset }))}
                              className={`px-3 py-1.5 rounded-full text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all ${
                                isActiveTab
                                  ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              <span>Day {dayDraft.dayNumber || offset + 1}</span>
                              {dayDraft.date && (
                                <span className="opacity-75 text-[10px]">
                                  {format(parseDayKeyLocal(dayDraft.date), 'MMM d')}
                                </span>
                              )}
                              {actCount > 0 && (
                                <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-black ${
                                  isActiveTab ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-white dark:bg-slate-600'
                                }`}>
                                  {actCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Active Day's Location Details */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Destination / Location Details {isMultiDayEdit ? `(Day ${activeDayDraft.dayNumber})` : ''}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Antananarivo - Andasibe"
                      value={activeDayDraft.locationDetails || ''}
                      onChange={(e) => updateActiveEditDay({ locationDetails: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-sm text-gray-900 dark:text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Active Day's Activities */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                      Activities & Highlights {isMultiDayEdit && activeDayDraft.date ? `• ${format(parseDayKeyLocal(activeDayDraft.date), 'MMM d')}` : ''}
                    </label>
                    <ActivityBuilder
                      compact
                      activityItems={activeDayDraft.activityItems || []}
                      activitiesText={activeDayDraft.activities || ''}
                      hotelObj={selectedHotelObj}
                      locationDetails={activeDayDraft.locationDetails || ''}
                      onChange={(nextItems, nextText) =>
                        updateActiveEditDay({
                          activityItems: nextItems,
                          activities: nextText
                        })
                      }
                      onApplyCoordinates={(coords, title) => {
                        updateActiveEditDay({ coordinates: coords });
                        toast.success(`Pinned stop location to "${title}"`);
                      }}
                      dropdownZIndex="z-[100078]"
                      modalZIndex="z-[100085]"
                    />
                  </div>

                  {/* Linked Driver Schedule for Active Day Date */}
                  {(() => {
                    const stopDayKey = toCalendarDayKey(activeDayDraft.date || itineraryForm.startDate);
                    const linkedDrivers = getScheduledDriversForDay(stopDayKey, tripEvents, drivers);
                    return (
                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <Car size={13} className="text-brand-primary" />
                            Scheduled Driver(s) {isMultiDayEdit && activeDayDraft.date ? `(${format(parseDayKeyLocal(activeDayDraft.date), 'MMM d')})` : ''} ({linkedDrivers.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const d = stopDayKey ? parseDayKeyLocal(stopDayKey) : new Date();
                              setSelectedEvent(null);
                              openAssignModal({ start: d, end: d });
                            }}
                            className="px-2.5 py-1 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-brand-primary dark:hover:bg-brand-primary dark:hover:text-white text-[10px] font-black flex items-center gap-1 transition-colors"
                          >
                            <Plus size={11} /> Assign for Day
                          </button>
                        </div>

                        {linkedDrivers.length > 0 ? (
                          <div className="space-y-1.5">
                            {linkedDrivers.map((match) => {
                              const TypeIcon = match.typeConfig.icon;
                              return (
                                <div
                                  key={match.event._id}
                                  onClick={() => handleSelectEvent({ ...match.event, driver: match.driver })}
                                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 hover:border-brand-primary cursor-pointer flex items-center justify-between gap-2 transition-colors"
                                  title="Click to edit this driver assignment"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-1 shrink-0 ${match.typeConfig.solidBadgeClass}`}>
                                      <TypeIcon size={9} />
                                      {match.typeConfig.shortLabel}
                                    </span>
                                    <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                      {match.driver.name}
                                    </span>
                                  </div>
                                  <Edit2 size={12} className="text-slate-400 shrink-0" />
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 italic">
                            No driver shift covers this stop date yet.
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Location Map & Coordinates Picker for Editing Stop */}
                  {(() => {
                    const dayCoords = activeDayDraft.coordinates || itineraryForm.coordinates;
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-gray-700 dark:text-slate-300 flex items-center gap-1.5">
                            <MapIcon size={14} className="text-amber-500" />
                            Stop Location Pin & Coordinates
                          </label>
                          {dayCoords && (
                            <span className="text-[11px] font-mono font-bold text-amber-950 dark:text-amber-950 bg-amber-400 px-2 py-0.5 rounded-lg">
                              {Number(dayCoords.lat).toFixed(4)}, {Number(dayCoords.lng).toFixed(4)}
                            </span>
                          )}
                        </div>

                        <div className="h-36 w-full rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 shadow-inner relative group bg-gray-100 dark:bg-slate-800">
                          {isGoogleMapsLoaded ? (
                            <>
                              <GoogleMap
                                mapContainerStyle={{ width: '100%', height: '100%', borderRadius: '1rem' }}
                                center={dayCoords || { lat: -18.8792, lng: 47.5079 }}
                                zoom={dayCoords ? 8 : 7}
                                options={{ disableDefaultUI: true, zoomControl: false, draggable: false }}
                              >
                                {dayCoords && (
                                  <MarkerF position={dayCoords} />
                                )}
                              </GoogleMap>
                              <div 
                                className="absolute inset-0 z-[10] cursor-pointer bg-black/5 hover:bg-black/15 transition-all flex items-start p-2"
                                onClick={() => setExpandedMapMode('edit')}
                              >
                                <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur px-2.5 py-1.5 rounded-xl text-[11px] font-black text-gray-700 dark:text-gray-200 shadow-sm transition-transform group-hover:scale-105 flex items-center gap-1.5 border border-gray-100 dark:border-slate-800">
                                  <Maximize2 size={13} className="text-amber-500" /> Click to edit location on map
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                              Loading Map...
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleSaveItineraryDrawer}
                      disabled={isSaving}
                      className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-black text-sm rounded-xl shadow-md shadow-amber-600/20 flex items-center justify-center gap-2 transition-all hover:-translate-y-0.5"
                    >
                      <Check size={16} /> {isSaving ? 'Saving...' : (isMultiDayEdit ? `Save ${editDaysCount}-Day Hotel Stay` : 'Save Itinerary Stop')}
                    </button>
                  </div>
                </form>
              );
            })()}

            {/* 3. DRIVER ASSIGNMENT EDIT FORM */}
            {selectedEvent.entityType === 'driver' && (
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSaveDriverDrawer(e);
                }} 
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                    Assigned Driver *
                  </label>
                  <DriverSelect
                    value={driverForm.driverId}
                    onChange={(id) => setDriverForm({ ...driverForm, driverId: id })}
                    label=""
                    modalZIndex="z-[100080]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    Assignment Title
                  </label>
                  <input
                    type="text"
                    value={driverForm.title}
                    onChange={(e) => setDriverForm({ ...driverForm, title: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-sm text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Start Date *
                    </label>
                    <input
                      type="date"
                      value={driverForm.start}
                      onChange={(e) => setDriverForm({ ...driverForm, start: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      End Date *
                    </label>
                    <input
                      type="date"
                      value={driverForm.end}
                      onChange={(e) => setDriverForm({ ...driverForm, end: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    Notes
                  </label>
                  <textarea
                    value={driverForm.notes}
                    onChange={(e) => setDriverForm({ ...driverForm, notes: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-semibold text-xs text-gray-900 dark:text-white outline-none focus:border-brand-primary min-h-[90px]"
                    placeholder="Notes about this assignment..."
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleSaveDriverDrawer}
                    disabled={isSaving}
                    className="w-full py-2.5 bg-brand-primary hover:bg-brand-secondary text-white font-bold text-sm rounded-xl shadow-md shadow-brand-primary/20 transition-all hover:-translate-y-0.5"
                  >
                    {isSaving ? 'Saving...' : 'Save Assignment'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Drawer Footer Actions */}
          <div className="space-y-2 pt-6 border-t border-gray-100 dark:border-slate-800">
            {selectedEvent.entityType === 'tour' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedEvent(null);
                  openAssignModal();
                }}
                className="w-full py-2.5 bg-brand-primary hover:bg-brand-secondary text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-md shadow-brand-primary/20"
              >
                <Plus size={14} /> Assign Driver to this Tour
              </button>
            )}

            {selectedEvent.entityType === 'itinerary' && selectedEvent.stay && (
              selectedEvent.stay.isMultiDay ? (
                <div className="space-y-2">
                  {activeEditStayDay?.origIndex !== null && activeEditStayDay?.origIndex !== undefined && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItineraryStay(selectedEvent.stay, activeEditStayDay.origIndex)}
                      className="w-full py-2 bg-slate-100 hover:bg-red-600 hover:text-white dark:bg-slate-800 dark:hover:bg-red-600 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all"
                    >
                      <Trash2 size={13} /> Remove Day {activeEditStayDay.dayNumber} Only
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteItineraryStay(selectedEvent.stay, null)}
                    className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
                  >
                    <Trash2 size={14} /> Remove Entire {selectedEvent.stay.dayCount}-Day Stay
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDeleteItineraryStay(selectedEvent.stay, null)}
                  className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
                >
                  <Trash2 size={14} /> Remove Itinerary Stop
                </button>
              )
            )}

            {selectedEvent.entityType === 'driver' && (
              <>
                {onOpenDriverAgenda && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetDriver = selectedEvent.driver;
                      setSelectedEvent(null);
                      onOpenDriverAgenda(targetDriver);
                    }}
                    className="w-full py-2.5 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all"
                  >
                    <ExternalLink size={14} /> Open {selectedEvent.driver?.name}'s Personal Agenda
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteAssignment(selectedEvent._id)}
                  className="w-full py-2.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all"
                >
                  <Trash2 size={14} /> Remove Driver from Tour
                </button>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Assign Driver Dialog */}
      {isAssignModalOpen && createPortal(
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100060] flex items-center justify-center p-4"
          onClick={() => setIsAssignModalOpen(false)}
        >
          <div 
            className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 md:p-8 max-w-md w-full shadow-2xl border border-gray-100 dark:border-slate-800 animate-in fade-in zoom-in duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-black text-gray-900 dark:text-white flex items-center gap-2">
                <Car size={22} className="text-brand-primary" /> Assign Driver to Tour
              </h2>
              <button 
                type="button"
                onClick={() => setIsAssignModalOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 bg-gray-50 dark:bg-slate-800 rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form 
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleAssignSubmit(e);
              }} 
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                  Select Driver *
                </label>
                <DriverSelect
                  value={assignForm.driverId}
                  onChange={(id) => setAssignForm({ ...assignForm, driverId: id })}
                  label=""
                  defaultTypeFilter={assignDefaultTypeFilter}
                  modalZIndex="z-[100080]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                  Assignment Title
                </label>
                <input
                  type="text"
                  value={assignForm.title}
                  onChange={(e) => setAssignForm({ ...assignForm, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-semibold text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    value={assignForm.start}
                    onChange={(e) => setAssignForm({ ...assignForm, start: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs outline-none focus:border-brand-primary"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    value={assignForm.end}
                    onChange={(e) => setAssignForm({ ...assignForm, end: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs outline-none focus:border-brand-primary"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  value={assignForm.notes}
                  onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                  className="w-full px-3.5 py-2 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-semibold text-xs outline-none focus:border-brand-primary min-h-[70px]"
                  placeholder="Optional assignment notes..."
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleAssignSubmit}
                  disabled={!assignForm.driverId}
                  className="w-full py-3 bg-brand-primary hover:bg-brand-secondary disabled:opacity-50 text-white font-bold rounded-xl shadow-lg shadow-brand-primary/20 transition-all hover:-translate-y-0.5"
                >
                  Confirm Driver Assignment
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Add Itinerary Stop / Multi-Day Hotel Stay Dialog */}
      {isAddStopModalOpen && createPortal(
        (() => {
          const newStopDays = newStopForm.startDate
            ? Math.max(1, diffDayKeys(newStopForm.endDate || newStopForm.startDate, newStopForm.startDate) + 1)
            : 1;
          const isNewMultiDay = newStopDays > 1;
          const newCheckoutKey = newStopForm.endDate
            ? addDaysToKey(newStopForm.endDate, 1)
            : (newStopForm.startDate ? addDaysToKey(newStopForm.startDate, 1) : '');
          const quickSuggestions = getQuickHotelSuggestions(
            activeTrip?.itinerary || [],
            newStopForm.startDate,
            hotels,
            ''
          );

          const applyQuickHotelToNew = (hotelObj) => {
            if (!hotelObj) return;
            setNewStopForm((prev) => {
              const updated = { ...prev, hotel: hotelObj._id };
              if (hotelObj.coordinates && hotelObj.coordinates.lat && hotelObj.coordinates.lng) {
                updated.coordinates = {
                  lat: Number(hotelObj.coordinates.lat),
                  lng: Number(hotelObj.coordinates.lng)
                };
              }
              const formattedLoc = formatStopLocation(hotelObj);
              if (formattedLoc && (!prev.locationDetails || !prev.locationDetails.trim())) {
                updated.locationDetails = formattedLoc;
              }
              return updated;
            });
          };

          const setNewStopDuration = (days) => {
            if (!newStopForm.startDate) return;
            const safeDays = Math.max(1, Math.min(90, days));
            setNewStopForm((prev) => ({
              ...prev,
              endDate: addDaysToKey(prev.startDate, safeDays - 1)
            }));
          };

          return (
            <div 
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100060] flex items-center justify-center p-4"
              onClick={() => {
                setIsAddStopModalOpen(false);
                setExpandedMapMode(null);
              }}
            >
              <div 
                className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 md:p-8 max-w-lg w-full shadow-2xl border border-gray-100 dark:border-slate-800 animate-in fade-in zoom-in duration-200 max-h-[92vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between mb-5 shrink-0">
                  <div>
                    <h2 className="text-xl font-black text-gray-900 dark:text-white flex items-center gap-2">
                      <Bed size={22} className="text-amber-500" /> {isNewMultiDay ? `Add ${newStopDays}-Day Hotel Stay` : 'Add Stop / Hotel Stay'}
                    </h2>
                    <p className="text-xs font-semibold text-gray-400 mt-0.5">
                      Stay 1 day or span multiple consecutive days in the same hotel
                    </p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      setIsAddStopModalOpen(false);
                      setExpandedMapMode(null);
                    }}
                    className="p-2 text-gray-400 hover:text-gray-600 bg-gray-50 dark:bg-slate-800 rounded-full transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAddStopSubmit(e);
                  }} 
                  className="space-y-4 overflow-y-auto pr-1 flex-1 min-h-0"
                >
                  {/* Stay Dates & Multi-Day Duration Picker */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                          Check-in / Start Date *
                        </label>
                        <input
                          type="date"
                          value={newStopForm.startDate}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setNewStopForm((prev) => ({
                              ...prev,
                              startDate: nextStart,
                              endDate: prev.endDate && prev.endDate >= nextStart ? prev.endDate : nextStart
                            }));
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-amber-500"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-1">
                          Last Day (Inclusive) *
                        </label>
                        <input
                          type="date"
                          min={newStopForm.startDate || undefined}
                          value={newStopForm.endDate || newStopForm.startDate}
                          onChange={(e) => {
                            const nextEnd = e.target.value;
                            setNewStopForm((prev) => ({
                              ...prev,
                              endDate: nextEnd >= prev.startDate ? nextEnd : prev.startDate
                            }));
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl font-bold text-xs text-gray-900 dark:text-white outline-none focus:border-amber-500"
                          required
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2 py-1 rounded-full border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          disabled={newStopDays <= 1}
                          onClick={() => setNewStopDuration(newStopDays - 1)}
                          className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 disabled:opacity-40 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                          title="Decrease stay by 1 day"
                        >
                          <Minus size={12} strokeWidth={2.8} />
                        </button>
                        <span className="text-xs font-black text-slate-900 dark:text-white px-2">
                          {newStopDays} {newStopDays === 1 ? 'Day' : 'Days'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setNewStopDuration(newStopDays + 1)}
                          className="w-6 h-6 rounded-full bg-slate-900 dark:bg-amber-500 hover:bg-brand-primary text-white dark:text-slate-950 flex items-center justify-center transition-colors"
                          title="Increase stay by 1 day"
                        >
                          <Plus size={12} strokeWidth={2.8} />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((dNum) => (
                          <button
                            key={dNum}
                            type="button"
                            onClick={() => setNewStopDuration(dNum)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black transition-all ${
                              newStopDays === dNum
                                ? 'bg-amber-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {dNum}d
                          </button>
                        ))}
                      </div>
                    </div>

                    {isNewMultiDay && newStopForm.startDate && (
                      <div className="px-3 py-2 rounded-xl bg-amber-600 text-white text-[11px] font-black flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <Moon size={12} /> {newStopDays}-Day / {newStopDays}-Night Hotel Stay
                        </span>
                        <span className="text-amber-100 font-bold">
                          Check-out {format(parseDayKeyLocal(newCheckoutKey), 'MMM dd')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Hotel Accommodation + Same Hotel Quick-Pick */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                      Hotel Accommodation {isNewMultiDay && <span className="text-amber-600 dark:text-amber-400 font-black">• Applied to all {newStopDays} days</span>}
                    </label>

                    {(quickSuggestions.previousHotel || quickSuggestions.tripHotels.length > 0) && (
                      <div className="space-y-1.5">
                        {quickSuggestions.previousHotel && (() => {
                          const isPrevPicked = newStopForm.hotel === quickSuggestions.previousHotel.hotelId;
                          return (
                            <button
                              type="button"
                              onClick={() => applyQuickHotelToNew(quickSuggestions.previousHotel.hotelObj)}
                              className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors shadow-2xs ${
                                isPrevPicked
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 hover:bg-brand-primary text-white'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {isPrevPicked ? <Check size={13} strokeWidth={3} className="shrink-0" /> : <Bed size={13} className="text-amber-400 shrink-0" />}
                                <span className="truncate">
                                  Same hotel as Day {quickSuggestions.previousHotel.dayNumber}: {quickSuggestions.previousHotel.name}
                                </span>
                              </span>
                              {quickSuggestions.previousHotel.isConsecutive && (
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                                  isPrevPicked ? 'bg-white text-emerald-700' : 'bg-amber-500 text-slate-950'
                                }`}>
                                  Continues Stay
                                </span>
                              )}
                            </button>
                          );
                        })()}

                        {quickSuggestions.tripHotels.filter((h) => !h.isPrevious).length > 0 && (
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Also on trip:</span>
                            {quickSuggestions.tripHotels
                              .filter((h) => !h.isPrevious)
                              .slice(0, 4)
                              .map((h) => {
                                const isPicked = newStopForm.hotel === h.hotelId;
                                return (
                                  <button
                                    key={h.hotelId}
                                    type="button"
                                    onClick={() => applyQuickHotelToNew(h.hotelObj)}
                                    className={`px-2.5 py-1 rounded-full text-[10px] font-black transition-colors flex items-center gap-1 max-w-full ${
                                      isPicked
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-200 dark:bg-slate-800 hover:bg-amber-600 hover:text-white text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <Bed size={10} className="shrink-0" />
                                    <span className="truncate">{h.name}</span>
                                  </button>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    )}

                    <HotelSelect
                      value={newStopForm.hotel}
                      onChange={(hotelId, hotelObj) => {
                        setNewStopForm(prev => {
                          const updated = { ...prev, hotel: hotelId };
                          if (hotelObj) {
                            if (hotelObj.coordinates && hotelObj.coordinates.lat && hotelObj.coordinates.lng) {
                              updated.coordinates = {
                                lat: Number(hotelObj.coordinates.lat),
                                lng: Number(hotelObj.coordinates.lng)
                              };
                            }
                            const formattedLoc = formatStopLocation(hotelObj);
                            if (formattedLoc && (!prev.locationDetails || !prev.locationDetails.trim())) {
                              updated.locationDetails = formattedLoc;
                            }
                          }
                          return updated;
                        });
                      }}
                      label=""
                      modalZIndex="z-[100080]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      Destination / Location Details
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Antananarivo - Antsirabe"
                      value={newStopForm.locationDetails}
                      onChange={(e) => setNewStopForm({ ...newStopForm, locationDetails: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl font-semibold text-sm text-gray-900 dark:text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                        Activities & Highlights {isNewMultiDay ? '(First Day)' : ''}
                      </label>
                      {isNewMultiDay && (
                        <span className="text-[10px] font-semibold text-slate-400">
                          Customize each day individually after adding
                        </span>
                      )}
                    </div>
                    <ActivityBuilder
                      compact
                      activityItems={newStopForm.activityItems}
                      activitiesText={newStopForm.activities}
                      hotelObj={hotels.find((h) => h._id === newStopForm.hotel) || null}
                      locationDetails={newStopForm.locationDetails}
                      onChange={(nextItems, nextText) =>
                        setNewStopForm((prev) => ({
                          ...prev,
                          activityItems: nextItems,
                          activities: nextText
                        }))
                      }
                      onApplyCoordinates={(coords, title) => {
                        setNewStopForm((prev) => ({ ...prev, coordinates: coords }));
                        toast.success(`Pinned stop location to "${title}"`);
                      }}
                      dropdownZIndex="z-[100078]"
                      modalZIndex="z-[100085]"
                    />
                  </div>

                  {/* Location Map & Coordinates Picker for New Stop */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-700 dark:text-slate-300 flex items-center gap-1.5">
                        <MapIcon size={14} className="text-amber-500" />
                        Exact Coordinates on Map
                      </label>
                      {newStopForm.coordinates && (
                        <span className="text-[11px] font-mono font-bold text-amber-950 bg-amber-400 px-2 py-0.5 rounded-lg">
                          {Number(newStopForm.coordinates.lat).toFixed(4)}, {Number(newStopForm.coordinates.lng).toFixed(4)}
                        </span>
                      )}
                    </div>

                    <div className="h-40 w-full rounded-2xl overflow-hidden border border-gray-200 dark:border-slate-700 shadow-inner relative group bg-gray-100 dark:bg-slate-800">
                      {isGoogleMapsLoaded ? (
                        <>
                          <GoogleMap
                            mapContainerStyle={{ width: '100%', height: '100%', borderRadius: '1rem' }}
                            center={newStopForm.coordinates || { lat: -18.8792, lng: 47.5079 }}
                            zoom={newStopForm.coordinates ? 8 : 7}
                            options={{ disableDefaultUI: true, zoomControl: false, draggable: false }}
                          >
                            {newStopForm.coordinates && (
                              <MarkerF position={newStopForm.coordinates} />
                            )}
                          </GoogleMap>
                          <div 
                            className="absolute inset-0 z-[10] cursor-pointer bg-black/5 hover:bg-black/15 transition-all flex items-start justify-between p-2.5"
                            onClick={() => setExpandedMapMode('new')}
                          >
                            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur px-3 py-1.5 rounded-xl text-xs font-black text-gray-700 dark:text-gray-200 shadow-sm transition-transform group-hover:scale-105 flex items-center gap-1.5 border border-gray-100 dark:border-slate-800">
                              <Maximize2 size={13} className="text-amber-500" /> Click to expand and pinpoint location
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-gray-400">
                          Loading Map...
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleAddStopSubmit}
                      disabled={isSaving}
                      className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-xl shadow-lg shadow-amber-600/20 transition-all hover:-translate-y-0.5"
                    >
                      {isSaving ? 'Saving...' : (isNewMultiDay ? `Confirm ${newStopDays}-Day Hotel Stay` : 'Confirm Itinerary Stop')}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })(),
        document.body
      )}

      {/* Expanded Interactive Map Modal (for Add or Edit Itinerary Stop) */}
      {expandedMapMode && createPortal(
        <div className="fixed inset-0 z-[100070] flex items-center justify-center">
          <div 
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-md" 
            onClick={() => setExpandedMapMode(null)} 
            onWheel={(e) => e.stopPropagation()}
          />
          <div 
            className="fixed inset-4 md:inset-8 z-10 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-[2.5rem] p-4 md:p-6 shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200"
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-4 px-2 shrink-0">
              <div>
                <h3 className="text-xl font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <Globe className="text-amber-500" /> 
                  {expandedMapMode === 'new' ? 'Select Stop Location' : 'Edit Stop Location'}
                </h3>
                <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 mt-1">
                  Search for a place in Madagascar or click anywhere on the map to set the exact coordinates.
                </p>
              </div>
              <div className="flex items-center gap-3">
                {activeMapCoordinates && (
                  <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
                    <MapPin size={14} className="text-amber-500" />
                    <span>{Number(activeMapCoordinates.lat).toFixed(5)}, {Number(activeMapCoordinates.lng).toFixed(5)}</span>
                  </div>
                )}
                <button 
                  type="button"
                  onClick={() => setExpandedMapMode(null)}
                  className="w-10 h-10 rounded-full bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 flex items-center justify-center transition-colors"
                >
                  <X size={20} strokeWidth={2.5} />
                </button>
              </div>
            </div>

            <div className="relative flex-1 rounded-[1.5rem] overflow-hidden shadow-2xl border-2 border-gray-100 dark:border-slate-800">
              {/* Autocomplete Search input over the map */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[10] w-11/12 max-w-md">
                <Autocomplete
                  onLoad={(ref) => { searchBoxRef.current = ref; }}
                  onPlaceChanged={onMapPlaceChanged}
                  options={{ componentRestrictions: { country: 'mg' } }}
                >
                  <div className="relative shadow-xl rounded-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input 
                      type="text" 
                      placeholder="Search destination in Madagascar..." 
                      className="w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-white/50 dark:border-slate-700 shadow-xl rounded-full py-3.5 pl-11 pr-4 text-sm font-semibold text-gray-800 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-4 focus:ring-amber-500/20 transition-all"
                    />
                  </div>
                </Autocomplete>
              </div>

              {isGoogleMapsLoaded ? (
                <GoogleMap
                  mapContainerStyle={{ width: '100%', height: '100%', borderRadius: '1.5rem' }}
                  center={activeMapCoordinates || { lat: -18.8792, lng: 47.5079 }}
                  zoom={activeMapCoordinates ? 9 : 7}
                  options={{ 
                    disableDefaultUI: false, 
                    zoomControl: true, 
                    draggable: true,
                    scrollwheel: true,
                    gestureHandling: 'greedy'
                  }}
                  onClick={handleMapLocationClick}
                >
                  {activeMapCoordinates && (
                    <MarkerF position={activeMapCoordinates} />
                  )}
                </GoogleMap>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm font-semibold text-gray-400">
                  Loading Google Maps...
                </div>
              )}

              {/* Bottom confirmation button */}
              <div className="absolute bottom-4 right-4 z-[10]">
                <button
                  type="button"
                  onClick={() => setExpandedMapMode(null)}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm rounded-xl shadow-lg shadow-amber-500/30 flex items-center gap-2 transition-all hover:scale-105"
                >
                  <Check size={16} strokeWidth={2.5} /> Set Coordinates
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Slot Click Quick Chooser Modal */}
      {slotActionModal && createPortal(
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100060] flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setSlotActionModal(null)}
        >
          <div 
            className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 max-w-sm w-full shadow-2xl border border-gray-100 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-black text-base text-gray-900 dark:text-white flex items-center gap-2">
                  <span>Add Event to Calendar</span>
                  {slotActionModal.dayCount > 1 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-black">
                      {slotActionModal.dayCount} DAYS
                    </span>
                  )}
                </h3>
                <p className="text-xs font-semibold text-gray-400 mt-0.5">
                  {format(new Date(slotActionModal.start), 'MMM dd, yyyy')}
                  {slotActionModal.end && slotActionModal.startKey !== slotActionModal.endKey && (
                    <span> – {format(new Date(slotActionModal.end), 'MMM dd, yyyy')}</span>
                  )}
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setSlotActionModal(null)}
                className="p-1.5 text-gray-400 hover:text-gray-600 bg-gray-50 dark:bg-slate-800 rounded-full"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => openAssignModal(slotActionModal)}
                className="w-full p-3.5 bg-gray-50 dark:bg-slate-800/80 hover:bg-brand-primary/10 border border-gray-200 dark:border-slate-700 hover:border-brand-primary rounded-2xl flex items-center gap-3 transition-all text-left group"
              >
                <div className="w-9 h-9 rounded-xl bg-brand-primary text-white flex items-center justify-center shrink-0">
                  <Car size={18} />
                </div>
                <div>
                  <div className="font-black text-xs text-gray-900 dark:text-white group-hover:text-brand-primary transition-colors">
                    Assign Driver
                  </div>
                  <div className="text-[11px] text-gray-400 font-medium">
                    Schedule a driver shift for {slotActionModal.dayCount > 1 ? `these ${slotActionModal.dayCount} days` : 'this date'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => openAddStopModal(slotActionModal)}
                className="w-full p-3.5 bg-gray-50 dark:bg-slate-800/80 hover:bg-amber-500/10 border border-gray-200 dark:border-slate-700 hover:border-amber-500 rounded-2xl flex items-center gap-3 transition-all text-left group"
              >
                <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                  <Bed size={18} />
                </div>
                <div>
                  <div className="font-black text-xs text-gray-900 dark:text-white group-hover:text-amber-600 transition-colors">
                    {slotActionModal.dayCount > 1
                      ? `Add ${slotActionModal.dayCount}-Day Hotel Stay`
                      : 'Add Stop / Hotel Stay'}
                  </div>
                  <div className="text-[11px] text-gray-400 font-medium">
                    {slotActionModal.dayCount > 1
                      ? `Stay at the same hotel across all ${slotActionModal.dayCount} selected days`
                      : 'Create a 1-day stop or multi-day hotel stay'}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// Re-export as AllDriversAgendaModal for backwards compatibility
export { TourAgendaModal as AllDriversAgendaModal };
