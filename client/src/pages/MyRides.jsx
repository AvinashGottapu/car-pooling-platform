import { useCallback, useEffect, useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { Check, X, Ban } from 'lucide-react';
import {
  getMyPublishedRides,
  getMyRequests,
  acceptRideRequest,
  rejectRideRequest,
  cancelRideRequest,
} from '../services/api';

const STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function MyRides() {
  const { isSignedIn, getToken } = useAuth();
  const [tab, setTab] = useState('driver');
  const [driverRides, setDriverRides] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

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
          <button className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer">
            Sign In
          </button>
        </SignInButton>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="mb-6">
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded">
          Feature 3 — Request-to-Join & Approval
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">My Rides & Requests</h1>
      </div>

      <div className="flex gap-2 mb-6">
        <button
          type="button"
          onClick={() => setTab('driver')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'driver'
              ? 'bg-indigo-600 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Incoming Requests ({driverRides.length} rides)
        </button>
        <button
          type="button"
          onClick={() => setTab('rider')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'rider'
              ? 'bg-indigo-600 text-white'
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
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
              You haven&apos;t published any rides yet.
            </div>
          ) : (
            driverRides.map((ride) => (
              <div key={ride.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 text-sm">
                      {ride.origin}
                      {ride.viaStops?.length > 0 ? ` → ${ride.viaStops.join(' → ')}` : ''} → {ride.destination}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ride.vehicleType} · {ride.availableSeats}/{ride.totalSeats} seats left ·{' '}
                      {new Date(ride.departureAt).toLocaleString()}
                    </div>
                  </div>
                  <span className="font-bold text-indigo-600 text-sm">₹{ride.pricePerSeat}</span>
                </div>

                {ride.requests.length === 0 ? (
                  <div className="text-xs text-slate-400 pt-2 border-t border-slate-100">
                    No join requests yet.
                  </div>
                ) : (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {ride.requests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-3 bg-slate-50 rounded-lg p-2.5 text-xs"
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
                                <span className="text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded-full">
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
                                {req.pickupLabel || '?'} → {req.dropLabel || '?'}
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
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              STATUS_STYLES[req.status] || ''
                            }`}
                          >
                            {req.status}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {myRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
              You haven&apos;t requested any rides yet.
            </div>
          ) : (
            myRequests.map((req) => (
              <div
                key={req.id}
                className="bg-white border border-slate-200 rounded-xl p-4 text-sm flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {req.ride?.origin} → {req.ride?.destination}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {req.pickupLabel && req.dropLabel ? `${req.pickupLabel} → ${req.dropLabel} · ` : ''}
                    {req.seatsRequested} seat(s) ·{' '}
                    {req.ride?.departureAt ? new Date(req.ride.departureAt).toLocaleString() : ''}
                  </div>
                  {req.ride?.driverName && (
                    <div className="text-xs text-slate-600 mt-1">Driver: {req.ride.driverName}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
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
