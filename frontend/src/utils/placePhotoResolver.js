import { resolveStoredHotelPhotoUrl } from './hotelPhoto';

/**
 * Real-Only Activity & Place Photo Resolver for Itinerary Days.
 *
 * Strict rule: NEVER returns AI-generated or generic stock imagery for itinerary days.
 * Searches authentic photography of the exact Madagascar activity, landmark, or destination
 * via Wikipedia + Wikimedia Commons (CORS-enabled, real geotagged & named photography),
 * with permanent real hotel photography as a clean real-photo fallback.
 */

const WIKIMEDIA_USER_AGENT = 'UrlaubAufMadagaskarAtelier/1.0';

// Session-scoped cache so toggling PDF options in ShareTripModal stays instant
const searchCache = new Map();

// Reject maps, flags, diagrams, logos, historical portraits, galleries, and non-Madagascar homonyms
const REJECT_TITLE_PATTERN =
  /\b(map|carte|karte|flag|drapeau|blason|coat of arms|coa|logo|icon|symbol|diagram|chart|graph|locator|location|district|region|commune|province|blank|outline|stamp|timbre|coin|monnaie|banknote|signature|portrait|bust|statue|paris|france|london|england|italy|spain|germany|canada|quebec|florida|texas|california|algeria|tunisia|belgium|switzerland|18\d\d|19[0-4]\d|eglise saint-augustin|église saint-augustin|street stall|air madagascar office|fondation h|sign|plaque|billboard|airport terminal interior|screenshot)\b/i;

const SCENIC_BOOST_PATTERN =
  /\b(madagascar|baobab|isalo|ranomafana|andasibe|tsingy|nosy|ifaty|sarondrano|anakao|tulear|toliara|morondava|antsirabe|antananarivo|ambositra|sahambavy|anja|kirindy|ankarana|diego|sainte-marie|saint-augustin|staugustin|lemur|indri|chameleon|cameleon|sunset|sunrise|beach|plage|lagoon|lagon|bay|baie|ocean|canyon|waterfall|cascade|forest|foret|rainforest|park|parc|lodge|landscape|panorama|view|pirogue|boat|lake|lac|river|riviere|mountain|montagne|reef|island|ile|coast|cote)\b/i;

