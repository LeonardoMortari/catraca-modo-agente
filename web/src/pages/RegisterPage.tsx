import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../lib/api';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(name, email, password);
      navigate('/');
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'email_already_exists') {
        setError('Já existe uma conta cadastrada com este e-mail.');
      } else {
        setError('Dados inválidos. Informe nome (mín. 2 letras), e-mail válido e senha (mín. 6 caracteres).');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="container">
      <div className="card form-card">
        <h1>Criar conta de participante</h1>
        <form onSubmit={handleSubmit} className="stack">
          <label className="field">
            <span>Nome</span>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
            />
          </label>
          <label className="field">
            <span>E-mail</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
            />
          </label>
          <label className="field">
            <span>Senha</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p className="error-msg">{error}</p>}
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? 'Criando...' : 'Criar conta'}
          </button>
        </form>
        <p className="muted">
          Já possui conta? <Link to="/login">Entrar</Link>
        </p>
      </div>
    </main>
  );
}
