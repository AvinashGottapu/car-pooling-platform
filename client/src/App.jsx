import PublishRide from './pages/PublishRide';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <span className="font-bold text-lg text-indigo-600">CampusPool</span>
          <span className="text-xs text-slate-500">Feature 1: Publish Ride</span>
        </div>
      </header>

      <main>
        <PublishRide />
      </main>
    </div>
  );
}
