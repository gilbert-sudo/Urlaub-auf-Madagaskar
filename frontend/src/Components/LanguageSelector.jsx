import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Globe, Check, Plus, X, Search, ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

// Prioritized most spoken languages in Madagascar (exact client order)
export const MADAGASCAR_PRIORITY_LANGUAGES = [
  { name: 'French', code: 'FR' },
  { name: 'Malagasy', code: 'MG' },
  { name: 'English', code: 'EN' },
  { name: 'German', code: 'DE' },
  { name: 'Spanish', code: 'ES' },
  { name: 'Chinese', code: 'ZH' },
  { name: 'Russian', code: 'RU' },
];

export const PRIORITY_LANGUAGE_NAMES = new Set(
  MADAGASCAR_PRIORITY_LANGUAGES.map((l) => l.name.toLowerCase())
);

export const OTHER_LANGUAGES = [
  'Afrikaans',
  'Arabic',
  'Bengali',
  'Bulgarian',
  'Catalan',
  'Comorian',
  'Croatian',
  'Czech',
  'Danish',
  'Dutch',
  'Estonian',
  'Finnish',
  'Greek',
  'Gujarati',
  'Hebrew',
  'Hindi',
  'Hungarian',
  'Indonesian',
  'Italian',
  'Japanese',
  'Korean',
  'Lithuanian',
  'Malay',
  'Mauritian Creole',
  'Norwegian',
  'Persian',
  'Polish',
  'Portuguese',
  'Romanian',
  'Serbian',
  'Slovak',
  'Slovenian',
  'Swahili',
  'Swedish',
  'Tamil',
  'Thai',
  'Turkish',
  'Ukrainian',
  'Urdu',
  'Vietnamese',
];

const normalizeList = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v || '').trim()).filter(Boolean))];
  }
  if (typeof value === 'string') {
    return [...new Set(value.split(',').map((v) => v.trim()).filter(Boolean))];
  }
  return [];
};

