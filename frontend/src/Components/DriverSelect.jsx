import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Search, Plus, Car, Check, X, Users } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { createDriver } from '../store/slices/driversSlice';
import { toast } from 'sonner';
import { DRIVER_TYPES, DRIVER_TYPE_CONFIG, getDriverType, getDriverTypeConfig } from '../utils/driverHelpers';
import { LanguageSelector } from './LanguageSelector';

export function DriverSelect({
  value,
  onChange,
  required,
  label = 'Driver',
  compact = false,
  modalZIndex = 'z-[100010]',
  defaultTypeFilter = 'ALL'
}) {
  const dispatch = useDispatch();
  const { items: drivers } = useSelector(state => state.drivers);
  
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState(defaultTypeFilter);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [newDriverData, setNewDriverData] = useState({
    name: '',
    driverType: defaultTypeFilter !== 'ALL' ? defaultTypeFilter : '',
    email: '',
    phone: '',
    vehicleType: '',
    languages: []
  });

  useEffect(() => {
    if (isOpen) {
      setTypeFilter(defaultTypeFilter);
    }
  }, [isOpen, defaultTypeFilter]);
  
  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        if (isAddingNew) {
          setIsAddingNew(false);
        } else {
          setIsOpen(false);
          setSearchTerm('');
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isAddingNew]);

  // Handle body scroll locking
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const filteredDrivers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return drivers.filter((d) => {
      const dType = getDriverType(d);
      if (typeFilter !== 'ALL' && dType !== typeFilter) return false;
      if (!q) return true;
      return (
        (d.name || '').toLowerCase().includes(q) ||
        dType.toLowerCase().includes(q) ||
        (d.vehicleType || '').toLowerCase().includes(q) ||
        (Array.isArray(d.languages) && d.languages.some((l) => l.toLowerCase().includes(q)))
      );
    });
  }, [drivers, searchTerm, typeFilter]);

  const typeCounts = useMemo(() => {
    const counts = { ALL: drivers.length, Normal: 0, Transfer: 0, Hotelbetreuung: 0 };
    drivers.forEach((d) => {
      const t = getDriverType(d);
      if (counts[t] !== undefined) counts[t] += 1;
    });
    return counts;
  }, [drivers]);

  const selectedDriver = drivers.find(d => d._id === value);
  const selectedTypeCfg = selectedDriver ? getDriverTypeConfig(selectedDriver) : null;

  const handleSelect = (driverId) => {
    onChange(driverId);
    setIsOpen(false);
    setSearchTerm('');
  };

  const clearSelection = () => {
    onChange('');
  };

  const handleAddNew = async (e) => {
    e.preventDefault();
    if (!newDriverData.name.trim()) {
      toast.error('Driver name is required');
      return;
    }
    if (!newDriverData.driverType) {
      toast.error('Please assign a driver type (Normal Driver, Transfer, or Hotelbetreuung)');
      return;
    }

    try {
      const newDriver = await dispatch(createDriver({ 
        name: newDriverData.name.trim(),
        driverType: newDriverData.driverType,
        email: newDriverData.email.trim(),
        phone: newDriverData.phone.trim(),
        vehicleType: newDriverData.vehicleType.trim(),
        languages: Array.isArray(newDriverData.languages) ? newDriverData.languages : []
      })).unwrap();
      
      toast.success('Driver created successfully');
      handleSelect(newDriver._id);
      setIsAddingNew(false);
      setNewDriverData({
        name: '',
        driverType: defaultTypeFilter !== 'ALL' ? defaultTypeFilter : '',
        email: '',
        phone: '',
        vehicleType: '',
        languages: []
      });
    } catch (err) {
      toast.error(err?.message || 'Failed to create driver');
    }
  };

  const isClient = typeof window !== 'undefined';

  return (
    <div className="relative w-full">
      {/* Hidden input for form validation if required */}
      {required && (
        <input 
          type="text" 
          name="driver" 
          value={value || ''} 
          readOnly 
          required 
          className="absolute opacity-0 w-full h-full pointer-events-none top-0 left-0" 
        />
      )}

      {label && <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider ml-2 mb-1.5 block">
        {label} {required && <span className="text-red-500">*</span>}
      </label>}

      {/* Trigger Button - Standard Input Style */}
      <div 
        onClick={() => setIsOpen(true)}
        className={`w-full ${compact ? 'px-4 py-2.5' : 'px-5 py-3'} rounded-full border-2 border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800/70 hover:bg-gray-50 dark:hover:bg-slate-800 hover:border-gray-200 dark:hover:border-slate-600 focus:bg-white focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm cursor-pointer flex items-center justify-between text-left group gap-2`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={selectedDriver ? 'text-gray-800 dark:text-white truncate' : 'text-gray-400'}>
            {selectedDriver ? selectedDriver.name : 'Select a driver...'}
          </span>
          {selectedDriver && selectedTypeCfg && (
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shrink-0 ${selectedTypeCfg.solidBadgeClass}`}>
              {selectedTypeCfg.shortLabel}
            </span>
          )}
        </div>
        {selectedDriver ? (
          <button 
            type="button" 
            onClick={(e) => { e.stopPropagation(); clearSelection(); }}
            className="p-1 hover:bg-red-50 dark:hover:bg-red-950/50 text-gray-400 hover:text-red-500 rounded-full transition-colors ml-1 shrink-0"
          >
            <X size={14} />
          </button>
        ) : (
          <Car size={18} className="text-gray-400 group-hover:text-brand-primary transition-colors ml-2 shrink-0" />
        )}
      </div>

      {isClient && document.body && createPortal(
        <AnimatePresence>
          {isOpen && (
            <div className={`fixed inset-0 ${modalZIndex} flex items-center justify-center p-4 sm:p-6 md:p-12`}>
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => {
                  if (!isAddingNew) {
                    setIsOpen(false);
                    setSearchTerm('');
                  }
                }}
                className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
              />

              <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-[2rem] shadow-2xl border border-slate-200/70 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
              >
                {!isAddingNew ? (
                  <>
                    {/* Header for Selection List */}
                    <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-slate-800">
                      <div className="flex items-center gap-4">
                        <div className="bg-brand-primary text-white w-10 h-10 rounded-2xl flex items-center justify-center shadow-md shadow-brand-primary/20">
                          <Users size={20} />
                        </div>
                        <div>
                          <h3 className="font-black text-xl text-gray-800 dark:text-white">Select Driver</h3>
                          <p className="text-xs font-semibold text-slate-400">Filter by driver type or search by name & language</p>
                        </div>
                      </div>
                      <button 
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          setSearchTerm('');
                        }}
                        className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-400 transition-colors"
                      >
                        <X size={20} />
                      </button>
                    </div>

                    {/* Search Bar + Driver Type Filter Pills */}
                    <div className="p-4 border-b border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-800/40 space-y-3">
                      <div className="relative">
                        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                          autoFocus
                          type="text"
                          placeholder="Search drivers by name, type, vehicle, or language..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="w-full pl-10 pr-4 py-3 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-full text-sm font-semibold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-brand-primary/20 transition-all"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={() => setTypeFilter('ALL')}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                            typeFilter === 'ALL'
                              ? 'bg-brand-primary text-white shadow-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          <span>All Drivers</span>
                          <span className="opacity-80 text-[10px]">({typeCounts.ALL})</span>
                        </button>
                        {DRIVER_TYPES.map((tId) => {
                          const cfg = DRIVER_TYPE_CONFIG[tId];
                          const TypeIcon = cfg.icon;
                          const isActive = typeFilter === tId;
                          return (
                            <button
                              key={tId}
                              type="button"
                              onClick={() => setTypeFilter(tId)}
                              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                                isActive
                                  ? cfg.solidBadgeClass + ' shadow-sm'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              <TypeIcon size={12} />
                              <span>{cfg.label}</span>
                              <span className="opacity-80 text-[10px]">({typeCounts[tId]})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    
                    {/* List of Drivers */}
                    <div className="overflow-y-auto flex-1 p-4 space-y-2 custom-scrollbar">
                      {filteredDrivers.length > 0 ? (
                        filteredDrivers.map(driver => {
                          const dTypeCfg = getDriverTypeConfig(driver);
                          const TypeIcon = dTypeCfg.icon;
                          const isSelected = value === driver._id;

                          return (
                            <button
                              key={driver._id}
                              type="button"
                              onClick={() => handleSelect(driver._id)}
                              className={`w-full text-left px-4 py-3 rounded-2xl text-sm font-bold flex items-center justify-between gap-3 transition-all ${
                                isSelected
                                  ? 'bg-brand-primary text-white shadow-md shadow-brand-primary/20'
                                  : 'bg-slate-50/70 dark:bg-slate-800/60 text-gray-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className={`w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center text-xs shrink-0 ${
                                  isSelected ? 'bg-white/20 text-white' : dTypeCfg.solidBadgeClass
                                }`}>
                                  {driver.avatar ? (
                                    <img src={driver.avatar} alt={driver.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <TypeIcon size={15} />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="truncate font-black">{driver.name}</span>
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shrink-0 ${
                                      isSelected ? 'bg-white text-brand-primary' : dTypeCfg.solidBadgeClass
                                    }`}>
                                      {dTypeCfg.shortLabel}
                                    </span>
                                  </div>
                                  <div className={`text-[11px] font-semibold truncate mt-0.5 ${
                                    isSelected ? 'text-white/80' : 'text-slate-400'
                                  }`}>
                                    {driver.vehicleType || 'No vehicle'}
                                    {Array.isArray(driver.languages) && driver.languages.length > 0 && ` • ${driver.languages.join(', ')}`}
                                  </div>
                                </div>
                              </div>
                              {isSelected && <Check size={18} className="text-white shrink-0" />}
                            </button>
                          );
                        })
                      ) : (
                        <div className="text-center py-10 px-4">
                          <div className="w-16 h-16 rounded-full bg-gray-50 dark:bg-slate-800 flex items-center justify-center mx-auto mb-4">
                            <Search size={24} className="text-gray-300 dark:text-slate-600" />
                          </div>
                          <h4 className="text-gray-800 dark:text-white font-bold mb-1">No drivers found</h4>
                          <p className="text-sm font-medium text-gray-500">
                            {searchTerm
                              ? `Could not find any drivers matching "${searchTerm}"`
                              : `No drivers registered under type "${typeFilter}" yet.`}
                          </p>
                        </div>
                      )}
                    </div>
                    
                    {/* Footer / Add New */}
                    <div className="p-4 border-t border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex items-center justify-between gap-4">
                      {value && !required && (
                        <button 
                          type="button"
                          onClick={() => { clearSelection(); setIsOpen(false); setSearchTerm(''); }}
                          className="text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white transition-colors px-4 py-2 whitespace-nowrap"
                        >
                          Clear
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setNewDriverData(prev => ({
                            ...prev,
                            name: searchTerm,
                            driverType: typeFilter !== 'ALL' ? typeFilter : ''
                          }));
                          setIsAddingNew(true);
                        }}
                        className="flex-1 flex items-center justify-center gap-2 py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-brand-primary dark:hover:bg-brand-primary dark:hover:text-white rounded-full text-sm font-extrabold transition-all shadow-sm"
                      >
                        <Plus size={16} /> Add New Driver
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Header for Quick Add */}
                    <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-slate-800">
                      <div className="flex items-center gap-4">
                        <div className="bg-brand-primary text-white w-10 h-10 rounded-2xl flex items-center justify-center">
                          <Car size={20} />
                        </div>
                        <div>
                          <h3 className="font-black text-xl text-gray-800 dark:text-white">Quick Add Driver</h3>
                          <p className="text-xs font-bold text-gray-400">Assign driver type, details, and spoken languages</p>
                        </div>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setIsAddingNew(false)}
                        className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-400 transition-colors"
                      >
                        <X size={20} />
                      </button>
                    </div>

                    {/* Form Body */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
                      {/* Required Driver Type Selector */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
                          Driver Type <span className="text-brand-primary">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {DRIVER_TYPES.map((tId) => {
                            const cfg = DRIVER_TYPE_CONFIG[tId];
                            const TypeIcon = cfg.icon;
                            const isSelected = newDriverData.driverType === tId;
                            return (
                              <button
                                key={tId}
                                type="button"
                                onClick={() => setNewDriverData(prev => ({ ...prev, driverType: tId }))}
                                className={`p-3 rounded-2xl text-left transition-all flex items-center gap-2.5 ${
                                  isSelected
                                    ? cfg.activeCardClass
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                              >
                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  isSelected ? 'bg-white/20 text-current' : cfg.solidBadgeClass
                                }`}>
                                  <TypeIcon size={14} />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-black text-xs truncate">{cfg.label}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider">Full Name *</label>
                        <input
                          autoFocus
                          type="text"
                          value={newDriverData.name}
                          onChange={(e) => setNewDriverData(prev => ({ ...prev, name: e.target.value }))}
                          placeholder="e.g. Jean-Luc Raveloson"
                          className="w-full px-5 py-3 rounded-2xl border-2 border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800 hover:bg-gray-50 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-gray-800 dark:text-white placeholder:text-gray-400"
                        />
                      </div>
                      
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider">Email</label>
                          <input
                            type="email"
                            value={newDriverData.email}
                            onChange={(e) => setNewDriverData(prev => ({ ...prev, email: e.target.value }))}
                            placeholder="e.g. jeanluc@example.com"
                            className="w-full px-5 py-3 rounded-2xl border-2 border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-gray-800 dark:text-white placeholder:text-gray-400"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider">Phone</label>
                          <input
                            type="tel"
                            value={newDriverData.phone}
                            onChange={(e) => setNewDriverData(prev => ({ ...prev, phone: e.target.value }))}
                            placeholder="e.g. +261 34 00 123 45"
                            className="w-full px-5 py-3 rounded-2xl border-2 border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-gray-800 dark:text-white placeholder:text-gray-400"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-extrabold text-gray-500 dark:text-slate-400 uppercase tracking-wider">Vehicle Type</label>
                        <input
                          type="text"
                          value={newDriverData.vehicleType}
                          onChange={(e) => setNewDriverData(prev => ({ ...prev, vehicleType: e.target.value }))}
                          placeholder="e.g. 4x4 Toyota Land Cruiser, Van"
                          className="w-full px-5 py-3 rounded-2xl border-2 border-gray-100 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-brand-primary/40 focus:ring-4 focus:ring-brand-primary/10 outline-none transition-all font-semibold text-sm text-gray-800 dark:text-white placeholder:text-gray-400"
                        />
                      </div>

                      {/* Madagascar-Prioritized Language Selector */}
                      <LanguageSelector
                        compact
                        value={newDriverData.languages}
                        onChange={(nextLanguages) =>
                          setNewDriverData(prev => ({ ...prev, languages: nextLanguages }))
                        }
                      />
                    </div>

                    {/* Footer */}
                    <div className="p-4 md:p-6 border-t border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setIsAddingNew(false)}
                        className="text-sm font-bold text-gray-500 hover:text-gray-800 dark:hover:text-white transition-colors px-4 py-2"
                      >
                        Back to List
                      </button>
                      <button
                        type="button"
                        onClick={handleAddNew}
                        disabled={!newDriverData.name.trim() || !newDriverData.driverType}
                        className="bg-brand-primary text-white px-8 py-3 rounded-full text-sm font-semibold shadow-lg shadow-brand-primary/20 hover:bg-brand-secondary hover:shadow-brand-primary/40 hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:-translate-y-0 disabled:hover:shadow-none"
                      >
                        Create & Select
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
