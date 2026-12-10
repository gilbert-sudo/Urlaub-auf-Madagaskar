import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format, differenceInDays, startOfDay, endOfDay } from 'date-fns';
import { 
  Filter, 
  Calendar as CalendarIcon, 
  Map, 
  Car, 
  MapPin,
  ChevronDown, 
  ExternalLink, 
  Clock, 
  User, 
  DollarSign, 
  X,
  Phone,
  Mail,
  Users,
  Building2,
  Star,
  Compass,
  ArrowLeftRight,
  ListFilter
} from 'lucide-react';
import { fetchTrips } from '../store/slices/tripsSlice';
import { fetchAllDriverEvents } from '../store/slices/driverEventsSlice';
import { fetchDrivers } from '../store/slices/driversSlice';
import { AgendaModal } from '../Components/AgendaModal';
import { DriverAgendaModal } from '../Components/DriverAgendaModal';
import { TransferDriversListPanel } from '../Components/TransferDriversListPanel';
import { normalizeDayActivities, getCategoryConfig, getTimeSlotConfig } from '../utils/activityHelpers';
import {
  getDriverType,
  getDriverTypeConfig,
  isTransferDriver,
  resolveDriverObject,
  toCalendarDayKey,
  parseDayKeyToLocalDate,
  getScheduledDriversForDay
} from '../utils/driverHelpers';
import {
  groupItineraryStays,
  parseDayKeyLocal,
  parseDayKeyEndOfDay
} from '../utils/itineraryStayHelpers';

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

const driverColors = [
  '#2563eb', // Blue
  '#0ea5e9', // Sky
  '#0891b2', // Cyan
  '#0d9488', // Teal
  '#059669', // Emerald
  '#7c3aed', // Purple
  '#9333ea', // Violet
  '#c026d3', // Fuchsia
  '#ea580c', // Orange
];

const tourColors = [
  '#811303', // Klaus Burgundy (brand primary)
  '#b91c1c', // Crimson
  '#c2410c', // Orange
  '#b45309', // Amber
  '#15803d', // Green
  '#0f766e', // Teal
  '#1d4ed8', // Royal Blue
  '#6d28d9', // Deep Violet
  '#be185d', // Rose
];

const getStringHash = (str) => {
  if (!str) return 0;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
};

const CALENDAR_VIEWS = ['year', 'month', 'week', 'day', 'agenda'];
const EMPTY_ARRAY = [];

const getDriverColor = (id) => driverColors[getStringHash(String(id)) % driverColors.length];
const getTourColor = (id) => tourColors[getStringHash(String(id)) % tourColors.length];

