import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand">
          Catraca
        </Link>
        <nav className="nav-links">
          <Link to="/">Vitrine</Link>
          {user?.role === 'participant' && <Link to="/my-tickets">Meus ingressos</Link>}
          {user?.role === 'organizer' && <Link to="/organizer">Área do organizador</Link>}
          {!user && (
            <>
              <Link to="/login">Entrar</Link>
              <Link to="/register">Criar conta</Link>
            </>
          )}
          {user && (
            <span className="nav-user">
              {user.name} ({user.role === 'organizer' ? 'Organizador' : 'Participante'})
              <button type="button" className="btn-secondary" onClick={handleLogout}>
                Sair
              </button>
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}
