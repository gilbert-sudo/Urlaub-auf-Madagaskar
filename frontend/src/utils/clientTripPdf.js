import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { normalizeDayActivities } from './activityHelpers';
import {
  resolveItineraryDayKey,
  parseDayKeyToLocalDate,
} from './driverHelpers';
import { resolveTripMealPlan } from './tripLogisticsHelpers';
import { resolveDayTransportMode, buildUnifiedTripFlights, buildMapRouteSegments } from './flightHelpers';
import { resolveStoredHotelPhotoUrl } from './hotelPhoto';
import { resolveRealItineraryDayPhotos } from './placePhotoResolver';

// ---------------------------------------------------------------------------
// Agency & Editorial Brand Constants
// ---------------------------------------------------------------------------
export const AGENCY_INFO = {
  name: 'Urlaub auf Madagaskar',
  brandTagline: 'Madagascar Trips & Pics',
  director: 'Klaus Konnerth',
  address: 'Villa Sibylle, Antananarivo, Madagascar',
  phone: '+261 33 12 048 92',
  email: 'kontakt@urlaub-auf-madagaskar.com',
  website: 'https://www.urlaub-auf-madagaskar.com',
  websiteDisplay: 'www.urlaub-auf-madagaskar.com',
};

const EDITORIAL_ASSETS = {
  cover: '/assets/pdf/cover-madagascar.jpg',
  wilderness: '/assets/pdf/editorial-wilderness.jpg',
  closing: '/assets/pdf/closing-coast.jpg',
  logo: '/assets/logo.png',
};

export const DEFAULT_SHARE_SETTINGS = {
  template: 'brochure', // 'brochure' | 'classic'
  language: 'de',       // 'de' | 'en' | 'fr'
  showPrice: true,
  includeQrCode: true,
  includeMap: true,
  customMessage: '',
};

export function normalizeShareSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    template: src.template === 'classic' ? 'classic' : 'brochure',
    language: ['de', 'en', 'fr'].includes(src.language) ? src.language : 'de',
    showPrice: typeof src.showPrice === 'boolean' ? src.showPrice : true,
    includeQrCode: typeof src.includeQrCode === 'boolean' ? src.includeQrCode : true,
    includeMap: typeof src.includeMap === 'boolean' ? src.includeMap : true,
    customMessage: typeof src.customMessage === 'string' ? src.customMessage.trim() : '',
  };
}

// Restrained $1M Luxury Travel Atelier Color Palette
const COLORS = {
  primary: [129, 19, 3],      // #811303 Volcanic Crimson
  secondary: [44, 15, 10],    // #2C0F0A Deep Espresso Mahogany
  accent: [212, 175, 95],     // #D4AF5F Brushed Champagne Gold
  goldBright: [232, 183, 47], // #E8B72F Sunflower Gold
  paper: [252, 250, 247],     // #FCFAF7 Warm Cotton Gallery Paper
  cream: [246, 242, 236],     // #F6F2EC Soft Stone Alabaster
  white: [255, 255, 255],
  ink: [24, 24, 27],          // #18181B Deep Editorial Charcoal
  text: [63, 63, 70],         // #3F3F46 Serene Body Copy
  muted: [120, 113, 108],     // #78716C Warm Stone Gray
  subtle: [168, 162, 158],    // #A8A29E Quiet Caption Gray
  hairline: [226, 219, 210],  // #E2DBD2 Delicate Print Hairline
  border: [226, 232, 240],
  borderWarm: [230, 222, 212],
  emeraldInk: [24, 68, 48],
  slateHeader: [30, 41, 59],
};

