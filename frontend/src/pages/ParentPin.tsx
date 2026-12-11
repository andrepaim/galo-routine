import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../lib/stores/authStore';
import { ApiError } from '../lib/api/client';
import { GaloBadge } from '../components/galo/GaloBadge';

export default function ParentPin() {
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const pairing = import.meta.env.MODE !== 'original' && query.get('next') === 'pair';
  const unlockParent = useAuthStore((s) => s.unlockParent);
  const setup = useAuthStore((s) => s.family?.parentPinConfigured === false);
  const canConfigure = useAuthStore((s) => s.googleUser?.recentSignIn);
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (setup && pin !== confirmation) {
      setError('Os PINs precisam ser iguais.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await unlockParent(pin, setup);
      navigate(pairing ? '/parent/pair' : '/parent', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TOO_MANY_ATTEMPTS') {
        setError('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      } else if (err instanceof ApiError && err.code === 'PINS_MUST_DIFFER') {
        setError('Escolha um PIN diferente do anterior.');
      } else if (err instanceof ApiError && err.code === 'REAUTH_REQUIRED') {
        setError('Entre novamente com sua conta Google para configurar o PIN.');
      } else {
        setError(setup ? 'Não foi possível configurar o PIN.' : 'PIN incorreto ou conexão indisponível.');
      }
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const fieldStyle = 'w-full rounded-xl bg-card-bg border border-card-border px-4 py-3 text-text-primary';
  return (
    <div className="min-h-screen bg-galo-black flex flex-col items-center justify-center safe-top px-6">
      <GaloBadge size={70} className="mb-6" />
      <h2 className="text-2xl font-bold text-text-primary mb-2">Área dos Pais</h2>
      <p className="text-text-secondary text-center mb-6">
        {setup ? 'Configure um PIN exclusivo dos responsáveis.' : 'Digite o PIN para continuar.'}
      </p>

      {(!setup || canConfigure) && (
        <form onSubmit={submit} className="flex flex-col gap-4 max-w-xs w-full">
          <label className="text-text-secondary">
            PIN dos pais
            <input className={fieldStyle} name="parentPin" type="password" inputMode="numeric"
              autoComplete={setup ? 'new-password' : 'current-password'} pattern="[0-9]{4,8}"
              maxLength={8} value={pin} onChange={(event) => setPin(event.target.value)} required />
          </label>
          {setup && (
            <label className="text-text-secondary">
              Confirme o PIN dos pais
              <input className={fieldStyle} type="password" inputMode="numeric" autoComplete="new-password"
                pattern="[0-9]{4,8}" maxLength={8} value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)} required />
            </label>
          )}
          {error && <p role="alert" className="text-accent-red text-sm">{error}</p>}
          <button className="bg-star-gold text-galo-black font-bold py-3 rounded-xl disabled:opacity-50" disabled={loading}>
            {setup ? 'Criar PIN dos pais' : 'Entrar'}
          </button>
        </form>
      )}
      {import.meta.env.MODE !== 'original' && setup && <a href={pairing ? "/api/auth/google?next=pair" : "/api/auth/google"} className="mt-6 text-star-gold underline">Entrar novamente com Google</a>}
      <button onClick={() => navigate('/child', { replace: true })} className="mt-8 text-star-gold">
        Voltar
      </button>
    </div>
  );
}
