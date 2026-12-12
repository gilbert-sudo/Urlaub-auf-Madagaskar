import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchSharedTrip } from '../store/slices/tripsSlice';
import { GoogleMap, useJsApiLoader, MarkerF, InfoWindowF, PolylineF, OverlayViewF, OverlayView } from '@react-google-maps/api';
import {
  MapPin, Calendar, Bed, Clock, Phone, Map as MapIcon, Compass,
  CheckCircle2, XCircle, Plane, List, Download, FileText, Loader2,
  Euro, Utensils, Mail, Sparkles, ChevronDown
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveStoredHotelPhotoUrl } from '../utils/hotelPhoto';
import { normalizeDayActivities, getCategoryConfig, getTimeSlotConfig } from '../utils/activityHelpers';
import { resolveTripMealPlan } from '../utils/tripLogisticsHelpers';
import {
  resolveDayTransportMode,
  getTransportModeConfig,
  buildUnifiedTripFlights,
  buildMapRouteSegments,
  buildCurvedFlightPath,
  getFlightPathMidpoint,
} from '../utils/flightHelpers';
import {
  normalizeShareSettings,
  downloadClientTripPdf,
  AGENCY_INFO,
  PDF_I18N,
} from '../utils/clientTripPdf';

const libraries = ['places'];