// Curated canonical Wikipedia/Commons search terms for well-known Madagascar highlights & landmarks
const KNOWN_MADAGASCAR_LANDMARKS = [
  { match: /\b(baobab|avenue of the baobabs|all[eé]e des baobabs|baobaballee)\b/i, query: 'Avenue of the Baobabs Madagascar', label: 'Avenue of the Baobabs' },
  { match: /\b(tsingy|bemaraha|bekopaka)\b/i, query: 'Tsingy de Bemaraha Madagascar', label: 'Tsingy de Bemaraha' },
  { match: /\b(isalo|ranohira|piscine naturelle|fen[eê]tre de l'isalo|fenster des isalo|canyon des makis)\b/i, query: 'Isalo National Park Madagascar', label: 'Isalo National Park' },
  { match: /\b(ranomafana)\b/i, query: 'Ranomafana National Park Madagascar', label: 'Ranomafana National Park' },
  { match: /\b(anja|katta|ring-tailed lemur|maki)\b/i, query: 'Anja Community Reserve Madagascar', label: 'Anja Reserve' },
  { match: /\b(andasibe|perinet|mantadia|indri|vakona)\b/i, query: 'Andasibe-Mantadia National Park Madagascar', label: 'Andasibe-Mantadia' },
  { match: /\b(kirindy)\b/i, query: 'Kirindy Forest Madagascar', label: 'Kirindy Forest' },
  { match: /\b(nosy be|nosy-be|nosy komba|nosy tanikely|nosy iranja|lokobe)\b/i, query: 'Nosy Be Madagascar', label: 'Nosy Be' },
  { match: /\b(sainte[\s-]marie|nosy boraha|ile aux nattes)\b/i, query: 'Ile Sainte-Marie Madagascar', label: 'Île Sainte-Marie' },
  { match: /\b(ifaty|mangily|spiny forest|reniala)\b/i, query: 'Ifaty Madagascar', label: 'Ifaty' },
  { match: /\b(sarondrano)\b/i, query: 'Sarondrano Madagascar', label: 'Sarondrano' },
  { match: /\b(saint[\s-]augustin|st[\s.]*augustin|anakao)\b/i, query: 'Anakao Tulear Madagascar', label: 'Southwest Coast, Madagascar' },
  { match: /\b(tulear|tul[eé]ar|toliara)\b/i, query: 'Toliara Madagascar', label: 'Toliara' },
  { match: /\b(antsirabe|pousse-pousse|tritriva|andraikiba)\b/i, query: 'Antsirabe Madagascar', label: 'Antsirabe' },
  { match: /\b(ambositra|zafimaniry)\b/i, query: 'Ambositra Madagascar', label: 'Ambositra' },
  { match: /\b(sahambavy|tea plantation|teeplantage)\b/i, query: 'Sahambavy Madagascar', label: 'Sahambavy' },
  { match: /\b(ambalavao|antaimoro)\b/i, query: 'Ambalavao Madagascar', label: 'Ambalavao' },
  { match: /\b(fianarantsoa)\b/i, query: 'Fianarantsoa Madagascar', label: 'Fianarantsoa' },
  { match: /\b(morondava)\b/i, query: 'Morondava Madagascar', label: 'Morondava' },
  { match: /\b(ankarana)\b/i, query: 'Ankarana Reserve Madagascar', label: 'Ankarana Reserve' },
  { match: /\b(amber mountain|montagne d'ambre|diego suarez|antsiranana|ramena|emerald sea|mer d'emeraude)\b/i, query: 'Antsiranana Madagascar', label: 'Diego Suarez' },
  { match: /\b(rova|queen'?s palace|ambohimanga)\b/i, query: 'Rova of Antananarivo Madagascar', label: 'Antananarivo' },
  { match: /\b(antananarivo|tana|ivato)\b/i, query: 'Antananarivo Madagascar', label: 'Antananarivo' },
  { match: /\b(fort[\s-]dauphin|tolagnaro|berenty)\b/i, query: 'Tolagnaro Madagascar', label: 'Fort-Dauphin' },
  { match: /\b(masoala|maroantsetra)\b/i, query: 'Masoala National Park Madagascar', label: 'Masoala National Park' },
  { match: /\b(pangalanes|mananjary|manakara|akanin'?ny nofy)\b/i, query: 'Canal des Pangalanes Madagascar', label: 'Canal des Pangalanes' },
  { match: /\b(whale|baleine|walbeobachtung)\b/i, query: 'Humpback whale Madagascar', label: 'Madagascar Coast' },
  { match: /\b(lemur|lemuren)\b/i, query: 'Lemur Madagascar', label: 'Madagascar Wildlife' },
];

function isAcceptableWikimediaImage(title = '', info = null, targetHint = '') {
  if (!info || !title) return false;
  if (info.mime !== 'image/jpeg') return false;
  const w = Number(info.width) || 0;
  const h = Number(info.height) || 0;
  if (w < 550 || h < 320) return false;
  // Require horizontal / near-landscape orientation for editorial framing
  const aspect = w / h;
  if (aspect < 1.1 || aspect > 2.8) return false;
  if (REJECT_TITLE_PATTERN.test(title)) return false;

  // Guard against unrelated foreign homonyms unless title clearly references Madagascar or the landmark
  const cleanTitle = title.toLowerCase();
  const cleanHint = targetHint.toLowerCase();
  if (
    cleanHint &&
    cleanHint.includes('saint') &&
    !cleanTitle.includes('madagascar') &&
    !cleanTitle.includes('staugustin') &&
    !cleanTitle.includes('toliara') &&
    !cleanTitle.includes('tulear')
  ) {
    return false;
  }

  return true;
}

function scorePhotoCandidate(title = '', info = null) {
  let score = 0;
  const t = title.toLowerCase();
  if (SCENIC_BOOST_PATTERN.test(t)) score += 25;
  if (t.includes('madagascar')) score += 15;
  if (/\b(sunset|sunrise|beach|lagoon|baobab|canyon|waterfall|park|landscape|panorama|lemur|forest|bay|coast)\b/i.test(t)) {
    score += 20;
  }
  const w = Number(info?.width) || 0;
  const h = Number(info?.height) || 0;
  if (w >= 1000) score += 10;
  const aspect = h > 0 ? w / h : 1;
  // Ideal editorial 3:2 to 16:10 ratio gets top score
  if (aspect >= 1.3 && aspect <= 1.85) score += 15;
  return score;
}

function normalizeWikimediaThumbUrl(info) {
  if (!info) return '';
  const url = info.thumburl || info.url || '';
  if (!url) return '';
  // Strip tracking query strings for cleaner caching
  return url.split('?')[0];
}

async function fetchJsonSafe(url, timeoutMs = 5000, attempt = 0) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      signal: controller?.signal,
      headers: typeof window === 'undefined' ? { 'User-Agent': WIKIMEDIA_USER_AGENT } : undefined,
    });
    if (res.status === 429 && attempt < 2) {
      if (timer) clearTimeout(timer);
      await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      return fetchJsonSafe(url, timeoutMs, attempt + 1);
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Searches Wikimedia Commons for authentic high-res JPEG photos matching a query.
 * Returns an array of { url, caption, source } sorted by editorial visual quality.
 */
async function searchWikimediaCommonsPhotos(query) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];
  const cacheKey = `commons:${cleanQuery.toLowerCase()}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const apiUrl =
    'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12' +
    `&gsrsearch=${encodeURIComponent(cleanQuery)}` +
    '&prop=imageinfo&iiprop=url|mime|dimensions&iiurlwidth=960&format=json&origin=*';

  const data = await fetchJsonSafe(apiUrl);
  const pages = Object.values(data?.query?.pages || {});

  const candidates = pages
    .map((p) => ({
      title: p.title || '',
      info: p.imageinfo?.[0] || null,
    }))
    .filter((item) => isAcceptableWikimediaImage(item.title, item.info, cleanQuery))
    .map((item) => ({
      url: normalizeWikimediaThumbUrl(item.info),
      score: scorePhotoCandidate(item.title, item.info),
      title: item.title,
      source: 'wikimedia',
    }))
    .filter((item) => Boolean(item.url))
    .sort((a, b) => b.score - a.score);

  searchCache.set(cacheKey, candidates);
  return candidates;
}

/**
 * Searches Wikimedia Commons for geotagged real photos physically taken near GPS coordinates.
 */
async function searchWikimediaGeotaggedPhotos(lat, lng, radiusMeters = 10000) {
  if (isNaN(lat) || isNaN(lng) || (lat === 0 && lng === 0)) return [];
  const keyLat = Number(lat).toFixed(2);
  const keyLng = Number(lng).toFixed(2);
  const cacheKey = `geo:${keyLat},${keyLng}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const apiUrl =
    'https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggsnamespace=6' +
    `&ggscoord=${lat}|${lng}&ggsradius=${radiusMeters}&ggslimit=12` +
    '&prop=imageinfo&iiprop=url|mime|dimensions&iiurlwidth=960&format=json&origin=*';

  const data = await fetchJsonSafe(apiUrl);
  const pages = Object.values(data?.query?.pages || {});

  const candidates = pages
    .map((p) => ({
      title: p.title || '',
      info: p.imageinfo?.[0] || null,
    }))
    .filter((item) => isAcceptableWikimediaImage(item.title, item.info, 'madagascar'))
    .map((item) => ({
      url: normalizeWikimediaThumbUrl(item.info),
      score: scorePhotoCandidate(item.title, item.info) + 12, // Geotagged precision bonus
      title: item.title,
      source: 'wikimedia-geo',
    }))
    .filter((item) => Boolean(item.url))
    .sort((a, b) => b.score - a.score);

  searchCache.set(cacheKey, candidates);
  return candidates;
}

/**
 * Queries Wikipedia (EN then FR) for the main article photograph of a Madagascar place/park.
 */
async function searchWikipediaLeadPhoto(query, wikiLang = 'en') {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];
  const cacheKey = `wiki-${wikiLang}:${cleanQuery.toLowerCase()}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const apiUrl =
    `https://${wikiLang}.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=4` +
    `&gsrsearch=${encodeURIComponent(cleanQuery)}` +
    '&prop=pageimages&piprop=thumbnail&pithumbsize=960&format=json&origin=*';

  const data = await fetchJsonSafe(apiUrl);
  const pages = Object.values(data?.query?.pages || {});

  const candidates = pages
    .filter((p) => {
      const thumb = p.thumbnail;
      if (!thumb?.source) return false;
      const w = Number(thumb.width) || 0;
      const h = Number(thumb.height) || 0;
      if (w < 500 || h < 300 || w / h < 1.1) return false;
      if (REJECT_TITLE_PATTERN.test(thumb.source) || REJECT_TITLE_PATTERN.test(p.title || '')) {
        return false;
      }
      return /\.jpe?g/i.test(thumb.source);
    })
    .map((p) => ({
      url: p.thumbnail.source.split('?')[0],
      score: 40 + (String(p.title || '').toLowerCase().includes('madagascar') ? 10 : 0),
      title: p.title || cleanQuery,
      source: `wikipedia-${wikiLang}`,
    }));

  searchCache.set(cacheKey, candidates);
  return candidates;
}

/**
 * Extracts ranked search targets (specific activity/destination landmarks first, then city) for an itinerary day.
 * For transfer routes like "Antananarivo - Antsirabe", prioritizes the destination ("Antsirabe") over the origin!
 */
function buildDayPhotoQueries(day) {
  const actList = Array.isArray(day.activityItems) ? day.activityItems : [];
  const rawTitles = [
    ...actList.map((a) => a.title || ''),
    day.activityText || '',
  ]
    .map((s) => String(s).trim())
    .filter(Boolean);

  // Extract destination side of "Origin - Destination" route titles so Day 2 ("Tana - Antsirabe") matches Antsirabe first
  const destinationSegments = rawTitles.map((t) => {
    const parts = t.split(/\s+[-–—]\s+/);
    return parts.length > 1 ? parts[parts.length - 1] : t;
  });

  const activityDestText = [
    ...destinationSegments,
    ...actList.map((a) => a.region || ''),
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const fullActivityText = rawTitles.join(' ').trim();
  const placeText = [day.hotelCity || '', day.stopLabel || '', day.hotelName || '']
    .filter(Boolean)
    .join(' ')
    .trim();

  const queries = [];
  const seenQ = new Set();
  const addQuery = (query, caption) => {
    const k = query.trim().toLowerCase();
    if (!k || seenQ.has(k)) return;
    seenQ.add(k);
    queries.push({ query: query.trim(), caption: caption || '' });
  };

  // 1. Check iconic landmarks in the activity's destination / primary focus first
  for (const lm of KNOWN_MADAGASCAR_LANDMARKS) {
    if (activityDestText && lm.match.test(activityDestText)) {
      addQuery(lm.query, lm.label);
    }
  }

  // 2. Check hotel city / stop destination
  for (const lm of KNOWN_MADAGASCAR_LANDMARKS) {
    if (placeText && lm.match.test(placeText)) {
      addQuery(lm.query, lm.label);
    }
  }

  // 3. Direct city / stop fallback with "Madagascar"
  if (day.hotelCity && day.hotelCity.trim().length >= 3) {
    const city = day.hotelCity.trim();
    addQuery(`${city} Madagascar`, city);
  }
  if (
    day.stopLabel &&
    day.stopLabel.trim().length >= 3 &&
    day.stopLabel.toLowerCase() !== (day.hotelCity || '').toLowerCase()
  ) {
    const stop = day.stopLabel.trim();
    addQuery(`${stop} Madagascar`, stop);
  }

  // 4. Fallback to full activity text (in case an activity mentions a park before the destination)
  for (const lm of KNOWN_MADAGASCAR_LANDMARKS) {
    if (fullActivityText && lm.match.test(fullActivityText)) {
      addQuery(lm.query, lm.label);
    }
  }

  return queries.slice(0, 3);
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Resolves a real, unique photograph for every itinerary day (activity -> place -> geotagged -> real hotel photo).
 * NEVER uses AI-generated photos for itinerary days.
 * Deduplicates Wikimedia queries across days and throttles concurrency so Wikimedia never 429s.
 *
 * Returns a Map<dayIndex, { url: string, caption: string, source: string }>
 */
export async function resolveRealItineraryDayPhotos(itineraryRows = []) {
  const resolvedByIndex = new Map();
  if (!Array.isArray(itineraryRows) || itineraryRows.length === 0) {
    return resolvedByIndex;
  }

  const dayQueriesList = itineraryRows.map((row) => buildDayPhotoQueries(row));

  // Deduplicate all unique queries across the whole trip first
  const uniqueQueryStrings = Array.from(
    new Set(dayQueriesList.flatMap((qs) => qs.slice(0, 2).map((q) => q.query)))
  );

  // Fetch unique Wikimedia Commons pools gently (1 call per unique destination, concurrency 2, avoids 429)
  const queryPoolMap = new Map();
  await runWithConcurrency(uniqueQueryStrings, 2, async (q) => {
    let combined = await searchWikimediaCommonsPhotos(q);
    if (combined.length < 2) {
      const wikiEn = await searchWikipediaLeadPhoto(q, 'en');
      combined = [...wikiEn, ...combined];
    }
    if (combined.length === 0) {
      const wikiFr = await searchWikipediaLeadPhoto(q, 'fr');
      combined = [...combined, ...wikiFr];
    }
    queryPoolMap.set(q, combined);
  });

  // Only query geotagged photos for coordinates whose text queries yielded < 2 candidates
  const neededGeoEntries = [];
  const seenNeededGeo = new Set();
  itineraryRows.forEach((row, idx) => {
    const qs = dayQueriesList[idx] || [];
    const existingCount = qs.slice(0, 2).reduce((sum, qObj) => sum + (queryPoolMap.get(qObj.query)?.length || 0), 0);
    if (existingCount >= 2) return;
    const lat = Number(row.coordinates?.lat);
    const lng = Number(row.coordinates?.lng);
    if (!isNaN(lat) && !isNaN(lng) && (lat !== 0 || lng !== 0)) {
      const k = `${lat.toFixed(2)},${lng.toFixed(2)}`;
      if (!seenNeededGeo.has(k)) {
        seenNeededGeo.add(k);
        neededGeoEntries.push([k, { lat, lng }]);
      }
    }
  });

  const geoPoolMap = new Map();
  if (neededGeoEntries.length > 0) {
    await runWithConcurrency(neededGeoEntries, 2, async ([k, { lat, lng }]) => {
      const geoPhotos = await searchWikimediaGeotaggedPhotos(lat, lng);
      geoPoolMap.set(k, geoPhotos);
    });
  }

  // Assemble candidate pool per day
  const dayPools = itineraryRows.map((row, idx) => {
    const queries = dayQueriesList[idx] || [];
    const pool = [];

    queries.slice(0, 2).forEach((qObj, qIdx) => {
      const list = queryPoolMap.get(qObj.query) || [];
      list.forEach((c) => {
        pool.push({
          ...c,
          caption: qObj.caption,
          score: c.score + (qIdx === 0 ? 15 : 0),
        });
      });
    });

    const lat = Number(row.coordinates?.lat);
    const lng = Number(row.coordinates?.lng);
    if (!isNaN(lat) && !isNaN(lng) && (lat !== 0 || lng !== 0)) {
      const geoList = geoPoolMap.get(`${lat.toFixed(2)},${lng.toFixed(2)}`) || [];
      geoList.forEach((c) => {
        pool.push({
          ...c,
          caption: row.hotelCity || row.stopLabel || 'Madagascar',
        });
      });
    }

    const deduped = [];
    const seenUrl = new Set();
    for (const item of pool.sort((a, b) => b.score - a.score)) {
      if (!item.url || seenUrl.has(item.url)) continue;
      seenUrl.add(item.url);
      deduped.push(item);
    }

    // Permanent stored real hotel photo as real-photo fallback (still 100% authentic)
    const realHotelUrl = row.hotelPhotoUrl || resolveStoredHotelPhotoUrl(row.hotel) || '';
    if (realHotelUrl && !seenUrl.has(realHotelUrl)) {
      deduped.push({
        url: realHotelUrl,
        caption: row.hotelName || row.hotelCity || '',
        source: 'hotel-stored',
        score: 5,
      });
    }

    return deduped;
  });

  // Assign distinct real photos across days so consecutive days in the same place show varied authentic views
  const usedUrls = new Set();
  dayPools.forEach((pool, idx) => {
    if (!pool || pool.length === 0) return;
    const unused = pool.find((c) => !usedUrls.has(c.url));
    if (unused) {
      usedUrls.add(unused.url);
      resolvedByIndex.set(idx, unused);
    } else if (pool[0] && idx > 0) {
      const prev = resolvedByIndex.get(idx - 1);
      if (!prev || prev.url !== pool[0].url) {
        resolvedByIndex.set(idx, pool[0]);
      }
    }
  });

  return resolvedByIndex;
}