export function LanguageSelector({
  value = [],
  onChange,
  label = 'Spoken Languages',
  compact = false,
}) {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInputRef = useRef(null);

  const selectedLanguages = useMemo(() => normalizeList(value), [value]);
  const selectedLowerSet = useMemo(
    () => new Set(selectedLanguages.map((l) => l.toLowerCase())),
    [selectedLanguages]
  );

  // Selected languages outside the top 7 Madagascar priority list
  const selectedOtherLanguages = useMemo(
    () => selectedLanguages.filter((l) => !PRIORITY_LANGUAGE_NAMES.has(l.toLowerCase())),
    [selectedLanguages]
  );

  useEffect(() => {
    if (isMoreOpen && searchInputRef.current) {
      const t = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [isMoreOpen]);

  const toggleLanguage = (langName) => {
    const clean = String(langName || '').trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    const exists = selectedLanguages.some((l) => l.toLowerCase() === lower);
    if (exists) {
      onChange(selectedLanguages.filter((l) => l.toLowerCase() !== lower));
    } else {
      onChange([...selectedLanguages, clean]);
    }
  };

  const filteredOtherLanguages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return OTHER_LANGUAGES;
    return OTHER_LANGUAGES.filter((l) => l.toLowerCase().includes(q));
  }, [searchTerm]);

  const trimmedQuery = searchTerm.trim();
  const canAddCustom = useMemo(() => {
    if (!trimmedQuery || trimmedQuery.length < 2) return false;
    const lower = trimmedQuery.toLowerCase();
    if (PRIORITY_LANGUAGE_NAMES.has(lower)) return false;
    if (OTHER_LANGUAGES.some((l) => l.toLowerCase() === lower)) return false;
    if (selectedLowerSet.has(lower)) return false;
    return true;
  }, [trimmedQuery, selectedLowerSet]);

  const handleAddCustom = () => {
    if (!canAddCustom) return;
    const formatted = trimmedQuery.charAt(0).toUpperCase() + trimmedQuery.slice(1);
    toggleLanguage(formatted);
    setSearchTerm('');
  };

  return (
    <div className="space-y-2">
      {/* Header Row */}
      {label !== null && (
        <div className="flex items-center justify-between gap-2 ml-1">
          <label className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Globe size={13} className="text-brand-primary" />
            <span>{label}</span>
          </label>
          <div className="flex items-center gap-2">
            {selectedLanguages.length > 0 && (
              <>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                  {selectedLanguages.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => onChange([])}
                  className="text-[11px] font-bold text-slate-400 hover:text-red-500 transition-colors"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Compact Selector Container */}
      <div className={`rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border-2 border-slate-100 dark:border-slate-800 ${compact ? 'p-3' : 'p-3.5'} space-y-2.5`}>
        {/* Top Priority Languages (Madagascar) + Selected Other Languages + "+ More" Pill */}
        <div className="flex flex-wrap items-center gap-1.5">
          {MADAGASCAR_PRIORITY_LANGUAGES.map((lang) => {
            const isSelected = selectedLowerSet.has(lang.name.toLowerCase());
            return (
              <button
                key={lang.name}
                type="button"
                onClick={() => toggleLanguage(lang.name)}
                className={`inline-flex items-center gap-1.5 rounded-full font-bold transition-all active:scale-95 ${
                  compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
                } ${
                  isSelected
                    ? 'bg-brand-primary text-white shadow-sm shadow-brand-primary/25'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 shadow-2xs'
                }`}
              >
                {isSelected ? (
                  <Check size={12} strokeWidth={3} className="shrink-0" />
                ) : (
                  <span className="text-[9px] font-black uppercase tracking-wider opacity-50">
                    {lang.code}
                  </span>
                )}
                <span>{lang.name}</span>
              </button>
            );
          })}

          {/* Any Selected Non-Priority Languages Shown Cleanly as Removable Solid Chips */}
          {selectedOtherLanguages.map((lang) => (
            <button
              key={`extra-${lang}`}
              type="button"
              onClick={() => toggleLanguage(lang)}
              className={`inline-flex items-center gap-1.5 rounded-full font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm transition-all active:scale-95 hover:opacity-90 ${
                compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
              }`}
              title={`Remove ${lang}`}
            >
              <span>{lang}</span>
              <X size={11} strokeWidth={3} className="opacity-80" />
            </button>
          ))}

          {/* "+ More" Expandable Trigger without disturbing modal layout */}
          <button
            type="button"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-full font-bold transition-all ${
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              isMoreOpen
                ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900'
                : 'bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Plus size={12} strokeWidth={2.5} className={`transition-transform duration-200 ${isMoreOpen ? 'rotate-45' : ''}`} />
            <span>More</span>
            <ChevronDown size={11} className={`transition-transform duration-200 ${isMoreOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Collapsible Other Languages Drawer */}
        <AnimatePresence initial={false}>
          {isMoreOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="pt-2.5 mt-1 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
                {/* Search Input */}
                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (canAddCustom) {
                          handleAddCustom();
                        } else if (filteredOtherLanguages.length === 1) {
                          toggleLanguage(filteredOtherLanguages[0]);
                          setSearchTerm('');
                        }
                      }
                    }}
                    placeholder="Search other languages (Italian, Japanese, Arabic...) or type custom"
                    className="w-full pl-8 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-brand-primary"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* Scrollable Other Languages Chips */}
                <div className="max-h-36 overflow-y-auto pr-1 custom-scrollbar flex flex-wrap gap-1.5">
                  {canAddCustom && (
                    <button
                      type="button"
                      onClick={handleAddCustom}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                    >
                      <Plus size={11} strokeWidth={3} />
                      Add &ldquo;{trimmedQuery}&rdquo;
                    </button>
                  )}

                  {filteredOtherLanguages.map((lang) => {
                    const isSelected = selectedLowerSet.has(lang.toLowerCase());
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => toggleLanguage(lang)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                          isSelected
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isSelected && <Check size={10} strokeWidth={3} />}
                        <span>{lang}</span>
                      </button>
                    );
                  })}

                  {filteredOtherLanguages.length === 0 && !canAddCustom && (
                    <p className="text-[11px] text-slate-400 italic py-1 px-1">
                      Already selected or listed in the Madagascar priority bar above.
                    </p>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
