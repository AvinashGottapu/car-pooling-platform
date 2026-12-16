import { useCallback, useEffect, useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { useNavigate } from 'react-router-dom';
import { Check, X, Ban, MessageCircle, ChevronDown } from 'lucide-react';
import {
  getMyPublishedRides,
  getMyRequests,
  acceptRideRequest,
  rejectRideRequest,
  cancelRideRequest,
} from '../services/api';
import { shortPlace } from '../utils/formatPlace';

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function MyRides() {
  const { isSignedIn, getToken } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('driver');
  const [driverRides, setDriverRides] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [expandedRideIds, setExpandedRideIds] = useState({});

  function toggleRide(rideId) {
    setExpandedRideIds((prev) => ({ ...prev, [rideId]: !prev[rideId] }));
  }

  const loadData = useCallback(async () => {
    if (!isSignedIn) return;
    setError('');
    try {
      setLoading(true);
      const token = await getToken();
      const [ridesData, reqsData] = await Promise.all([
        getMyPublishedRides(token),
        getMyRequests(token),
      ]);
      setDriverRides(ridesData);
      setMyRequests(reqsData);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not load your rides');
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, getToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAction(actionFn, requestId) {
    setError('');
    try {
      setBusyId(requestId);
      const token = await getToken();
      await actionFn(requestId, token);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Action failed');
      await loadData();
    } finally {
      setBusyId(null);
    }
  }

  if (!isSignedIn) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in to view your rides & requests</h1>
        <SignInButton mode="modal">
          <button className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer">
            Sign In
          </button>
        </SignInButton>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10 animate-fade-in">
      <div className="mb-6">
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded">
          Manage Trips
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">My Rides & Requests</h1>
      </div>

      <div className="flex gap-2 mb-6">
        <button
          type="button"
          onClick={() => setTab('driver')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'driver'
              ? 'bg-teal-600 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          My Published Rides ({driverRides.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rider')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'rider'
              ? 'bg-teal-600 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          My Sent Requests ({myRequests.length})
        </button>
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {loading && driverRides.length === 0 && myRequests.length === 0 ? (
        <div className="text-sm text-slate-500">Loading...</div>
      ) : tab === 'driver' ? (
        <div className="space-y-4">
          {driverRides.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 text-center text-sm text-slate-500">
              You haven&apos;t published any rides yet.
            </div>
          ) : (
            driverRides.map((ride) => {
              const isOpen = Boolean(expandedRideIds[ride.id]);
              const pendingCount = ride.requests.filter((r) => r.status === 'PENDING').length;

              return (
                <div key={ride.id} className="bg-white border border-slate-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md">
                  <button
                    type="button"
                    onClick={() => toggleRide(ride.id)}
                    className="w-full text-left flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 text-sm">
                        {shortPlace(ride.origin)}
                        {ride.viaStops?.length > 0
                          ? ` → ${ride.viaStops.map(shortPlace).join(' → ')}`
                          : ''}{' '}
                        → {shortPlace(ride.destination)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {ride.vehicleType} · {ride.availableSeats}/{ride.totalSeats} seats left ·{' '}
                        {new Date(ride.departureAt).toLocaleString()}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span className="text-[11px] font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                          {ride.requests.length} {ride.requests.length === 1 ? 'request' : 'requests'}
                        </span>
                        {pendingCount > 0 && (
                          <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                            {pendingCount} pending
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-teal-600 text-sm">₹{ride.pricePerSeat}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-100 animate-fade-in">
                      {ride.requests.length === 0 ? (
                        <div className="text-xs text-slate-400">No join requests yet.</div>
                      ) : (
                        <div className="space-y-2">
                          {ride.requests.map((req) => (
                            <div
                              key={req.id}
                              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 rounded-xl p-3 text-xs"
                            >
                              <div className="flex items-start gap-2.5">
                                {req.riderAvatar && (
                                  <img
                                    src={req.riderAvatar}
                                    alt={req.riderName || 'Rider'}
                                    className="w-7 h-7 rounded-full object-cover mt-0.5"
                                  />
                                )}
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                                    <span>{req.riderName || 'Verified Rider'} · {req.seatsRequested} seat(s)</span>
                                    {req.riderPhoneVerified && (
                                      <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                                        Phone Verified
                                      </span>
                                    )}
                                    {req.riderIdVerified && (
                                      <span className="text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded-full">
                                        ID Verified
                                      </span>
                                    )}
                                    {!req.riderPhoneVerified && !req.riderIdVerified && (
                                      <span className="text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded-full">
                                        Basic
                                      </span>
                                    )}
                                  </div>
                                  {(req.pickupLabel || req.dropLabel) && (
                                    <div className="text-slate-500">
                                      {shortPlace(req.pickupLabel) || '?'} → {shortPlace(req.dropLabel) || '?'}
                                    </div>
                                  )}
                                  {req.message && <div className="text-slate-600 italic mt-0.5">&ldquo;{req.message}&rdquo;</div>}
                                </div>
                              </div>

                              {req.status === 'PENDING' ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handleAction(acceptRideRequest, req.id)}
                                    className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold px-2.5 py-1 rounded-md cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Accept
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handleAction(rejectRideRequest, req.id)}
                                    className="inline-flex items-center gap-1 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-60 text-slate-700 font-semibold px-2.5 py-1 rounded-md cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" /> Reject
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 shrink-0">
                                  {req.status === 'ACCEPTED' && (
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/messages?requestId=${req.id}`)}
                                      className="inline-flex items-center gap-1 bg-teal-600 hover:bg-teal-700 text-white font-semibold px-2.5 py-1 rounded-md cursor-pointer"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" /> Chat
                                    </button>
                                  )}
                                  <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                      STATUS_STYLES[req.status] || ''
                                    }`}
                                  >
                                    {req.status}
                                  </span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {myRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 text-center text-sm text-slate-500">
              You haven&apos;t requested any rides yet.
            </div>
          ) : (
            myRequests.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 transition-all duration-200 hover:shadow-md text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {shortPlace(req.ride?.origin)} → {shortPlace(req.ride?.destination)}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {req.pickupLabel && req.dropLabel
                      ? `${shortPlace(req.pickupLabel)} → ${shortPlace(req.dropLabel)} · `
                      : ''}
                    {req.seatsRequested} seat(s) ·{' '}
                    {req.ride?.departureAt ? new Date(req.ride.departureAt).toLocaleString() : ''}
                  </div>
                  {req.ride?.driverName && (
                    <div className="text-xs text-slate-600 mt-1">Driver: {req.ride.driverName}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {req.status === 'ACCEPTED' && (
                    <button
                      type="button"
                      onClick={() => navigate(`/messages?requestId=${req.id}`)}
                      className="inline-flex items-center gap-1 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Chat
                    </button>
                  )}
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                      STATUS_STYLES[req.status] || ''
                    }`}
                  >
                    {req.status}
                  </span>
                  {(req.status === 'PENDING' || req.status === 'ACCEPTED') && (
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(cancelRideRequest, req.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" /> Cancel
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
