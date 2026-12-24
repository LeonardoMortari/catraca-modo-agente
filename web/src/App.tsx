import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { OrganizerGuard } from './components/OrganizerGuard';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { StorefrontPage } from './pages/StorefrontPage';
import { OrganizerEventsPage } from './pages/OrganizerEventsPage';
import { OrganizerEventManagePage } from './pages/OrganizerEventManagePage';

export function App() {
  return (
    <AuthProvider>
      <Navbar />
      <Routes>
        <Route path="/" element={<StorefrontPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/organizer"
          element={
            <OrganizerGuard>
              <OrganizerEventsPage />
            </OrganizerGuard>
          }
        />
        <Route
          path="/organizer/events/:eventId"
          element={
            <OrganizerGuard>
              <OrganizerEventManagePage />
            </OrganizerGuard>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
