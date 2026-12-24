import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function OrganizerGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="container">
        <p>Carregando...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="container">
        <div className="card">
          <h1>Acesso restrito</h1>
          <p>Faça login como organizador para acessar esta área.</p>
          <Link to="/login" className="btn">
            Entrar
          </Link>
        </div>
      </main>
    );
  }

  if (user.role !== 'organizer') {
    return (
      <main className="container">
        <div className="card">
          <h1>Acesso negado</h1>
          <p>Esta área é exclusiva para organizadores.</p>
          <Link to="/" className="btn">
            Voltar para a vitrine
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
