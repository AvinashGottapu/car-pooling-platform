import { ClerkProvider, Show, SignInButton, UserButton } from '@clerk/react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import FindRides from './pages/FindRides';
import PublishRide from './pages/PublishRide';
import MyRides from './pages/MyRides';
import VerifyProfile from './pages/VerifyProfile';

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
    `text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
      isActive
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  return (
    <ClerkProvider publishableKey={clerkPubKey}>
      <BrowserRouter>
        <div className="min-h-screen bg-slate-50 text-slate-900">
          <header className="bg-white border-b border-slate-200 px-4 py-3">
            <div className="max-w-xl mx-auto flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="font-bold text-lg text-indigo-600">CampusPool</span>
                <nav className="flex items-center gap-1">
                  <NavLink to="/" end className={navClass}>
                    Find Rides
                  </NavLink>
                  <NavLink to="/publish" className={navClass}>
                    Publish Ride
                  </NavLink>
                  <NavLink to="/my-rides" className={navClass}>
                    My Rides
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
                    <button className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer">
                      Sign In
                    </button>
                  </SignInButton>
                </Show>
              </div>
            </div>
          </header>

          <main>
            <Routes>
              <Route path="/" element={<FindRides />} />
              <Route path="/publish" element={<PublishRide />} />
              <Route path="/my-rides" element={<MyRides />} />
              <Route path="/profile" element={<VerifyProfile />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </ClerkProvider>
  );
}
