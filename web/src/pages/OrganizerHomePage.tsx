import { useAuth } from '../context/AuthContext';

export function OrganizerHomePage() {
  const { user } = useAuth();
  return (
    <main className="container">
      <div className="card">
        <h1>Área do Organizador</h1>
        <p>Bem-vindo, {user?.name}. Gestão de eventos será habilitada na Wave 2 (F02).</p>
      </div>
    </main>
  );
}
