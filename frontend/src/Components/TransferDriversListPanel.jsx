import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  ArrowLeftRight,
  Calendar,
  Car,
  ExternalLink,
  Plus,
  Search,
  X,
  Briefcase,
  User,
  Clock
} from 'lucide-react';
import {
  isTransferDriver,
  resolveDriverObject,
  toCalendarDayKey,
  parseDayKeyToLocalDate,
  formatEventDurationDays
} from '../utils/driverHelpers';

/**
 * Reusable Transfer-Only List UI designed to live inside every agenda containing drivers
 * (Master Schedule CalendarPage, TourAgendaModal, DriverAgendaModal).
 */
export function TransferDriversListPanel({
  drivers = [],
  events = [],
  trips = [],
  selectedDriverId = null,
  onSelectDriverFilter,
  onSelectEvent,
  onOpenDriverAgenda,
  onAssignTransfer,
  onClose,
  contextLabel = 'Transfer-Only Schedule',
  emptyEventsMessage = 'No transfer driver schedules found for this view.',
}) {
  const [searchTerm, setSearchTerm] = useState('');

  // All drivers whose type is 'Transfer'
  const transferDrivers = useMemo(() => {
    const map = new Map();
    drivers.forEach((d) => {
      if (d && isTransferDriver(d)) {
        map.set(String(d._id), d);
      }
    });
    // Also catch any transfer driver populated on an event even if drivers list hasn't loaded yet
    events.forEach((ev) => {
      const driverObj = resolveDriverObject(ev.driverId, drivers);
      if (driverObj && isTransferDriver(driverObj) && driverObj._id && !map.has(String(driverObj._id))) {
        map.set(String(driverObj._id), driverObj);
      }
    });
    return Array.from(map.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [drivers, events]);

  // All events belonging to Transfer-type drivers, enriched & sorted chronologically
  const transferEvents = useMemo(() => {
    const list = [];
    for (const ev of events) {
      if (!ev || ev.isSpacer || ev.isTourSchedule || ev.isItineraryDay) continue;
      const driverObj = resolveDriverObject(ev.driverId || ev.driver, drivers);
      if (!driverObj || !isTransferDriver(driverObj)) continue;

      const tripIdStr = typeof ev.tripId === 'object' ? ev.tripId?._id : ev.tripId;
      const tripObj =
        (typeof ev.tripId === 'object' && ev.tripId?.title ? ev.tripId : null) ||
        (tripIdStr ? trips.find((t) => String(t._id) === String(tripIdStr)) : null);

      const startKey = toCalendarDayKey(ev.start);
      const endKey = toCalendarDayKey(ev.end || ev.start) || startKey;
      const startDate = parseDayKeyToLocalDate(startKey);
      const endDate = parseDayKeyToLocalDate(endKey);

      list.push({
        rawEvent: ev,
        driver: driverObj,
        trip: tripObj,
        startKey,
        endKey,
        startDate,
        endDate,
        durationDays: formatEventDurationDays(ev),
      });
    }

    return list.sort((a, b) => (a.startKey || '').localeCompare(b.startKey || ''));
  }, [events, drivers, trips]);

  // Shift count per transfer driver
  const shiftCountByDriver = useMemo(() => {
    const counts = {};
    transferEvents.forEach((item) => {
      const id = String(item.driver._id);
      counts[id] = (counts[id] || 0) + 1;
    });
    return counts;
  }, [transferEvents]);

  // Apply driver chip filter & text search
  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return transferEvents.filter((item) => {
      if (selectedDriverId && String(item.driver._id) !== String(selectedDriverId)) {
        return false;
      }
      if (!q) return true;
      return (
        (item.driver.name || '').toLowerCase().includes(q) ||
        (item.driver.vehicleType || '').toLowerCase().includes(q) ||
        (item.rawEvent.title || '').toLowerCase().includes(q) ||
        (item.rawEvent.notes || '').toLowerCase().includes(q) ||
        (item.trip?.title || '').toLowerCase().includes(q) ||
        (item.trip?.client?.name || '').toLowerCase().includes(q)
      );
    });
  }, [transferEvents, selectedDriverId, searchTerm]);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 overflow-hidden overscroll-contain">
      {/* Solid Sky-Blue Header Block */}
      <div className="p-4 bg-sky-600 text-white shrink-0 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <ArrowLeftRight size={18} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-black text-sm tracking-tight whitespace-nowrap">Transfer Drivers</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-sky-700 shrink-0">
                  {transferEvents.length}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-sky-100 truncate">
                {contextLabel} • {transferDrivers.length} {transferDrivers.length === 1 ? 'Driver' : 'Drivers'}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors shrink-0"
              title="Close Transfer List"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {onAssignTransfer && (
          <button
            type="button"
            onClick={onAssignTransfer}
            className="w-full py-2 px-3 rounded-full bg-white text-sky-700 hover:bg-sky-50 text-xs font-black flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            title="Assign a Transfer driver"
          >
            <Plus size={13} strokeWidth={3} />
            <span>Assign Transfer Driver</span>
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        {/* Transfer Drivers Directory Chips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Transfer Roster ({transferDrivers.length})
            </span>
            {selectedDriverId && onSelectDriverFilter && (
              <button
                type="button"
                onClick={() => onSelectDriverFilter(null)}
                className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline"
              >
                Show all transfer drivers
              </button>
            )}
          </div>

          {transferDrivers.length > 0 ? (
            <div className="space-y-1.5">
              {transferDrivers.map((driver) => {
                const isSelected = selectedDriverId && String(selectedDriverId) === String(driver._id);
                const count = shiftCountByDriver[String(driver._id)] || 0;
                return (
                  <div
                    key={driver._id}
                    onClick={() =>
                      onSelectDriverFilter &&
                      onSelectDriverFilter(isSelected ? null : driver._id)
                    }
                    className={`p-2.5 rounded-2xl transition-all flex items-center justify-between gap-2 ${
                      onSelectDriverFilter ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-sky-600 text-white shadow-md shadow-sky-600/20'
                        : 'bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-xl overflow-hidden flex items-center justify-center shrink-0 font-black text-xs ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-sky-600 text-white'
                      }`}>
                        {driver.avatar ? (
                          <img src={driver.avatar} alt={driver.name} className="w-full h-full object-cover" />
                        ) : (
                          driver.name?.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black truncate">{driver.name}</p>
                        <p className={`text-[10px] font-semibold truncate flex items-center gap-1 ${
                          isSelected ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          <Car size={10} className="shrink-0" />
                          <span>{driver.vehicleType || 'Transfer Vehicle'}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        isSelected
                          ? 'bg-white text-sky-700'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}>
                        {count} {count === 1 ? 'shift' : 'shifts'}
                      </span>
                      {onOpenDriverAgenda && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDriverAgenda(driver);
                          }}
                          className={`p-1.5 rounded-full transition-colors ${
                            isSelected
                              ? 'bg-white/20 hover:bg-white/30 text-white'
                              : 'bg-white dark:bg-slate-700 text-slate-500 hover:text-sky-600 dark:text-slate-300'
                          }`}
                          title={`Open ${driver.name}'s Agenda`}
                        >
                          <ExternalLink size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 text-center text-xs text-slate-500 dark:text-slate-400">
              No drivers with type <strong className="text-sky-600 dark:text-sky-400">Transfer</strong> registered yet.
            </div>
          )}
        </div>

        {/* Search Input (when there are multiple transfer events) */}
        {transferEvents.length > 2 && (
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search transfer driver, tour, notes..."
              className="w-full pl-8 pr-7 py-2 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}

        {/* Chronological Transfer Shifts List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
              <Calendar size={11} className="text-sky-600" />
              Scheduled Transfers ({filteredEvents.length})
            </span>
          </div>

          {filteredEvents.length > 0 ? (
            <div className="space-y-2">
              {filteredEvents.map((item) => {
                const isSingleDay = item.startKey === item.endKey;
                return (
                  <div
                    key={item.rawEvent._id || item.rawEvent.id}
                    onClick={() => onSelectEvent && onSelectEvent(item.rawEvent, item)}
                    className={`p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 hover:bg-sky-50 dark:hover:bg-slate-800 transition-all space-y-2 ${
                      onSelectEvent ? 'cursor-pointer group' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {/* Solid Square Date Block */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="px-2.5 py-1.5 rounded-xl bg-sky-600 text-white text-center shrink-0 min-w-[54px] shadow-xs">
                          <div className="text-[9px] font-black uppercase tracking-wider leading-none opacity-85">
                            {item.startDate ? format(item.startDate, 'MMM') : 'TBD'}
                          </div>
                          <div className="text-sm font-black leading-tight mt-0.5">
                            {item.startDate ? format(item.startDate, 'dd') : '--'}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-xs text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate">
                              {item.driver.name}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate">
                            {item.rawEvent.title || 'Transfer Shift'}
                          </p>
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400 mt-0.5">
                            <Clock size={10} />
                            <span>
                              {item.startDate && isSingleDay
                                ? format(item.startDate, 'EEE, MMM d, yyyy')
                                : item.startDate && item.endDate
                                ? `${format(item.startDate, 'MMM d')} → ${format(item.endDate, 'MMM d, yyyy')}`
                                : 'Date TBD'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white dark:bg-slate-700 text-[10px] font-black shrink-0">
                        {item.durationDays}d
                      </span>
                    </div>

                    {/* Linked Tour & Client Info */}
                    {item.trip && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-[10px]">
                        <span className="font-bold text-slate-600 dark:text-slate-300 truncate flex items-center gap-1">
                          <Briefcase size={10} className="text-brand-primary shrink-0" />
                          <span className="truncate">{item.trip.title}</span>
                        </span>
                        {item.trip.client?.name && (
                          <span className="font-semibold text-slate-400 truncate flex items-center gap-1 shrink-0 max-w-[110px]">
                            <User size={10} className="shrink-0" />
                            <span className="truncate">{item.trip.client.name}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {item.rawEvent.notes && (
                      <p className="text-[10px] italic text-slate-500 dark:text-slate-400 line-clamp-2">
                        {item.rawEvent.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 text-center space-y-2">
              <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center mx-auto">
                <ArrowLeftRight size={18} />
              </div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {emptyEventsMessage}
              </p>
              {onAssignTransfer && (
                <button
                  type="button"
                  onClick={onAssignTransfer}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors"
                >
                  <Plus size={13} />
                  <span>Assign Transfer Driver</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
