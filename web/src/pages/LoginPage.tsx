import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      navigate(user.role === 'organizer' ? '/organizer' : '/');
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'invalid_credentials') {
        setError('E-mail ou senha inválidos.');
      } else {
        setError('Não foi possível entrar. Verifique os dados informados.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="container">
      <div className="card form-card">
        <h1>Entrar</h1>
        <form onSubmit={handleSubmit} className="stack">
          <label className="field">
            <span>E-mail</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
            />
          </label>
          <label className="field">
            <span>Senha</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="error-msg">{error}</p>}
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
        <p className="muted">
          Não tem conta? <Link to="/register">Criar conta de participante</Link>
        </p>
      </div>
    </main>
  );
}
