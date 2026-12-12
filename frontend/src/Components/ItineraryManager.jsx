import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'sonner';
import { format, startOfDay, endOfDay } from 'date-fns';
import { updateTrip } from '../store/slices/tripsSlice';
import { setItinerary, addDay, updateDay, removeDay, setActiveDayIndex, resetItinerary } from '../store/slices/itinerarySlice';
import { fetchHotels } from '../store/slices/hotelsSlice';
import { fetchActivities } from '../store/slices/activitiesSlice';
import { fetchDrivers } from '../store/slices/driversSlice';
import { fetchDriverEventsByTrip, addDriverEvent, deleteDriverEvent } from '../store/slices/driverEventsSlice';
import { formatStopLocation } from '../services/googlePlaces';
import { normalizeDayActivities, getCategoryConfig } from '../utils/activityHelpers';
import {
  resolveItineraryDayKey,
  getScheduledDriversForDay,
  parseDayKeyToLocalDate
} from '../utils/driverHelpers';
import {
  buildDayStayLookupMap,
  addDaysToKey,
  formatLocalDayKey,
  resolveHotelObject,
  getHotelId
} from '../utils/itineraryStayHelpers';
import {
  TRANSPORT_MODES,
  MADAGASCAR_AIRPORTS,
  MADAGASCAR_AIRLINES,
  resolveDayTransportMode,
  getTransportModeConfig,
  findDomesticFlightForDay,
  formatDomesticRoute
} from '../utils/flightHelpers';
import { DatePicker } from './DatePicker';
import { HotelSelect } from './HotelSelect';
import { DriverSelect } from './DriverSelect';
import { DriverAgendaModal } from './DriverAgendaModal';
import { TourAgendaModal } from './TourAgendaModal';
import { ActivityBuilder } from './ActivityBuilder';
import { Button } from './Button';
import { Plus, Trash2, Save, Map, ChevronRight, MapPin, CalendarDays, Navigation, Maximize2, X, Globe, Search, Bed, Car, Plane, ArrowRight, CalendarCheck, Calendar as CalendarIcon } from 'lucide-react';
import { GoogleMap, MarkerF, Autocomplete } from '@react-google-maps/api';

const SHARED_INPUT_CLASS = "w-full px-5 py-4 rounded-2xl border-2 border-gray-100 bg-gray-50/50 hover:bg-gray-50 hover:border-gray-200 focus:bg-white focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-gray-800 placeholder:text-gray-400";
const SHARED_LABEL_CLASS = "text-[11px] font-extrabold text-gray-500 uppercase tracking-wider ml-2 block";

