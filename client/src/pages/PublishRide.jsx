import { useEffect, useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { Link } from 'react-router-dom';
import { Car, Bike, Plus, X, CheckCircle2, AlertCircle } from 'lucide-react';
import { getRides, publishRide, getMe } from '../services/api';
import PlaceInput from '../components/PlaceInput';
import { shortPlace } from '../utils/formatPlace';

export default function PublishRide() {
  const { isSignedIn, getToken } = useAuth();
  const [profile, setProfile] = useState(null);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [viaStops, setViaStops] = useState([]);
  const [viaInput, setViaInput] = useState('');
  const [departureAt, setDepartureAt] = useState('');
  const [estimatedArrivalAt, setEstimatedArrivalAt] = useState('');
  const [vehicleType, setVehicleType] = useState('CAR');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [seats, setSeats] = useState(3);
  const [pricePerSeat, setPricePerSeat] = useState(150);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [submitting, setSubmitting] = useState(false);
  const [savedRide, setSavedRide] = useState(null);
  const [rides, setRides] = useState([]);
  const [error, setError] = useState('');

  async function loadRides() {
    try {
      const data = await getRides();
      setRides(data);
    } catch (err) {
      console.error(err);
    }
  }

  useEffect(() => {
    loadRides();
  }, []);

  useEffect(() => {
    if (!isSignedIn) {
      setProfile(null);
      return;
    }
    getToken()
      .then((token) => getMe(token))
      .then((data) => setProfile(data))
      .catch(() => {});
  }, [isSignedIn, getToken]);

  function handleVehicleChange(type) {
    setVehicleType(type);
    setSeats(type === 'BIKE' ? 1 : 3);
  }

  function handleAddViaStop() {
    const clean = viaInput.trim();
    if (!clean) return;
    setViaStops((prev) => [...prev, clean]);
    setViaInput('');
  }

  function handleRemoveViaStop(index) {
    setViaStops((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSavedRide(null);

    if (!isSignedIn) {
      setError('Please sign in first to publish a ride.');
      return;
    }

    if (!origin.trim() || !destination.trim() || !departureAt || !estimatedArrivalAt) {
      setError('Origin, destination, departure time, and estimated arrival time are required.');
      return;
    }

    if (!vehicleModel.trim() || !vehiclePlate.trim()) {
      setError('Vehicle model and number plate are required.');
      return;
    }

    const pendingVia = viaInput.trim();
    const finalViaStops = pendingVia ? [...viaStops, pendingVia] : viaStops;

    const payload = {
      origin: origin.trim(),
      destination: destination.trim(),
      viaStops: finalViaStops,
      departureAt: new Date(departureAt).toISOString(),
      estimatedArrivalAt: new Date(estimatedArrivalAt).toISOString(),
      vehicleType,
      vehicleModel: vehicleModel.trim(),
      vehiclePlate: vehiclePlate.trim().toUpperCase(),
      totalSeats: Number(seats),
      pricePerSeat: Number(pricePerSeat),
    };

    try {
      setSubmitting(true);
      const token = await getToken();
      const data = await publishRide(payload, idempotencyKey, token);
      setSavedRide(data);
      setOrigin('');
      setDestination('');
      setViaStops([]);
      setViaInput('');
      setVehicleModel('');
      setVehiclePlate('');
      setIdempotencyKey(crypto.randomUUID());
      await loadRides();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not connect to backend');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10 animate-fade-in">
      <div className="mb-6">
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded">
          Offer a Ride
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Publish a Ride</h1>
        <p className="text-sm text-slate-600 mt-1">
          Post a car or bike trip so fellow travelers along your route can discover it.
        </p>
      </div>

      {isSignedIn && profile && (
        <div className="mb-5 bg-white border border-slate-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">Driver Verification Checklist</span>
            {(!profile.phoneVerified || !profile.idVerified || profile.dlStatus !== 'VERIFIED') && (
              <Link to="/profile" className="font-semibold text-teal-600 hover:underline">
                Complete in Profile →
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1">
              {profile.phoneVerified ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
              )}
              Phone
            </span>
            <span className="inline-flex items-center gap-1">
              {profile.idVerified ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
              )}
              Government ID
            </span>
            <span className="inline-flex items-center gap-1">
              {profile.dlStatus === 'VERIFIED' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
              )}
              Driving License
            </span>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm"
      >
        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">From (Origin)</label>
          <PlaceInput
            placeholder="e.g. Parvathipuram Manyam"
            value={origin}
            onChange={(val) => setOrigin(val)}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">To (Destination)</label>
          <PlaceInput
            placeholder="e.g. Visakhapatnam"
            value={destination}
            onChange={(val) => setDestination(val)}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Via Stops <span className="text-slate-400 font-normal">(optional — forces route through these cities)</span>
          </label>
          <div className="flex gap-2">
            <div className="flex-1">
              <PlaceInput
                placeholder="e.g. Vijayawada"
                value={viaInput}
                onChange={(val) => setViaInput(val)}
                onEnter={handleAddViaStop}
              />
            </div>
            <button
              type="button"
              onClick={handleAddViaStop}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {viaStops.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {viaStops.map((stop, idx) => (
                <span
                  key={`${stop}-${idx}`}
                  className="inline-flex items-center gap-1 bg-teal-50 text-teal-700 text-xs font-medium px-2.5 py-1 rounded-full"
                >
                  {stop}
                  <button
                    type="button"
                    onClick={() => handleRemoveViaStop(idx)}
                    className="hover:text-teal-900 cursor-pointer"
                    aria-label={`Remove ${stop}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Departure Date & Time</label>
            <input
              type="datetime-local"
              value={departureAt}
              onChange={(e) => setDepartureAt(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Estimated Arrival</label>
            <input
              type="datetime-local"
              value={estimatedArrivalAt}
              onChange={(e) => setEstimatedArrivalAt(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Vehicle Type</label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleVehicleChange('CAR')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium cursor-pointer ${
                vehicleType === 'CAR'
                  ? 'border-teal-600 bg-teal-50 text-teal-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Car className="w-4 h-4" /> Car
            </button>
            <button
              type="button"
              onClick={() => handleVehicleChange('BIKE')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium cursor-pointer ${
                vehicleType === 'BIKE'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bike className="w-4 h-4" /> Bike
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Vehicle Model</label>
            <input
              type="text"
              placeholder={vehicleType === 'CAR' ? 'e.g. Swift Dzire' : 'e.g. Honda Activa 6G'}
              value={vehicleModel}
              onChange={(e) => setVehicleModel(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Number Plate</label>
            <input
              type="text"
              placeholder="e.g. AP31 AB 1234"
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Available Seats</label>
            <input
              type="number"
              min={1}
              max={vehicleType === 'BIKE' ? 1 : 6}
              disabled={vehicleType === 'BIKE'}
              value={seats}
              onChange={(e) => setSeats(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Price / Seat (₹)</label>
            <input
              type="number"
              min={0}
              value={pricePerSeat}
              onChange={(e) => setPricePerSeat(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        {isSignedIn ? (
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer"
          >
            {submitting ? 'Publishing...' : 'Publish Ride'}
          </button>
        ) : (
          <SignInButton mode="modal">
            <button
              type="button"
              className="w-full bg-teal-600 hover:bg-teal-700 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors cursor-pointer"
            >
              Sign In to Publish Ride
            </button>
          </SignInButton>
        )}
      </form>

      {savedRide && (
        <div className="mt-6 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md text-sm space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Ride Published Successfully!
            </div>
            <Link
              to="/my-rides"
              className="text-xs font-semibold text-teal-600 hover:underline"
            >
              View in My Rides →
            </Link>
          </div>
          <div className="text-xs text-slate-700">
            <span className="font-medium">
              {shortPlace(savedRide.origin)}
              {savedRide.viaStops?.length > 0
                ? ` → ${savedRide.viaStops.map(shortPlace).join(' → ')}`
                : ''}{' '}
              → {shortPlace(savedRide.destination)}
            </span>
          </div>
          <div className="text-xs text-slate-600">
            {savedRide.vehicleType}
            {savedRide.vehicleModel ? ` (${savedRide.vehicleModel})` : ''}
            {savedRide.vehiclePlate ? ` · ${savedRide.vehiclePlate}` : ''} ·{' '}
            {savedRide.availableSeats} seats · ₹{savedRide.pricePerSeat}/seat ·{' '}
            {new Date(savedRide.departureAt).toLocaleString()}
          </div>
        </div>
      )}

      {rides.length > 0 && (
        <div className="mt-8 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">
            Saved Rides ({rides.length})
          </h2>
          {rides.map((r) => (
            <div
              key={r.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md text-sm flex items-center justify-between"
            >
              <div>
                <div className="font-semibold text-slate-900">
                  {shortPlace(r.origin)}
                  {r.viaStops?.length > 0 ? ` → ${r.viaStops.map(shortPlace).join(' → ')}` : ''} →{' '}
                  {shortPlace(r.destination)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {r.vehicleType}
                  {r.vehicleModel ? ` (${r.vehicleModel})` : ''}
                  {r.vehiclePlate ? ` · ${r.vehiclePlate}` : ''} · {r.availableSeats}/{r.totalSeats} seats ·{' '}
                  {new Date(r.departureAt).toLocaleString()} →{' '}
                  {new Date(r.estimatedArrivalAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              <div className="font-bold text-teal-600">₹{r.pricePerSeat}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