export function SharedTripPage() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const dispatch = useDispatch();
  const { currentTrip: trip, loading, error } = useSelector((state) => state.trips);
  
  const [activeMarker, setActiveMarker] = useState(null);
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [mobileView, setMobileView] = useState('list'); // 'list' or 'map'
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [autoPdfBannerVisible, setAutoPdfBannerVisible] = useState(false);

  const autoDownloadTriggeredRef = useRef(false);
  const pdfMenuRef = useRef(null);
  const observerRef = useRef(null);
  const mapRef = useRef(null);
  const isAutoScrolling = useRef(false);
  const [directionsResponses, setDirectionsResponses] = useState([]);
  const [flightSegments, setFlightSegments] = useState([]);
  const [boatSegments, setBoatSegments] = useState([]);
  const [failedSegments, setFailedSegments] = useState([]);
  const [locationData, setLocationData] = useState({});

  const requestedDownloadPdf = searchParams.get('download') === 'pdf';
  const queryTemplate = searchParams.get('template');
  const queryLang = searchParams.get('lang');

  const resolvedPdfSettings = useMemo(() => {
    const base = normalizeShareSettings(trip?.shareSettings);
    return {
      ...base,
      template: queryTemplate === 'classic' || queryTemplate === 'brochure' ? queryTemplate : base.template,
      language: ['de', 'en', 'fr'].includes(queryLang) ? queryLang : base.language,
    };
  }, [trip?.shareSettings, queryTemplate, queryLang]);

  const uiText = PDF_I18N[resolvedPdfSettings.language] || PDF_I18N.en;

  const handleDownloadPdf = useCallback(
    async (overrides = {}) => {
      if (!trip || isDownloadingPdf) return;
      setIsDownloadingPdf(true);
      setShowPdfMenu(false);
      try {
        const currentUrl = `${window.location.origin}/shared/trip/${token}`;
        const result = await downloadClientTripPdf({
          trip,
          tripEvents: trip.driverEvents || [],
          drivers: [],
          shareUrl: currentUrl,
          options: {
            ...resolvedPdfSettings,
            ...overrides,
          },
        });
        toast.success(`Downloaded ${result.fileName}`);
      } catch (err) {
        console.error('Failed to download client PDF:', err);
        toast.error('Could not generate PDF. Please try again.');
      } finally {
        setIsDownloadingPdf(false);
      }
    },
    [trip, token, resolvedPdfSettings, isDownloadingPdf]
  );

  // Close PDF dropdown menu on outside click
  useEffect(() => {
    if (!showPdfMenu) return;
    const onDocClick = (e) => {
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(e.target)) {
        setShowPdfMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showPdfMenu]);

  // Auto-trigger PDF download when opened via a direct PDF share link (?download=pdf)
  useEffect(() => {
    if (!requestedDownloadPdf || !trip || loading || autoDownloadTriggeredRef.current) return;
    autoDownloadTriggeredRef.current = true;
    setAutoPdfBannerVisible(true);
    handleDownloadPdf();
  }, [requestedDownloadPdf, trip, loading, handleDownloadPdf]);

  const handleScrollToDay = (index) => {
    setActiveMarker(index);
    setActiveDayIndex(index);
    isAutoScrolling.current = true;
    const el = document.querySelector(`[data-index="${index}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      isAutoScrolling.current = false;
    }, 1000);
  };

  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries
  });

  useEffect(() => {
    if (token) {
      dispatch(fetchSharedTrip(token));
    }
  }, [dispatch, token]);

  useEffect(() => {
    if (!isLoaded || !trip || !trip.itinerary) return;
    
    let ignore = false;
    
    setDirectionsResponses([]);
    setFlightSegments([]);
    setBoatSegments([]);
    setFailedSegments([]);

    const domesticFlights = Array.isArray(trip?.flights?.domestic) ? trip.flights.domestic : [];
    const routeSegments = buildMapRouteSegments(trip.itinerary, domesticFlights);
    if (routeSegments.length === 0) return;

    const directionsService = new window.google.maps.DirectionsService();

    const routeSegment = async (seg, retryCount = 0) => {
      const { origin, destination, mode, label } = seg;
      if (mode === 'flight') {
        const path = buildCurvedFlightPath(origin, destination, 36, 0.24);
        return { kind: 'flight', path, midpoint: getFlightPathMidpoint(path), label };
      }
      if (mode === 'boat') {
        const path = buildCurvedFlightPath(origin, destination, 24, 0.12);
        return { kind: 'boat', path, midpoint: getFlightPathMidpoint(path), label };
      }

      try {
        const googleResult = await new Promise((resolve) => {
          directionsService.route(
            { origin: { lat: origin.lat, lng: origin.lng }, destination: { lat: destination.lat, lng: destination.lng }, travelMode: window.google.maps.TravelMode.DRIVING },
            (result, status) => resolve({ result, status })
          );
        });

        if (googleResult.status === window.google.maps.DirectionsStatus.OK) {
          const path = googleResult.result.routes[0].overview_path.map(p => ({
            lat: typeof p.lat === 'function' ? p.lat() : p.lat,
            lng: typeof p.lng === 'function' ? p.lng() : p.lng
          }));
          return { kind: 'car', success: true, path };
        } 
        
        if (googleResult.status === window.google.maps.DirectionsStatus.OVER_QUERY_LIMIT && retryCount < 3) {
          await new Promise(r => setTimeout(r, 1500));
          return routeSegment(seg, retryCount + 1);
        }
      } catch (err) {
        console.warn("Google Maps routing failed:", err);
      }

      try {
        const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`);
        const data = await response.json();
        
        if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
          const coords = data.routes[0].geometry.coordinates.map(c => ({ lat: c[1], lng: c[0] }));
          return { kind: 'car', success: true, path: coords };
        }
      } catch (err) {
        console.warn("OSRM routing failed:", err);
      }

      return { kind: 'car', success: false, origin, destination };
    };

    const fetchAllSegments = async () => {
      const results = await Promise.all(routeSegments.map((seg) => routeSegment(seg)));
      
      const successfulResponses = [];
      const nextFlightSegments = [];
      const nextBoatSegments = [];
      const failedPolylineSegments = [];
      
      results.forEach(res => {
        if (res.kind === 'flight') {
          nextFlightSegments.push(res);
        } else if (res.kind === 'boat') {
          nextBoatSegments.push(res);
        } else if (res.success) {
          successfulResponses.push(res.path);
        } else {
          failedPolylineSegments.push([res.origin, res.destination]);
        }
      });
      
      if (ignore) return;
      
      setDirectionsResponses(successfulResponses);
      setFlightSegments(nextFlightSegments);
      setBoatSegments(nextBoatSegments);
      setFailedSegments(failedPolylineSegments);
    };

    fetchAllSegments();

    return () => {
      ignore = true;
    };
  }, [isLoaded, trip]);

  useEffect(() => {
    if (!trip?.itinerary || activeDayIndex === null) return;
    
    const day = trip.itinerary[activeDayIndex];
    if (!day || locationData[activeDayIndex] !== undefined) return; // Already fetched or fetching

    const fetchLocationData = async () => {
      // Mark as fetching to avoid duplicate calls
      setLocationData(prev => ({ ...prev, [activeDayIndex]: null }));

      try {
        // Prefer the hotel's permanent stored photo ($0/mo, never expires) before calling Google Places
        let photoUrl = resolveStoredHotelPhotoUrl(day.hotel) || null;
        let extract = null;
        let title = day.hotel?.name || null;

        // Clean destination name from activities or locationDetails safely
        const rawActivityLabel = day.activities || day.locationDetails || day.hotel?.city || day.hotel?.name || 'Madagascar';
        let cleanDestName = String(rawActivityLabel).split('•')[0].split('-').pop().trim();
        if (cleanDestName.toLowerCase().includes(' in ')) {
           cleanDestName = cleanDestName.split(/ in /i).pop().trim();
        }

        // 1. Try Google Places only if no permanent hotel photo is stored yet
        if (!photoUrl && window.google && mapRef.current) {
          const service = new window.google.maps.places.PlacesService(mapRef.current);
          
          const queriesToTry = [];
          if (day.hotel?.name) {
            queriesToTry.push(`${day.hotel.name}, Madagascar`);
          }
          queriesToTry.push(`${cleanDestName}, Madagascar`);

          let placeResult = null;

          // Try text searches first
          for (const query of queriesToTry) {
            if (placeResult) break;
            
            const request = {
              query,
              fields: ['name', 'photos', 'editorial_summary'],
              locationBias: day.coordinates
            };

            placeResult = await new Promise((resolve) => {
              service.findPlaceFromQuery(request, (results, status) => {
                if (status === window.google.maps.places.PlacesServiceStatus.OK && results && results.length > 0) {
                  // Prefer results with photos
                  const withPhoto = results.find(r => r.photos && r.photos.length > 0);
                  resolve(withPhoto || results[0]);
                } else {
                  resolve(null);
                }
              });
            });
          }

          // If text search fails, fallback to nearby search (tourist attractions or POI)
          if (!placeResult && day.coordinates) {
            placeResult = await new Promise((resolve) => {
              service.nearbySearch({
                location: day.coordinates,
                radius: 50000,
                type: 'point_of_interest'
              }, (results, status) => {
                if (status === window.google.maps.places.PlacesServiceStatus.OK && results && results.length > 0) {
                  const withPhoto = results.find(r => r.photos && r.photos.length > 0);
                  resolve(withPhoto || results[0]);
                } else {
                  resolve(null);
                }
              });
            });
          }

          if (placeResult) {
            title = placeResult.name;
            if (placeResult.photos && placeResult.photos.length > 0) {
              photoUrl = placeResult.photos[0].getUrl({ maxWidth: 600, maxHeight: 400 });
            }
            if (placeResult.editorial_summary && placeResult.editorial_summary.overview) {
              extract = placeResult.editorial_summary.overview;
            }
          }
        }

        // 2. Wikipedia Text Search for description (if extract is still missing)
        if (!extract) {
          try {
            const searchRes = await fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanDestName)}&utf8=&format=json&origin=*`);
            const searchData = await searchRes.json();
            
            if (searchData.query?.search?.length > 0) {
              const pageId = searchData.query.search[0].pageid;
              const detailsRes = await fetch(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&pageids=${pageId}&exintro&explaintext&exsentences=3&pithumbsize=600&format=json&origin=*`);
              const detailsData = await detailsRes.json();
              const page = detailsData.query?.pages[pageId];
              
              if (page) {
                extract = page.extract;
                if (!photoUrl && page.thumbnail?.source) {
                  photoUrl = page.thumbnail.source;
                }
                if (!title) {
                  title = page.title;
                }
              }
            }
          } catch (e) {
            console.warn("Wiki fallback failed", e);
          }
        }

        // 3. Absolute Fallbacks to ensure something ALWAYS shows
        if (!title) title = day.hotel?.name || cleanDestName;
        if (!extract) extract = `${title} is a wonderful destination on this itinerary. Take time to relax and enjoy the unique landscapes and hospitality of Madagascar.`;
        if (!photoUrl) photoUrl = "/hero.jpg"; // Project's default hero image

        setLocationData(prev => ({
          ...prev,
          [activeDayIndex]: {
            title: title,
            extract: extract,
            image: photoUrl
          }
        }));

      } catch (err) {
        console.warn("Failed to fetch location data", err);
        // Even on total failure, show a generic card instead of nothing
        setLocationData(prev => ({
          ...prev,
          [activeDayIndex]: {
            title: day.hotel?.name || day.activities,
            extract: "An exciting part of your journey through Madagascar.",
            image: "/hero.jpg"
          }
        }));
      }
    };

    fetchLocationData();
  }, [activeDayIndex, trip?.itinerary]);

  if (loading) return (
    <div className="h-[100dvh] w-full flex items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-4">
        <Compass className="w-12 h-12 text-brand-primary animate-spin" />
        <h2 className="text-xl font-black text-gray-800 tracking-wider">Loading your adventure...</h2>
      </div>
    </div>
  );

  if (error || !trip) return (
    <div className="h-[100dvh] w-full flex items-center justify-center bg-gray-50 p-6">
      <div className="bg-white p-8 rounded-[2.5rem] shadow-xl max-w-md text-center border border-gray-100">
        <MapIcon className="w-16 h-16 text-red-400 mx-auto mb-4" />
        <h2 className="text-2xl font-black text-gray-900 mb-2">Trip Not Found</h2>
        <p className="text-gray-500 font-medium text-base">The link might be invalid or has expired. Please contact your agency for a new link.</p>
      </div>
    </div>
  );

  const pathCoords = trip.itinerary?.filter(item => item.coordinates).map(item => item.coordinates) || [];
  const mapCenter = pathCoords.length > 0 ? pathCoords[0] : { lat: -18.8792, lng: 47.5079 };

  return (
    <div className="h-[100dvh] w-full bg-gray-50 font-sans selection:bg-brand-primary/20 flex flex-col md:flex-row overflow-hidden relative">
      
      {/* Left Panel: Scrollable Itinerary & Info */}
      <div 
        className={`w-full md:w-[45%] lg:w-[40%] xl:w-[35%] h-full bg-white md:shadow-[10px_0_30px_rgba(0,0,0,0.05)] z-20 flex flex-col absolute md:relative transition-transform duration-500 ease-in-out ${
          mobileView === 'map' ? 'translate-y-[120%] md:translate-y-0' : 'translate-y-0'
        }`}
      >
        
        {/* Header Hero Section */}
        <div className="relative shrink-0 p-6 md:p-7 overflow-visible text-white bg-brand-primary rounded-b-[2.5rem] md:rounded-br-[3rem] md:rounded-bl-none shadow-lg z-30">
          <div className="absolute inset-0 bg-gradient-to-br from-brand-900 via-brand-primary to-brand-400 opacity-95 rounded-b-[2.5rem] md:rounded-br-[3rem] md:rounded-bl-none overflow-hidden">
            <div className="absolute -bottom-10 -right-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          </div>
          
          <div className="relative z-10 flex flex-col gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="inline-flex px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-[11px] font-extrabold uppercase tracking-[0.15em] text-white border border-white/20">
                  {trip.status === 'Completed' ? 'Completed' : 'Upcoming Adventure'}
                </div>

                {/* Download PDF Control (1-click + Style Switcher) */}
                <div className="relative flex items-center" ref={pdfMenuRef}>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf()}
                    disabled={isDownloadingPdf}
                    className="inline-flex items-center gap-1.5 pl-3.5 pr-2.5 py-1.5 rounded-l-full bg-white text-brand-primary hover:bg-amber-50 font-black text-xs shadow-md transition-all active:scale-95 disabled:opacity-70"
                    title="Download A4 PDF Itinerary"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                    <span>{isDownloadingPdf ? 'PDF...' : 'Download PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPdfMenu((v) => !v)}
                    disabled={isDownloadingPdf}
                    className="px-2 py-1.5 rounded-r-full bg-white/90 hover:bg-amber-50 text-brand-primary border-l border-brand-primary/15 shadow-md transition-all"
                    title="Choose PDF style or language"
                  >
                    <ChevronDown size={13} />
                  </button>

                  {showPdfMenu && (
                    <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 text-slate-800 z-50 animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Download Format
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf({ template: 'brochure' })}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors"
                      >
                        <Sparkles size={14} className="text-brand-primary shrink-0" />
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">Luxury Brochure</div>
                          <div className="text-[10px] text-slate-500">Cover, route map & photos</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf({ template: 'classic' })}
                        className="w-full px-2.5 py-2 rounded-xl hover:bg-slate-50 text-left flex items-center gap-2.5 transition-colors"
                      >
                        <FileText size={14} className="text-brand-primary shrink-0" />
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">Classic Table</div>
                          <div className="text-[10px] text-slate-500">Compact printable A4 table</div>
                        </div>
                      </button>
                      <div className="my-1.5 border-t border-slate-100" />
                      <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Language
                      </div>
                      <div className="grid grid-cols-3 gap-1 px-1.5 pb-1">
                        {[
                          { id: 'de', label: 'DE' },
                          { id: 'en', label: 'EN' },
                          { id: 'fr', label: 'FR' },
                        ].map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => handleDownloadPdf({ language: l.id })}
                            className={`py-1 rounded-lg text-[11px] font-black transition-colors ${
                              resolvedPdfSettings.language === l.id
                                ? 'bg-brand-primary text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <h1 className="text-3xl md:text-4xl font-black font-display tracking-tight leading-tight drop-shadow-sm">{trip.title}</h1>
              <p className="text-white/90 font-bold mt-2 text-sm uppercase tracking-wider flex items-center gap-1.5 w-fit">
                {uiText.preparedFor} {trip.client?.name} • {(trip.client?.paxAdults || 0) + (trip.client?.paxChildren || 0)} {uiText.guestPlural}
              </p>
            </div>
            
            <div className="grid grid-cols-2 gap-2.5 mt-1">
              <div className="bg-black/20 backdrop-blur-sm rounded-[1.25rem] p-3 flex flex-col gap-0.5 border border-white/10">
                <span className="text-[11px] font-extrabold uppercase text-white/70 tracking-widest flex items-center gap-1"><Calendar size={13}/> {uiText.dates}</span>
                <span className="text-sm md:text-base font-black tracking-tight drop-shadow-sm whitespace-nowrap">
                  {trip.startDate && trip.endDate 
                    ? `${new Date(trip.startDate).toLocaleDateString(uiText.locale, { month: 'short', day: 'numeric'})} - ${new Date(trip.endDate).toLocaleDateString(uiText.locale, { month: 'short', day: 'numeric'})}`
                    : uiText.datesTbd}
                </span>
              </div>
              <div className="bg-black/20 backdrop-blur-sm rounded-[1.25rem] p-3 flex flex-col gap-0.5 border border-white/10">
                <span className="text-[11px] font-extrabold uppercase text-white/70 tracking-widest flex items-center gap-1"><Clock size={13}/> {uiText.duration}</span>
                <span className="text-sm md:text-base font-black tracking-tight drop-shadow-sm">{trip.duration} {uiText.daysUnit(trip.duration)}</span>
              </div>
              <div className="bg-black/20 backdrop-blur-sm rounded-[1.25rem] p-3 flex flex-col gap-0.5 border border-white/10">
                <span className="text-[11px] font-extrabold uppercase text-white/70 tracking-widest flex items-center gap-1"><Utensils size={13}/> {uiText.mealPlan}</span>
                <span className="text-xs md:text-sm font-black tracking-tight drop-shadow-sm truncate">{resolveTripMealPlan(trip)}</span>
              </div>
              {resolvedPdfSettings.showPrice && trip.totalPrice !== undefined && trip.totalPrice !== null && (
                <div className="bg-amber-400/20 backdrop-blur-sm rounded-[1.25rem] p-3 flex flex-col gap-0.5 border border-amber-300/35">
                  <span className="text-[11px] font-extrabold uppercase text-amber-200 tracking-widest flex items-center gap-1"><Euro size={13}/> {uiText.priceLabel}</span>
                  <span className="text-sm md:text-base font-black tracking-tight text-white drop-shadow-sm">
                    € {Number(trip.totalPrice).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto scrollbar-none pb-24 md:pb-8 bg-gray-50/50">
          <div className="p-4 md:p-6 space-y-6">

            {/* Direct PDF Download Confirmation Banner (when opened via ?download=pdf) */}
            {autoPdfBannerVisible && (
              <div className="bg-slate-900 text-white rounded-[1.5rem] p-4 flex items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-brand-primary text-white flex items-center justify-center shrink-0">
                    <FileText size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white">Your PDF Itinerary is Ready</p>
                    <p className="text-[11px] text-slate-300">If download didn&apos;t start automatically, click Download.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf()}
                  disabled={isDownloadingPdf}
                  className="px-4 py-2 rounded-full bg-brand-primary text-white text-xs font-bold shrink-0 hover:bg-brand-secondary transition-colors"
                >
                  {isDownloadingPdf ? '...' : 'Download'}
                </button>
              </div>
            )}

            {/* Optional Personal Welcome Note from Agency */}
            {resolvedPdfSettings.customMessage && (
              <div className="bg-white rounded-[1.75rem] p-5 shadow-sm">
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-brand-accent text-brand-secondary text-[10px] font-black uppercase tracking-widest mb-2.5">
                  {uiText.welcomeNoteTitle} — {AGENCY_INFO.director}
                </div>
                <p className="text-sm text-gray-800 italic leading-relaxed whitespace-pre-line">
                  {resolvedPdfSettings.customMessage}
                </p>
              </div>
            )}
            
            {/* Quick Info (Flights: International + Domestic) */}
            {(() => {
              const allFlights = buildUnifiedTripFlights(trip, {
                arrivalLabel: uiText.arrivalLabel,
                departureLabel: uiText.departureLabel,
                formatDate: (d) => new Date(d).toLocaleDateString(uiText.locale, { month: 'short', day: 'numeric' }),
              });
              if (allFlights.length === 0) return null;
              return (
                <div className="bg-white rounded-[2rem] border border-gray-100 shadow-[0_4px_20px_rgb(0,0,0,0.03)] overflow-hidden flex flex-col">
                  <div className="bg-slate-900 px-5 py-3 flex items-center justify-between">
                    <h3 className="text-xs font-black text-white uppercase tracking-[0.2em] flex items-center gap-1.5">
                      <Plane size={14} className="text-blue-400" /> {uiText.flightsTitle}
                    </h3>
                    <div className="px-2 py-0.5 bg-blue-500/20 rounded-full text-xs font-bold text-blue-300 tracking-wider">
                      {allFlights.length} {allFlights.length === 1 ? 'FLIGHT' : 'FLIGHTS'}
                    </div>
                  </div>
                  
                  <div className="p-4 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-50/40 to-white flex flex-col gap-3">
                    {allFlights.map((fl) => (
                      <div
                        key={fl.id}
                        className={`flex justify-between items-center rounded-[1.25rem] p-3 border ${
                          fl.isDomestic
                            ? 'bg-indigo-50/70 border-indigo-200/70'
                            : 'bg-gray-50/80 border-gray-100/50'
                        }`}
                      >
                        <div className="flex flex-col min-w-0 pr-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-[10px] font-extrabold uppercase tracking-widest ${fl.isDomestic ? 'text-indigo-600' : 'text-gray-400'}`}>
                              {fl.isDomestic ? 'Domestic Flight' : fl.route}
                            </span>
                            {fl.dayNumber && (
                              <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black">
                                D{fl.dayNumber}
                              </span>
                            )}
                          </div>
                          <span className="text-base font-black text-gray-900 mt-0.5 truncate">
                            {fl.isDomestic ? fl.route : (fl.flightNo !== '—' ? fl.flightNo : fl.route)}
                          </span>
                          {(fl.isDomestic ? fl.flightNo !== '—' || fl.details !== '—' : fl.details !== '—') && (
                            <span className="text-[11px] font-semibold text-gray-500 truncate mt-0.5">
                              {fl.isDomestic
                                ? [fl.flightNo !== '—' ? fl.flightNo : '', fl.details !== '—' ? fl.details : ''].filter(Boolean).join(' • ')
                                : fl.details}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col items-end shrink-0">
                          <span className="text-[11px] font-extrabold text-gray-400 uppercase tracking-widest">Date</span>
                          <span className="text-sm font-bold text-gray-700 mt-0.5">{fl.date}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Daily Itinerary */}
            <div>
              <div className="flex items-center justify-between mb-4 px-1">
                <h3 className="text-2xl font-black font-display text-gray-900 flex items-center gap-2 tracking-tight">
                  <MapPin className="text-brand-primary" fill="currentColor" fillOpacity={0.2} size={24} /> 
                  Itinerary
                </h3>
              </div>
              
              <div className="space-y-4">
                {trip.itinerary?.map((day, index) => {
                  const isActive = activeDayIndex === index;
                  return (
                    <div 
                      key={index}
                      data-index={index}
                      onClick={() => handleScrollToDay(index)}
                      className={`relative flex flex-col gap-3 p-5 rounded-[2rem] transition-all duration-300 cursor-pointer border ${
                        isActive 
                        ? 'bg-white shadow-[0_8px_30px_rgb(0,0,0,0.06)] border-brand-primary/20 scale-[1.01]' 
                        : 'bg-white shadow-sm border-gray-100 hover:bg-gray-50 hover:border-gray-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center font-black text-sm transition-colors shrink-0 ${
                            isActive ? 'bg-brand-primary text-white shadow-md' : 'bg-gray-100 text-gray-500'
                          }`}>
                            D{day.dayNumber}
                          </div>
                          <div className="flex flex-col">
                            <span className={`text-xs font-black uppercase tracking-[0.15em] mb-0.5 ${isActive ? 'text-brand-primary' : 'text-gray-400'}`}>
                              {day.date ? new Date(day.date).toLocaleDateString(undefined, { weekday: 'long' }) : 'Day ' + day.dayNumber}
                            </span>
                            <span className="text-xl font-display font-bold tracking-tight text-gray-900 leading-tight">
                              {day.date ? new Date(day.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Explore'}
                            </span>
                          </div>
                        </div>
                        {(() => {
                          const mode = resolveDayTransportMode(day, trip.flights?.domestic);
                          if (mode === 'car') return null;
                          const cfg = getTransportModeConfig(mode);
                          const MIcon = cfg.icon;
                          return (
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${cfg.solidBadgeClass}`}>
                              <MIcon size={11} /> {cfg.shortLabel}
                            </span>
                          );
                        })()}
                      </div>

                      {(() => {
                        const dayActs = normalizeDayActivities(day);
                        if (dayActs.length === 0) {
                          return (
                            <p className="text-sm italic text-gray-400 pl-[3.75rem]">
                              Leisure & exploration day
                            </p>
                          );
                        }
                        if (dayActs.length === 1 && !dayActs[0].timeSlot && !dayActs[0].notes) {
                          return (
                            <p className={`text-base font-semibold leading-relaxed text-gray-800 pl-[3.75rem] ${!isActive && 'line-clamp-2'}`}>
                              {dayActs[0].title}
                            </p>
                          );
                        }
                        const visibleActs = isActive ? dayActs : dayActs.slice(0, 2);
                        return (
                          <div className="pl-[3.75rem] space-y-2">
                            {visibleActs.map((act, aIdx) => {
                              const catCfg = getCategoryConfig(act.category, act.title);
                              const CatIcon = catCfg.icon;
                              const slotCfg = act.timeSlot ? getTimeSlotConfig(act.timeSlot) : null;
                              return (
                                <div key={aIdx} className="flex items-start gap-2.5">
                                  <div className={`w-6 h-6 rounded-lg ${catCfg.solidBg} text-white flex items-center justify-center shrink-0 mt-0.5`}>
                                    <CatIcon size={12} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center flex-wrap gap-1.5">
                                      {slotCfg && (
                                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${slotCfg.solidBadge}`}>
                                          {act.timeSlot}
                                        </span>
                                      )}
                                      <span className="text-sm font-bold text-gray-900 leading-snug">
                                        {act.title}
                                      </span>
                                    </div>
                                    {isActive && act.notes && (
                                      <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{act.notes}</p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                            {!isActive && dayActs.length > 2 && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-black bg-stone-900 text-white">
                                +{dayActs.length - 2} more planned
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {day.hotel?.name && (
                        <div className="mt-2 pt-2.5 border-t border-gray-100 pl-[3.75rem] flex items-center gap-2 text-xs">
                          <Bed size={14} className="text-brand-primary shrink-0" />
                          <span className="font-bold uppercase tracking-wider text-[10px] text-gray-400">
                            {uiText.hotel}
                          </span>
                          <span className="font-bold text-gray-800 truncate">
                            {day.hotel.name}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Included / Excluded (Compact Grid) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
              {trip.inclusions?.length > 0 && (
                <div className="bg-white p-5 rounded-[2rem] border border-[#D5E3DA] shadow-sm">
                  <h4 className="text-sm font-black text-[#214834] uppercase tracking-widest mb-3 flex items-center gap-1.5">
                    <CheckCircle2 size={16} className="text-[#25523A]"/> Included
                  </h4>
                  <ul className="space-y-2">
                    {trip.inclusions.map((inc, i) => (
                      <li key={i} className="text-[15px] font-medium text-gray-700 flex items-start gap-2 leading-tight">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#25523A] shrink-0"></span> {inc}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {trip.exclusions?.length > 0 && (
                <div className="bg-white p-5 rounded-[2rem] border border-brand-100 shadow-sm">
                  <h4 className="text-sm font-black text-brand-primary uppercase tracking-widest mb-3 flex items-center gap-1.5">
                    <XCircle size={16} className="text-brand-primary"/> Excluded
                  </h4>
                  <ul className="space-y-2">
                    {trip.exclusions.map((exc, i) => (
                      <li key={i} className="text-[15px] font-medium text-gray-700 flex items-start gap-2 leading-tight">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-brand-primary shrink-0"></span> {exc}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            
            {/* Footer & Agency Contact */}
            <div className="pt-4 pb-8 flex flex-col items-center justify-center text-center gap-2">
              <img src="/assets/logo.png" alt={AGENCY_INFO.name} className="h-10 object-contain opacity-90 mb-1" />
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Planned with care by</p>
              <p className="text-sm font-black text-gray-800">{AGENCY_INFO.name}</p>
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-gray-500 mt-1">
                <a href={`tel:${AGENCY_INFO.phone.replace(/\s+/g, '')}`} className="inline-flex items-center gap-1 hover:text-brand-primary transition-colors">
                  <Phone size={12} /> {AGENCY_INFO.phone}
                </a>
                <a href={`mailto:${AGENCY_INFO.email}`} className="inline-flex items-center gap-1 hover:text-brand-primary transition-colors">
                  <Mail size={12} /> {AGENCY_INFO.email}
                </a>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadPdf()}
                disabled={isDownloadingPdf}
                className="mt-3 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-brand-primary text-white text-xs font-bold shadow-lg shadow-brand-primary/20 hover:bg-brand-secondary transition-all"
              >
                {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download Offline PDF'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Panel: Interactive Google Map */}
      <div className={`w-full md:flex-1 h-full absolute md:relative inset-0 z-0 bg-blue-50/30 transition-opacity duration-300`}>
        {isLoaded ? (
          <GoogleMap
            onLoad={(map) => { mapRef.current = map; }}
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={
              activeDayIndex !== null && trip?.itinerary?.[activeDayIndex]?.coordinates 
              ? trip.itinerary[activeDayIndex].coordinates 
              : mapCenter
            }
            zoom={6}
            options={{ 
              disableDefaultUI: true, 
              zoomControl: true,
              zoomControlOptions: {
                position: window.google?.maps?.ControlPosition?.RIGHT_TOP
              },
              styles: [
                {
                  "featureType": "poi",
                  "elementType": "labels",
                  "stylers": [{ "visibility": "off" }]
                }
              ]
            }}
          >
            {directionsResponses.map((path, idx) => (
              <PolylineF 
                key={`osrm-${idx}`}
                path={path} 
                options={{ strokeColor: '#f97316', strokeOpacity: 0.8, strokeWeight: 5, geodesic: true }} 
              />
            ))}
            {flightSegments.map((seg, idx) => (
              <React.Fragment key={`shared-flight-${idx}`}>
                <PolylineF
                  path={seg.path}
                  options={{
                    strokeColor: '#ffffff',
                    strokeOpacity: 0.75,
                    strokeWeight: 6.5,
                    zIndex: 4,
                  }}
                />
                <PolylineF
                  path={seg.path}
                  options={{
                    strokeColor: '#4f46e5',
                    strokeOpacity: 0,
                    strokeWeight: 4,
                    zIndex: 5,
                    icons: [{
                      icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: '#4f46e5', scale: 3.8 },
                      offset: '0',
                      repeat: '16px'
                    }]
                  }}
                />
                {seg.midpoint?.position && (
                  <OverlayViewF position={seg.midpoint.position} mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}>
                    <div className="transform -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-600 text-white border-2 border-white shadow-xl pointer-events-none whitespace-nowrap">
                      <Plane size={12} style={{ transform: `rotate(${(seg.midpoint.bearingDeg || 0) - 45}deg)` }} />
                      {seg.label && <span className="text-[10px] font-black tracking-wide">{seg.label}</span>}
                    </div>
                  </OverlayViewF>
                )}
              </React.Fragment>
            ))}
            {boatSegments.map((seg, idx) => (
              <PolylineF
                key={`shared-boat-${idx}`}
                path={seg.path}
                options={{
                  strokeColor: '#0284c7',
                  strokeOpacity: 0,
                  strokeWeight: 3,
                  icons: [{
                    icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#0284c7', scale: 3 },
                    offset: '0',
                    repeat: '12px'
                  }]
                }}
              />
            ))}
            {failedSegments.map((segment, idx) => (
              <PolylineF 
                key={`poly-${idx}`}
                path={segment} 
                options={{ strokeColor: '#f97316', strokeOpacity: 0.8, strokeWeight: 4, geodesic: true }} 
              />
            ))}
            {trip.itinerary?.map((item, index) => (
              item.coordinates && (
                <React.Fragment key={index}>
                  <OverlayViewF
                    position={item.coordinates}
                    mapPaneName={OverlayView.OVERLAY_MOUSE_TARGET}
                  >
                    <div 
                      onClick={(e) => {
                         e.stopPropagation();
                         handleScrollToDay(index);
                      }}
                      className={`relative flex items-center justify-center transform -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-300 shadow-md ${
                        activeDayIndex === index 
                        ? 'scale-110 z-50 bg-[#811303] border-[3px] border-white text-white w-9 h-9 md:w-10 md:h-10 shadow-lg' 
                        : 'hover:scale-105 z-10 bg-white border-[3px] border-[#811303] text-[#811303] w-7 h-7 md:w-8 md:h-8 hover:shadow-lg'
                      } rounded-full`}
                    >
                      <span className="font-bold text-xs md:text-[13px] leading-none">D{item.dayNumber}</span>
                    </div>
                  </OverlayViewF>

                  {activeMarker === index && (
                    <InfoWindowF 
                      position={item.coordinates}
                      onCloseClick={() => setActiveMarker(null)}
                      options={{ 
                        maxWidth: 320,
                        pixelOffset: new window.google.maps.Size(0, -20)
                      }}
                    >
                      <div className="p-0 m-0 w-[280px] sm:w-[300px] bg-white rounded-xl overflow-hidden font-sans">
                        {/* Image section */}
                        {locationData[index] && locationData[index].image && (
                          <div className="w-full h-32 relative overflow-hidden bg-gray-100 mb-3">
                             <img src={locationData[index].image} alt={locationData[index].title || item.activities} className="w-full h-full object-cover" />
                             <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent"></div>
                             {locationData[index].title && (
                                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex">
                                  <div className="bg-black/40 backdrop-blur-md border border-white/20 rounded-full px-3.5 py-1.5 shadow-xl max-w-full">
                                    <div className="text-white font-bold text-xs truncate drop-shadow-md">
                                      {locationData[index].title}
                                    </div>
                                  </div>
                                </div>
                             )}
                          </div>
                        )}
                        
                        <div className="px-3 pb-3">
                          <div className="flex justify-between items-start mb-1">
                            <div className="font-black text-brand-primary/80 text-[10px] uppercase tracking-widest">
                              {new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                              <span className="ml-2 inline-block px-1.5 py-0.5 bg-brand-primary/10 text-brand-primary rounded text-[9px]">D{item.dayNumber}</span>
                            </div>
                          </div>
                          {(() => {
                            const dayActs = normalizeDayActivities(item);
                            if (dayActs.length > 1) {
                              return (
                                <div className="space-y-1.5 mb-2.5">
                                  {dayActs.map((act, aIdx) => {
                                    const catCfg = getCategoryConfig(act.category, act.title);
                                    const slotCfg = act.timeSlot ? getTimeSlotConfig(act.timeSlot) : null;
                                    return (
                                      <div key={aIdx} className="flex items-start gap-1.5">
                                        <span className={`w-2 h-2 rounded-full ${catCfg.dotClass} mt-1.5 shrink-0`} />
                                        <div className="min-w-0 flex items-center flex-wrap gap-1">
                                          {slotCfg && (
                                            <span className={`px-1.5 py-0.5 rounded-full text-[8px] font-black uppercase ${slotCfg.solidBadge}`}>
                                              {act.timeSlot}
                                            </span>
                                          )}
                                          <span className="font-black text-xs text-gray-900 leading-snug">{act.title}</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }
                            return (
                              <h3 className="font-black text-base mb-2 leading-tight text-gray-900">
                                {dayActs[0]?.title || item.activities || `Day ${item.dayNumber}`}
                              </h3>
                            );
                          })()}
                          
                          {/* Description section */}
                          {locationData[index] && locationData[index].extract && (
                            <p className="text-xs text-gray-600 mb-3 line-clamp-3 leading-relaxed">
                              {locationData[index].extract}
                            </p>
                          )}
                          {/* loading state */}
                          {locationData[index] === null && (
                            <div className="animate-pulse flex space-x-4 mb-3">
                              <div className="flex-1 space-y-2 py-1">
                                <div className="h-2 bg-gray-200 rounded"></div>
                                <div className="h-2 bg-gray-200 rounded w-5/6"></div>
                              </div>
                            </div>
                          )}

                          {item.hotel?.name && (
                            <div className="mt-2 pt-2 border-t border-gray-100 flex items-center gap-1.5 text-[11px] text-gray-700">
                              <Bed size={12} className="text-brand-primary shrink-0" />
                              <span className="font-bold line-clamp-1">{item.hotel.name}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </InfoWindowF>
                  )}
                </React.Fragment>
              )
            ))}
          </GoogleMap>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center">
            <Compass className="w-10 h-10 text-brand-primary animate-spin mb-4" />
            <span className="text-sm font-bold text-gray-500">Loading Map...</span>
          </div>
        )}
      </div>

      {/* Mobile Floating Toggle Button (Bottom Right Faux Map) */}
      <div className="md:hidden fixed bottom-6 right-6 z-[100] safe-area-pb">
        <button
          onClick={() => setMobileView(prev => prev === 'list' ? 'map' : 'list')}
          className="relative w-[5.5rem] h-[5.5rem] bg-blue-50/90 backdrop-blur-md rounded-[2rem] border-[3px] border-white shadow-[0_12px_40px_rgba(0,0,0,0.25)] flex flex-col items-center justify-center overflow-hidden active:scale-95 transition-all group hover:shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
        >
          {/* Faux CSS Map Grid Background */}
          {mobileView === 'list' && (
            <div 
              className="absolute inset-0 opacity-40 group-hover:scale-110 transition-transform duration-700" 
              style={{ backgroundImage: 'linear-gradient(#93c5fd 1.5px, transparent 1.5px), linear-gradient(90deg, #93c5fd 1.5px, transparent 1.5px)', backgroundSize: '14px 14px' }}
            ></div>
          )}
          
          <div className="relative z-10 flex flex-col items-center gap-1.5">
            {mobileView === 'list' ? (
              <>
                <div className="bg-brand-primary p-2.5 rounded-2xl text-white shadow-lg transform group-hover:-translate-y-1 transition-transform">
                  <MapPin fill="currentColor" fillOpacity={0.4} size={24} />
                </div>
                <span className="text-[11px] font-black text-brand-primary uppercase tracking-widest bg-white/95 px-3 py-1 rounded-full shadow-sm backdrop-blur-sm border border-brand-primary/10">Map</span>
              </>
            ) : (
              <>
                <div className="bg-gray-900 p-2.5 rounded-2xl text-white shadow-lg transform group-hover:-translate-y-1 transition-transform">
                  <List size={24} />
                </div>
                <span className="text-[11px] font-black text-gray-900 uppercase tracking-widest bg-white/95 px-3 py-1 rounded-full shadow-sm backdrop-blur-sm border border-gray-200">List</span>
              </>
            )}
          </div>
        </button>
      </div>
    </div>
  );
}