export function CalendarPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const trips = useSelector((state) => state.trips.items || EMPTY_ARRAY);
  const driverEvents = useSelector((state) => state.driverEvents?.events || EMPTY_ARRAY);
  const drivers = useSelector((state) => state.drivers.items || EMPTY_ARRAY);

  const [filter, setFilter] = useState('all'); // 'all', 'trips', 'stops', 'driver_events', 'transfers'
  const [showTransferList, setShowTransferList] = useState(false);
  const [selectedTransferDriverId, setSelectedTransferDriverId] = useState(null);
  const [agendaDriverModal, setAgendaDriverModal] = useState(null);
  const [currentView, setCurrentView] = useState('year');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedEvent, setSelectedEvent] = useState(null);

  useEffect(() => {
    dispatch(fetchTrips());
    dispatch(fetchAllDriverEvents());
    dispatch(fetchDrivers());
  }, [dispatch]);

  const scheduledTrips = useMemo(() => {
    return trips.filter(trip => trip.startDate && trip.endDate);
  }, [trips]);

  // Extract all daily itinerary stops & multi-day hotel stays from scheduled tours
  const stopEvents = useMemo(() => {
    const list = [];
    scheduledTrips.forEach(trip => {
      if (Array.isArray(trip.itinerary) && trip.itinerary.length > 0) {
        const stays = groupItineraryStays(trip.itinerary, [], {
          tripStartDate: trip.startDate,
          allowFallbackDate: true
        });

        stays.forEach((stay) => {
          if (!stay.hasDate || !stay.startKey) return;
          const sDate = parseDayKeyLocal(stay.startKey);
          const eDate = parseDayKeyEndOfDay(stay.endKey || stay.startKey);
          if (!sDate || isNaN(sDate.getTime())) return;

          const firstItem = stay.days[0]?.item || {};
          const hotelObj = stay.hotelObj;
          const hotelName = stay.hotelName || '';
          const hotelCity = hotelObj?.city || hotelObj?.location || '';
          const locationName = stay.isMultiDay
            ? (hotelName || stay.locationDetails || stay.displayName)
            : (firstItem.locationDetails || (hotelName ? `Hotel: ${hotelName}` : '') || firstItem.activities || `Day ${stay.startDayNumber} Stop`);

          const label = stay.isMultiDay
            ? `${stay.dayRangeLabel}: ${locationName} (${stay.dayCount}d)`
            : `${stay.dayRangeLabel}: ${locationName}`;

          list.push({
            id: `stop-${trip._id}-${stay.id}`,
            _id: `stop-${trip._id}-${stay.id}`,
            title: `${label} (${trip.title})`,
            displayTitle: label,
            start: startOfDay(sDate),
            end: endOfDay(eDate || sDate),
            allDay: true,
            isMultiDay: stay.isMultiDay,
            icon: stay.isMultiDay
              ? <Building2 size={12} className="shrink-0 text-white" />
              : <MapPin size={12} className="shrink-0 text-amber-950 dark:text-amber-900" />,
            isReadOnly: true,
            priority: 20, // Row priority: stops sit under tours and driver shifts
            color: stay.isMultiDay ? '#d97706' : '#fbbf24',
            resource: {
              type: 'itinerary_stop',
              data: firstItem,
              stay,
              trip,
              dayNumber: stay.startDayNumber,
              dayRangeLabel: stay.dayRangeLabel,
              dayCount: stay.dayCount,
              isMultiDay: stay.isMultiDay,
              locationName,
              hotelName,
              hotelCity,
              hotelObj
            }
          });
        });
      }
    });
    return list;
  }, [scheduledTrips]);

  const tripsCount = scheduledTrips.length;
  const stopsCount = stopEvents.length;
  const driverEventsCount = driverEvents.length;

  const transferDriverEvents = useMemo(() => {
    return driverEvents.filter((ev) => {
      const driverObj = resolveDriverObject(ev.driverId, drivers);
      return isTransferDriver(driverObj);
    });
  }, [driverEvents, drivers]);

  const transferEventsCount = transferDriverEvents.length;

  // Map a raw DriverEvent into a calendar event object
  const mapDriverEventToCalendarEvent = useCallback((event) => {
    const driverObj = resolveDriverObject(event.driverId, drivers);
    const driverName = driverObj?.name || 'Unknown Driver';
    const driverType = getDriverType(driverObj);
    const typeCfg = getDriverTypeConfig(driverType);
    const TypeIcon = typeCfg.icon;

    const driverIdStr = driverObj?._id || (typeof event.driverId === 'string' ? event.driverId : 'default');
    const color = driverType === 'Transfer'
      ? typeCfg.calendarBg
      : driverType === 'Hotelbetreuung'
      ? typeCfg.calendarBg
      : getDriverColor(driverIdStr);

    const startKey = toCalendarDayKey(event.start);
    const endKey = toCalendarDayKey(event.end || event.start) || startKey;
    const sDate = parseDayKeyToLocalDate(startKey) || parseLocalDate(event.start);
    const eDate = parseDayKeyToLocalDate(endKey, true) || parseLocalDateEndOfDay(event.end);
    const duration = Math.max(1, differenceInDays(eDate, sDate) + 1);

    return {
      id: event._id,
      _id: event._id,
      title: `${driverName}: ${event.title}`,
      displayTitle: driverType === 'Transfer' ? `[Transfer] ${driverName}: ${event.title}` : `${driverName}: ${event.title}`,
      start: sDate,
      end: eDate,
      allDay: event.allDay ?? true,
      icon: <TypeIcon size={12} className="shrink-0" />,
      isReadOnly: true,
      priority: driverType === 'Transfer' ? 60 : 50,
      color,
      driverType,
      resource: {
        type: 'driver_event',
        data: event,
        driverName,
        driver: driverObj,
        driverType,
        typeConfig: typeCfg,
        duration
      }
    };
  }, [drivers]);

  const events = useMemo(() => {
    let allEvents = [];

    // 1. Tours (Master Schedules)
    if (filter === 'all' || filter === 'trips') {
      const tripEvents = scheduledTrips.map(trip => {
        const sDate = parseLocalDate(trip.startDate);
        const eDate = parseLocalDateEndOfDay(trip.endDate);
        const duration = trip.duration || Math.max(1, differenceInDays(eDate, sDate) + 1);
        const color = getTourColor(trip._id);

        return {
          id: trip._id,
          _id: trip._id,
          title: trip.title,
          displayTitle: trip.title,
          start: sDate,
          end: eDate,
          allDay: true,
          icon: <Map size={12} className="shrink-0" />,
          isReadOnly: true,
          priority: 100, // Top row priority
          color,
          resource: {
            type: 'tour',
            data: trip,
            duration
          }
        };
      });
      allEvents = [...allEvents, ...tripEvents];
    }

    // 2. Driver Assignments (all or transfer-only)
    if (filter === 'all' || filter === 'driver_events' || filter === 'transfers') {
      const sourceList = filter === 'transfers' ? transferDriverEvents : driverEvents;
      const filteredSource = (filter === 'transfers' && selectedTransferDriverId)
        ? sourceList.filter((ev) => {
            const dId = typeof ev.driverId === 'object' ? ev.driverId?._id : ev.driverId;
            return String(dId) === String(selectedTransferDriverId);
          })
        : sourceList;

      const dEvents = filteredSource.map(mapDriverEventToCalendarEvent);
      allEvents = [...allEvents, ...dEvents];
    }

    // 3. Daily Itinerary Stops
    if (filter === 'all' || filter === 'stops') {
      allEvents = [...allEvents, ...stopEvents];
    }

    return allEvents;
  }, [scheduledTrips, stopEvents, driverEvents, transferDriverEvents, selectedTransferDriverId, filter, mapDriverEventToCalendarEvent]);

  // Event styling rules matching TripAgendaModal & Klaus design system
  const eventStyleGetter = useCallback((event) => {
    // 1. Tour Master Schedule: Solid vibrant pill
    if (event.resource?.type === 'tour') {
      const color = event.color || '#811303';
      return {
        style: {
          backgroundColor: color,
          borderRadius: '9999px',
          opacity: 1,
          color: '#ffffff',
          fontWeight: '900',
          border: '1.5px solid rgba(255, 255, 255, 0.35)',
          boxShadow: `0 2px 8px ${color}50`,
          display: 'block',
          boxSizing: 'border-box',
          cursor: 'pointer',
          zIndex: 20
        }
      };
    }

    // 2. Driver Shifts: Solid contrasting blocks (distinct shape for Transfer vs Normal/Hotelbetreuung)
    if (event.resource?.type === 'driver_event') {
      const color = event.color || '#2563eb';
      const isTransfer = event.driverType === 'Transfer';
      return {
        style: {
          backgroundColor: color,
          borderRadius: isTransfer ? '6px' : '9999px',
          opacity: 0.96,
          color: '#ffffff',
          fontWeight: '800',
          border: 'none',
          boxShadow: isTransfer
            ? '0 2px 8px rgba(2, 132, 199, 0.35)'
            : '0 1px 4px rgba(0, 0, 0, 0.14)',
          display: 'block',
          boxSizing: 'border-box',
          cursor: 'pointer',
          zIndex: isTransfer ? 14 : 10
        }
      };
    }

    // 3. Daily Itinerary Stop / Multi-Day Hotel Stay
    if (event.resource?.type === 'itinerary_stop') {
      if (event.isMultiDay) {
        return {
          style: {
            backgroundColor: '#d97706',
            borderRadius: '6px',
            opacity: 1,
            color: '#ffffff',
            fontWeight: '900',
            fontSize: '11px',
            border: '1.5px solid #b45309',
            boxShadow: '0 2px 8px rgba(180, 83, 9, 0.35)',
            display: 'block',
            boxSizing: 'border-box',
            cursor: 'pointer',
            zIndex: 16
          }
        };
      }
      return {
        style: {
          backgroundColor: '#fbbf24',
          borderRadius: '9999px',
          opacity: 1,
          color: '#451a03',
          fontWeight: '800',
          fontSize: '11px',
          border: '1.5px solid #d97706',
          boxShadow: '0 2px 6px rgba(217, 119, 6, 0.28)',
          display: 'block',
          boxSizing: 'border-box',
          cursor: 'pointer',
          zIndex: 15
        }
      };
    }

    return {
      style: {
        backgroundColor: '#94a3b8',
        borderRadius: '9999px',
        color: '#ffffff',
        cursor: 'pointer'
      }
    };
  }, []);

  const handleSelectEvent = useCallback((event) => {
    setSelectedEvent(event);
  }, []);

  const currentYear = currentDate.getFullYear();
  const availableYears = useMemo(() => {
    return Array.from({ length: 15 }, (_, i) => new Date().getFullYear() - 5 + i);
  }, []);

  const handleYearChange = (e) => {
    const selected = parseInt(e.target.value, 10);
    const newDate = new Date(currentDate);
    newDate.setFullYear(selected);
    setCurrentDate(newDate);
  };

  // Header actions matching the Klaus design system
  const headerActions = (
    <div className="flex flex-wrap items-center gap-3">
      {/* Year Picker */}
      <div className="relative">
        <select
          value={currentYear}
          onChange={handleYearChange}
          className="appearance-none bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-200 py-1.5 pl-3.5 pr-8 rounded-full font-bold text-xs shadow-xs focus:outline-none focus:ring-2 focus:ring-brand-primary cursor-pointer transition-colors border border-slate-200/50 dark:border-slate-700/50"
        >
          {availableYears.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
          <ChevronDown size={14} />
        </div>
      </div>

      {/* Filter Segmented Control */}
      <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-full border border-slate-200/60 dark:border-slate-700 shadow-xs">
        <button
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            filter === 'all'
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
          title="Show all scheduled tours, stops, and drivers"
        >
          <Filter size={13} />
          <span>All</span>
          <span className="opacity-60 text-[11px]">({tripsCount + stopsCount + driverEventsCount})</span>
        </button>
        <button
          onClick={() => setFilter('trips')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            filter === 'trips'
              ? 'bg-brand-primary text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-brand-primary dark:hover:text-white'
          }`}
          title="Filter only master tours"
        >
          <Map size={13} />
          <span>Tours</span>
          <span className="opacity-75 text-[11px]">({tripsCount})</span>
        </button>
        <button
          onClick={() => setFilter('stops')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            filter === 'stops'
              ? 'bg-amber-500 text-amber-950 font-black shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400'
          }`}
          title="Filter only daily itinerary stops"
        >
          <MapPin size={13} />
          <span>Stops</span>
          <span className="opacity-75 text-[11px]">({stopsCount})</span>
        </button>
        <button
          onClick={() => setFilter('driver_events')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            filter === 'driver_events'
              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
          title="Filter only driver schedules"
        >
          <Car size={13} />
          <span>Drivers</span>
          <span className="opacity-75 text-[11px]">({driverEventsCount})</span>
        </button>
        <button
          onClick={() => {
            setFilter('transfers');
            setShowTransferList(true);
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            filter === 'transfers'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400'
          }`}
          title="Show only Transfer driver schedules"
        >
          <ArrowLeftRight size={13} />
          <span>Transfers</span>
          <span className="opacity-85 text-[11px]">({transferEventsCount})</span>
        </button>
      </div>

      {/* Dedicated Transfer-Only List Panel Toggle */}
      <button
        type="button"
        onClick={() => setShowTransferList((prev) => !prev)}
        className={`px-3.5 py-1.5 rounded-full text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
          showTransferList
            ? 'bg-sky-600 text-white shadow-sky-600/25'
            : 'bg-slate-900 text-white dark:bg-slate-700 hover:bg-sky-600'
        }`}
        title="Toggle Transfer-Only Drivers List Panel"
      >
        <ListFilter size={13} />
        <span>Transfer List</span>
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-sky-700">
          {transferEventsCount}
        </span>
      </button>

      {/* Legend Indicators */}
      <div className="hidden 2xl:flex items-center gap-3 text-xs font-bold pl-2 border-l border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-brand-primary shrink-0 shadow-xs"></span>
          <span>Tours</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 shadow-xs"></span>
          <span>Stops</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 shrink-0 shadow-xs"></span>
          <span>Transfers</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0 shadow-xs"></span>
          <span>Drivers</span>
        </div>
      </div>
    </div>
  );

  // Transfer-Only List Sidebar UI
  const transferSidebarContent = showTransferList ? (
    <TransferDriversListPanel
      drivers={drivers}
      events={driverEvents}
      trips={trips}
      selectedDriverId={selectedTransferDriverId}
      onSelectDriverFilter={(driverId) => {
        setSelectedTransferDriverId(driverId);
        if (driverId) setFilter('transfers');
      }}
      onSelectEvent={(rawEv, item) => {
        if (item?.startDate) {
          setCurrentDate(item.startDate);
        }
        setSelectedEvent(mapDriverEventToCalendarEvent(rawEv));
      }}
      onOpenDriverAgenda={(driverObj) => setAgendaDriverModal(driverObj)}
      onClose={() => {
        setShowTransferList(false);
        setSelectedTransferDriverId(null);
      }}
      contextLabel="Master Schedule"
      emptyEventsMessage="No Transfer driver assignments scheduled yet."
    />
  ) : null;

  return (
    <div className="h-[calc(100vh-100px)] min-h-[500px] lg:min-h-[540px] flex flex-col pb-2 relative">
      <AgendaModal
        isOpen={true}
        isModal={false}
        title="Master Schedule"
        subtitle="Display-only overview of scheduled tours, itinerary stop days, and driver shifts"
        icon={CalendarIcon}
        events={events}
        date={currentDate}
        onNavigate={setCurrentDate}
        view={currentView}
        onView={setCurrentView}
        eventStyleGetter={eventStyleGetter}
        onSelectEvent={handleSelectEvent}
        availableViews={CALENDAR_VIEWS}
        defaultView="year"
        headerActions={headerActions}
        sidebarContent={transferSidebarContent}
      />

      {/* Schedule Details Inspection Modal */}
      {selectedEvent && (
        <div 
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[10000] flex justify-center items-center p-4 animate-in fade-in duration-200" 
          onClick={() => setSelectedEvent(null)}
        >
          <div 
            className="bg-white dark:bg-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-100 dark:border-slate-700 animate-in zoom-in-95 duration-200 flex flex-col gap-5" 
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-3 min-w-0">
                <div 
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                    selectedEvent.resource?.type === 'tour' 
                      ? 'bg-brand-primary/10 text-brand-primary' 
                      : selectedEvent.resource?.type === 'itinerary_stop'
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                  }`}
                >
                  {selectedEvent.resource?.type === 'tour' ? (
                    <Map size={22} />
                  ) : selectedEvent.resource?.type === 'itinerary_stop' ? (
                    <MapPin size={22} />
                  ) : (
                    <Car size={22} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span 
                      className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        selectedEvent.resource?.type === 'tour'
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300'
                          : selectedEvent.resource?.type === 'itinerary_stop'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                      }`}
                    >
                      {selectedEvent.resource?.type === 'tour' 
                        ? 'Tour Schedule' 
                        : selectedEvent.resource?.type === 'itinerary_stop'
                        ? (selectedEvent.resource.isMultiDay
                            ? `Hotel Stay • ${selectedEvent.resource.dayRangeLabel} (${selectedEvent.resource.dayCount}d)`
                            : `Itinerary Stop • Day ${selectedEvent.resource.dayNumber}`)
                        : 'Driver Assignment'}
                    </span>
                    {selectedEvent.resource?.type === 'tour' && selectedEvent.resource?.data?.status && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                        {selectedEvent.resource.data.status}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white truncate">
                    {selectedEvent.title}
                  </h3>
                </div>
              </div>
              <button 
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white bg-slate-50 hover:bg-slate-100 dark:bg-slate-700/60 dark:hover:bg-slate-700 rounded-full transition-colors cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Date and Timing Overview */}
            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-4 border border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-2xs">
                  <Clock size={18} />
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {selectedEvent.resource?.type === 'itinerary_stop'
                      ? (selectedEvent.resource.isMultiDay ? 'Hotel Stay Dates' : 'Stop Date')
                      : 'Schedule Dates'}
                  </div>
                  <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 mt-0.5">
                    {selectedEvent.resource?.type === 'itinerary_stop' && !selectedEvent.resource.isMultiDay ? (
                      format(new Date(selectedEvent.start), 'EEEE, MMMM d, yyyy')
                    ) : (
                      `${format(new Date(selectedEvent.start), 'MMM d, yyyy')} → ${format(new Date(selectedEvent.end), 'MMM d, yyyy')}`
                    )}
                  </div>
                </div>
              </div>
              {selectedEvent.resource?.type === 'itinerary_stop' ? (
                <div className={`${selectedEvent.resource.isMultiDay ? 'bg-amber-600 text-white' : 'bg-amber-400 text-amber-950'} text-xs font-black px-3 py-1 rounded-full shadow-2xs`}>
                  {selectedEvent.resource.isMultiDay
                    ? `${selectedEvent.resource.dayCount} days / nights`
                    : `Day ${selectedEvent.resource.dayNumber}`}
                </div>
              ) : (
                <div className="bg-brand-primary/10 text-brand-primary dark:bg-brand-primary/20 dark:text-brand-300 text-xs font-black px-3 py-1 rounded-full">
                  {selectedEvent.resource?.duration || 1} day{(selectedEvent.resource?.duration || 1) > 1 ? 's' : ''}
                </div>
              )}
            </div>

            {/* Tour Inspector Details */}
            {selectedEvent.resource?.type === 'tour' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    <User size={14} className="text-brand-primary" />
                    <span>Client Details</span>
                  </div>
                  <div className="pl-5 text-sm font-black text-slate-800 dark:text-slate-200">
                    {selectedEvent.resource.data.client?.name || selectedEvent.resource.data.clientName?.name || 'No client assigned'}
                  </div>
                  {(selectedEvent.resource.data.client?.email || selectedEvent.resource.data.client?.phone) && (
                    <div className="pl-5 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400 font-medium">
                      {selectedEvent.resource.data.client?.email && (
                        <span className="flex items-center gap-1">
                          <Mail size={12} /> {selectedEvent.resource.data.client.email}
                        </span>
                      )}
                      {selectedEvent.resource.data.client?.phone && (
                        <span className="flex items-center gap-1">
                          <Phone size={12} /> {selectedEvent.resource.data.client.phone}
                        </span>
                      )}
                    </div>
                  )}
                  {selectedEvent.resource.data.client?.paxAdults !== undefined && (
                    <div className="pl-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-semibold">
                      <Users size={12} /> {selectedEvent.resource.data.client.paxAdults} Adults
                      {selectedEvent.resource.data.client.paxChildren > 0 && `, ${selectedEvent.resource.data.client.paxChildren} Children`}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {selectedEvent.resource.data.guestType && (
                    <div className="p-3 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Guest Type</div>
                      <div className="text-xs font-black text-slate-800 dark:text-slate-200 mt-0.5">
                        {selectedEvent.resource.data.guestType}
                      </div>
                    </div>
                  )}
                  {selectedEvent.resource.data.totalPrice !== undefined && (
                    <div className="p-3 rounded-2xl bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Total Price</div>
                      <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center">
                        <DollarSign size={13} />
                        {Number(selectedEvent.resource.data.totalPrice).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Daily Itinerary Stop Inspector Details */}
            {selectedEvent.resource?.type === 'itinerary_stop' && (
              <div className="space-y-3">
                {/* Location & Hotel Details */}
                <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    <Compass size={14} className="text-amber-500" />
                    <span>Destination & Logistic Details</span>
                  </div>
                  
                  {selectedEvent.resource.data?.locationDetails && (
                    <div className="pl-5 text-sm font-bold text-slate-800 dark:text-slate-200">
                      {selectedEvent.resource.data.locationDetails}
                    </div>
                  )}

                  {selectedEvent.resource.hotelName && (
                    <div className="pl-5 flex items-start gap-2 pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                      <Building2 size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <span>{selectedEvent.resource.hotelName}</span>
                          {selectedEvent.resource.hotelObj?.rating && (
                            <span className="flex items-center text-[10px] text-amber-500 font-bold">
                              <Star size={10} className="fill-amber-400 text-amber-400 mr-0.5" />
                              {selectedEvent.resource.hotelObj.rating}
                            </span>
                          )}
                        </div>
                        {selectedEvent.resource.hotelCity && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            {selectedEvent.resource.hotelCity}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Activities if available (single-day or multi-day breakdown) */}
                {(() => {
                  const stayDays = selectedEvent.resource.stay?.days || [{ item: selectedEvent.resource.data, dayNumber: selectedEvent.resource.dayNumber, dayKey: toCalendarDayKey(selectedEvent.start) }];
                  const hasAnyActs = stayDays.some((entry) => normalizeDayActivities(entry.item).length > 0);
                  if (!hasAnyActs) return null;

                  if (selectedEvent.resource.isMultiDay) {
                    return (
                      <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2.5 max-h-48 overflow-y-auto custom-scrollbar">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Daily Activities During Stay</div>
                        {stayDays.map((entry, eIdx) => {
                          const dayActs = normalizeDayActivities(entry.item);
                          return (
                            <div key={eIdx} className="space-y-1">
                              <div className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase">
                                Day {entry.dayNumber} {entry.dayKey ? `• ${format(parseDayKeyLocal(entry.dayKey), 'MMM d')}` : ''}
                              </div>
                              {dayActs.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {dayActs.map((act, aIdx) => {
                                    const catCfg = getCategoryConfig(act.category, act.title);
                                    const slotCfg = act.timeSlot ? getTimeSlotConfig(act.timeSlot) : null;
                                    return (
                                      <span
                                        key={aIdx}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-900 text-white dark:bg-white dark:text-stone-900 text-[11px] font-bold max-w-full"
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${catCfg.dotClass}`} />
                                        {slotCfg && (
                                          <span className="text-[9px] font-black uppercase opacity-80">{act.timeSlot} ·</span>
                                        )}
                                        <span className="truncate">{act.title}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-[11px] italic text-slate-400">Leisure day at hotel</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  }

                  const modalActs = normalizeDayActivities(selectedEvent.resource.data);
                  if (modalActs.length === 0) return null;
                  return (
                    <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase">Day's Activities</div>
                      <div className="flex flex-wrap gap-1.5">
                        {modalActs.map((act, aIdx) => {
                          const catCfg = getCategoryConfig(act.category, act.title);
                          const slotCfg = act.timeSlot ? getTimeSlotConfig(act.timeSlot) : null;
                          return (
                            <span
                              key={aIdx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-900 text-white dark:bg-white dark:text-stone-900 text-[11px] font-bold max-w-full"
                            >
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${catCfg.dotClass}`} />
                              {slotCfg && (
                                <span className="text-[9px] font-black uppercase opacity-80">{act.timeSlot} ·</span>
                              )}
                              <span className="truncate">{act.title}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Linked Scheduled Driver(s) for This Itinerary Stop / Stay */}
                {(() => {
                  const stopTripId = selectedEvent.resource.trip?._id;
                  const tripSpecificEvents = driverEvents.filter((ev) => {
                    const evTripId = typeof ev.tripId === 'object' ? ev.tripId?._id : ev.tripId;
                    return stopTripId && evTripId && String(evTripId) === String(stopTripId);
                  });

                  const stayDays = selectedEvent.resource.stay?.days || [{ dayKey: toCalendarDayKey(selectedEvent.start) }];
                  const driverMatchMap = new Map();
                  stayDays.forEach((entry) => {
                    const dk = entry.dayKey || toCalendarDayKey(selectedEvent.start);
                    getScheduledDriversForDay(dk, tripSpecificEvents, drivers).forEach((m) => {
                      if (!driverMatchMap.has(m.event._id)) driverMatchMap.set(m.event._id, m);
                    });
                  });
                  const dayDrivers = Array.from(driverMatchMap.values());

                  return (
                    <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1.5">
                        <Car size={12} className="text-brand-primary" />
                        <span>
                          Scheduled Driver(s) {selectedEvent.resource.isMultiDay ? `(${selectedEvent.resource.dayRangeLabel})` : `on Day ${selectedEvent.resource.dayNumber}`}
                        </span>
                      </div>
                      {dayDrivers.length > 0 ? (
                        <div className="space-y-1.5">
                          {dayDrivers.map((match) => {
                            const TypeIcon = match.typeConfig.icon;
                            return (
                              <div
                                key={match.event._id}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-1 shrink-0 ${match.typeConfig.solidBadgeClass}`}>
                                    <TypeIcon size={9} />
                                    {match.typeConfig.shortLabel}
                                  </span>
                                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                                    {match.driver.name}
                                  </span>
                                </div>
                                {match.driver.vehicleType && (
                                  <span className="text-[10px] font-semibold text-slate-400 truncate shrink-0">
                                    {match.driver.vehicleType}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs italic text-slate-400">
                          No driver shift scheduled for this stop date yet.
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Tour Context Card */}
                <div className="p-3 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/30 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 uppercase block">Part of Master Tour</span>
                    <span className="font-black text-slate-800 dark:text-slate-200">{selectedEvent.resource.trip.title}</span>
                  </div>
                  {selectedEvent.resource.trip.status && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/60 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                      {selectedEvent.resource.trip.status}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Driver Inspector Details */}
            {selectedEvent.resource?.type === 'driver_event' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                      <User size={14} className="text-blue-500" />
                      <span>Driver Profile</span>
                    </div>
                    {selectedEvent.resource.typeConfig && (
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${selectedEvent.resource.typeConfig.solidBadgeClass}`}>
                        {selectedEvent.resource.typeConfig.label}
                      </span>
                    )}
                  </div>
                  <div className="pl-5 text-sm font-black text-slate-800 dark:text-slate-200">
                    {selectedEvent.resource.driverName}
                  </div>
                  {selectedEvent.resource.driver?.vehicleType && (
                    <div className="pl-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-medium">
                      <Car size={12} /> {selectedEvent.resource.driver.vehicleType}
                    </div>
                  )}
                  {selectedEvent.resource.driver?.phone && (
                    <div className="pl-5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-medium">
                      <Phone size={12} /> {selectedEvent.resource.driver.phone}
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50/70 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Assignment Type</span>
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-900 text-white dark:bg-slate-700">
                      {selectedEvent.resource.data.type || 'Personal'}
                    </span>
                  </div>
                  {selectedEvent.resource.data.tripId?.title && (
                    <div className="pt-1.5 text-xs text-slate-700 dark:text-slate-200 font-bold">
                      <span className="text-slate-400 font-semibold">Linked Tour: </span>
                      {selectedEvent.resource.data.tripId.title}
                    </div>
                  )}
                  {selectedEvent.resource.data.notes && (
                    <div className="pt-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Notes: </span>
                      {selectedEvent.resource.data.notes}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2">
              {selectedEvent.resource?.type === 'tour' && selectedEvent.resource?.data?._id ? (
                <button
                  onClick={() => {
                    const id = selectedEvent.resource.data._id;
                    setSelectedEvent(null);
                    navigate(`/trips/${id}`);
                  }}
                  className="px-4 py-2 bg-brand-primary hover:bg-brand-secondary text-white rounded-full text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5 hover:-translate-y-0.5 cursor-pointer"
                >
                  <span>Open Tour Details</span>
                  <ExternalLink size={13} />
                </button>
              ) : selectedEvent.resource?.type === 'itinerary_stop' && selectedEvent.resource?.trip?._id ? (
                <button
                  onClick={() => {
                    const id = selectedEvent.resource.trip._id;
                    setSelectedEvent(null);
                    navigate(`/trips/${id}`);
                  }}
                  className="px-4 py-2 bg-brand-primary hover:bg-brand-secondary text-white rounded-full text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5 hover:-translate-y-0.5 cursor-pointer"
                >
                  <span>Open Tour Itinerary</span>
                  <ExternalLink size={13} />
                </button>
              ) : selectedEvent.resource?.type === 'driver_event' ? (
                <div className="flex items-center gap-2 flex-wrap">
                  {(selectedEvent.resource.data.tripId?._id || selectedEvent.resource.data.tripId) && (
                    <button
                      onClick={() => {
                        const tid = selectedEvent.resource.data.tripId?._id || selectedEvent.resource.data.tripId;
                        setSelectedEvent(null);
                        navigate(`/trips/${tid}`);
                      }}
                      className="px-4 py-2 bg-brand-primary hover:bg-brand-secondary text-white rounded-full text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5 hover:-translate-y-0.5 cursor-pointer"
                    >
                      <span>Open Tour</span>
                      <ExternalLink size={13} />
                    </button>
                  )}
                  {selectedEvent.resource.driver && (
                    <button
                      onClick={() => {
                        const targetDriver = selectedEvent.resource.driver;
                        setSelectedEvent(null);
                        setAgendaDriverModal(targetDriver);
                      }}
                      className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-full text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5 hover:-translate-y-0.5 cursor-pointer"
                    >
                      <span>Driver Agenda</span>
                      <ExternalLink size={13} />
                    </button>
                  )}
                </div>
              ) : <div />}

              <button 
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 rounded-full font-bold text-xs transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Individual Driver Agenda Modal opened from Transfer List / Event Inspector */}
      <DriverAgendaModal
        isOpen={!!agendaDriverModal}
        onClose={() => {
          setAgendaDriverModal(null);
          dispatch(fetchAllDriverEvents());
        }}
        driver={agendaDriverModal}
      />
    </div>
  );
}
