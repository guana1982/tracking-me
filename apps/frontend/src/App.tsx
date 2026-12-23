import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { WorkspaceDashboard } from './pages/WorkspaceDashboard';
import { Expenses } from './pages/Expenses';
import { CashFlow } from './pages/CashFlow';
import { Portfolio } from './pages/Portfolio';
import { Settings } from './pages/Settings';
import { FoodDiary } from './pages/FoodDiary';
import { FoodTrends } from './pages/FoodTrends';
import { Kitchen } from './pages/Kitchen';
import { Tricount } from './pages/Tricount';
import { SharedCalendar } from './pages/SharedCalendar';
import { SharedSpaces } from './pages/SharedSpaces';
import { HomeMonitor } from './pages/HomeMonitor';
import { HomeGate } from './pages/MobileHome';
import { Login } from './pages/Login';
import { AuthCallback } from './pages/AuthCallback';

function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/auth/callback" element={<AuthCallback />} />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        {/* Mobile: straight to the diary; desktop: the budget dashboard */}
        <Route index element={<HomeGate />} />
        <Route path="dashboard" element={<WorkspaceDashboard />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="cash-flow" element={<CashFlow />} />
        <Route path="portfolio" element={<Portfolio />} />
        <Route path="food" element={<FoodDiary />} />
        <Route path="food/trends" element={<FoodTrends />} />
        <Route path="spesa" element={<Kitchen />} />
        <Route path="tricount" element={<Tricount />} />
        <Route path="tricount/:groupId" element={<Tricount />} />
        <Route path="calendario" element={<SharedCalendar />} />
        <Route path="calendario/:calendarId" element={<SharedCalendar />} />
        <Route path="condivisi" element={<SharedSpaces />} />
        <Route path="condivisi/:spaceId" element={<SharedSpaces />} />
        <Route path="condivisi/:spaceId/:nodeId" element={<SharedSpaces />} />
        <Route path="casa" element={<HomeMonitor />} />
        <Route path="casa/:homeId" element={<HomeMonitor />} />
        {/* The page used to be the activity list; old links and bookmarks land on its replacement */}
        <Route path="activities" element={<Navigate to="/spesa" replace />} />
        <Route path="settings" element={<Settings />} />
      </Route>
    </Routes>
  );
}

export default App;
