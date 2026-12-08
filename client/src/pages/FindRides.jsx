import { useState } from 'react';
import { Search, MapPin, Car, Bike } from 'lucide-react';
import { searchRides } from '../services/api';
import PlaceInput from '../components/PlaceInput';

export default function FindRides() {
  const [pickup, setPickup] = useState('');
  const [pickupPoint, setPickupPoint] = useState(null);
  const [drop, setDrop] = useState('');
  const [dropPoint, setDropPoint] = useState(null);
  const [date, setDate] = useState('');
  const [radiusKm, setRadiusKm] = useState(15);
  const [vehicleType, setVehicleType] = useState('');
  const [minSeats, setMinSeats] = useState(1);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState(null);

  async function handleSearch(e) {
    e.preventDefault();
    setError('');

    if (pickup.trim().length < 2 || drop.trim().length < 2) {
      setError('Please enter both pickup and drop locations.');
      return;
    }

    try {
      setLoading(true);
      const data = await searchRides({
        pickup: pickup.trim(),
        drop: drop.trim(),
        pickupPoint,
        dropPoint,
        radiusKm: Number(radiusKm),
        date: date || undefined,
        vehicleType: vehicleType || undefined,
        minSeats: Number(minSeats),
      });
      setResults(data);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Search failed');
      setResults(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="mb-6">
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded">
          Feature 2 — PostGIS Route Matching
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Find a Ride Along Any Route</h1>
        <p className="text-sm text-slate-600 mt-1">
          Matches rides whose driving route passes near your pickup and drop-off in the same direction.
        </p>
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-sm"
      >
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Pickup</label>
            <PlaceInput
              placeholder="e.g. Narsipuram"
              value={pickup}
              onChange={(val, coords) => {
                setPickup(val);
                setPickupPoint(coords);
              }}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Drop-off</label>
            <PlaceInput
              placeholder="e.g. Vizag"
              value={drop}
              onChange={(val, coords) => {
                setDrop(val);
                setDropPoint(coords);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Date (optional)</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Max Detour</label>
            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value={5}>5 km</option>
              <option value={10}>10 km</option>
              <option value={15}>15 km</option>
              <option value={25}>25 km</option>
              <option value={50}>50 km</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Vehicle</label>
            <select
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All</option>
              <option value="CAR">Car</option>
              <option value="BIKE">Bike</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Min Seats</label>
            <input
              type="number"
              min={1}
              max={6}
              value={minSeats}
              onChange={(e) => setMinSeats(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Searching routes...' : 'Search Rides'}
        </button>
      </form>

      {results && (
        <div className="mt-8 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
            Matching Rides ({results.rides.length}) · {results.pickup} → {results.drop} (within {results.radiusKm} km)
          </h2>

          {results.rides.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
              No rides matched along this route. Try increasing Max Detour or clearing filters.
            </div>
          ) : (
            results.rides.map((r) => (
              <div
                key={r.id}
                className="bg-white border border-slate-200 rounded-xl p-4 text-sm space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {r.origin}
                      {r.viaStops?.length > 0 ? ` → ${r.viaStops.join(' → ')}` : ''} → {r.destination}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      {r.vehicleType === 'BIKE' ? (
                        <Bike className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Car className="w-3.5 h-3.5 text-indigo-600" />
                      )}
                      <span>
                        {r.vehicleType}
                        {r.vehicleModel ? ` (${r.vehicleModel})` : ''} · {r.availableSeats}/{r.totalSeats} seats ·{' '}
                        {new Date(r.departureAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="font-bold text-indigo-600 shrink-0">₹{r.pricePerSeat}</div>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 pt-1 border-t border-slate-100">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-emerald-600" />
                    Pickup {r.pickupDistanceKm} km from route
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-rose-500" />
                    Drop {r.dropDistanceKm} km from route
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
