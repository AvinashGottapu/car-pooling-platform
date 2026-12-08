import axios from 'axios';

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const DEFAULT_PHOTON_URL = 'https://photon.komoot.io/api';
const DEFAULT_OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const USER_AGENT = process.env.ROUTING_USER_AGENT || 'CampusPool/1.0 (campus-carpooling-dev)';

const geocodeCache = new Map();

function createRoutingError(message, status = 502) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function formatPhotonFeature(feature) {
  const props = feature?.properties || {};
  const coords = feature?.geometry?.coordinates || [];
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;

  const parts = [
    props.name,
    props.county || props.city || props.town || props.village,
    props.state,
    props.country,
  ].filter(Boolean);

  const uniqueParts = parts.filter((part, idx) => idx === 0 || part !== parts[idx - 1]);

  return {
    label: uniqueParts.join(', ') || 'Unknown location',
    lng,
    lat,
  };
}

/**
 * Suggest matching places for autocomplete using Photon (with Nominatim fallback).
 */
export async function suggestPlaces(query, limit = 8) {
  const clean = typeof query === 'string' ? query.trim() : '';
  if (clean.length < 2) return [];

  const photonUrl = process.env.PHOTON_URL || DEFAULT_PHOTON_URL;
  try {
    const { data } = await axios.get(photonUrl, {
      params: { q: clean, limit },
      headers: { 'User-Agent': USER_AGENT },
      timeout: 5000,
    });

    const features = Array.isArray(data?.features) ? data.features : [];
    const suggestions = features.map(formatPhotonFeature).filter(Boolean);
    if (suggestions.length > 0) {
      return suggestions;
    }
  } catch {
    // Fall through to Nominatim fallback
  }

  const nominatimUrl = process.env.NOMINATIM_URL || DEFAULT_NOMINATIM_URL;
  try {
    const { data } = await axios.get(nominatimUrl, {
      params: { format: 'json', limit, q: clean },
      headers: { 'User-Agent': USER_AGENT },
      timeout: 5000,
    });
    if (!Array.isArray(data)) return [];
    return data
      .map((hit) => {
        const lng = Number(hit.lon);
        const lat = Number(hit.lat);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
        return { label: hit.display_name, lng, lat };
      })
      .filter(Boolean);
  } catch (err) {
    const status = err.response?.status;
    throw createRoutingError(
      status ? `Geocoding service failed (${status}).` : 'Geocoding service unavailable.',
      502
    );
  }
}

/**
 * Geocode a place name (city, campus, landmark) into { lng, lat, displayName }.
 * Uses Nominatim with automatic Photon fallback so 503 rate limits don't break searches.
 */
export async function geocodePlace(placeName) {
  const query = typeof placeName === 'string' ? placeName.trim() : '';
  if (!query) {
    throw createRoutingError('Location name is required.', 400);
  }

  const cacheKey = query.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  const nominatimUrl = process.env.NOMINATIM_URL || DEFAULT_NOMINATIM_URL;

  try {
    const { data } = await axios.get(nominatimUrl, {
      params: { format: 'json', limit: 1, q: query },
      headers: { 'User-Agent': USER_AGENT },
      timeout: 5000,
    });

    if (Array.isArray(data) && data.length > 0) {
      const hit = data[0];
      const point = {
        lng: Number(hit.lon),
        lat: Number(hit.lat),
        displayName: hit.display_name,
      };
      if (Number.isFinite(point.lng) && Number.isFinite(point.lat)) {
        geocodeCache.set(cacheKey, point);
        return point;
      }
    }
  } catch {
    // Fall back to Photon on Nominatim 503/429/timeout
  }

  const photonHits = await suggestPlaces(query, 1);
  if (photonHits.length === 0) {
    throw createRoutingError(`Could not find location: "${query}".`, 400);
  }

  const point = {
    lng: photonHits[0].lng,
    lat: photonHits[0].lat,
    displayName: photonHits[0].label,
  };
  geocodeCache.set(cacheKey, point);
  return point;
}

/**
 * Fetch a driving GeoJSON LineString from OSRM passing through ordered waypoints.
 */
export async function fetchDrivingRoute(waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    throw createRoutingError('At least origin and destination coordinates are required.', 400);
  }

  const osrmUrl = process.env.OSRM_URL || DEFAULT_OSRM_URL;
  const coordString = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `${osrmUrl}/${coordString}`;

  let data;
  try {
    const response = await axios.get(url, {
      params: { overview: 'full', geometries: 'geojson' },
      headers: { 'User-Agent': USER_AGENT },
      timeout: 8000,
    });
    data = response.data;
  } catch (err) {
    const status = err.response?.status;
    throw createRoutingError(
      status ? `Routing service failed (${status}).` : 'Routing service unavailable.',
      502
    );
  }

  const geometry = data?.routes?.[0]?.geometry;

  if (data?.code !== 'Ok' || !geometry || geometry.type !== 'LineString') {
    throw createRoutingError('Could not compute a driving route between these locations.', 400);
  }

  return geometry;
}

/**
 * Geocode origin, optional viaStops[], and destination, then fetch the driving LineString.
 */
export async function buildRideRoute({ origin, viaStops = [], destination }) {
  const cleanVia = Array.isArray(viaStops)
    ? viaStops.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];

  const originPoint = await geocodePlace(origin);
  const viaPoints = [];
  for (const stop of cleanVia) {
    viaPoints.push(await geocodePlace(stop));
  }
  const destinationPoint = await geocodePlace(destination);

  const routeGeoJson = await fetchDrivingRoute([
    originPoint,
    ...viaPoints,
    destinationPoint,
  ]);

  return {
    viaStops: cleanVia,
    originPoint,
    destinationPoint,
    routeGeoJson,
  };
}
