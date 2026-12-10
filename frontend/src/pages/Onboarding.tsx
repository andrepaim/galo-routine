import { useState } from 'react';
import { useAuthStore } from '../lib/stores/authStore';

export default function Onboarding() {
  const { createFamily, googleUser } = useAuthStore();
  const [parentName, setParentName] = useState(googleUser?.name?.split(' ')[0] ?? '');
  const [childName, setChildName] = useState('');
  const [pin, setPin] = useState('');
  const [parentPin, setParentPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [timeZone, setTimeZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (parentPin !== pinConfirm) return setError('Os PINs dos pais precisam ser iguais.');
    if (pin === parentPin) return setError('Use PINs diferentes para a criança e para os pais.');
    setLoading(true);
    try {
      await createFamily(parentName, childName, pin, parentPin, timeZone);
    } catch (err: any) {
      setError(err.message || 'Não foi possível criar a família');
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    background: '#1f2937',
    border: '1px solid #374151',
    borderRadius: 10,
    padding: '12px 14px',
    color: '#f9fafb',
    fontSize: 16,
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#111827',
      padding: 24,
    }}>
      <div style={{
        background: '#1f2937',
        borderRadius: 16,
        padding: 32,
        width: '100%',
        maxWidth: 400,
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>⚽</div>
          <h2 style={{ color: '#FFCC00', fontSize: 22, fontWeight: 800, margin: 0 }}>
            Configure sua família
          </h2>
          <p style={{ color: '#9ca3af', fontSize: 14, marginTop: 6 }}>
            Bem-vindo, {googleUser?.name?.split(' ')[0]}! Vamos configurar sua conta.
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label htmlFor="parentName" style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Seu nome (responsável)
            </label>
            <input
              style={inputStyle}
              id="parentName" value={parentName}
              onChange={e => setParentName(e.target.value)}
              placeholder="Ex: André"
              required
            />
          </div>

          <div>
            <label htmlFor="childName" style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Nome da criança
            </label>
            <input
              style={inputStyle}
              id="childName" value={childName}
              onChange={e => setChildName(e.target.value)}
              placeholder="Ex: Vitor"
              required
            />
          </div>

          <div>
            <label htmlFor="childPin" style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              PIN da criança (opcional)
            </label>
            <input
              style={inputStyle}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              pattern="[0-9]{4,8}"
              id="childPin" value={pin}
              onChange={e => setPin(e.target.value)}
              placeholder="Ex: 1234"
              maxLength={8}
            />
          </div>

          <div>
            <label htmlFor="parentPin" style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              PIN dos pais (4 a 8 dígitos)
            </label>
            <input style={inputStyle} type="password" inputMode="numeric" autoComplete="new-password"
              pattern="[0-9]{4,8}" maxLength={8} id="parentPin" value={parentPin}
              onChange={e => setParentPin(e.target.value)} required />
          </div>

          <div>
            <label htmlFor="parentPinConfirm" style={{ color: '#d1d5db', fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Confirme o PIN dos pais
            </label>
            <input
              style={inputStyle}
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              pattern="[0-9]{4,8}"
              maxLength={8}
              id="parentPinConfirm" value={pinConfirm}
              onChange={e => setPinConfirm(e.target.value)}
              placeholder="Repita o PIN"
              required
            />
          </div>

          <label style={{ color: '#d1d5db', fontSize: 13 }}>
            Fuso horário
            <input style={inputStyle} value={timeZone} onChange={e => setTimeZone(e.target.value)} required />
          </label>

          {error && (
            <p style={{ color: '#f87171', fontSize: 13, margin: 0 }}>⚠️ {error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              background: loading ? '#374151' : '#FFCC00',
              color: loading ? '#9ca3af' : '#111827',
              border: 'none',
              borderRadius: 10,
              padding: '14px',
              fontSize: 16,
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              marginTop: 8,
            }}
          >
            {loading ? 'Criando...' : 'Criar família 🚀'}
          </button>
        </form>
      </div>
    </div>
  );
}
