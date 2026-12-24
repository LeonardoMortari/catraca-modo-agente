import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { OrganizerGuard } from './components/OrganizerGuard';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { OrganizerHomePage } from './pages/OrganizerHomePage';

function StorefrontPlaceholder() {
  return (
    <main className="container">
      <div className="card">
        <h1>Vitrine Catraca</h1>
        <p>Os eventos publicados aparecerão aqui a partir da Wave 2 (F02).</p>
      </div>
    </main>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Navbar />
      <Routes>
        <Route path="/" element={<StorefrontPlaceholder />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/organizer/*"
          element={
            <OrganizerGuard>
              <OrganizerHomePage />
            </OrganizerGuard>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
