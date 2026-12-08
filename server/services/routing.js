import axios from 'axios';

const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const DEFAULT_OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const USER_AGENT = process.env.ROUTING_USER_AGENT || 'CampusPool/1.0 (campus-carpooling-dev)';

const geocodeCache = new Map();

function createRoutingError(message, status = 502) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Geocode a place name (city, campus, landmark) into { lng, lat, displayName }.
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

  let results;
  try {
    const { data } = await axios.get(nominatimUrl, {
      params: { format: 'json', limit: 1, q: query },
      headers: { 'User-Agent': USER_AGENT },
    });
    results = data;
  } catch (err) {
    const status = err.response?.status;
    throw createRoutingError(
      status ? `Geocoding service failed (${status}).` : 'Geocoding service unavailable.',
      502
    );
  }

  if (!Array.isArray(results) || results.length === 0) {
    throw createRoutingError(`Could not find location: "${query}".`, 400);
  }

  const hit = results[0];
  const point = {
    lng: Number(hit.lon),
    lat: Number(hit.lat),
    displayName: hit.display_name,
  };

  if (!Number.isFinite(point.lng) || !Number.isFinite(point.lat)) {
    throw createRoutingError(`Invalid coordinates returned for "${query}".`, 502);
  }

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