// ---------------------------------------------------------------------------
// Localization Dictionary (DE / EN / FR)
// ---------------------------------------------------------------------------
export const PDF_I18N = {
  de: {
    locale: 'de-DE',
    docTitleClassic: 'Reiseplanung',
    docTitleBrochure: 'Reiseprogramm & Angebot',
    badgeProposal: 'INDIVIDUELLE MADAGASKAR-REISE',
    preparedFor: 'Erstellt für',
    client: 'Kunde',
    guests: 'Gäste',
    guestSingular: 'Person',
    guestPlural: 'Personen',
    dates: 'Reisedatum',
    datesTbd: 'Nach Vereinbarung',
    duration: 'Reisedauer',
    daysUnit: (n) => (n === 1 ? 'Tag' : 'Tage'),
    dayPrefix: 'Tag',
    dayShort: 'T',
    mealPlan: 'Verpflegung',
    priceLabel: 'Reisepreis',
    priceDescription: 'Preis laut Beschreibung',
    priceOnRequest: 'Auf Anfrage',
    hotel: 'Übernachtung',
    hotels: 'Hotels',
    activities: 'Tägliche Aktivitäten',
    dateCol: 'Datum',
    eyebrowJourney: '01  —  IHRE REISE',
    journeyHeadline: 'Eine maßgeschneiderte Entdeckung Madagaskars',
    defaultPreface:
      'Von den endlosen Horizonten der Baobabs bis zu versteckten Regenwäldern und unberührten Lagunen: Jede Etappe dieser Reise wurde persönlich für Sie zusammengestellt.',
    wildernessCaption: 'Madagaskar — Einzigartige Natur & Wildnis',
    routeMapTitle: 'Ihre Reiseroute',
    journeyHighlights: 'Etappen im Überblick',
    hotelsCount: 'Unterkünfte',
    welcomeNoteTitle: 'Persönliche Nachricht',
    eyebrowItinerary: '02  —  TAGESPROGRAMM',
    itinerarySectionTitle: 'Ihr Reiseverlauf Tag für Tag',
    leisureDay: 'Tag zur freien Verfügung, Entspannung & individuelle Entdeckungen.',
    eyebrowFlights: '03  —  FLUGVERBINDUNGEN',
    flightsTitle: 'Flugdetails',
    flightDate: 'Datum',
    flightRoute: 'Flug / Strecke',
    flightNo: 'Flugnr.',
    flightDetails: 'Details',
    arrivalLabel: 'Ankunft',
    departureLabel: 'Rückflug',
    domesticFlightLabel: 'Inlandsflug',
    roadLegend: 'Fahrstrecke',
    flightLegend: 'Inlandsflug',
    eyebrowDetails: '04  —  LEISTUNGEN',
    detailsSectionTitle: 'Leistungen im Überblick',
    includedTitle: 'Im Grundpreis inbegriffen',
    excludedTitle: 'Nicht im Grundpreis enthalten',
    closingQuote: 'Wir freuen uns darauf, Sie persönlich auf Madagaskar willkommen zu heißen.',
    qrTitle: 'Interaktive Online-Reisekarte',
    qrSubtitle: 'Scannen Sie den QR-Code oder öffnen Sie den Link für die interaktive Karte mit allen Stationen & Hotels.',
    qrScanLabel: 'ONLINE-KARTE',
    qrOpenLink: 'Online-Reiseplan öffnen',
    contactTitle: 'Ihr Ansprechpartner vor Ort',
    pageOf: (p, total) => `${String(p).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    pageOfClassic: (p, total) => `Seite ${p} von ${total}`,
    filePrefix: 'Reiseplanung',
    timeSlots: {
      Morning: 'Vormittag',
      Afternoon: 'Nachmittag',
      Evening: 'Abend',
      'Full Day': 'Ganztägig',
    },
    mealPlans: {
      'Bed & Breakfast': 'Übernachtung & Frühstück',
      'Half Board': 'Halbpension',
      'Full Board': 'Vollpension',
      'Room Only': 'Nur Übernachtung',
      'All Inclusive': 'All Inclusive',
    },
  },
  en: {
    locale: 'en-GB',
    docTitleClassic: 'Travel Itinerary',
    docTitleBrochure: 'Private Bespoke Expedition',
    badgeProposal: 'BESPOKE MADAGASCAR EXPEDITION',
    preparedFor: 'Prepared exclusively for',
    client: 'Client',
    guests: 'Guests',
    guestSingular: 'Guest',
    guestPlural: 'Guests',
    dates: 'Travel Dates',
    datesTbd: 'Dates TBD',
    duration: 'Duration',
    daysUnit: (n) => (n === 1 ? 'Day' : 'Days'),
    dayPrefix: 'Day',
    dayShort: 'D',
    mealPlan: 'Board',
    priceLabel: 'Investment',
    priceDescription: 'Package Price',
    priceOnRequest: 'On Request',
    hotel: 'Accommodation',
    hotels: 'Hotels',
    activities: 'Daily Activities',
    dateCol: 'Date',
    eyebrowJourney: '01  —  THE JOURNEY',
    journeyHeadline: 'A Private Journey Through Madagascar',
    defaultPreface:
      'From ancient avenues of baobabs to emerald rainforest canopies and quiet Indian Ocean lagoons, every chapter of this itinerary has been curated exclusively for you.',
    wildernessCaption: 'Madagascar — Untamed Landscapes & Endemic Wildlife',
    routeMapTitle: 'Expedition Route',
    journeyHighlights: 'Curated Stops',
    hotelsCount: 'Accommodations',
    welcomeNoteTitle: 'Personal Note',
    eyebrowItinerary: '02  —  DAY BY DAY',
    itinerarySectionTitle: 'Your Daily Itinerary',
    leisureDay: 'A unhurried day at leisure to relax and explore at your own pace.',
    eyebrowFlights: '03  —  AVIATION',
    flightsTitle: 'Flight Schedule',
    flightDate: 'Date',
    flightRoute: 'Flight / Route',
    flightNo: 'Flight No.',
    flightDetails: 'Details',
    arrivalLabel: 'Arrival',
    departureLabel: 'Departure',
    domesticFlightLabel: 'Domestic Flight',
    roadLegend: 'Road Route',
    flightLegend: 'National Flight',
    eyebrowDetails: '04  —  PROVISIONS',
    detailsSectionTitle: 'What Is Included',
    includedTitle: 'Included in Your Journey',
    excludedTitle: 'Not Included',
    closingQuote: 'We look forward to welcoming you personally to Madagascar.',
    qrTitle: 'Interactive Digital Itinerary',
    qrSubtitle: 'Scan the QR code or click below to explore your live interactive map and itinerary online.',
    qrScanLabel: 'LIVE MAP',
    qrOpenLink: 'Open Interactive Map',
    contactTitle: 'Your Madagascar Specialist',
    pageOf: (p, total) => `${String(p).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    pageOfClassic: (p, total) => `Page ${p} of ${total}`,
    filePrefix: 'Itinerary',
    timeSlots: {
      Morning: 'Morning',
      Afternoon: 'Afternoon',
      Evening: 'Evening',
      'Full Day': 'Full Day',
    },
    mealPlans: {
      'Bed & Breakfast': 'Bed & Breakfast',
      'Half Board': 'Half Board',
      'Full Board': 'Full Board',
      'Room Only': 'Room Only',
      'All Inclusive': 'All Inclusive',
    },
  },
  fr: {
    locale: 'fr-FR',
    docTitleClassic: 'Programme de Voyage',
    docTitleBrochure: 'Voyage Privé Sur-Mesure',
    badgeProposal: 'CIRCUIT SUR-MESURE À MADAGASCAR',
    preparedFor: 'Conçu exclusivement pour',
    client: 'Client',
    guests: 'Voyageurs',
    guestSingular: 'Voyageur',
    guestPlural: 'Voyageurs',
    dates: 'Dates',
    datesTbd: 'À confirmer',
    duration: 'Durée',
    daysUnit: (n) => (n === 1 ? 'Jour' : 'Jours'),
    dayPrefix: 'Jour',
    dayShort: 'J',
    mealPlan: 'Formule',
    priceLabel: 'Tarif',
    priceDescription: 'Prix selon programme',
    priceOnRequest: 'Sur demande',
    hotel: 'Hébergement',
    hotels: 'Hôtels',
    activities: 'Activités journalières',
    dateCol: 'Date',
    eyebrowJourney: '01  —  LE VOYAGE',
    journeyHeadline: 'Une parenthèse privée au cœur de Madagascar',
    defaultPreface:
      'Des silhouettes millénaires de baobabs aux forêts primaires brumeuses et lagons translucides, chaque étape de cet itinéraire a été imaginée sur mesure pour vous.',
    wildernessCaption: 'Madagascar — Grands espaces & faune endémique',
    routeMapTitle: 'Votre itinéraire',
    journeyHighlights: 'Les grandes étapes',
    hotelsCount: 'Hébergements',
    welcomeNoteTitle: 'Mot personnel',
    eyebrowItinerary: '02  —  AU FIL DES JOURS',
    itinerarySectionTitle: 'Votre programme jour par jour',
    leisureDay: 'Journée libre pour savourer les lieux à votre rythme.',
    eyebrowFlights: '03  —  VOLS',
    flightsTitle: 'Informations vols',
    flightDate: 'Date',
    flightRoute: 'Vol / Trajet',
    flightNo: 'N° de vol',
    flightDetails: 'Détails',
    arrivalLabel: 'Arrivée',
    departureLabel: 'Départ / Retour',
    domesticFlightLabel: 'Vol intérieur',
    roadLegend: 'Trajet voiture',
    flightLegend: 'Vol intérieur',
    eyebrowDetails: '04  —  PRESTATIONS',
    detailsSectionTitle: 'Prestations du séjour',
    includedTitle: 'Inclus dans votre voyage',
    excludedTitle: 'Non inclus',
    closingQuote: 'Nous nous réjouissons de vous accueillir prochainement à Madagascar.',
    qrTitle: 'Carnet de voyage interactif',
    qrSubtitle: 'Scannez ce QR code ou cliquez sur le lien pour consulter votre carte interactive en ligne.',
    qrScanLabel: 'CARTE EN LIGNE',
    qrOpenLink: 'Ouvrir la carte interactive',
    contactTitle: 'Votre contact sur place',
    pageOf: (p, total) => `${String(p).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    pageOfClassic: (p, total) => `Page ${p} sur ${total}`,
    filePrefix: 'Programme',
    timeSlots: {
      Morning: 'Matin',
      Afternoon: 'Après-midi',
      Evening: 'Soirée',
      'Full Day': 'Journée complète',
    },
    mealPlans: {
      'Bed & Breakfast': 'Petit-déjeuner inclus',
      'Half Board': 'Demi-pension',
      'Full Board': 'Pension complète',
      'Room Only': 'Hébergement seul',
      'All Inclusive': 'Tout compris',
    },
  },
};

// ---------------------------------------------------------------------------
// Text & Formatting Helpers (WinAnsi-safe)
// ---------------------------------------------------------------------------
const WIN_ANSI_EXTRAS = new Set([
  0x20ac, // €
  0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6,
  0x2030, 0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019,
  0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122,
  0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

export function sanitizePdfText(value) {
  if (value === null || value === undefined) return '';
  const replaced = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/\u202f/g, ' ')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/↔/g, '<->')
    .replace(/[✓✔]/g, '+')
    .replace(/[✗✘✕]/g, 'x')
    .replace(/★/g, '*');

  let out = '';
  for (const ch of replaced) {
    const code = ch.codePointAt(0);
    if (
      ch === '\n' ||
      ch === '\t' ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRAS.has(code)
    ) {
      out += ch;
    }
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

function getTrackedTextWidth(doc, text, charSpace = 0) {
  const safe = sanitizePdfText(text);
  if (!safe) return 0;
  return doc.getTextWidth(safe) + Math.max(0, safe.length - 1) * charSpace;
}

function drawTrackedText(doc, text, x, y, charSpace = 0, options = {}) {
  const safe = sanitizePdfText(text);
  if (!safe) return;

  // jsPDF's built-in center/right alignment ignores charSpace width, so compute exact tracked x manually
  const { align, ...rest } = options || {};
  let drawX = x;
  if (align === 'center') {
    drawX = x - getTrackedTextWidth(doc, safe, charSpace) / 2;
  } else if (align === 'right') {
    drawX = x - getTrackedTextWidth(doc, safe, charSpace);
  }

  doc.text(safe, drawX, y, { ...rest, charSpace });
  if (typeof doc.setCharSpace === 'function') {
    doc.setCharSpace(0);
  }
}

function formatDateLocale(value, locale, mode = 'medium') {
  if (!value) return '';
  const key = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
    ? value.trim()
    : null;
  const dateObj = key ? parseDayKeyToLocalDate(key) : new Date(value);
  if (!dateObj || isNaN(dateObj.getTime())) return '';

  if (mode === 'numeric') {
    return dateObj.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
  if (mode === 'weekday') {
    return dateObj.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return dateObj.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatPriceLocale(price, lang) {
  if (price === undefined || price === null || price === '' || isNaN(Number(price))) {
    return (PDF_I18N[lang] || PDF_I18N.de).priceOnRequest;
  }
  const num = Number(price);
  if (lang === 'en') {
    return `€ ${num.toLocaleString('en-US')}`;
  }
  if (lang === 'fr') {
    return `${num.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} €`;
  }
  return `${num.toLocaleString('de-DE')} €`;
}

export function buildClientPdfFileName(trip, options = {}) {
  const settings = normalizeShareSettings(options);
  const t = PDF_I18N[settings.language] || PDF_I18N.de;
  const clientName = (trip?.client?.name || '').trim();
  const tripTitle = (trip?.title || '').trim();

  const parts = [t.filePrefix];
  if (clientName) parts.push(clientName);
  if (
    tripTitle &&
    (!clientName ||
      (tripTitle.toLowerCase() !== clientName.toLowerCase() &&
        !tripTitle.toLowerCase().includes(clientName.toLowerCase())))
  ) {
    parts.push(tripTitle);
  } else if (
    tripTitle &&
    clientName &&
    tripTitle.toLowerCase().includes(clientName.toLowerCase()) &&
    tripTitle.length > clientName.length
  ) {
    parts.pop();
    parts.push(tripTitle);
  }
  if (parts.length === 1) parts.push('Madagascar');

  const rawBase = parts.filter(Boolean).join('_');

  const safeSlug = rawBase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 72);

  return `${safeSlug || 'Reiseplanung_Madagascar'}.pdf`;
}

export function buildShareMessage({ trip, shareUrl, language = 'de', mode = 'pdf' }) {
  const clientName = trip?.client?.name || '';
  const tripTitle = trip?.title || 'Madagascar Expedition';
  const duration = trip?.duration || trip?.itinerary?.length || 1;
  const t = PDF_I18N[language] || PDF_I18N.de;

  if (language === 'de') {
    const greeting = clientName ? `Hallo ${clientName},` : 'Hallo,';
    const subject = `${t.docTitleClassic}: ${tripTitle} (${duration} ${t.daysUnit(duration)}) — ${AGENCY_INFO.name}`;
    const bodyLines = mode === 'pdf'
      ? [
          greeting,
          '',
          `anbei erhalten Sie Ihre individuelle Reiseplanung für „${tripTitle}“ (${duration} ${t.daysUnit(duration)}) als PDF-Dokument.`,
          shareUrl ? `\nZusätzlich können Sie Ihre Reiseroute hier jederzeit interaktiv mit Karte ansehen:\n${shareUrl}` : '',
          '',
          'Wir freuen uns auf Ihre Rückmeldung und passen die Planung gerne weiter nach Ihren Wünschen an.',
          '',
          'Herzliche Grüße aus Madagaskar,',
          AGENCY_INFO.director,
          AGENCY_INFO.name,
          AGENCY_INFO.phone,
        ]
      : [
          greeting,
          '',
          `hier ist der Link zu Ihrer interaktiven Reiseplanung für „${tripTitle}“ (${duration} ${t.daysUnit(duration)}) — inklusive Karte und PDF-Download:`,
          shareUrl || '',
          '',
          'Herzliche Grüße aus Madagaskar,',
          AGENCY_INFO.director,
          AGENCY_INFO.name,
        ];
    return { subject, body: bodyLines.filter((l) => l !== null && l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n') };
  }

  if (language === 'fr') {
    const greeting = clientName ? `Bonjour ${clientName},` : 'Bonjour,';
    const subject = `${t.docTitleClassic} : ${tripTitle} (${duration} ${t.daysUnit(duration)}) — ${AGENCY_INFO.name}`;
    const bodyLines = mode === 'pdf'
      ? [
          greeting,
          '',
          `Veuillez trouver ci-joint votre programme de voyage sur-mesure « ${tripTitle} » (${duration} ${t.daysUnit(duration)}) au format PDF.`,
          shareUrl ? `\nVous pouvez également consulter votre itinéraire interactif avec carte en ligne ici :\n${shareUrl}` : '',
          '',
          'N’hésitez pas à nous faire part de vos retours afin d’ajuster ce voyage selon vos envies.',
          '',
          'Bien cordialement depuis Madagascar,',
          AGENCY_INFO.director,
          AGENCY_INFO.name,
          AGENCY_INFO.phone,
        ]
      : [
          greeting,
          '',
          `Voici le lien vers votre carnet de voyage interactif « ${tripTitle} » (${duration} ${t.daysUnit(duration)}), avec carte et téléchargement PDF :`,
          shareUrl || '',
          '',
          'Bien cordialement depuis Madagascar,',
          AGENCY_INFO.director,
          AGENCY_INFO.name,
        ];
    return { subject, body: bodyLines.join('\n').replace(/\n{3,}/g, '\n\n') };
  }

  const greeting = clientName ? `Dear ${clientName},` : 'Hello,';
  const subject = `${t.docTitleClassic}: ${tripTitle} (${duration} ${t.daysUnit(duration)}) — ${AGENCY_INFO.name}`;
  const bodyLines = mode === 'pdf'
    ? [
        greeting,
        '',
        `Please find attached your personalized Madagascar travel itinerary for "${tripTitle}" (${duration} ${t.daysUnit(duration)}) in PDF format.`,
        shareUrl ? `\nYou can also explore your interactive route map and itinerary online anytime:\n${shareUrl}` : '',
        '',
        'Please let us know your thoughts — we would be delighted to tailor any detail to your wishes.',
        '',
        'Warm regards from Madagascar,',
        AGENCY_INFO.director,
        AGENCY_INFO.name,
        AGENCY_INFO.phone,
      ]
    : [
        greeting,
        '',
        `Here is your interactive Madagascar travel itinerary for "${tripTitle}" (${duration} ${t.daysUnit(duration)}) — including route map and PDF download:`,
        shareUrl || '',
        '',
        'Warm regards from Madagascar,',
        AGENCY_INFO.director,
        AGENCY_INFO.name,
      ];
  return { subject, body: bodyLines.join('\n').replace(/\n{3,}/g, '\n\n') };
}

// ---------------------------------------------------------------------------
// Canvas & Photographic Asset Utilities (Cached, CORS-safe, High-DPI)
// ---------------------------------------------------------------------------
const imageAssetCache = new Map();

function hasDomCanvas() {
  return typeof document !== 'undefined' && typeof Image !== 'undefined';
}

function loadHtmlImage(url, timeoutMs = 5500) {
  return new Promise((resolve) => {
    if (!url || !hasDomCanvas()) {
      resolve(null);
      return;
    }
    let settled = false;
    const done = (img) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = url;
  });
}

async function loadImageAsset(
  url,
  { format = 'JPEG', quality = 0.88, maxWidth = 900, maxHeight = 650, coverAspect = null, focusY = 0.5 } = {}
) {
  if (!url) return null;
  const cacheKey = `${url}|${format}|${maxWidth}|${maxHeight}|${coverAspect || 'fit'}|${focusY}`;
  if (imageAssetCache.has(cacheKey)) return imageAssetCache.get(cacheKey);

  const img = await loadHtmlImage(url);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  try {
    const canvas = document.createElement('canvas');
    let srcX = 0;
    let srcY = 0;
    let srcW = img.naturalWidth;
    let srcH = img.naturalHeight;
    let outW = srcW;
    let outH = srcH;

    if (coverAspect) {
      const imgAspect = srcW / srcH;
      if (imgAspect > coverAspect) {
        srcW = srcH * coverAspect;
        srcX = (img.naturalWidth - srcW) / 2;
      } else {
        srcH = srcW / coverAspect;
        srcY = Math.max(0, Math.min(img.naturalHeight - srcH, (img.naturalHeight - srcH) * focusY));
      }
      outW = maxWidth;
      outH = Math.round(maxWidth / coverAspect);
    } else {
      const ratio = Math.min(maxWidth / srcW, maxHeight / srcH, 1);
      outW = Math.max(1, Math.round(srcW * ratio));
      outH = Math.max(1, Math.round(srcH * ratio));
    }

    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (format === 'JPEG') {
      ctx.fillStyle = '#fcfaf7';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

    const mime = format === 'PNG' ? 'image/png' : 'image/jpeg';
    const asset = { dataUrl: canvas.toDataURL(mime, quality), width: outW, height: outH, format };
    imageAssetCache.set(cacheKey, asset);
    return asset;
  } catch {
    return null;
  }
}

/**
 * Full-bleed A4 magazine cover canvas: renders the HD baobabs sunset photo with
 * whisper-smooth twilight scrims at top & bottom while leaving the central baobabs luminous.
 */
async function buildFullBleedCoverAsset(coverUrl) {
  if (!hasDomCanvas()) return null;
  const cacheKey = `cover-full:${coverUrl}`;
  if (imageAssetCache.has(cacheKey)) return imageAssetCache.get(cacheKey);

  const W = 1260;
  const H = 1782; // Exact A4 210:297 ratio
  try {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const img = await loadHtmlImage(coverUrl, 5000);
    if (img && img.naturalWidth && img.naturalHeight) {
      const targetAspect = W / H;
      const imgAspect = img.naturalWidth / img.naturalHeight;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgAspect > targetAspect) {
        sw = sh * targetAspect;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = sw / targetAspect;
        sy = (img.naturalHeight - sh) / 2;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);

      // Gentle twilight top scrim (keeps top agency mark legible)
      const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.28);
      topScrim.addColorStop(0, 'rgba(18, 22, 32, 0.52)');
      topScrim.addColorStop(0.65, 'rgba(18, 22, 32, 0.16)');
      topScrim.addColorStop(1, 'rgba(18, 22, 32, 0)');
      ctx.fillStyle = topScrim;
      ctx.fillRect(0, 0, W, H * 0.28);

      // Deep velvety editorial bottom scrim (keeps Serif cover title razor-crisp)
      const botScrim = ctx.createLinearGradient(0, H * 0.54, 0, H);
      botScrim.addColorStop(0, 'rgba(20, 10, 7, 0)');
      botScrim.addColorStop(0.45, 'rgba(20, 10, 7, 0.58)');
      botScrim.addColorStop(0.82, 'rgba(16, 8, 6, 0.86)');
      botScrim.addColorStop(1, 'rgba(14, 7, 5, 0.93)');
      ctx.fillStyle = botScrim;
      ctx.fillRect(0, H * 0.54, W, H * 0.46);
    } else {
      const fallbackGrad = ctx.createLinearGradient(0, 0, 0, H);
      fallbackGrad.addColorStop(0, '#231618');
      fallbackGrad.addColorStop(0.55, '#4A1912');
      fallbackGrad.addColorStop(1, '#1A0B08');
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(0, 0, W, H);
    }

    const asset = { dataUrl: canvas.toDataURL('image/jpeg', 0.89), width: W, height: H, format: 'JPEG' };
    imageAssetCache.set(cacheKey, asset);
    return asset;
  } catch {
    return null;
  }
}

/**
 * Closing panoramic twilight lagoon canvas with subtle dark left-to-right scrim for closing quote & QR.
 */
async function buildClosingBannerAsset(coastUrl) {
  if (!hasDomCanvas()) return null;
  const cacheKey = `closing-banner:${coastUrl}`;
  if (imageAssetCache.has(cacheKey)) return imageAssetCache.get(cacheKey);

  const W = 1320;
  const H = 410;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const img = await loadHtmlImage(coastUrl, 5000);
    if (img && img.naturalWidth && img.naturalHeight) {
      const targetAspect = W / H;
      const imgAspect = img.naturalWidth / img.naturalHeight;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgAspect > targetAspect) {
        sw = sh * targetAspect;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = sw / targetAspect;
        // Favor lower-middle where the handcrafted pirogue floats peacefully
        sy = Math.min(img.naturalHeight - sh, (img.naturalHeight - sh) * 0.65);
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);

      // Soft directional twilight veil for crisp typography on left while keeping lagoon glow visible
      const scrim = ctx.createLinearGradient(0, 0, W, H);
      scrim.addColorStop(0, 'rgba(15, 22, 28, 0.80)');
      scrim.addColorStop(0.58, 'rgba(15, 22, 28, 0.56)');
      scrim.addColorStop(1, 'rgba(15, 22, 28, 0.72)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#241411';
      ctx.fillRect(0, 0, W, H);
    }

    const asset = { dataUrl: canvas.toDataURL('image/jpeg', 0.88), width: W, height: H, format: 'JPEG' };
    imageAssetCache.set(cacheKey, asset);
    return asset;
  } catch {
    return null;
  }
}

// Simplified accurate geographic coastline polygon of Madagascar [lat, lng]
const MADAGASCAR_COASTLINE = [
  [-11.95, 49.26], [-12.27, 49.38], [-12.95, 49.88], [-13.38, 50.01],
  [-14.27, 50.17], [-14.89, 50.28], [-15.32, 50.48], [-15.98, 50.16],
  [-15.56, 49.94], [-15.43, 49.75], [-16.16, 49.78], [-16.82, 49.86],
  [-17.38, 49.45], [-18.15, 49.41], [-19.05, 49.06], [-19.89, 48.80],
  [-20.80, 48.46], [-21.23, 48.35], [-22.14, 48.01], [-22.82, 47.82],
  [-23.82, 47.48], [-24.62, 47.20], [-25.03, 46.99], [-25.19, 46.28],
  [-25.58, 45.16], [-25.20, 44.36], [-24.66, 43.96], [-23.88, 43.68],
  [-23.35, 43.66], [-22.65, 43.36], [-21.74, 43.36], [-21.25, 43.88],
  [-20.29, 44.28], [-19.50, 44.45], [-18.70, 44.24], [-18.06, 44.02],
  [-17.28, 44.08], [-16.58, 44.48], [-16.22, 44.92], [-15.86, 45.72],
  [-15.72, 46.31], [-15.16, 46.98], [-14.70, 47.62], [-13.94, 47.92],
  [-13.40, 48.28], [-12.78, 48.88], [-12.22, 49.04], [-11.95, 49.26],
];

/**
 * Minimalist museum-grade Madagascar cartographic map (warm alabaster island on pale stone ocean).
 */
function renderMadagascarRouteMapAsset(itineraryRows = [], domesticFlights = []) {
  if (!hasDomCanvas()) return null;

  const rawPoints = itineraryRows
    .filter(
      (r) =>
        r.coordinates &&
        !isNaN(Number(r.coordinates.lat)) &&
        !isNaN(Number(r.coordinates.lng)) &&
        (Number(r.coordinates.lat) !== 0 || Number(r.coordinates.lng) !== 0)
    )
    .map((r) => ({
      dayNumber: r.dayNumber,
      lat: Number(r.coordinates.lat),
      lng: Number(r.coordinates.lng),
      transportMode: r.transportMode || 'car',
      label: r.hotelCity || r.stopLabel || r.hotelName || `${r.dayNumber}`,
    }));

  if (rawPoints.length === 0) return null;

  const groupedStops = [];
  for (const pt of rawPoints) {
    const prev = groupedStops[groupedStops.length - 1];
    if (prev && Math.abs(prev.lat - pt.lat) < 0.01 && Math.abs(prev.lng - pt.lng) < 0.01) {
      prev.endDay = pt.dayNumber;
      prev.lastMode = pt.transportMode || 'car';
      if (!prev.label && pt.label) prev.label = pt.label;
    } else {
      groupedStops.push({
        startDay: pt.dayNumber,
        endDay: pt.dayNumber,
        lat: pt.lat,
        lng: pt.lng,
        firstMode: pt.transportMode || 'car',
        lastMode: pt.transportMode || 'car',
        label: pt.label,
      });
    }
  }

  try {
    const W = 720;
    const H = 960;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Serene muted fog-stone ocean
    ctx.fillStyle = '#F2EFEA';
    ctx.fillRect(0, 0, W, H);

    const minLat = -26.2;
    const maxLat = -11.3;
    const minLng = 42.3;
    const maxLng = 51.4;
    const padX = 42;
    const padY = 48;

    const project = (lat, lng) => ({
      x: padX + ((lng - minLng) / (maxLng - minLng)) * (W - padX * 2),
      y: padY + ((maxLat - lat) / (maxLat - minLat)) * (H - padY * 2),
    });

    // Whisper-light cartographic graticule
    ctx.strokeStyle = 'rgba(168, 158, 146, 0.22)';
    ctx.lineWidth = 1;
    for (let lat = -24; lat <= -12; lat += 4) {
      const p1 = project(lat, minLng);
      const p2 = project(lat, maxLng);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (let lng = 44; lng <= 50; lng += 3) {
      const p1 = project(maxLat, lng);
      const p2 = project(minLat, lng);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // Subtle serif ocean typography
    ctx.fillStyle = 'rgba(130, 120, 110, 0.45)';
    ctx.font = 'italic 400 17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Mozambique Channel', W * 0.22, H * 0.44);
    ctx.fillText('Indian Ocean', W * 0.80, H * 0.74);

    // Warm ivory Madagascar silhouette
    ctx.beginPath();
    MADAGASCAR_COASTLINE.forEach(([lat, lng], idx) => {
      const { x, y } = project(lat, lng);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = '#FCFBF8';
    ctx.fill();
    ctx.strokeStyle = '#C8BDAE';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Small islands (Nosy Be & Sainte-Marie)
    const drawIsland = (lat, lng, rx, ry, rot = 0) => {
      const p = project(lat, lng);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FCFBF8';
      ctx.fill();
      ctx.strokeStyle = '#C8BDAE';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    };
    drawIsland(-13.31, 48.26, 7, 9, 0.3);
    drawIsland(-16.90, 49.90, 4, 13, 0.35);

    const projectedStops = groupedStops.map((s) => ({
      ...s,
      ...project(s.lat, s.lng),
      badge: s.startDay === s.endDay ? `${s.startDay}` : `${s.startDay}-${s.endDay}`,
    }));

    // Route segments: crimson for road legs, curved indigo dashed arc for national flights, sky dotted for boat
    const mapSegments = buildMapRouteSegments(
      itineraryRows.map((r) => ({
        dayNumber: r.dayNumber,
        coordinates: r.coordinates,
        transportMode: r.transportMode,
        activities: r.activityText,
        activityItems: r.activityItems,
      })),
      domesticFlights
    );

    let hasFlightLeg = false;
    if (mapSegments.length > 0) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      mapSegments.forEach((seg) => {
        const p1 = project(seg.origin.lat, seg.origin.lng);
        const p2 = project(seg.destination.lat, seg.destination.lng);

        if (seg.mode === 'flight') {
          hasFlightLeg = true;
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          // Curve cleanly to the west side (left in canvas space) for north-south legs
          const sign = dy <= 0 ? -1 : 1;
          const ctrlX = midX + sign * Math.abs(dy) * 0.28;
          const ctrlY = midY - Math.abs(dx) * 0.14;

          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(ctrlX, ctrlY, p2.x, p2.y);
          ctx.strokeStyle = '#4338CA';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([7, 7]);
          ctx.stroke();
          ctx.setLineDash([]);

          const apexX = 0.25 * p1.x + 0.5 * ctrlX + 0.25 * p2.x;
          const apexY = 0.25 * p1.y + 0.5 * ctrlY + 0.25 * p2.y;
          ctx.beginPath();
          ctx.arc(apexX, apexY, 10, 0, Math.PI * 2);
          ctx.fillStyle = '#4338CA';
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 8.5px Helvetica, Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('AIR', apexX, apexY + 0.5);
        } else if (seg.mode === 'boat') {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = '#0284C7';
          ctx.lineWidth = 2.8;
          ctx.setLineDash([4, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = '#811303';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });
    }

    if (hasFlightLeg) {
      // Compact cartographic legend at bottom-left
      const lx = 26;
      const ly = H - 56;
      ctx.fillStyle = 'rgba(252, 250, 247, 0.92)';
      ctx.fillRect(lx, ly, 168, 38);
      ctx.strokeStyle = '#D6CFC4';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly, 168, 38);

      ctx.strokeStyle = '#811303';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(lx + 10, ly + 13);
      ctx.lineTo(lx + 38, ly + 13);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#3F3F46';
      ctx.font = '700 11px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('Road / 4x4', lx + 46, ly + 13);

      ctx.strokeStyle = '#4338CA';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(lx + 10, ly + 27);
      ctx.lineTo(lx + 38, ly + 27);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#3730A3';
      ctx.fillText('National Flight', lx + 46, ly + 27);
    }

    // Minimalist non-overlapping labels
    const placedLabels = [];
    const overlaps = (box) =>
      placedLabels.some(
        (b) =>
          box.x < b.x + b.w + 8 &&
          box.x + box.w + 8 > b.x &&
          box.y < b.y + b.h + 6 &&
          box.y + box.h + 6 > b.y
      );

    projectedStops.forEach((stop, idx) => {
      const isEndpoint = idx === 0 || idx === projectedStops.length - 1;
      const radius = stop.badge.length > 2 ? 18 : 15;

      ctx.beginPath();
      ctx.arc(stop.x, stop.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isEndpoint ? '#811303' : '#18181B';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${stop.badge.length > 2 ? 12 : 14}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stop.badge, stop.x, stop.y + 0.5);

      const shortName = sanitizePdfText(stop.label).slice(0, 20);
      if (shortName) {
        ctx.font = '600 15px Georgia, serif';
        const textW = ctx.measureText(shortName).width;
        const padW = textW + 14;
        const padH = 24;

        const candidates = [
          { x: stop.x + radius + 8, y: stop.y - padH / 2 },
          { x: stop.x - radius - 8 - padW, y: stop.y - padH / 2 },
          { x: stop.x - padW / 2, y: stop.y - radius - padH - 6 },
          { x: stop.x - padW / 2, y: stop.y + radius + 6 },
        ];

        const chosen = candidates.find(
          (c) =>
            c.x >= 12 &&
            c.x + padW <= W - 12 &&
            c.y >= 12 &&
            c.y + padH <= H - 12 &&
            !overlaps({ x: c.x, y: c.y, w: padW, h: padH })
        );

        if (chosen) {
          placedLabels.push({ x: chosen.x, y: chosen.y, w: padW, h: padH });
          ctx.fillStyle = 'rgba(252, 250, 247, 0.92)';
          ctx.fillRect(chosen.x, chosen.y, padW, padH);

          ctx.fillStyle = '#18181B';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(shortName, chosen.x + 7, chosen.y + padH / 2 + 0.5);
        }
      }
    });

    // Ultra-minimal north mark top-left
    const cx = 50;
    const cy = 54;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx + 4, cy);
    ctx.lineTo(cx, cy - 3);
    ctx.lineTo(cx - 4, cy);
    ctx.closePath();
    ctx.fillStyle = '#811303';
    ctx.fill();
    ctx.fillStyle = '#78716C';
    ctx.font = '700 11px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy + 12);

    return { dataUrl: canvas.toDataURL('image/png'), width: W, height: H, format: 'PNG' };
  } catch {
    return null;
  }
}

async function buildQrCodeAsset(shareUrl) {
  if (!shareUrl) return null;
  try {
    const dataUrl = await QRCode.toDataURL(shareUrl, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#241411',
        light: '#FFFFFF',
      },
    });
    return { dataUrl, format: 'PNG' };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Trip Data Model Preparation
// ---------------------------------------------------------------------------
function extractStopLabel(day, activities) {
  if (day?.hotel?.city) return day.hotel.city;
  if (day?.hotel?.location) return day.hotel.location;
  if (day?.locationDetails && day.locationDetails.length <= 28) return day.locationDetails;
  const firstTitle = activities[0]?.title || day?.activities || '';
  if (firstTitle) {
    const parts = firstTitle.split(/[-–•]/);
    const tail = parts[parts.length - 1]?.trim();
    if (tail) return tail;
  }
  return day?.hotel?.name || '';
}

function prepareTripPdfModel({ trip, options = {} }) {
  const settings = normalizeShareSettings(options);
  const t = PDF_I18N[settings.language] || PDF_I18N.de;

  const rawMealPlan = resolveTripMealPlan(trip);
  const localizedMealPlan = t.mealPlans[rawMealPlan] || rawMealPlan;

  const paxAdults = Number(trip?.client?.paxAdults) || 0;
  const paxChildren = Number(trip?.client?.paxChildren) || 0;
  const totalPax = paxAdults + paxChildren;
  const guestLabel = totalPax > 0
    ? `${totalPax} ${totalPax === 1 ? t.guestSingular : t.guestPlural}${trip?.guestType ? ` • ${trip.guestType}` : ''}`
    : (trip?.guestType || '—');

  const duration = Number(trip?.duration) || (trip?.itinerary?.length || 1);

  const formatRange = () => {
    if (trip?.startDate && trip?.endDate) {
      const s = new Date(trip.startDate);
      const e = new Date(trip.endDate);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime()) && s.getFullYear() === e.getFullYear()) {
        const startShort = s.toLocaleDateString(t.locale, { day: 'numeric', month: 'short' });
        const endFull = e.toLocaleDateString(t.locale, { day: 'numeric', month: 'short', year: 'numeric' });
        return `${startShort} – ${endFull}`;
      }
      return `${formatDateLocale(trip.startDate, t.locale)} – ${formatDateLocale(trip.endDate, t.locale)}`;
    }
    return trip?.startDate ? formatDateLocale(trip.startDate, t.locale) : t.datesTbd;
  };
  const dateRangeText = formatRange();

  const domesticFlights = Array.isArray(trip?.flights?.domestic) ? trip.flights.domestic : [];

  const itineraryRows = (trip?.itinerary || []).map((day, idx) => {
    const dayNumber = day?.dayNumber || idx + 1;
    const dayKey = resolveItineraryDayKey(day, idx, trip?.startDate);
    const activityItems = normalizeDayActivities(day);
    const hotelName = day?.hotel?.name || '';
    const hotelCity = day?.hotel?.city || day?.hotel?.location || '';
    const photoUrl = resolveStoredHotelPhotoUrl(day?.hotel) || '';
    const transportMode = resolveDayTransportMode(day, domesticFlights);

    return {
      dayNumber,
      dayKey,
      dateNumeric: dayKey ? formatDateLocale(dayKey, t.locale, 'numeric') : '',
      datePretty: dayKey ? formatDateLocale(dayKey, t.locale, 'weekday') : `${t.dayPrefix} ${dayNumber}`,
      activityItems,
      activityText: day?.activities || '',
      hotel: day?.hotel || null,
      hotelName,
      hotelCity,
      hotelPhotoUrl: photoUrl,
      transportMode,
      coordinates: day?.coordinates || day?.hotel?.coordinates || null,
      stopLabel: extractStopLabel(day, activityItems),
    };
  });

  const uniqueHotels = [];
  const seenHotels = new Set();
  for (const row of itineraryRows) {
    if (row.hotelName && !seenHotels.has(row.hotelName.toLowerCase())) {
      seenHotels.add(row.hotelName.toLowerCase());
      uniqueHotels.push(row.hotelName);
    }
  }

  const flights = buildUnifiedTripFlights(trip, {
    arrivalLabel: t.arrivalLabel,
    departureLabel: t.departureLabel,
    domesticFallbackLabel: t.domesticFlightLabel,
    formatDate: (d) => formatDateLocale(d, t.locale, 'numeric'),
  }).map((fl) => ({
    date: fl.date,
    route: fl.isDomestic ? `${fl.route} (${t.domesticFlightLabel})` : fl.route,
    flightNo: fl.flightNo,
    details: fl.details,
    isDomestic: fl.isDomestic,
  }));

  return {
    settings,
    t,
    title: sanitizePdfText(trip?.title || 'Madagascar Expedition'),
    clientName: sanitizePdfText(trip?.client?.name || 'Valued Guest'),
    guestLabel: sanitizePdfText(guestLabel),
    guestType: sanitizePdfText(trip?.guestType || ''),
    duration,
    durationText: `${duration} ${t.daysUnit(duration)}`,
    dateRangeText: sanitizePdfText(dateRangeText),
    mealPlan: sanitizePdfText(localizedMealPlan),
    priceFormatted: sanitizePdfText(formatPriceLocale(trip?.totalPrice, settings.language)),
    hasPrice: trip?.totalPrice !== undefined && trip?.totalPrice !== null && trip?.totalPrice !== '',
    customMessage: sanitizePdfText(settings.customMessage || ''),
    itineraryRows,
    uniqueHotels,
    flights,
    inclusions: (trip?.inclusions || []).map(sanitizePdfText).filter(Boolean),
    exclusions: (trip?.exclusions || []).map(sanitizePdfText).filter(Boolean),
  };
}

// ---------------------------------------------------------------------------
// TEMPLATE 1: $1M MINIMALIST PHOTO-FIRST LUXURY BROCHURE
// ---------------------------------------------------------------------------
function paintGalleryPaper(doc) {
  doc.setFillColor(...COLORS.paper);
  doc.rect(0, 0, 210, 297, 'F');
}

function drawEditorialSectionHeader(doc, eyebrow, title, y, margin, contentW) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.primary);
  drawTrackedText(doc, eyebrow, margin, y, 1.3);

  doc.setFont('times', 'normal');
  doc.setFontSize(18.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(sanitizePdfText(title), margin, y + 7.5);

  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.28);
  doc.line(margin, y + 11.2, margin + contentW, y + 11.2);

  return y + 17.5;
}

function stampBrochureRunningChrome(doc, model) {
  const totalPages = doc.getNumberOfPages();
  const pageW = 210;
  const pageH = 297;
  const margin = 18;

  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);

    // Whisper-quiet editorial running header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...COLORS.muted);
    drawTrackedText(doc, AGENCY_INFO.name.toUpperCase(), margin, 11.5, 1.4);

    doc.setFont('times', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.muted);
    const titleShort = sanitizePdfText(model.title).slice(0, 52);
    doc.text(titleShort, pageW - margin, 11.5, { align: 'right' });

    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.22);
    doc.line(margin, 14.5, pageW - margin, 14.5);

    // Whisper-quiet editorial running footer
    const footerY = pageH - 12;
    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.22);
    doc.line(margin, footerY - 3.5, pageW - margin, footerY - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.subtle);
    doc.text(
      `${AGENCY_INFO.websiteDisplay}   •   ${AGENCY_INFO.email}   •   ${AGENCY_INFO.phone}`,
      margin,
      footerY + 1
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    drawTrackedText(doc, model.t.pageOf(p, totalPages), pageW - margin, footerY + 1, 0.8, {
      align: 'right',
    });
  }
}

async function renderBrochureTemplate(doc, model, assets, shareUrl) {
  const pageW = 210;
  const pageH = 297;
  const margin = 18;
  const contentW = pageW - margin * 2;
  const topStartY = 24;
  const maxContentY = pageH - 22;
  const { t, settings } = model;

  const addGalleryPage = () => {
    doc.addPage();
    paintGalleryPaper(doc);
    return topStartY;
  };

  const ensureSpace = (currentY, neededH) => {
    if (currentY + neededH > maxContentY) {
      return addGalleryPage();
    }
    return currentY;
  };

  // =========================================================================
  // PAGE 1: FULL-BLEED FINE-ART MAGAZINE COVER (HD Baobabs Sunset)
  // =========================================================================
  if (assets.cover) {
    doc.addImage(assets.cover.dataUrl, assets.cover.format, 0, 0, pageW, pageH);
  } else {
    doc.setFillColor(...COLORS.secondary);
    doc.rect(0, 0, pageW, pageH, 'F');
  }

  // Top quiet editorial wordmark centered over dusk sky
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(250, 246, 238);
  drawTrackedText(doc, AGENCY_INFO.name.toUpperCase(), pageW / 2, 20, 2.4, { align: 'center' });

  doc.setDrawColor(...COLORS.accent);
  doc.setLineWidth(0.35);
  doc.line(pageW / 2 - 14, 24.5, pageW / 2 + 14, 24.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(228, 219, 204);
  drawTrackedText(doc, AGENCY_INFO.brandTagline.toUpperCase(), pageW / 2, 29, 1.8, {
    align: 'center',
  });

  // Lower Editorial Cover Typography (anchored cleanly over shadowed earth)
  const coverEyebrow = model.guestType
    ? `${t.badgeProposal}   •   ${model.guestType.toUpperCase()}`
    : t.badgeProposal;

  // Measure title lines so layout always sits cleanly above the footer metadata strip
  const titleFontSize = model.title.length > 34 ? 26 : 32;
  doc.setFont('times', 'normal');
  doc.setFontSize(titleFontSize);
  const coverTitleLines = doc.splitTextToSize(model.title, contentW).slice(0, 2);

  const metaStripY = 264;
  const ruleY = metaStripY - 8;
  const subY = ruleY - 8.5;
  const titleY = subY - 10 - (coverTitleLines.length - 1) * (titleFontSize * 0.42);
  const eyebrowY = titleY - 11;

  // Short gold editorial rule above eyebrow
  doc.setFillColor(...COLORS.accent);
  doc.rect(margin, eyebrowY - 6, 16, 0.55, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLORS.accent);
  drawTrackedText(doc, coverEyebrow, margin, eyebrowY, 1.5);

  // Grand Serif Expedition Title
  doc.setFont('times', 'normal');
  doc.setFontSize(titleFontSize);
  doc.setTextColor(...COLORS.white);
  doc.text(coverTitleLines, margin, titleY);

  // Serene Italic Client Line
  doc.setFont('times', 'italic');
  doc.setFontSize(12);
  doc.setTextColor(236, 229, 218);
  const clientSubtitle =
    model.clientName.toLowerCase() === model.title.toLowerCase()
      ? `${t.preparedFor} ${model.clientName}  —  ${model.guestLabel}`
      : `${t.preparedFor} ${model.clientName}  •  ${model.guestLabel}`;
  doc.text(sanitizePdfText(clientSubtitle), margin, subY);

  // Whisper-thin gold hairline separating title from cover metadata
  doc.setDrawColor(212, 175, 95);
  doc.setLineWidth(0.25);
  doc.line(margin, ruleY, pageW - margin, ruleY);

  // Unboxed Cover Metadata Columns (airy typography only)
  const coverCols = [
    { label: t.dates, value: model.dateRangeText },
    { label: t.duration, value: model.durationText },
    { label: t.mealPlan, value: model.mealPlan },
  ];
  if (settings.showPrice) {
    coverCols.push({ label: t.priceLabel, value: model.priceFormatted, isPrice: true });
  }
  const coverColW = contentW / coverCols.length;
  coverCols.forEach((col, idx) => {
    const cx = margin + idx * coverColW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.accent);
    drawTrackedText(doc, col.label.toUpperCase(), cx, metaStripY, 1.1);

    doc.setFont(col.isPrice ? 'times' : 'helvetica', col.isPrice ? 'bold' : 'normal');
    doc.setFontSize(col.isPrice ? 12.5 : 8.6);
    doc.setTextColor(...COLORS.white);
    const valLines = doc.splitTextToSize(sanitizePdfText(col.value), coverColW - 4).slice(0, 2);
    doc.text(valLines, cx, metaStripY + 6.2);
  });

  // =========================================================================
  // PAGE 2: EDITORIAL PREFACE, HD WILDERNESS PHOTOGRAPH & ROUTE OVERVIEW
  // =========================================================================
  let y = addGalleryPage();
  y = drawEditorialSectionHeader(doc, t.eyebrowJourney, t.journeyHeadline, y, margin, contentW);

  // Editorial Preface / Klaus's Personal Note in serene Serif italic
  const prefaceText = model.customMessage || t.defaultPreface;
  doc.setFont('times', 'italic');
  doc.setFontSize(10.8);
  doc.setTextColor(...COLORS.text);
  const prefaceLines = doc.splitTextToSize(sanitizePdfText(prefaceText), contentW).slice(0, 5);
  doc.text(prefaceLines, margin, y);
  y += prefaceLines.length * 5.2 + 2.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.muted);
  drawTrackedText(
    doc,
    `—  ${AGENCY_INFO.director.toUpperCase()},  ${AGENCY_INFO.name.toUpperCase()}`,
    margin,
    y,
    1.0
  );
  y += 9;

  // Full-Width Sharp-Edged Editorial Wilderness Photograph (HD Lemur & Isalo Dawn)
  if (assets.wilderness) {
    const photoH = 74;
    doc.addImage(assets.wilderness.dataUrl, assets.wilderness.format, margin, y, contentW, photoH);
    y += photoH + 3.8;

    doc.setFont('times', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.subtle);
    doc.text(t.wildernessCaption, margin + contentW, y, { align: 'right' });
    y += 7.5;
  }

  // Minimalist Hairline At-a-Glance Strip (zero boxes)
  const overviewStats = [
    { label: t.dates, value: model.dateRangeText },
    { label: t.duration, value: model.durationText },
    { label: t.hotelsCount, value: `${model.uniqueHotels.length || model.itineraryRows.length}` },
  ];
  if (settings.showPrice) {
    overviewStats.push({ label: t.priceLabel, value: model.priceFormatted, accent: true });
  } else {
    overviewStats.push({ label: t.mealPlan, value: model.mealPlan });
  }

  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.25);
  doc.line(margin, y, margin + contentW, y);
  const stripTop = y + 6;
  const ovColW = contentW / overviewStats.length;

  overviewStats.forEach((st, idx) => {
    const sx = margin + idx * ovColW;
    if (idx > 0) {
      doc.setDrawColor(...COLORS.hairline);
      doc.setLineWidth(0.2);
      doc.line(sx - 3, y + 3, sx - 3, y + 17);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.muted);
    drawTrackedText(doc, st.label.toUpperCase(), sx, stripTop, 1.0);

    doc.setFont(st.accent ? 'times' : 'helvetica', 'bold');
    doc.setFontSize(st.accent ? 12.5 : 9.2);
    doc.setTextColor(...(st.accent ? COLORS.primary : COLORS.ink));
    const vText = doc.splitTextToSize(sanitizePdfText(st.value), ovColW - 6)[0] || '';
    doc.text(vText, sx, stripTop + 6.5);
  });

  y += 20;
  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.25);
  doc.line(margin, y, margin + contentW, y);
  y += 9;

  // Route Map + Open Curated Stops Index
  const availH = maxContentY - y;
  if (settings.includeMap && assets.routeMap && availH >= 66) {
    const mapH = Math.min(86, availH - 4);
    const mapW = mapH * (720 / 960);
    const rightX = margin + mapW + 10;
    const rightW = contentW - mapW - 10;

    doc.addImage(assets.routeMap.dataUrl, assets.routeMap.format, margin, y, mapW, mapH);

    let ry = y + 3.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.primary);
    drawTrackedText(doc, t.journeyHighlights.toUpperCase(), rightX, ry, 1.2);
    ry += 4;

    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.25);
    doc.line(rightX, ry, rightX + rightW, ry);
    ry += 6;

    // Show unique/curated journey stages without cramped boxes
    const maxLines = Math.min(model.itineraryRows.length, 11);
    for (let i = 0; i < maxLines; i++) {
      if (ry > y + mapH - 5) break;
      const row = model.itineraryRows[i];
      const dayNum = String(row.dayNumber).padStart(2, '0');

      doc.setFont('times', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.primary);
      doc.text(dayNum, rightX, ry);

      const stageName = sanitizePdfText(row.hotelCity || row.stopLabel || row.hotelName || `${t.dayPrefix} ${row.dayNumber}`);
      const subHotel = row.hotelName && row.hotelName.toLowerCase() !== stageName.toLowerCase()
        ? sanitizePdfText(`  —  ${row.hotelName}`)
        : '';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLORS.ink);
      const stageClipped = doc.splitTextToSize(stageName, rightW * 0.45)[0] || stageName;
      doc.text(stageClipped, rightX + 9, ry);

      if (subHotel) {
        const afterStageX = rightX + 9 + doc.getTextWidth(stageClipped);
        const remW = rightX + rightW - afterStageX;
        if (remW > 18) {
          doc.setFont('times', 'italic');
          doc.setFontSize(8.2);
          doc.setTextColor(...COLORS.muted);
          const hotelClip = doc.splitTextToSize(subHotel, remW)[0] || '';
          doc.text(hotelClip, afterStageX, ry);
        }
      }

      ry += 6.4;
    }

    if (model.itineraryRows.length > maxLines && ry <= y + mapH - 2) {
      doc.setFont('times', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.muted);
      doc.text(`+ ${model.itineraryRows.length - maxLines} ${t.daysUnit(model.itineraryRows.length - maxLines)}`, rightX + 9, ry);
    }
  } else if (availH >= 38) {
    // Clean 2-column open stop list if map is disabled
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.primary);
    drawTrackedText(doc, t.journeyHighlights.toUpperCase(), margin, y + 2, 1.2);
    y += 7;

    const halfColW = (contentW - 10) / 2;
    const rowsPerCol = Math.ceil(Math.min(model.itineraryRows.length, 14) / 2);
    for (let i = 0; i < Math.min(model.itineraryRows.length, 14); i++) {
      const colIdx = i < rowsPerCol ? 0 : 1;
      const rowIdx = i < rowsPerCol ? i : i - rowsPerCol;
      const sx = margin + colIdx * (halfColW + 10);
      const sy = y + rowIdx * 6.5;
      if (sy > maxContentY - 4) break;
      const row = model.itineraryRows[i];

      doc.setFont('times', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(...COLORS.primary);
      doc.text(String(row.dayNumber).padStart(2, '0'), sx, sy);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLORS.ink);
      const label = sanitizePdfText(
        [row.hotelCity || row.stopLabel, row.hotelName].filter(Boolean).join('  —  ') || `${t.dayPrefix} ${row.dayNumber}`
      );
      doc.text(doc.splitTextToSize(label, halfColW - 10)[0] || '', sx + 8.5, sy);
    }
  }

  // =========================================================================
  // PAGES 3+: PHOTO-FIRST DAY-BY-DAY EDITORIAL SPREADS (REAL PHOTOS ONLY!)
  // =========================================================================
  y = addGalleryPage();
  y = drawEditorialSectionHeader(doc, t.eyebrowItinerary, t.itinerarySectionTitle, y, margin, contentW);

  let photoSpreadCounter = 0;

  for (let i = 0; i < model.itineraryRows.length; i++) {
    const row = model.itineraryRows[i];
    const realPhotoEntry = assets.dayPhotos[i] || null; // ONLY real activity/place/hotel photo!

    // Clean sanitized activities (skip empty/emoji-only titles)
    const rawActs = row.activityItems.length > 0
      ? row.activityItems
      : (row.activityText ? [{ title: row.activityText, timeSlot: '', notes: '' }] : []);

    const cleanActs = rawActs
      .map((act) => ({
        ...act,
        cleanTitle: sanitizePdfText(act.title),
        cleanNotes: sanitizePdfText(act.notes),
      }))
      .filter((act) => Boolean(act.cleanTitle));

    // Determine calm editorial Serif day headline
    const primaryHeadline = cleanActs.length === 1
      ? cleanActs[0].cleanTitle
      : (row.hotelCity || row.stopLabel || cleanActs[0]?.cleanTitle || `${t.dayPrefix} ${row.dayNumber}`);

    // Remaining activities to list beneath headline (avoid duplicating a single activity headline)
    const detailActs = cleanActs.length === 1
      ? (cleanActs[0].cleanNotes ? [{ cleanTitle: '', timeSlot: cleanActs[0].timeSlot, cleanNotes: cleanActs[0].cleanNotes }] : [])
      : cleanActs;

    const hasPhoto = Boolean(realPhotoEntry?.asset);
    const photoW = 80;
    const photoH = 54;
    const colGap = 10;
    const textW = hasPhoto ? contentW - photoW - colGap : contentW - 26;

    // Pre-measure typography accurately so NO day spread ever splits across a page break
    doc.setFont('times', 'normal');
    doc.setFontSize(13.5);
    const headlineLines = doc.splitTextToSize(sanitizePdfText(primaryHeadline), textW).slice(0, 2);

    const measuredDetails = detailActs.map((act) => {
      const slotLabel = act.timeSlot ? (t.timeSlots[act.timeSlot] || act.timeSlot) : '';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      const tLines = act.cleanTitle ? doc.splitTextToSize(act.cleanTitle, textW) : [];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.0);
      const nLines = act.cleanNotes ? doc.splitTextToSize(act.cleanNotes, textW) : [];
      const h =
        (slotLabel ? 3.8 : 0) +
        (tLines.length > 0 ? tLines.length * 4.0 + 0.6 : 0) +
        (nLines.length > 0 ? nLines.length * 3.8 + 0.8 : 0) +
        2.2;
      return { slotLabel, tLines, nLines, h };
    });

    const detailsTotalH = measuredDetails.length > 0
      ? measuredDetails.reduce((s, d) => s + d.h, 0)
      : (cleanActs.length === 0 ? 9 : 2);

    const hotelBlockH = row.hotelName ? 11.5 : 2;
    const textTotalH = 6 + headlineLines.length * 5.6 + 5 + detailsTotalH + hotelBlockH;
    const blockH = hasPhoto
      ? Math.max(photoH + (realPhotoEntry.caption ? 6.5 : 2), textTotalH)
      : Math.max(26, textTotalH);

    // Ensure full editorial spread fits cleanly on current page
    const isFirstOnPage = y <= topStartY + 18;
    const dividerSpace = isFirstOnPage ? 0 : 7;
    if (y + dividerSpace + blockH > maxContentY) {
      y = addGalleryPage();
    } else if (i > 0 && y > topStartY + 2) {
      doc.setDrawColor(...COLORS.hairline);
      doc.setLineWidth(0.22);
      doc.line(margin, y, margin + contentW, y);
      y += 7;
    }

    if (hasPhoto) {
      // Alternating Left / Right Asymmetric Magazine Photo Spread!
      const photoOnLeft = photoSpreadCounter % 2 === 0;
      photoSpreadCounter += 1;

      const photoX = photoOnLeft ? margin : margin + contentW - photoW;
      const textX = photoOnLeft ? margin + photoW + colGap : margin;

      // Crisp sharp-edged real photograph (NO rounded frame, NO border box)
      doc.addImage(
        realPhotoEntry.asset.dataUrl,
        realPhotoEntry.asset.format,
        photoX,
        y,
        photoW,
        photoH
      );

      // Quiet italicized editorial caption directly beneath photograph
      if (realPhotoEntry.caption) {
        doc.setFont('times', 'italic');
        doc.setFontSize(7.0);
        doc.setTextColor(...COLORS.subtle);
        const capClip = doc.splitTextToSize(sanitizePdfText(realPhotoEntry.caption), photoW)[0] || '';
        doc.text(capClip, photoX, y + photoH + 3.8);
      }

      // Editorial Copy Column
      let ty = y + 3.2;
      const dayEyebrow = `${t.dayPrefix.toUpperCase()} ${String(row.dayNumber).padStart(2, '0')}  /  ${row.datePretty.toUpperCase()}${row.transportMode === 'flight' ? `  •  ${t.domesticFlightLabel.toUpperCase()}` : ''}`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...COLORS.primary);
      const eyebrowClip = doc.splitTextToSize(sanitizePdfText(dayEyebrow), textW - 8)[0] || dayEyebrow;
      drawTrackedText(doc, eyebrowClip, textX, ty, 0.4);
      ty += 6.2;

      // Serene Serif Headline
      doc.setFont('times', 'normal');
      doc.setFontSize(13.5);
      doc.setTextColor(...COLORS.ink);
      doc.text(headlineLines, textX, ty);
      ty += headlineLines.length * 5.6 + 1.5;

      // Tiny minimalist crimson-gold rule beneath headline
      doc.setFillColor(...COLORS.accent);
      doc.rect(textX, ty, 12, 0.45, 'F');
      ty += 4.8;

      // Activity Details
      if (cleanActs.length === 0) {
        doc.setFont('times', 'italic');
        doc.setFontSize(9.2);
        doc.setTextColor(...COLORS.muted);
        const leisureLines = doc.splitTextToSize(t.leisureDay, textW);
        doc.text(leisureLines, textX, ty);
        ty += leisureLines.length * 4.4 + 2;
      } else {
        measuredDetails.forEach((d) => {
          if (d.slotLabel) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.3);
            doc.setTextColor(...COLORS.muted);
            drawTrackedText(doc, d.slotLabel.toUpperCase(), textX, ty, 0.9);
            ty += 3.8;
          }
          if (d.tLines.length > 0) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.4);
            doc.setTextColor(...COLORS.ink);
            doc.text(d.tLines, textX, ty);
            ty += d.tLines.length * 4.0 + 0.6;
          }
          if (d.nLines.length > 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.0);
            doc.setTextColor(...COLORS.text);
            doc.text(d.nLines, textX, ty);
            ty += d.nLines.length * 3.8 + 0.8;
          }
          ty += 2.0;
        });
      }

      // Quiet Editorial Accommodation Signature (pure typography — ZERO button look!)
      if (row.hotelName) {
        const hotelY = Math.max(ty + 1.5, y + photoH - 6.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(...COLORS.subtle);
        drawTrackedText(doc, t.hotel.toUpperCase(), textX, hotelY, 1.1);

        doc.setFont('times', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...COLORS.ink);
        const hotelStr = sanitizePdfText(
          row.hotelCity && !row.hotelName.toLowerCase().includes(row.hotelCity.toLowerCase())
            ? `${row.hotelName}, ${row.hotelCity}`
            : row.hotelName
        );
        const hClip = doc.splitTextToSize(hotelStr, textW)[0] || hotelStr;
        doc.text(hClip, textX, hotelY + 4.4);
      }
    } else {
      // Serene No-Photo Typographic Day Entry (never uses a fake/generated photo!)
      const gutterW = 24;
      const textX = margin + gutterW + 2;

      doc.setFont('times', 'normal');
      doc.setFontSize(22);
      doc.setTextColor(...COLORS.primary);
      doc.text(String(row.dayNumber).padStart(2, '0'), margin, y + 7.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...COLORS.muted);
      drawTrackedText(doc, t.dayPrefix.toUpperCase(), margin, y + 12.2, 1.0);

      let ty = y + 3;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...COLORS.muted);
      drawTrackedText(
        doc,
        `${row.datePretty.toUpperCase()}${row.transportMode === 'flight' ? `  •  ${t.domesticFlightLabel.toUpperCase()}` : ''}`,
        textX,
        ty,
        0.9
      );
      ty += 6;

      doc.setFont('times', 'normal');
      doc.setFontSize(13.5);
      doc.setTextColor(...COLORS.ink);
      doc.text(headlineLines, textX, ty);
      ty += headlineLines.length * 5.6 + 3.2;

      if (cleanActs.length === 0) {
        doc.setFont('times', 'italic');
        doc.setFontSize(9.2);
        doc.setTextColor(...COLORS.muted);
        doc.text(t.leisureDay, textX, ty);
        ty += 6;
      } else {
        measuredDetails.forEach((d) => {
          if (d.slotLabel) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.3);
            doc.setTextColor(...COLORS.muted);
            drawTrackedText(doc, d.slotLabel.toUpperCase(), textX, ty, 0.9);
            ty += 3.8;
          }
          if (d.tLines.length > 0) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.4);
            doc.setTextColor(...COLORS.ink);
            doc.text(d.tLines, textX, ty);
            ty += d.tLines.length * 4.0 + 0.6;
          }
          if (d.nLines.length > 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.0);
            doc.setTextColor(...COLORS.text);
            doc.text(d.nLines, textX, ty);
            ty += d.nLines.length * 3.8 + 0.8;
          }
          ty += 1.8;
        });
      }

      if (row.hotelName) {
        ty += 2.2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(...COLORS.subtle);
        drawTrackedText(doc, t.hotel.toUpperCase(), textX, ty, 1.0);

        doc.setFont('times', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...COLORS.ink);
        const hotelStr = sanitizePdfText(
          row.hotelCity && !row.hotelName.toLowerCase().includes(row.hotelCity.toLowerCase())
            ? `${row.hotelName}, ${row.hotelCity}`
            : row.hotelName
        );
        doc.text(doc.splitTextToSize(hotelStr, textW)[0] || hotelStr, textX, ty + 4.4);
      }
    }

    y += blockH + 5;
  }

  // =========================================================================
  // CLOSING SPREAD: FLIGHTS, INCLUSIONS / EXCLUSIONS & TWILIGHT COAST BANNER
  // =========================================================================
  // Minimalist Editorial Flights Table (hairline typography — no heavy boxes)
  if (model.flights.length > 0) {
    const flightsEstH = 26 + model.flights.length * 10;
    y = ensureSpace(y + 4, flightsEstH);
    y = drawEditorialSectionHeader(doc, t.eyebrowFlights, t.flightsTitle, y, margin, contentW);

    const colW = [30, 48, 34, contentW - 112];
    const headers = [t.flightDate, t.flightRoute, t.flightNo, t.flightDetails];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLORS.muted);
    let cx = margin;
    headers.forEach((h, idx) => {
      drawTrackedText(doc, h.toUpperCase(), cx, y, 0.9);
      cx += colW[idx];
    });

    doc.setDrawColor(...COLORS.ink);
    doc.setLineWidth(0.35);
    doc.line(margin, y + 2.5, margin + contentW, y + 2.5);
    y += 7.5;

    model.flights.forEach((flight) => {
      doc.setFont('times', 'bold');
      doc.setFontSize(9.2);
      const routeLines = doc.splitTextToSize(sanitizePdfText(flight.route), colW[1] - 4);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      const noLines = doc.splitTextToSize(sanitizePdfText(flight.flightNo), colW[2] - 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      const detLines = doc.splitTextToSize(sanitizePdfText(flight.details), colW[3] - 3);
      const maxLines = Math.max(routeLines.length, noLines.length, detLines.length, 1);
      const rowH = Math.max(8, maxLines * 4.2 + 3.5);
      y = ensureSpace(y, rowH + 2);

      let rx = margin;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(...COLORS.muted);
      doc.text(sanitizePdfText(flight.date), rx, y);
      rx += colW[0];

      doc.setFont('times', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(...(flight.isDomestic ? [55, 48, 163] : COLORS.ink));
      doc.text(routeLines, rx, y);
      rx += colW[1];

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.setTextColor(...COLORS.primary);
      doc.text(noLines, rx, y);
      rx += colW[2];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(...COLORS.text);
      doc.text(detLines, rx, y);

      doc.setDrawColor(...COLORS.hairline);
      doc.setLineWidth(0.2);
      doc.line(margin, y + rowH - 4, margin + contentW, y + rowH - 4);
      y += rowH;
    });

    y += 6;
  }

  // Open 2-Column Editorial Inclusions & Exclusions (no heavy boxes!)
  const hasInc = model.inclusions.length > 0;
  const hasExc = model.exclusions.length > 0;
  if (hasInc || hasExc) {
    const colGap = 12;
    const colW = hasInc && hasExc ? (contentW - colGap) / 2 : contentW;

    const measureCol = (items) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      const wrapped = items.map((item) => doc.splitTextToSize(item, colW - 6));
      const h = 16 + wrapped.reduce((sum, lines) => sum + lines.length * 4.1 + 2.2, 0);
      return { wrapped, h };
    };

    const incM = hasInc ? measureCol(model.inclusions) : null;
    const excM = hasExc ? measureCol(model.exclusions) : null;
    const secH = Math.max(incM?.h || 0, excM?.h || 0);

    y = ensureSpace(y + 2, Math.min(secH + 20, 220));
    y = drawEditorialSectionHeader(doc, t.eyebrowDetails, t.detailsSectionTitle, y, margin, contentW);

    const drawEditorialList = (x, heading, wrappedItems, accentColor) => {
      doc.setFont('times', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(...COLORS.ink);
      doc.text(sanitizePdfText(heading), x, y);

      doc.setFillColor(...accentColor);
      doc.rect(x, y + 2.8, 14, 0.5, 'F');

      let ly = y + 9.2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      doc.setTextColor(...COLORS.text);

      wrappedItems.forEach((lines) => {
        doc.setFillColor(...accentColor);
        doc.circle(x + 1.2, ly - 1.1, 0.7, 'F');
        doc.text(lines, x + 4.8, ly);
        ly += lines.length * 4.1 + 2.2;
      });
    };

    if (secH <= 185) {
      if (hasInc) drawEditorialList(margin, t.includedTitle, incM.wrapped, COLORS.emeraldInk);
      if (hasExc) {
        drawEditorialList(
          hasInc ? margin + colW + colGap : margin,
          t.excludedTitle,
          excM.wrapped,
          COLORS.primary
        );
      }
      y += secH + 6;
    } else {
      // Page-safe stacked fallback for very long lists
      const renderLong = (heading, items, accentColor) => {
        y = ensureSpace(y, 20);
        doc.setFont('times', 'normal');
        doc.setFontSize(12);
        doc.setTextColor(...COLORS.ink);
        doc.text(sanitizePdfText(heading), margin, y);
        doc.setFillColor(...accentColor);
        doc.rect(margin, y + 2.8, 14, 0.5, 'F');
        y += 9;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(...COLORS.text);
        items.forEach((item) => {
          const lines = doc.splitTextToSize(item, contentW - 8);
          const h = lines.length * 4.1 + 2.2;
          y = ensureSpace(y, h);
          doc.setFillColor(...accentColor);
          doc.circle(margin + 1.2, y - 1.1, 0.7, 'F');
          doc.text(lines, margin + 4.8, y);
          y += h;
        });
        y += 5;
      };
      if (hasInc) renderLong(t.includedTitle, model.inclusions, COLORS.emeraldInk);
      if (hasExc) renderLong(t.excludedTitle, model.exclusions, COLORS.primary);
    }
  }

  // Closing Photographic Twilight Lagoon Banner + QR Code
  const bannerH = 54;
  y = ensureSpace(y + 4, bannerH + 4);

  if (assets.closing) {
    doc.addImage(assets.closing.dataUrl, assets.closing.format, margin, y, contentW, bannerH);
  } else {
    doc.setFillColor(...COLORS.secondary);
    doc.rect(margin, y, contentW, bannerH, 'F');
  }

  const showQr = Boolean(settings.includeQrCode && shareUrl && assets.qr);
  const textAreaW = showQr ? contentW - 52 : contentW - 20;
  const padL = margin + 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.accent);
  drawTrackedText(doc, AGENCY_INFO.name.toUpperCase(), padL, y + 11, 1.8);

  doc.setFont('times', 'italic');
  doc.setFontSize(12.5);
  doc.setTextColor(...COLORS.white);
  const closingLines = doc.splitTextToSize(t.closingQuote, textAreaW).slice(0, 2);
  doc.text(closingLines, padL, y + 19.5);

  const infoY = y + 34.5;
  doc.setDrawColor(...COLORS.accent);
  doc.setLineWidth(0.25);
  doc.line(padL, infoY - 3.5, padL + 22, infoY - 3.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...COLORS.white);
  doc.text(`${AGENCY_INFO.director}   •   ${AGENCY_INFO.address}`, padL, infoY + 1.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(228, 220, 210);
  doc.text(`${AGENCY_INFO.phone}   •   `, padL, infoY + 6.8);
  const phoneW = doc.getTextWidth(`${AGENCY_INFO.phone}   •   `);
  doc.setTextColor(...COLORS.accent);
  doc.textWithLink(AGENCY_INFO.email, padL + phoneW, infoY + 6.8, {
    url: `mailto:${AGENCY_INFO.email}`,
  });

  if (showQr) {
    const qrSize = 27;
    const qrX = margin + contentW - qrSize - 10;
    const qrY = y + 9.5;

    doc.setFillColor(...COLORS.white);
    doc.rect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3, 'F');
    doc.addImage(assets.qr.dataUrl, assets.qr.format, qrX, qrY, qrSize, qrSize);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(...COLORS.accent);
    drawTrackedText(doc, t.qrScanLabel, qrX + qrSize / 2, qrY + qrSize + 5.8, 0.45, {
      align: 'center',
    });

    if (shareUrl) {
      doc.link(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 9, { url: shareUrl });
    }
  }

  stampBrochureRunningChrome(doc, model);
}

// ---------------------------------------------------------------------------
// TEMPLATE 2: CLASSIC REISEPLANUNG (Compact 4-Column A4 Executive Table)
// ---------------------------------------------------------------------------
function drawClassicSectionHeading(doc, title, y, margin, contentW) {
  doc.setFont('times', 'normal');
  doc.setFontSize(13.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(sanitizePdfText(title), margin, y + 4.8);
  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 7.2, margin + contentW, y + 7.2);
  return y + 11;
}

function stampClassicChrome(doc, model, logoAsset) {
  const totalPages = doc.getNumberOfPages();
  const pageW = 210;
  const pageH = 297;
  const margin = 14;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (p > 1) {
      doc.setFillColor(...COLORS.cream);
      doc.rect(0, 0, pageW, 14, 'F');
      doc.setDrawColor(...COLORS.borderWarm);
      doc.setLineWidth(0.28);
      doc.line(0, 14, pageW, 14);

      if (logoAsset) {
        const logoH = 8.5;
        const logoW = logoH * (logoAsset.width / logoAsset.height);
        doc.addImage(logoAsset.dataUrl, logoAsset.format, margin, 2.8, logoW, logoH);
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...COLORS.primary);
        doc.text(AGENCY_INFO.name, margin, 8.8);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.muted);
      const headerParts = [model.title];
      if (model.clientName && model.clientName.toLowerCase() !== model.title.toLowerCase()) {
        headerParts.push(model.clientName);
      }
      doc.text(sanitizePdfText(headerParts.join('  •  ')).slice(0, 62), pageW - margin, 8.8, {
        align: 'right',
      });
    }

    const footerY = pageH - 13;
    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.28);
    doc.line(margin, footerY - 3, pageW - margin, footerY - 3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.primary);
    doc.text(AGENCY_INFO.name, margin, footerY + 1.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      `${AGENCY_INFO.phone}  •  ${AGENCY_INFO.email}  •  ${AGENCY_INFO.websiteDisplay}`,
      margin,
      footerY + 5.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(model.t.pageOfClassic(p, totalPages), pageW - margin, footerY + 3.5, {
      align: 'right',
    });
  }
}

async function renderClassicTemplate(doc, model, assets, shareUrl) {
  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;
  const topContinueY = 20;
  const maxContentY = pageH - 21;

  const ensureSpace = (currentY, neededH) => {
    if (currentY + neededH > maxContentY) {
      doc.addPage();
      return topContinueY;
    }
    return currentY;
  };

  const { t, settings } = model;

  // Top crimson-gold letterhead bar
  doc.setFillColor(...COLORS.primary);
  doc.rect(0, 0, pageW, 3.0, 'F');
  doc.setFillColor(...COLORS.accent);
  doc.rect(0, 3.0, pageW, 0.8, 'F');

  let y = 11;

  if (assets.logo) {
    const logoH = 14;
    const logoW = logoH * (assets.logo.width / assets.logo.height);
    doc.addImage(assets.logo.dataUrl, assets.logo.format, pageW - margin - logoW, y - 1, logoW, logoH);
  }

  doc.setFont('times', 'normal');
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.ink);
  doc.text(t.docTitleClassic, margin, y + 6.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.primary);
  drawTrackedText(doc, AGENCY_INFO.name.toUpperCase(), margin, y + 12.4, 1.0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(`${AGENCY_INFO.address}  •  ${AGENCY_INFO.phone}`, margin, y + 16.6);

  y += 21;

  // Client & Trip Metadata Summary Grid (2-column client info + meal/duration summary, no drivers)
  const leftColX = margin + 5;
  const midColX = margin + contentW * 0.64;
  const leftColMaxW = midColX - leftColX - 6;
  const rightColMaxW = margin + contentW - midColX - 5;

  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  const classicTitleLines = doc.splitTextToSize(model.title, leftColMaxW).slice(0, 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const clientLabelStr = `${t.client}:`;
  const datesLabelStr = `${t.dates}:`;
  const labelW = Math.max(doc.getTextWidth(clientLabelStr), doc.getTextWidth(datesLabelStr)) + 2.5;
  const valueMaxW = Math.max(30, leftColMaxW - labelW);

  const clientValLines = doc
    .splitTextToSize(`${model.clientName}  •  ${model.guestLabel}`, valueMaxW)
    .slice(0, 2);
  const datesValLines = doc
    .splitTextToSize(`${model.dateRangeText}  •  ${model.durationText}`, valueMaxW)
    .slice(0, 2);

  const leftContentH =
    6 +
    classicTitleLines.length * 4.6 +
    2 +
    clientValLines.length * 4 +
    1.8 +
    datesValLines.length * 4 +
    4;
  const metaH = Math.max(24, leftContentH);

  doc.setFillColor(...COLORS.cream);
  doc.rect(margin, y, contentW, metaH, 'F');

  let ly = y + 6.5;
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.ink);
  doc.text(classicTitleLines, leftColX, ly);
  ly += classicTitleLines.length * 4.6 + 1.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(clientLabelStr, leftColX, ly);
  doc.setTextColor(...COLORS.ink);
  doc.text(clientValLines, leftColX + labelW, ly);
  ly += clientValLines.length * 4 + 1.6;

  doc.setTextColor(...COLORS.muted);
  doc.text(datesLabelStr, leftColX, ly);
  doc.setTextColor(...COLORS.ink);
  doc.text(datesValLines, leftColX + labelW, ly);

  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.25);
  doc.line(midColX - 4, y + 4, midColX - 4, y + metaH - 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.muted);
  doc.text(t.mealPlan.toUpperCase(), midColX, y + 6.8);
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(doc.splitTextToSize(model.mealPlan, rightColMaxW).slice(0, 1), midColX, y + 11.3);

  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.muted);
  doc.text(t.duration.toUpperCase(), midColX, y + 16.8);
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.ink);
  const rightMetaSub = model.uniqueHotels.length > 0
    ? `${model.durationText}  •  ${model.uniqueHotels.length} ${t.hotels}`
    : model.durationText;
  doc.text(doc.splitTextToSize(rightMetaSub, rightColMaxW).slice(0, 1), midColX, y + 21.3);

  y += metaH + 5;

  if (model.customMessage) {
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(model.customMessage, contentW - 10);
    const h = lines.length * 4.2 + 6;
    doc.setFillColor(...COLORS.cream);
    doc.rect(margin, y, contentW, h, 'F');
    doc.setTextColor(...COLORS.ink);
    doc.text(lines, margin + 5, y + 5.2);
    y += h + 5;
  }

  // 4-Column Multi-Page Table (no driver column)
  const cols = [
    { key: 'day', label: t.dayPrefix, w: 13 },
    { key: 'date', label: t.dateCol, w: 26 },
    { key: 'act', label: t.activities, w: contentW - 13 - 26 - 52 },
    { key: 'hotel', label: t.hotels, w: 52 },
  ];

  const drawTableHeader = (hy) => {
    const h = 8.2;
    doc.setFillColor(...COLORS.primary);
    doc.rect(margin, hy, contentW, h, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.white);
    let x = margin;
    cols.forEach((c) => {
      doc.text(sanitizePdfText(c.label).toUpperCase(), x + 2.8, hy + 5.4);
      x += c.w;
    });
    return hy + h;
  };

  y = drawTableHeader(y);

  for (let i = 0; i < model.itineraryRows.length; i++) {
    const row = model.itineraryRows[i];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const actLines = [];
    const cleanItems = (row.activityItems || [])
      .map((act) => ({
        ...act,
        cleanTitle: sanitizePdfText(act.title),
        cleanNotes: sanitizePdfText(act.notes),
      }))
      .filter((act) => Boolean(act.cleanTitle));

    if (row.transportMode === 'flight') {
      actLines.push(`[${t.domesticFlightLabel}]`);
    }
    if (cleanItems.length > 0) {
      cleanItems.forEach((act) => {
        const slot = act.timeSlot ? `[${t.timeSlots[act.timeSlot] || act.timeSlot}] ` : '';
        const bullet = cleanItems.length > 1 ? '• ' : '';
        const wrapped = doc.splitTextToSize(`${bullet}${slot}${act.cleanTitle}`, cols[2].w - 5.5);
        actLines.push(...wrapped);
        if (act.cleanNotes) {
          const noteWrapped = doc.splitTextToSize(`  ${act.cleanNotes}`, cols[2].w - 6);
          actLines.push(...noteWrapped);
        }
      });
    } else if (sanitizePdfText(row.activityText)) {
      actLines.push(...doc.splitTextToSize(sanitizePdfText(row.activityText), cols[2].w - 5.5));
    } else {
      actLines.push(t.leisureDay);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const hotelLines = doc.splitTextToSize(sanitizePdfText(row.hotelName || '—'), cols[3].w - 5);

    const maxLines = Math.max(actLines.length, hotelLines.length, 1);
    const rowH = Math.max(8.2, maxLines * 3.85 + 4);

    if (y + rowH > maxContentY) {
      doc.addPage();
      y = topContinueY;
      y = drawTableHeader(y);
    }

    doc.setFillColor(...(i % 2 === 0 ? COLORS.white : COLORS.cream));
    doc.rect(margin, y, contentW, rowH, 'F');
    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowH, margin + contentW, y + rowH);

    let x = margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(String(row.dayNumber), x + 3.2, y + 5.2);
    x += cols[0].w;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.text);
    doc.text(sanitizePdfText(row.dateNumeric || '—'), x + 2.5, y + 5.2);
    x += cols[1].w;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.ink);
    doc.text(actLines, x + 2.5, y + 5.2);
    x += cols[2].w;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(...COLORS.primary);
    doc.text(hotelLines, x + 2.5, y + 5.2);

    y += rowH;
  }

  y += 5;

  // Solid crimson meal plan & price bar
  const bannerH = 14.5;
  y = ensureSpace(y, bannerH + 4);
  doc.setFillColor(...COLORS.primary);
  doc.rect(margin, y, contentW, bannerH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(...COLORS.white);
  doc.text(model.mealPlan, margin + 6, y + 9.2);

  if (settings.showPrice) {
    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    const priceW = doc.getTextWidth(model.priceFormatted);
    doc.setTextColor(...COLORS.goldBright);
    doc.text(model.priceFormatted, margin + contentW - 6, y + 9.4, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(245, 232, 224);
    doc.text(`${t.priceDescription}: `, margin + contentW - 6 - priceW - 1.5, y + 9.1, {
      align: 'right',
    });
  }

  y += bannerH + 7;

  // Flights Table
  if (model.flights.length > 0) {
    y = ensureSpace(y, 18 + model.flights.length * 9);
    y = drawClassicSectionHeading(doc, t.flightsTitle, y, margin, contentW);

    const fCols = [30, 52, 36, contentW - 118];
    const fHeaders = [t.flightDate, t.flightRoute, t.flightNo, t.flightDetails];
    doc.setFillColor(...COLORS.slateHeader);
    doc.rect(margin, y, contentW, 7.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.white);
    let fx = margin;
    fHeaders.forEach((h, i) => {
      doc.text(sanitizePdfText(h).toUpperCase(), fx + 3, y + 5.1);
      fx += fCols[i];
    });
    y += 7.8;

    model.flights.forEach((fl, idx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const routeLines = doc.splitTextToSize(sanitizePdfText(fl.route), fCols[1] - 6);
      const noLines = doc.splitTextToSize(sanitizePdfText(fl.flightNo), fCols[2] - 6);
      doc.setFont('helvetica', 'normal');
      const detLines = doc.splitTextToSize(sanitizePdfText(fl.details), fCols[3] - 6);
      const maxLines = Math.max(routeLines.length, noLines.length, detLines.length, 1);
      const rH = Math.max(8, maxLines * 4 + 4);
      y = ensureSpace(y, rH + 2);
      doc.setFillColor(...(fl.isDomestic ? [238, 242, 255] : (idx % 2 === 0 ? COLORS.white : COLORS.cream)));
      doc.rect(margin, y, contentW, rH, 'F');
      doc.setDrawColor(...COLORS.hairline);
      doc.line(margin, y + rH, margin + contentW, y + rH);

      let rx = margin;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...COLORS.text);
      doc.text(sanitizePdfText(fl.date), rx + 3, y + 5.2);
      rx += fCols[0];
      doc.setTextColor(...(fl.isDomestic ? [55, 48, 163] : COLORS.ink));
      doc.text(routeLines, rx + 3, y + 5.2);
      rx += fCols[1];
      doc.setTextColor(...COLORS.primary);
      doc.text(noLines, rx + 3, y + 5.2);
      rx += fCols[2];
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLORS.text);
      doc.text(detLines, rx + 3, y + 5.2);
      y += rH;
    });
    y += 7;
  }

  // Inclusions & Exclusions (solid contrasting header bars)
  const hasInc = model.inclusions.length > 0;
  const hasExc = model.exclusions.length > 0;
  if (hasInc || hasExc) {
    const gap = 5;
    const colW = hasInc && hasExc ? (contentW - gap) / 2 : contentW;
    const measureBox = (items) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const wrapped = items.map((item) => doc.splitTextToSize(item, colW - 14));
      const h = 15 + wrapped.reduce((s, l) => s + l.length * 3.9 + 1.8, 0) + 4;
      return { wrapped, h };
    };
    const incM = hasInc ? measureBox(model.inclusions) : null;
    const excM = hasExc ? measureBox(model.exclusions) : null;
    const boxH = Math.max(incM?.h || 0, excM?.h || 0);

    if (boxH <= 210) {
      y = ensureSpace(y, boxH + 4);
      const drawBox = (x, title, wrapped, headerColor) => {
        doc.setFillColor(...COLORS.white);
        doc.setDrawColor(...COLORS.hairline);
        doc.setLineWidth(0.28);
        doc.rect(x, y, colW, boxH, 'FD');

        doc.setFillColor(...headerColor);
        doc.rect(x, y, colW, 8.8, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(...COLORS.white);
        doc.text(sanitizePdfText(title), x + 4.5, y + 5.8);

        let by = y + 13.8;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...COLORS.text);
        wrapped.forEach((lines) => {
          doc.setFillColor(...headerColor);
          doc.circle(x + 5.8, by - 1.1, 0.75, 'F');
          doc.text(lines, x + 8.8, by);
          by += lines.length * 3.9 + 1.8;
        });
      };

      if (hasInc) drawBox(margin, t.includedTitle, incM.wrapped, COLORS.emeraldInk);
      if (hasExc) {
        drawBox(hasInc ? margin + colW + gap : margin, t.excludedTitle, excM.wrapped, COLORS.primary);
      }
      y += boxH + 7;
    }
  }

  // Closing Solid Mahogany QR & Contact Strip
  const showQr = Boolean(settings.includeQrCode && shareUrl && assets.qr);
  const cH = showQr ? 32 : 22;
  y = ensureSpace(y, cH + 4);
  doc.setFillColor(...COLORS.secondary);
  doc.rect(margin, y, contentW, cH, 'F');

  const lp = margin + 7;
  if (showQr) {
    const qSize = 23;
    const qX = margin + contentW - qSize - 5.5;
    const qY = y + (cH - qSize) / 2;
    doc.setFillColor(...COLORS.white);
    doc.rect(qX - 1.2, qY - 1.2, qSize + 2.4, qSize + 2.4, 'F');
    doc.addImage(assets.qr.dataUrl, assets.qr.format, qX, qY, qSize, qSize);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.accent);
    doc.text(t.qrTitle.toUpperCase(), lp, y + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(236, 229, 222);
    doc.text(doc.splitTextToSize(t.qrSubtitle, qX - lp - 8).slice(0, 2), lp, y + 12.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.accent);
    doc.textWithLink(`${t.qrOpenLink}  ->`, lp, y + 22, { url: shareUrl });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(210, 198, 190);
    doc.text(`${AGENCY_INFO.name}  •  ${AGENCY_INFO.phone}  •  ${AGENCY_INFO.email}`, lp, y + 28);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.accent);
    doc.text(t.contactTitle.toUpperCase(), lp, y + 7);
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.white);
    doc.text(`${AGENCY_INFO.name} — ${AGENCY_INFO.director}`, lp, y + 12.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(225, 215, 208);
    doc.text(`${AGENCY_INFO.address}  •  ${AGENCY_INFO.phone}  •  ${AGENCY_INFO.email}`, lp, y + 17.8);
  }

  stampClassicChrome(doc, model, assets.logo);
}

// ---------------------------------------------------------------------------
// Public Entry Points
// ---------------------------------------------------------------------------
export async function generateClientTripPdf({
  trip,
  shareUrl = '',
  options = {},
}) {
  if (!trip) {
    throw new Error('Trip data is required to generate client PDF');
  }

  const model = prepareTripPdfModel({ trip, options });
  const { settings } = model;
  const isBrochure = settings.template !== 'classic';

  // 1. Load brand editorial visuals (generated HD photos ONLY for Cover, Intro Spread, Closing Banner)
  //    AND resolve REAL authentic activity/place/hotel photography for itinerary days!
  const [logoAsset, coverAsset, wildernessAsset, closingAsset, qrAsset, realDayPhotoMap] =
    await Promise.all([
      !isBrochure
        ? loadImageAsset(EDITORIAL_ASSETS.logo, { format: 'PNG', maxWidth: 420, maxHeight: 200 })
        : Promise.resolve(null),
      isBrochure ? buildFullBleedCoverAsset(EDITORIAL_ASSETS.cover) : Promise.resolve(null),
      isBrochure
        ? loadImageAsset(EDITORIAL_ASSETS.wilderness, {
            format: 'JPEG',
            quality: 0.89,
            maxWidth: 1200,
            coverAspect: 174 / 74,
            focusY: 0.42,
          })
        : Promise.resolve(null),
      isBrochure ? buildClosingBannerAsset(EDITORIAL_ASSETS.closing) : Promise.resolve(null),
      settings.includeQrCode && shareUrl ? buildQrCodeAsset(shareUrl) : Promise.resolve(null),
      isBrochure ? resolveRealItineraryDayPhotos(model.itineraryRows) : Promise.resolve(new Map()),
    ]);

  // 2. Load & crop each itinerary day's REAL photo (activity / place / permanent hotel photo)
  const dayPhotos = {};
  if (isBrochure && realDayPhotoMap && realDayPhotoMap.size > 0) {
    const entries = Array.from(realDayPhotoMap.entries());
    await Promise.all(
      entries.map(async ([dayIdx, meta]) => {
        if (!meta?.url) return;
        const asset = await loadImageAsset(meta.url, {
          format: 'JPEG',
          quality: 0.87,
          maxWidth: 720,
          coverAspect: 80 / 54,
        });
        if (asset) {
          dayPhotos[dayIdx] = {
            asset,
            caption: meta.caption || '',
            source: meta.source || '',
          };
        }
      })
    );
  }

  const routeMapAsset = isBrochure && settings.includeMap
    ? renderMadagascarRouteMapAsset(model.itineraryRows, trip?.flights?.domestic || [])
    : null;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: `${model.title} — ${AGENCY_INFO.name}`,
    subject: model.t.docTitleBrochure,
    author: `${AGENCY_INFO.name} (${AGENCY_INFO.director})`,
    creator: AGENCY_INFO.name,
  });

  const assets = {
    logo: logoAsset,
    cover: coverAsset,
    wilderness: wildernessAsset,
    closing: closingAsset,
    qr: qrAsset,
    routeMap: routeMapAsset,
    dayPhotos,
  };

  if (isBrochure) {
    await renderBrochureTemplate(doc, model, assets, shareUrl);
  } else {
    await renderClassicTemplate(doc, model, assets, shareUrl);
  }

  const fileName = buildClientPdfFileName(trip, settings);
  const blob = doc.output('blob');
  const blobUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(blob)
    : '';
  const file = typeof File !== 'undefined'
    ? new File([blob], fileName, { type: 'application/pdf' })
    : null;

  return {
    doc,
    blob,
    blobUrl,
    file,
    fileName,
    pageCount: doc.getNumberOfPages(),
  };
}

export async function downloadClientTripPdf(params) {
  const result = await generateClientTripPdf(params);
  result.doc.save(result.fileName);
  if (result.blobUrl && typeof URL !== 'undefined') {
    setTimeout(() => URL.revokeObjectURL(result.blobUrl), 15000);
  }
  return result;
}