export function ItineraryManager({ trip }) {
  const dispatch = useDispatch();
  const { days: itinerary, activeDayIndex } = useSelector(state => state.itinerary);
  const { items: hotels } = useSelector(state => state.hotels);
  const drivers = useSelector(state => state.drivers?.items || []);
  const tripEvents = useSelector(state => state.driverEvents?.tripEvents || []);
  const [isSaving, setIsSaving] = useState(false);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [agendaDriver, setAgendaDriver] = useState(null);
  const [isTourAgendaOpen, setIsTourAgendaOpen] = useState(false);
  const [isQuickAssignOpen, setIsQuickAssignOpen] = useState(false);
  const [quickAssignForm, setQuickAssignForm] = useState({
    driverId: '',
    start: '',
    end: '',
    title: '',
    notes: ''
  });
  const [isAssigningDriver, setIsAssigningDriver] = useState(false);
  const [domesticFlights, setDomesticFlights] = useState([]);
  const [domesticFlightsTouched, setDomesticFlightsTouched] = useState(false);
  const sidebarRef = useRef(null);
  const searchBoxRef = useRef(null);

  // Fetch hotels, reusable activities library, drivers, and trip driver events on mount
  useEffect(() => {
    dispatch(fetchHotels());
    dispatch(fetchActivities());
    dispatch(fetchDrivers());
    if (trip?._id) {
      dispatch(fetchDriverEventsByTrip(trip._id));
    }
  }, [dispatch, trip?._id]);

  // Lock body scroll when map is expanded
  useEffect(() => {
    if (isMapExpanded) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isMapExpanded]);

  const onPlaceChanged = () => {
    if (searchBoxRef.current) {
      const place = searchBoxRef.current.getPlace();
      if (place && place.geometry && place.geometry.location) {
        const location = place.geometry.location;
        dispatch(updateDay({
          index: activeDayIndex,
          data: {
            coordinates: {
              lat: location.lat(),
              lng: location.lng()
            }
          }
        }));
      }
    }
  };

  useEffect(() => {
    const tripDomestic = Array.isArray(trip?.flights?.domestic) ? trip.flights.domestic : [];
    setDomesticFlights(tripDomestic.map((f) => ({
      ...f,
      date: f?.date ? new Date(f.date).toISOString() : '',
      dayNumber: f?.dayNumber ?? '',
      from: f?.from || '',
      to: f?.to || '',
      airline: f?.airline || '',
      flightNumber: f?.flightNumber || '',
      details: f?.details || ''
    })));
    setDomesticFlightsTouched(false);

    if (trip && trip.itinerary) {
      dispatch(setItinerary(trip.itinerary.map(day => ({
        dayNumber: day.dayNumber,
        date: day.date ? formatLocalDayKey(day.date) : '',
        activities: day.activities || '',
        activityItems: normalizeDayActivities(day),
        hotel: day.hotel?._id || day.hotel || '',
        stayGroupId: day.stayGroupId || '',
        transportMode: resolveDayTransportMode(day, tripDomestic),
        locationDetails: day.locationDetails || '',
        coordinates: day.coordinates || { lat: -18.8792, lng: 47.5079 }
      }))));
    } else {
      dispatch(setItinerary([{ dayNumber: 1, date: '', activities: '', activityItems: [], hotel: '', stayGroupId: '', transportMode: 'car', locationDetails: '', coordinates: { lat: -18.8792, lng: 47.5079 } }]));
    }
  }, [trip, dispatch]);

  const handleItineraryChange = (index, field, value) => {
    if (field === 'transportMode' && value !== 'flight') {
      const targetDayNum = itinerary[index]?.dayNumber;
      if (targetDayNum && domesticFlights.some((f) => Number(f.dayNumber) === Number(targetDayNum))) {
        setDomesticFlights((prev) => prev.filter((f) => Number(f.dayNumber) !== Number(targetDayNum)));
        setDomesticFlightsTouched(true);
      }
    }
    dispatch(updateDay({ index, data: { [field]: value } }));
  };

  const handleDayFlightFieldChange = (dayNum, dayDate, field, value) => {
    setDomesticFlightsTouched(true);
    setDomesticFlights((prev) => {
      const idx = prev.findIndex((f) => Number(f.dayNumber) === Number(dayNum));
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], [field]: value };
        if (!next[idx].date && dayDate) {
          const parsed = parseDayKeyToLocalDate(dayDate);
          if (parsed) next[idx].date = parsed.toISOString();
        }
        return next;
      }
      const parsedDate = dayDate ? parseDayKeyToLocalDate(dayDate) : null;
      return [
        ...prev,
        {
          dayNumber: Number(dayNum),
          date: parsedDate ? parsedDate.toISOString() : '',
          from: '',
          to: '',
          airline: 'Madagascar Airlines',
          flightNumber: '',
          details: '',
          [field]: value
        }
      ];
    });
  };

  // Handle hotel selection: auto-assign coordinates & City - Hotel Name
  const handleHotelChange = (hotelId, hotelObj) => {
    const activeDay = itinerary[activeDayIndex];
    const updateData = { hotel: hotelId };

    if (hotelObj) {
      // 1. Automatically update coordinates for this stop day
      if (hotelObj.coordinates && hotelObj.coordinates.lat && hotelObj.coordinates.lng) {
        updateData.coordinates = {
          lat: Number(hotelObj.coordinates.lat),
          lng: Number(hotelObj.coordinates.lng)
        };
      }

      // 2. Automatically format and fill location details as "City - Hotel Name" if empty
      const formattedLoc = formatStopLocation(hotelObj);
      if (formattedLoc && (!activeDay?.locationDetails || !activeDay?.locationDetails.trim())) {
        updateData.locationDetails = formattedLoc;
      }
    }

    dispatch(updateDay({ index: activeDayIndex, data: updateData }));
  };

  const addItineraryDay = () => {
    const lastDay = itinerary[itinerary.length - 1];
    const nextDate = lastDay?.date ? addDaysToKey(lastDay.date, 1) : '';
    dispatch(addDay({
      dayNumber: itinerary.length + 1, 
      date: nextDate, 
      activities: '', 
      activityItems: [],
      hotel: '', 
      stayGroupId: '',
      transportMode: 'car',
      locationDetails: '', 
      coordinates: { lat: -18.8792, lng: 47.5079 }
    }));

    // Auto-scroll the sidebar to the newly added day
    setTimeout(() => {
      if (sidebarRef.current) {
        sidebarRef.current.scrollTo({
          top: sidebarRef.current.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 100);
  };

  // Add one extra consecutive day staying at the exact same hotel as the active day
  const handleStayOneMoreDayHere = () => {
    if (!activeDay) return;
    const hotelId = getHotelId(activeDay.hotel);
    const hotelObj = resolveHotelObject(activeDay.hotel, hotels);
    const baseDateKey = activeDay.date || activeDayKey || '';
    const nextDateKey = baseDateKey ? addDaysToKey(baseDateKey, 1) : '';

    // Check if the next day already exists in the itinerary with that exact date
    if (nextDateKey) {
      const existingNextIdx = itinerary.findIndex((d, idx) => idx !== activeDayIndex && formatLocalDayKey(d.date) === nextDateKey);
      if (existingNextIdx !== -1) {
        dispatch(updateDay({
          index: existingNextIdx,
          data: {
            hotel: hotelId,
            coordinates: activeDay.coordinates || hotelObj?.coordinates || { lat: -18.8792, lng: 47.5079 },
            locationDetails: itinerary[existingNextIdx].locationDetails || (hotelObj ? formatStopLocation(hotelObj) : activeDay.locationDetails || '')
          }
        }));
        dispatch(setActiveDayIndex(existingNextIdx));
        toast.success(`Extended ${hotelObj?.name || 'hotel'} stay onto Day ${itinerary[existingNextIdx].dayNumber}`);
        return;
      }
    }

    // Insert a brand new consecutive day right after the active day (keeping sequential day numbers)
    const newDayEntry = {
      dayNumber: (activeDayIndex ?? itinerary.length - 1) + 2,
      date: nextDateKey,
      activities: '',
      activityItems: [],
      hotel: hotelId,
      stayGroupId: '',
      transportMode: 'car',
      locationDetails: hotelObj ? formatStopLocation(hotelObj) : (activeDay.locationDetails || ''),
      coordinates: activeDay.coordinates || hotelObj?.coordinates || { lat: -18.8792, lng: 47.5079 }
    };

    const insertAt = (activeDayIndex ?? itinerary.length - 1) + 1;
    const nextList = [
      ...itinerary.slice(0, insertAt),
      newDayEntry,
      ...itinerary.slice(insertAt)
    ].map((d, idx) => ({ ...d, dayNumber: idx + 1 }));

    dispatch(setItinerary(nextList));
    dispatch(setActiveDayIndex(insertAt));
    toast.success(`Added extra day at ${hotelObj?.name || 'the same hotel'} (remember to save itinerary)`);
  };

  const removeItineraryDay = (index) => {
    dispatch(removeDay(index));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const formattedTrip = {
        ...trip,
        client: trip.client?._id || trip.client,
        itinerary: itinerary.map(day => ({
          ...day,
          transportMode: day.transportMode || 'car',
          hotel: day.hotel || undefined
        }))
      };

      if (domesticFlightsTouched) {
        const cleanedDomestic = domesticFlights
          .map((f) => {
            const matchedDay = f.dayNumber
              ? itinerary.find((d) => Number(d.dayNumber) === Number(f.dayNumber))
              : null;
            let resolvedDate = f.date || undefined;
            if (!resolvedDate && matchedDay?.date) {
              const dt = parseDayKeyToLocalDate(matchedDay.date);
              if (dt) resolvedDate = dt.toISOString();
            }
            return {
              date: resolvedDate,
              dayNumber: f.dayNumber ? Number(f.dayNumber) : undefined,
              from: (f.from || '').trim(),
              to: (f.to || '').trim(),
              airline: (f.airline || '').trim(),
              flightNumber: (f.flightNumber || '').trim(),
              details: (f.details || '').trim()
            };
          })
          .filter((f) => Boolean(f.date || f.from || f.to || f.airline || f.flightNumber || f.details));

        formattedTrip.flights = {
          ...(trip.flights || {}),
          domestic: cleanedDomestic
        };
      }

      await dispatch(updateTrip({ id: trip._id, data: formattedTrip })).unwrap();
      setDomesticFlightsTouched(false);
      toast.success('Itinerary saved successfully!');
    } catch (err) {
      toast.error('Failed to save itinerary: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const headerContent = (
    <Button type="button" variant="primary" onClick={handleSave} disabled={isSaving} className="text-xs py-1.5 px-6 rounded-full shadow-md shadow-brand-primary/25 hover:shadow-lg hover:shadow-brand-primary/30 hover:-translate-y-0.5 transition-all">
      <Save size={16} className="mr-2" /> {isSaving ? 'Saving...' : 'Save Itinerary'}
    </Button>
  );

  const portalTarget = document.getElementById('itinerary-manager-header-portal');
  const activeDay = itinerary[activeDayIndex];
  const activeHotelObj = activeDay?.hotel
    ? hotels.find((h) => h._id === (activeDay.hotel?._id || activeDay.hotel)) || (typeof activeDay.hotel === 'object' ? activeDay.hotel : null)
    : null;
  const activeDayActivities = normalizeDayActivities(activeDay);

  const activeDayKey = useMemo(() => {
    if (!activeDay) return '';
    return resolveItineraryDayKey(activeDay, activeDayIndex ?? 0, trip?.startDate);
  }, [activeDay, activeDayIndex, trip?.startDate]);

  const activeDayDrivers = useMemo(() => {
    return getScheduledDriversForDay(activeDayKey, tripEvents, drivers);
  }, [activeDayKey, tripEvents, drivers]);

  const dayStayLookupMap = useMemo(() => {
    return buildDayStayLookupMap(itinerary, hotels, trip?.startDate);
  }, [itinerary, hotels, trip?.startDate]);

  const activeDayStayInfo = activeDayIndex !== null ? dayStayLookupMap.get(activeDayIndex) : null;
  const activeTransportMode = activeDay ? resolveDayTransportMode(activeDay, domesticFlights) : 'car';
  const activeDayFlight = useMemo(() => {
    if (!activeDay) return null;
    return findDomesticFlightForDay(activeDay, domesticFlights, activeDayIndex ?? 0, trip?.startDate);
  }, [activeDay, domesticFlights, activeDayIndex, trip?.startDate]);
  const previousDayObj = activeDayIndex > 0 ? itinerary[activeDayIndex - 1] : null;
  const previousDayHotelObj = previousDayObj?.hotel
    ? resolveHotelObject(previousDayObj.hotel, hotels)
    : null;

  const openQuickAssignForActiveDay = () => {
    const defaultDate = activeDayKey || (trip?.startDate ? new Date(trip.startDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
    setQuickAssignForm({
      driverId: '',
      start: defaultDate,
      end: defaultDate,
      title: trip?.title ? `${trip.title} • Day ${activeDay?.dayNumber || (activeDayIndex + 1)}` : 'Tour Assignment',
      notes: ''
    });
    setIsQuickAssignOpen(true);
  };

  const handleQuickAssignSubmit = async (e) => {
    e.preventDefault();
    if (!quickAssignForm.driverId) {
      toast.error('Please select a driver');
      return;
    }
    if (!quickAssignForm.start || !quickAssignForm.end) {
      toast.error('Please select valid start and end dates');
      return;
    }
    setIsAssigningDriver(true);
    try {
      const startDateObj = parseDayKeyToLocalDate(quickAssignForm.start);
      const endDateObj = parseDayKeyToLocalDate(quickAssignForm.end, true);
      await dispatch(addDriverEvent({
        driverId: quickAssignForm.driverId,
        title: quickAssignForm.title?.trim() || `${trip?.title || 'Tour'} Assignment`,
        start: startDateObj ? startOfDay(startDateObj).toISOString() : new Date(quickAssignForm.start).toISOString(),
        end: endDateObj ? endOfDay(endDateObj).toISOString() : new Date(quickAssignForm.end).toISOString(),
        type: 'tour',
        tripId: trip?._id,
        notes: quickAssignForm.notes || '',
        allDay: true
      })).unwrap();

      toast.success('Driver schedule linked to itinerary!');
      setIsQuickAssignOpen(false);
      if (trip?._id) {
        dispatch(fetchDriverEventsByTrip(trip._id));
      }
    } catch (err) {
      toast.error('Failed to assign driver: ' + (err?.message || ''));
    } finally {
      setIsAssigningDriver(false);
    }
  };

  const handleRemoveDriverShift = async (eventId) => {
    if (!window.confirm('Remove this driver shift from the trip schedule?')) return;
    try {
      await dispatch(deleteDriverEvent(eventId)).unwrap();
      toast.success('Driver shift removed');
      if (trip?._id) {
        dispatch(fetchDriverEventsByTrip(trip._id));
      }
    } catch (err) {
      toast.error('Failed to remove driver shift');
    }
  };

  return (
    <div className="animate-in fade-in duration-500 w-full max-w-[1300px] mx-auto">
      {portalTarget ? createPortal(headerContent, portalTarget) : headerContent}
      
      {/* Master-Detail Split Layout */}
      <div className="flex flex-col lg:flex-row gap-5 lg:gap-6 xl:gap-8 items-start w-full">
        
        {/* Sidebar Overview (Master) - Timeline Style */}
        <div className="w-full lg:w-72 xl:w-80 2xl:w-[360px] shrink-0 bg-white border border-gray-100 rounded-3xl shadow-sm flex flex-col h-[50dvh] lg:h-[calc(100vh-230px)] min-h-[420px] lg:min-h-[480px] max-h-[820px] overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center z-10 bg-white shrink-0">
             <h3 className="font-extrabold text-gray-900 text-base flex items-center gap-2">
               <Navigation className="w-5 h-5 text-brand-primary"/> Itinerary
             </h3>
             <span className="text-xs font-bold text-gray-500 bg-gray-100 px-3 py-1 rounded-full uppercase tracking-widest">{itinerary.length} Days</span>
          </div>
          
          {/* Scrollable Timeline List */}
          <div className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-gray-200 scrollbar-track-transparent bg-gray-50/30" ref={sidebarRef}>
            <div className="relative">
              {/* Vertical line connecting nodes */}
              {itinerary.length > 1 && (
                <div className="absolute left-[15px] top-4 bottom-8 w-[2px] bg-gray-200 z-0 rounded-full"></div>
              )}

              <div className="space-y-4 relative z-10">
                {itinerary.map((day, index) => {
                  const isActive = activeDayIndex === index;
                  const dayActs = normalizeDayActivities(day);
                  const dayKey = resolveItineraryDayKey(day, index, trip?.startDate);
                  const dayDrivers = getScheduledDriversForDay(dayKey, tripEvents, drivers);
                  const dayMode = resolveDayTransportMode(day, domesticFlights);
                  const modeCfg = getTransportModeConfig(dayMode);
                  const ModeIcon = modeCfg.icon;
                  const dayFlight = dayMode === 'flight'
                    ? findDomesticFlightForDay(day, domesticFlights, index, trip?.startDate)
                    : null;
                  return (
                     <div 
                       key={index} 
                       onClick={() => dispatch(setActiveDayIndex(index))}
                       className="relative flex gap-5 cursor-pointer group"
                     >
                        {/* Timeline Node */}
                        <div className="mt-2 flex-shrink-0 relative z-10">
                           <div className={`w-8 h-8 rounded-full border-[3px] flex items-center justify-center transition-all duration-300 ${
                             isActive
                               ? (dayMode === 'flight' ? 'bg-indigo-600 border-indigo-600 shadow-md scale-110 text-white' : 'bg-brand-primary border-brand-primary shadow-md scale-110 text-white')
                               : (dayMode === 'flight' ? 'bg-indigo-50 border-indigo-500 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white' : 'bg-white border-gray-300 group-hover:border-brand-primary/50 text-gray-500 group-hover:text-brand-primary')
                           }`}>
                              {dayMode === 'flight' ? <Plane size={12} /> : <span className="text-[10px] font-black">{day.dayNumber}</span>}
                           </div>
                        </div>
                        
                        {/* Timeline Content Card */}
                        <div className={`flex-1 min-w-0 p-4 rounded-2xl transition-all duration-300 border ${isActive ? 'bg-white border-brand-primary/30 shadow-[0_8px_30px_rgb(0,0,0,0.06)]' : 'bg-transparent border-transparent hover:bg-white hover:border-gray-200/60 hover:shadow-sm'}`}>
                           <div className="flex justify-between items-start mb-1.5 gap-2">
                             <span className={`font-black text-sm ${isActive ? 'text-brand-primary' : 'text-gray-700 group-hover:text-gray-900'}`}>Day {day.dayNumber}</span>
                             <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${isActive ? 'bg-brand-primary/10 text-brand-primary' : 'bg-gray-100 text-gray-500'}`}>
                               {day.date ? new Date(day.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric'}) : 'No date'}
                             </span>
                           </div>

                           {dayActs.length > 0 ? (
                             <div className="flex flex-wrap gap-1.5 mt-1.5">
                               {dayActs.slice(0, 2).map((act, actIdx) => {
                                 const catCfg = getCategoryConfig(act.category, act.title);
                                 return (
                                   <span
                                     key={`${act.title}-${actIdx}`}
                                     className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold max-w-full ${
                                       isActive
                                         ? 'bg-stone-900 text-white shadow-2xs'
                                         : 'bg-gray-100 text-gray-600 group-hover:bg-gray-200/80'
                                     }`}
                                   >
                                     <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-brand-accent' : catCfg.dotClass}`} />
                                     <span className="truncate">{act.title}</span>
                                   </span>
                                 );
                               })}
                               {dayActs.length > 2 && (
                                 <span className={`inline-flex items-center px-2 py-1 rounded-full text-[10px] font-black ${
                                   isActive ? 'bg-brand-primary text-white' : 'bg-gray-200 text-gray-600'
                                 }`}>
                                   +{dayActs.length - 2}
                                 </span>
                               )}
                             </div>
                           ) : (
                             <div className={`text-xs font-semibold leading-relaxed ${isActive ? 'text-gray-400 italic' : 'text-gray-400'}`}>
                               No activities planned
                             </div>
                           )}
                           
                           {/* Hotel/Accommodation indicator */}
                           {(day.hotel?.name || day.hotel) && (() => {
                             const stayInfo = dayStayLookupMap.get(index);
                             return (
                               <div className={`text-[10px] mt-3 flex items-center justify-between gap-1.5 font-bold ${isActive ? 'text-gray-500' : 'text-gray-400'}`}>
                                 <div className="flex items-center gap-1.5 min-w-0">
                                   <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? 'bg-brand-primary' : 'bg-gray-300'}`}></div> 
                                   <span className="line-clamp-1 truncate">{hotels.find(h => h._id === (day.hotel?._id || day.hotel))?.name || day.hotel?.name || (typeof day.hotel === 'string' && day.hotel.length === 24 ? 'Hotel Selected' : day.hotel)}</span>
                                 </div>
                                 {stayInfo?.isMultiDay && (
                                   <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black shrink-0 ${
                                     isActive ? 'bg-amber-600 text-white' : 'bg-stone-800 text-amber-300'
                                   }`}>
                                     {stayInfo.nightIndex}/{stayInfo.totalNights}d
                                   </span>
                                 )}
                               </div>
                             );
                           })()}

                           {/* Transport Mode & Linked Driver Schedule Pills */}
                           <div className="mt-2 flex flex-wrap gap-1">
                             {dayMode !== 'car' && (
                               <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black max-w-full ${modeCfg.solidBadgeClass}`}>
                                 <ModeIcon size={9} className="shrink-0" />
                                 <span className="truncate">
                                   {dayMode === 'flight' && dayFlight && (dayFlight.from || dayFlight.to)
                                     ? formatDomesticRoute(dayFlight)
                                     : modeCfg.label}
                                 </span>
                               </span>
                             )}
                             {dayDrivers.length > 0 ? (
                               dayDrivers.map((match) => {
                                 const TypeIcon = match.typeConfig.icon;
                                 return (
                                   <span
                                     key={match.event._id}
                                     className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black max-w-full ${match.typeConfig.solidBadgeClass}`}
                                     title={`${match.driver.name} (${match.typeConfig.label})`}
                                   >
                                     <TypeIcon size={9} className="shrink-0" />
                                     <span className="truncate">{match.driver.name}</span>
                                     {match.driverType !== 'Normal' &&
                                       (match.driver.name || '').trim().toLowerCase() !== match.typeConfig.shortLabel.toLowerCase() && (
                                       <span className="opacity-80 shrink-0">• {match.typeConfig.shortLabel}</span>
                                     )}
                                   </span>
                                 );
                               })
                             ) : dayKey && dayMode === 'car' ? (
                               <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold bg-gray-100 text-gray-400">
                                 <Car size={9} /> No driver
                               </span>
                             ) : null}
                           </div>
                        </div>
                     </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Add Day Button at bottom of sidebar */}
          <div className="p-5 border-t border-gray-100 bg-white z-10">
             <button 
               type="button"
               onClick={addItineraryDay}
               className="w-full flex items-center justify-center gap-2 py-3.5 bg-gray-50 hover:bg-brand-primary/5 text-gray-600 hover:text-brand-primary border border-gray-200 hover:border-brand-primary/30 rounded-xl font-bold text-sm transition-all duration-300"
             >
               <Plus size={16} /> Add New Day
             </button>
          </div>
        </div>

        {/* Detail View (Active Day Form) */}
        <div className="flex-1 w-full min-w-0 flex flex-col lg:min-h-[600px]">
          {itinerary.length > 0 && activeDay ? (
            <div key={`detail-${activeDayIndex}`} className="bg-white border border-gray-100 rounded-3xl shadow-sm overflow-hidden animate-in fade-in zoom-in-[0.98] duration-300 flex flex-col">
              
              {/* Detail Header */}
              <div className="px-5 md:px-8 py-5 bg-gradient-to-br from-brand-primary/5 via-transparent to-transparent border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative overflow-hidden shrink-0">
                {/* Decorative blob */}
                <div className="absolute top-0 right-0 w-64 h-64 bg-brand-primary/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none"></div>

                <div className="flex items-center gap-4 z-10">
                   <div className="w-14 h-14 rounded-2xl bg-white shadow-sm border border-brand-primary/10 flex flex-col items-center justify-center text-brand-primary shrink-0">
                      <span className="text-[10px] font-extrabold uppercase leading-none mb-1 opacity-70 tracking-widest">Day</span>
                      <span className="text-2xl font-black leading-none">{activeDay.dayNumber}</span>
                   </div>
                   <div>
                      <div className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">
                        {activeDay.date ? new Date(activeDay.date).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : 'Date not set'}
                      </div>
                      <h3 className="text-xl md:text-2xl font-black text-gray-900 tracking-tight">Daily Plan</h3>
                   </div>
                </div>
                
                <button 
                  type="button" 
                  onClick={() => removeItineraryDay(activeDayIndex)} 
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-red-500 bg-red-50 hover:bg-red-500 hover:text-white transition-all font-bold text-sm shadow-sm z-10"
                >
                  <Trash2 size={16} /> <span className="hidden lg:inline">Delete Day</span>
                </button>
              </div>

              {/* Detail Form Content */}
              <div className="p-4 md:p-6 bg-white flex flex-col">
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 shrink-0">
                    {/* Left Column: Schedule & Routing */}
                    <div className="space-y-3">
                       <div className="flex items-center gap-2 mb-1">
                          <div className="w-6 h-6 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center"><CalendarDays size={14}/></div>
                          <h4 className="font-extrabold text-sm text-gray-800 uppercase tracking-wider">Schedule & Details</h4>
                       </div>
                       
                       <div className="space-y-4 p-4 rounded-[1.25rem] bg-gray-50/50 border border-gray-100 h-full">
                          <datalist id="itinerary-airports-list">
                            {MADAGASCAR_AIRPORTS.map((ap) => (
                              <option key={ap} value={ap} />
                            ))}
                          </datalist>
                          <datalist id="itinerary-airlines-list">
                            {MADAGASCAR_AIRLINES.map((al) => (
                              <option key={al} value={al} />
                            ))}
                          </datalist>

                          <DatePicker
                            value={activeDay.date}
                            onChange={(val) => handleItineraryChange(activeDayIndex, 'date', val)}
                          />

                          {/* Transport Mode Selector */}
                          <div className="space-y-1.5">
                            <label className={SHARED_LABEL_CLASS}>Transport Mode (Leg to Day {activeDay.dayNumber})</label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {TRANSPORT_MODES.map((mode) => {
                                const MIcon = mode.icon;
                                const isSelected = activeTransportMode === mode.id;
                                return (
                                  <button
                                    key={mode.id}
                                    type="button"
                                    onClick={() => handleItineraryChange(activeDayIndex, 'transportMode', mode.id)}
                                    className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black transition-all ${
                                      isSelected
                                        ? mode.pillActiveClass
                                        : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-300 hover:text-gray-900'
                                    }`}
                                    title={mode.description}
                                  >
                                    <MIcon size={13} className="shrink-0" />
                                    <span className="truncate">{mode.shortLabel}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Inline Domestic Flight Details when National Flight is active */}
                          {activeTransportMode === 'flight' && (
                            <div className="p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-200/80 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                                  <Plane size={13} /> National Flight Details (Synced to Flights)
                                </span>
                                {activeDayFlight && (activeDayFlight.from || activeDayFlight.to) && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black">
                                    {activeDayFlight.from || '...'} <ArrowRight size={9} /> {activeDayFlight.to || '...'}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  list="itinerary-airports-list"
                                  value={activeDayFlight?.from || ''}
                                  onChange={(e) => handleDayFlightFieldChange(activeDay.dayNumber, activeDay.date, 'from', e.target.value)}
                                  placeholder="From (e.g. Tulear TLE)"
                                  className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-gray-800 placeholder:text-gray-400 outline-none focus:border-indigo-500"
                                />
                                <input
                                  list="itinerary-airports-list"
                                  value={activeDayFlight?.to || ''}
                                  onChange={(e) => handleDayFlightFieldChange(activeDay.dayNumber, activeDay.date, 'to', e.target.value)}
                                  placeholder="To (e.g. Antananarivo TNR)"
                                  className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-gray-800 placeholder:text-gray-400 outline-none focus:border-indigo-500"
                                />
                                <input
                                  list="itinerary-airlines-list"
                                  value={activeDayFlight?.airline || ''}
                                  onChange={(e) => handleDayFlightFieldChange(activeDay.dayNumber, activeDay.date, 'airline', e.target.value)}
                                  placeholder="Airline (e.g. Tsaradia)"
                                  className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-gray-800 placeholder:text-gray-400 outline-none focus:border-indigo-500"
                                />
                                <input
                                  value={activeDayFlight?.flightNumber || ''}
                                  onChange={(e) => handleDayFlightFieldChange(activeDay.dayNumber, activeDay.date, 'flightNumber', e.target.value)}
                                  placeholder="Flight N° (e.g. MD 711)"
                                  className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-gray-800 placeholder:text-gray-400 outline-none focus:border-indigo-500"
                                />
                              </div>

                              <input
                                value={activeDayFlight?.details || ''}
                                onChange={(e) => handleDayFlightFieldChange(activeDay.dayNumber, activeDay.date, 'details', e.target.value)}
                                placeholder="Time / Notes (e.g. 08h30 • Airport transfer)"
                                className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-gray-800 placeholder:text-gray-400 outline-none focus:border-indigo-500"
                              />
                            </div>
                          )}
                          
                          <div className="space-y-1.5 mt-2">
                            <label className={SHARED_LABEL_CLASS}>Logistics / Drop-off info</label>
                            <input 
                              value={activeDay.locationDetails} 
                              onChange={(e) => handleItineraryChange(activeDayIndex, 'locationDetails', e.target.value)} 
                              placeholder={activeTransportMode === 'flight' ? "e.g. Airport transfer at Ivato / Tulear" : "e.g. Drop at RN7 junction, pickup at 8 AM"} 
                              className={`${SHARED_INPUT_CLASS} bg-white py-2.5`}
                            />
                          </div>
                       </div>
                    </div>

                    {/* Right Column: Logistics & Linked Driver Schedule */}
                    <div className="space-y-3">
                       <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center"><MapPin size={14}/></div>
                            <h4 className="font-extrabold text-sm text-gray-800 uppercase tracking-wider">Accommodations & Guide</h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsTourAgendaOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 hover:bg-brand-primary text-white text-[10px] font-black uppercase tracking-wider transition-colors whitespace-nowrap shrink-0"
                            title="Open full Tour Agenda to manage driver schedules"
                          >
                            <CalendarCheck size={11} className="shrink-0" /> Tour Agenda
                          </button>
                       </div>
                       
                       <div className="space-y-3.5 p-4 rounded-[1.25rem] bg-gray-50/50 border border-gray-100 h-full flex flex-col justify-between">
                          <div className="bg-white p-2.5 rounded-xl shadow-sm border border-gray-100 space-y-2">
                            <HotelSelect
                              label="Accommodation"
                              value={activeDay.hotel} 
                              onChange={(hotelId, hotelObj) => handleHotelChange(hotelId, hotelObj)} 
                            />

                            {/* Multi-Day Stay Status & Same-Hotel Quick Actions */}
                            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                              {activeDayStayInfo?.isMultiDay ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-600 text-white text-[10px] font-black">
                                  <Bed size={11} />
                                  Day {activeDayStayInfo.nightIndex} of {activeDayStayInfo.totalNights} at same hotel
                                </span>
                              ) : previousDayHotelObj && getHotelId(previousDayObj?.hotel) !== getHotelId(activeDay.hotel) ? (
                                <button
                                  type="button"
                                  onClick={() => handleHotelChange(previousDayHotelObj._id, previousDayHotelObj)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 hover:bg-brand-primary text-white text-[10px] font-black transition-colors max-w-full"
                                  title={`Stay in the same hotel as Day ${previousDayObj.dayNumber}`}
                                >
                                  <Bed size={11} className="text-amber-400 shrink-0" />
                                  <span className="truncate">Same as Day {previousDayObj.dayNumber}: {previousDayHotelObj.name}</span>
                                </button>
                              ) : <span />}

                              {activeDay.hotel && (
                                <button
                                  type="button"
                                  onClick={handleStayOneMoreDayHere}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black transition-colors shrink-0"
                                  title="Add another consecutive day staying at this exact same hotel"
                                >
                                  <Plus size={11} strokeWidth={3} /> Stay +1 Day Here
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Live Linked Driver Schedule for Active Day */}
                          <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-gray-100 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-extrabold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                                <Car size={13} className="text-brand-primary" />
                                Scheduled Driver(s)
                                {activeDayKey && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black">
                                    {activeDayDrivers.length}
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={openQuickAssignForActiveDay}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-brand-primary hover:bg-brand-secondary text-white text-[10px] font-black transition-colors"
                              >
                                <Plus size={11} strokeWidth={3} /> Assign Driver
                              </button>
                            </div>

                            {!activeDayKey ? (
                              <p className="text-xs text-gray-400 italic py-1">
                                Set a date on the left to automatically link scheduled drivers for Day {activeDay.dayNumber}.
                              </p>
                            ) : activeDayDrivers.length > 0 ? (
                              <div className="space-y-2">
                                {activeDayDrivers.map((match) => {
                                  const TypeIcon = match.typeConfig.icon;
                                  const sDate = parseDayKeyToLocalDate(match.startKey);
                                  const eDate = parseDayKeyToLocalDate(match.endKey);
                                  return (
                                    <div
                                      key={match.event._id}
                                      className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className={`w-8 h-8 rounded-xl overflow-hidden flex items-center justify-center shrink-0 font-black text-xs ${match.typeConfig.solidBadgeClass}`}>
                                          {match.driver.avatar ? (
                                            <img src={match.driver.avatar} alt={match.driver.name} className="w-full h-full object-cover" />
                                          ) : (
                                            <TypeIcon size={14} />
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="font-black text-xs text-gray-900 truncate">
                                              {match.driver.name}
                                            </span>
                                            <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider shrink-0 ${match.typeConfig.solidBadgeClass}`}>
                                              {match.typeConfig.label}
                                            </span>
                                          </div>
                                          <div className="text-[10px] font-semibold text-gray-500 truncate mt-0.5">
                                            {sDate && eDate
                                              ? (match.startKey === match.endKey
                                                ? format(sDate, 'MMM d, yyyy')
                                                : `${format(sDate, 'MMM d')} – ${format(eDate, 'MMM d, yyyy')}`)
                                              : 'Scheduled'}
                                            {match.driver.vehicleType ? ` • ${match.driver.vehicleType}` : ''}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => setAgendaDriver(match.driver)}
                                          className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-brand-primary text-white text-[10px] font-bold flex items-center gap-1 transition-colors"
                                          title={`Open ${match.driver.name}'s Agenda`}
                                        >
                                          <CalendarIcon size={10} /> Agenda
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveDriverShift(match.event._id)}
                                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-colors"
                                          title="Remove driver shift"
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="p-3 rounded-xl bg-gray-50 border border-dashed border-gray-200 flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-gray-500">
                                  {activeTransportMode === 'flight'
                                    ? `Flight day — assign an airport Transfer driver if needed`
                                    : activeTransportMode === 'none'
                                      ? `On-site / leisure day — no road driver required`
                                      : `No driver scheduled for Day ${activeDay.dayNumber}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={openQuickAssignForActiveDay}
                                  className="text-xs font-black text-brand-primary hover:underline shrink-0"
                                >
                                  + Schedule now
                                </button>
                              </div>
                            )}
                          </div>
                       </div>
                    </div>
                  </div>

                  {/* Full Width Column: Activities & Route */}
                  <div className="space-y-2.5 flex flex-col">
                     <div className="flex items-center justify-between gap-2 mb-1 shrink-0">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-emerald-700 text-white flex items-center justify-center"><Map size={14}/></div>
                          <h4 className="font-extrabold text-sm text-gray-800 uppercase tracking-wider">Activities & Route Location</h4>
                        </div>
                        {activeDayActivities.length > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-stone-900 text-white">
                            {activeDayActivities.length} {activeDayActivities.length === 1 ? 'Activity' : 'Activities'}
                          </span>
                        )}
                     </div>
                     
                     <div className="p-3.5 md:p-4 rounded-[1.25rem] bg-gray-50/70 border border-gray-100 flex flex-col xl:flex-row xl:items-stretch gap-4">
                        <ActivityBuilder
                          activityItems={activeDay.activityItems}
                          activitiesText={activeDay.activities}
                          hotelObj={activeHotelObj}
                          locationDetails={activeDay.locationDetails}
                          onChange={(nextItems, nextText) => {
                            dispatch(updateDay({
                              index: activeDayIndex,
                              data: {
                                activityItems: nextItems,
                                activities: nextText
                              }
                            }));
                          }}
                          onApplyCoordinates={(coords, title) => {
                            handleItineraryChange(activeDayIndex, 'coordinates', coords);
                            toast.success(`Pinned map location to "${title}"`);
                          }}
                        />
                        {isMapExpanded && <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[150]" onClick={() => setIsMapExpanded(false)} onWheel={(e) => e.stopPropagation()}></div>}
                        <div 
                          onWheel={(e) => isMapExpanded && e.stopPropagation()}
                          className={
                          isMapExpanded 
                          ? "fixed inset-4 md:inset-8 z-[200] bg-white/95 backdrop-blur-xl border border-white/60 rounded-[2.5rem] p-4 md:p-6 shadow-[0_8px_32px_0_rgba(31,38,135,0.15)] flex flex-col transition-all duration-300" 
                          : "flex-1 h-56 xl:h-auto min-h-[260px] xl:min-h-[320px] rounded-2xl overflow-hidden border border-gray-200 shadow-inner relative group transition-all duration-300"
                        }>
                          {isMapExpanded && (
                            <div className="flex justify-between items-center mb-4 px-2 shrink-0">
                              <div>
                                <h3 className="text-xl font-black text-gray-900 flex items-center gap-2"><Globe className="text-brand-primary" /> Edit Location</h3>
                                <p className="text-sm font-semibold text-gray-500 mt-1">Click on the map to set the exact coordinates for this day.</p>
                              </div>
                              <button 
                                onClick={() => setIsMapExpanded(false)}
                                className="w-10 h-10 rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-900 flex items-center justify-center transition-colors"
                              >
                                <X size={20} strokeWidth={2.5} />
                              </button>
                            </div>
                          )}
                          <div className={`relative ${isMapExpanded ? 'flex-1 rounded-[1.5rem] overflow-hidden shadow-2xl border-4 border-white/50' : 'w-full h-full'}`}>
                            {isMapExpanded && (
                              <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[10] w-11/12 max-w-md">
                                <Autocomplete
                                  onLoad={ref => searchBoxRef.current = ref}
                                  onPlaceChanged={onPlaceChanged}
                                  options={{ componentRestrictions: { country: "mg" } }}
                                >
                                  <div className="relative">
                                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                    <input 
                                      type="text" 
                                      placeholder="Search for a location..." 
                                      className="w-full bg-white/95 backdrop-blur-md border border-white/50 shadow-xl rounded-full py-3.5 pl-11 pr-4 text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-4 focus:ring-brand-primary/20 transition-all"
                                    />
                                  </div>
                                </Autocomplete>
                              </div>
                            )}
                            <GoogleMap
                              mapContainerStyle={{ width: '100%', height: '100%', borderRadius: isMapExpanded ? '0' : '1rem' }}
                              center={activeDay.coordinates || { lat: -18.8792, lng: 47.5079 }}
                              zoom={7}
                              options={{ 
                                disableDefaultUI: true, 
                                zoomControl: isMapExpanded, 
                                draggable: isMapExpanded,
                                scrollwheel: isMapExpanded,
                                gestureHandling: isMapExpanded ? 'greedy' : 'cooperative'
                              }}
                              onClick={(e) => {
                                if (isMapExpanded) {
                                  handleItineraryChange(activeDayIndex, 'coordinates', {
                                    lat: e.latLng.lat(),
                                    lng: e.latLng.lng()
                                  });
                                }
                              }}
                            >
                              {activeDay.coordinates && (
                                <MarkerF position={activeDay.coordinates} />
                              )}
                            </GoogleMap>
                            {!isMapExpanded && (
                              <div 
                                className="absolute inset-0 z-[10] cursor-pointer"
                                onClick={() => setIsMapExpanded(true)}
                              >
                                <div className="absolute top-2 left-2 bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg text-xs font-black text-gray-700 shadow-sm transition-transform hover:scale-105 flex items-center gap-1.5">
                                  <Maximize2 size={14} className="text-brand-primary" /> Click to expand and edit location
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                     </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border-2 border-dashed border-gray-200 rounded-[2rem] p-16 flex flex-col items-center justify-center text-center h-full">
              <div className="w-24 h-24 bg-brand-primary/5 rounded-full flex items-center justify-center mb-6 relative">
                <div className="absolute inset-0 bg-brand-primary/10 rounded-full animate-ping opacity-20"></div>
                <Navigation size={40} className="text-brand-primary" />
              </div>
              <h3 className="text-2xl font-black text-gray-900 mb-3">Start Building Your Itinerary</h3>
              <p className="text-gray-500 font-medium mb-8 max-w-md">Create your first day and start adding activities, accommodations, and logistics to plan the perfect trip.</p>
              <button 
                type="button" 
                onClick={addItineraryDay} 
                className="flex items-center gap-2 bg-brand-primary text-white px-8 py-3.5 rounded-full font-bold shadow-lg shadow-brand-primary/20 hover:shadow-xl hover:shadow-brand-primary/30 hover:-translate-y-0.5 transition-all"
              >
                <Plus size={18}/> Create First Day
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick Assign Driver Modal (Links directly to DriverEvent schedule) */}
      {isQuickAssignOpen && createPortal(
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100020] flex items-center justify-center p-4"
          onClick={() => setIsQuickAssignOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 md:p-7 max-w-md w-full shadow-2xl border border-slate-200/80 dark:border-slate-800 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Car size={20} className="text-brand-primary" /> Schedule Driver for Itinerary
              </h3>
              <button
                type="button"
                onClick={() => setIsQuickAssignOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleQuickAssignSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1.5">
                  Select Driver *
                </label>
                <DriverSelect
                  value={quickAssignForm.driverId}
                  onChange={(id) => setQuickAssignForm(prev => ({ ...prev, driverId: id }))}
                  label=""
                  modalZIndex="z-[100080]"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1">
                  Assignment Title
                </label>
                <input
                  type="text"
                  value={quickAssignForm.title}
                  onChange={(e) => setQuickAssignForm(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white outline-none focus:border-brand-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={quickAssignForm.start}
                    onChange={(e) => setQuickAssignForm(prev => ({ ...prev, start: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-brand-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={quickAssignForm.end}
                    onChange={(e) => setQuickAssignForm(prev => ({ ...prev, end: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-brand-primary"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1">
                  Notes
                </label>
                <textarea
                  rows="2"
                  value={quickAssignForm.notes}
                  onChange={(e) => setQuickAssignForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Pickup time, airport transfer details, hotel notes..."
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white outline-none focus:border-brand-primary resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsQuickAssignOpen(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isAssigningDriver || !quickAssignForm.driverId}
                  className="px-6 py-2.5 rounded-full text-xs font-black text-white bg-brand-primary hover:bg-brand-secondary disabled:opacity-50 shadow-md transition-all"
                >
                  {isAssigningDriver ? 'Scheduling...' : 'Save Driver Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Individual Driver Agenda Modal */}
      <DriverAgendaModal
        isOpen={!!agendaDriver}
        onClose={() => {
          setAgendaDriver(null);
          if (trip?._id) dispatch(fetchDriverEventsByTrip(trip._id));
        }}
        driver={agendaDriver}
        defaultTripId={trip?._id}
      />

      {/* Full Tour Agenda Modal */}
      <TourAgendaModal
        isOpen={isTourAgendaOpen}
        onClose={() => {
          setIsTourAgendaOpen(false);
          if (trip?._id) dispatch(fetchDriverEventsByTrip(trip._id));
        }}
        trip={trip}
        tripEvents={tripEvents}
        drivers={drivers}
        onOpenDriverAgenda={(driverObj) => {
          setIsTourAgendaOpen(false);
          setAgendaDriver(driverObj);
        }}
      />
    </div>
  );
}

