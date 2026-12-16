import { useCallback, useEffect, useState } from 'react';
import { useAuth, SignInButton } from '@clerk/react';
import { ShieldCheck, Phone, CheckCircle2, Car } from 'lucide-react';
import {
  getMe,
  startPhoneVerification,
  confirmPhoneVerification,
  verifyId,
  verifyDriver,
} from '../services/api';

const TRUST_BADGE = {
  BASIC: 'bg-slate-100 text-slate-700 border-slate-200',
  PHONE_VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ID_VERIFIED: 'bg-teal-50 text-teal-700 border-teal-200',
};

export default function VerifyProfile() {
  const { isSignedIn, getToken } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSentInfo, setOtpSentInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Government ID state
  const [idType, setIdType] = useState('AADHAAR');
  const [idNumber, setIdNumber] = useState('');

  // Driving License state
  const [dlNumber, setDlNumber] = useState('');
  const [dlClasses, setDlClasses] = useState(['LMV']);
  const [dlExpiresAt, setDlExpiresAt] = useState('');

  const loadProfile = useCallback(async () => {
    if (!isSignedIn) return;
    setError('');
    try {
      setLoading(true);
      const token = await getToken();
      const data = await getMe(token);
      setProfile(data);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not load profile');
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, getToken]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  async function handleSendOtp(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      setBusy(true);
      const token = await getToken();
      const res = await startPhoneVerification(phoneInput.trim(), token);
      setOtpSentInfo(res);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not send OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOtp(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      setBusy(true);
      const token = await getToken();
      const updated = await confirmPhoneVerification(otpInput.trim(), token);
      setProfile(updated);
      setOtpSentInfo(null);
      setOtpInput('');
      setPhoneInput('');
      setSuccess('Phone number verified!');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not verify OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyId(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      setBusy(true);
      const token = await getToken();
      const updated = await verifyId({ idType, idNumber: idNumber.trim() }, token);
      setProfile(updated);
      setIdNumber('');
      setSuccess(`${idType} verified!`);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not verify ID');
    } finally {
      setBusy(false);
    }
  }

  function toggleDlClass(cls) {
    setDlClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  }

  async function handleVerifyDriver(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      setBusy(true);
      const token = await getToken();
      const updated = await verifyDriver(
        { dlNumber: dlNumber.trim(), dlClasses, dlExpiresAt },
        token
      );
      setProfile(updated);
      setDlNumber('');
      setSuccess('Driving License verified! You can now publish rides.');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not verify Driving License');
    } finally {
      setBusy(false);
    }
  }

  if (!isSignedIn) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Sign in to verify your profile</h1>
        <SignInButton mode="modal">
          <button className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer">
            Sign In
          </button>
        </SignInButton>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10 animate-fade-in space-y-6">
      <div>
        <span className="inline-block text-xs font-semibold uppercase tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded">
          My Profile &amp; Trust
        </span>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Profile &amp; Verification</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your profile, phone verification, and KYC trust badges.
        </p>
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </div>
      )}
      {success && (
        <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          {success}
        </div>
      )}

      {loading && !profile ? (
        <div className="text-sm text-slate-500">Loading profile...</div>
      ) : profile ? (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {profile.avatarUrl && (
                <img
                  src={profile.avatarUrl}
                  alt={profile.name}
                  className="w-11 h-11 rounded-full object-cover"
                />
              )}
              <div>
                <div className="font-semibold text-slate-900">{profile.name}</div>
                <div className="text-xs text-slate-500">{profile.email}</div>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${
                TRUST_BADGE[profile.trustLevel] || TRUST_BADGE.BASIC
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {profile.trustLevel}
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <Phone className="w-4 h-4 text-teal-600" />
                Phone Number Verification
              </div>
              {profile.phoneVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified ({profile.phoneNumber})
                </span>
              )}
            </div>

            {!profile.phoneVerified && (
              <>
                <form onSubmit={handleSendOtp} className="flex gap-2">
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210 or +919876543210"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                  >
                    {busy ? 'Sending...' : 'Send OTP'}
                  </button>
                </form>

                {otpSentInfo && (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="text-xs text-slate-600">
                      OTP sent to <span className="font-semibold">{otpSentInfo.maskedPhone}</span>{' '}
                      ({otpSentInfo.mode === 'sms' ? 'via SMS' : 'dev mode'}).
                    </div>

                    {otpSentInfo.devOtp && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Dev Mode OTP: <span className="font-mono font-bold">{otpSentInfo.devOtp}</span>
                      </div>
                    )}

                    <form onSubmit={handleConfirmOtp} className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Enter 6-digit OTP"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                      >
                        {busy ? 'Verifying...' : 'Confirm OTP'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                Government ID (KYC)
              </div>
              {profile.idVerified ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified ({profile.idType})
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                  Not Verified
                </span>
              )}
            </div>

            {!profile.idVerified && (
              <form onSubmit={handleVerifyId} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={idType}
                    onChange={(e) => setIdType(e.target.value)}
                    className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="AADHAAR">Aadhaar (12 digits)</option>
                    <option value="PAN">PAN</option>
                    <option value="VOTER_ID">Voter ID</option>
                    <option value="PASSPORT">Passport</option>
                  </select>
                  <input
                    type="text"
                    placeholder={
                      idType === 'AADHAAR'
                        ? '12-digit Aadhaar'
                        : idType === 'PAN'
                          ? 'e.g. ABCDE1234F'
                          : 'Document number'
                    }
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value)}
                    className="sm:col-span-2 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                >
                  {busy ? 'Verifying...' : 'Verify Government ID'}
                </button>
              </form>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <Car className="w-4 h-4 text-teal-600" />
                Driving License (Required to Publish Rides)
              </div>
              {profile.dlStatus === 'VERIFIED' ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified ({profile.dlNumberMasked})
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                  {profile.dlStatus}
                </span>
              )}
            </div>

            {profile.dlStatus === 'VERIFIED' ? (
              <div className="text-xs text-slate-600">
                Classes: <span className="font-semibold">{profile.dlClasses?.join(', ')}</span> ·
                Expires:{' '}
                <span className="font-semibold">
                  {profile.dlExpiresAt ? new Date(profile.dlExpiresAt).toLocaleDateString() : '-'}
                </span>
              </div>
            ) : (
              <form onSubmit={handleVerifyDriver} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      License Number
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. AP3120200012345"
                      value={dlNumber}
                      onChange={(e) => setDlNumber(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Valid Until (Expiry)
                    </label>
                    <input
                      type="date"
                      value={dlExpiresAt}
                      onChange={(e) => setDlExpiresAt(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Vehicle Classes Covered
                  </label>
                  <div className="flex gap-4 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dlClasses.includes('LMV')}
                        onChange={() => toggleDlClass('LMV')}
                      />
                      LMV (Car)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dlClasses.includes('MCWG')}
                        onChange={() => toggleDlClass('MCWG')}
                      />
                      MCWG (Bike)
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                >
                  {busy ? 'Verifying...' : 'Verify Driving License'}
                </button>
              </form>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
