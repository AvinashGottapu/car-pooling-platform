import { ClerkProvider, Show, SignInButton, UserButton } from '@clerk/react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { Search, PlusCircle, Car, MessageCircle, ShieldCheck } from 'lucide-react';
import FindRides from './pages/FindRides';
import PublishRide from './pages/PublishRide';
import MyRides from './pages/MyRides';
import VerifyProfile from './pages/VerifyProfile';
import Messages from './pages/Messages';

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export default function App() {
  if (!clerkPubKey) {
    return (
      <div className="p-8 text-center text-red-600 font-semibold">
        Missing VITE_CLERK_PUBLISHABLE_KEY in client/.env
      </div>
    );
  }

  const navClass = ({ isActive }) =>
    `text-xs font-semibold px-3 py-1.5 rounded-full transition-all duration-200 ${
      isActive
        ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  const mobileNavClass = ({ isActive }) =>
    `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold transition-colors ${
      isActive ? 'text-teal-600' : 'text-slate-500 hover:text-slate-800'
    }`;

  return (
    <ClerkProvider publishableKey={clerkPubKey}>
      <BrowserRouter>
        <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
          <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 flex items-center">
            <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
              <div className="flex items-center gap-5">
                <NavLink to="/" className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-sm">
                    <Car className="w-4 h-4" />
                  </span>
                  <span className="font-bold text-lg tracking-tight text-slate-900">
                    Pool<span className="text-teal-600">Ride</span>
                  </span>
                </NavLink>

                <nav className="hidden md:flex items-center gap-1.5">
                  <NavLink to="/" end className={navClass}>
                    Find Rides
                  </NavLink>
                  <NavLink to="/publish" className={navClass}>
                    Publish Ride
                  </NavLink>
                  <NavLink to="/my-rides" className={navClass}>
                    My Rides
                  </NavLink>
                  <NavLink to="/messages" className={navClass}>
                    Messages
                  </NavLink>
                  <NavLink to="/profile" className={navClass}>
                    Profile
                  </NavLink>
                </nav>
              </div>

              <div className="flex items-center gap-3">
                <Show when="signed-in">
                  <UserButton />
                </Show>
                <Show when="signed-out">
                  <SignInButton mode="modal">
                    <button className="bg-teal-600 hover:bg-teal-700 active:scale-[0.98] text-white text-xs font-semibold px-4 py-2 rounded-full shadow-xs transition-all cursor-pointer">
                      Sign In
                    </button>
                  </SignInButton>
                </Show>
              </div>
            </div>
          </header>

          <main className="flex-1 pb-24 md:pb-10">
            <Routes>
              <Route path="/" element={<FindRides />} />
              <Route path="/publish" element={<PublishRide />} />
              <Route path="/my-rides" element={<MyRides />} />
              <Route path="/messages" element={<Messages />} />
              <Route path="/profile" element={<VerifyProfile />} />
            </Routes>
          </main>

          {/* Mobile bottom navigation bar */}
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5">
            <NavLink to="/" end className={mobileNavClass}>
              <Search className="w-4 h-4" />
              <span>Find</span>
            </NavLink>
            <NavLink to="/publish" className={mobileNavClass}>
              <PlusCircle className="w-4 h-4" />
              <span>Publish</span>
            </NavLink>
            <NavLink to="/my-rides" className={mobileNavClass}>
              <Car className="w-4 h-4" />
              <span>My Rides</span>
            </NavLink>
            <NavLink to="/messages" className={mobileNavClass}>
              <MessageCircle className="w-4 h-4" />
              <span>Chat</span>
            </NavLink>
            <NavLink to="/profile" className={mobileNavClass}>
              <ShieldCheck className="w-4 h-4" />
              <span>Profile</span>
            </NavLink>
          </nav>
        </div>
      </BrowserRouter>
    </ClerkProvider>
  );
}
