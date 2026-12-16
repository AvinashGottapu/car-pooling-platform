import { useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { Search, MapPin, Car, Bike, Send, CheckCircle2 } from 'lucide-react';
import { searchRides, requestToJoinRide } from '../services/api';
import PlaceInput from '../components/PlaceInput';
import { shortPlace } from '../utils/formatPlace';

export default function FindRides() {
  const { isSignedIn, userId, getToken } = useAuth();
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

  // Per-ride request state
  const [activeRideId, setActiveRideId] = useState(null);
  const [reqSeats, setReqSeats] = useState(1);
  const [reqMessage, setReqMessage] = useState('');
  const [submittingRideId, setSubmittingRideId] = useState(null);
  const [reqError, setReqError] = useState('');
  const [requestedRides, setRequestedRides] = useState({});
  const [idempotencyKeys, setIdempotencyKeys] = useState({});

  async function handleSearch(e) {
    e.preventDefault();
    setError('');
    setReqError('');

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

  function openRequestForm(ride) {
    setActiveRideId(ride.id);
    setReqSeats(Math.min(Number(minSeats) || 1, ride.availableSeats));
    setReqMessage('');
    setReqError('');
    setIdempotencyKeys((prev) =>
      prev[ride.id] ? prev : { ...prev, [ride.id]: crypto.randomUUID() }
    );
  }

  async function handleSendRequest(rideId) {
    setReqError('');
    const key = idempotencyKeys[rideId] || crypto.randomUUID();
    if (!idempotencyKeys[rideId]) {
      setIdempotencyKeys((prev) => ({ ...prev, [rideId]: key }));
    }

    try {
      setSubmittingRideId(rideId);
      const token = await getToken();
      const created = await requestToJoinRide(
        rideId,
        {
          pickupLabel: results?.pickup || pickup.trim(),
          dropLabel: results?.drop || drop.trim(),
          seatsRequested: Number(reqSeats),
          message: reqMessage.trim() || null,
        },
        key,
        token
      );
      setRequestedRides((prev) => ({ ...prev, [rideId]: created.status }));
      setIdempotencyKeys((prev) => ({ ...prev, [rideId]: crypto.randomUUID() }));
      setActiveRideId(null);
    } catch (err) {
      setReqError(err.response?.data?.error || err.message || 'Could not send request');
    } finally {
      setSubmittingRideId(null);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10 animate-fade-in">
      <div className="mb-6">
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded">
          Smart Route Search
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Find a Ride Along Any Route</h1>
        <p className="text-sm text-slate-600 mt-1">
          Matches rides whose driving route passes near your pickup and drop-off in the same direction.
        </p>
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm"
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
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Max Detour</label>
            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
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
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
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
              className="w-full border border-slate-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Searching routes...' : 'Search Rides'}
        </button>
      </form>

      {results && (
        <div className="mt-8 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
            Matching Rides ({results.rides.length}) · {shortPlace(results.pickup)} →{' '}
            {shortPlace(results.drop)} (within {results.radiusKm} km)
          </h2>

          {results.rides.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 text-center text-sm text-slate-500">
              No rides matched along this route. Try increasing Max Detour or clearing filters.
            </div>
          ) : (
            results.rides.map((r) => {
              const isOwnRide = userId && r.driverId === userId;
              const sentStatus = requestedRides[r.id];
              const isExpanded = activeRideId === r.id;

              return (
                <div
                  key={r.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md text-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {shortPlace(r.origin)}
                        {r.viaStops?.length > 0
                          ? ` → ${r.viaStops.map(shortPlace).join(' → ')}`
                          : ''}{' '}
                        → {shortPlace(r.destination)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        {r.vehicleType === 'BIKE' ? (
                          <Bike className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Car className="w-3.5 h-3.5 text-teal-600" />
                        )}
                        <span>
                          {r.vehicleType}
                          {r.vehicleModel ? ` (${r.vehicleModel})` : ''} · {r.availableSeats}/{r.totalSeats} seats ·{' '}
                          {new Date(r.departureAt).toLocaleString()}
                        </span>
                      </div>
                      {r.driverName && (
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-600">
                          {r.driverAvatar && (
                            <img
                              src={r.driverAvatar}
                              alt={r.driverName}
                              className="w-5 h-5 rounded-full object-cover"
                            />
                          )}
                          <span>Driver: {r.driverName}</span>
                          {r.driverIdVerified && (
                            <span className="text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded-full">
                              ID Verified
                            </span>
                          )}
                          {r.driverDlVerified && (
                            <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                              DL Verified
                            </span>
                          )}
                          {r.vehiclePlate && (
                            <span className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                              {r.vehiclePlate}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="font-bold text-teal-600 shrink-0">₹{r.pricePerSeat}</div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-600" />
                        Pickup {r.pickupDistanceKm} km from route
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-rose-500" />
                        Drop {r.dropDistanceKm} km from route
                      </span>
                    </div>

                    {isOwnRide ? (
                      <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                        Your Ride
                      </span>
                    ) : sentStatus ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Requested ({sentStatus})
                      </span>
                    ) : !isSignedIn ? (
                      <SignInButton mode="modal">
                        <button
                          type="button"
                          className="text-xs font-semibold text-teal-600 hover:text-teal-800 cursor-pointer"
                        >
                          Sign In to Join
                        </button>
                      </SignInButton>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (isExpanded ? setActiveRideId(null) : openRequestForm(r))}
                        className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        {isExpanded ? 'Close' : 'Request to Join'}
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                      {reqError && (
                        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                          {reqError}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Seats</label>
                          <input
                            type="number"
                            min={1}
                            max={r.availableSeats}
                            value={reqSeats}
                            onChange={(e) => setReqSeats(Number(e.target.value))}
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            Note to driver (optional)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Waiting near main bus stand"
                            value={reqMessage}
                            onChange={(e) => setReqMessage(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submittingRideId === r.id}
                        onClick={() => handleSendRequest(r.id)}
                        className="inline-flex items-center gap-1.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submittingRideId === r.id ? 'Sending...' : 'Send Join Request'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
