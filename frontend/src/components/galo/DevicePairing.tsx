import { useState } from 'react';
import { apiFetch } from '../../lib/api/client';

export function DevicePairing({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [pairing, setPairing] = useState<{ code: string; role: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pair = async (role: 'child' | 'parent') => {
    setBusy(true);
    setError('');
    setPairing(null);
    try {
      setPairing(await apiFetch('/v1/devices/pairing', { method: 'POST', body: JSON.stringify({ role }) }));
    } catch {
      setError('Não foi possível gerar o código. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="bg-card-bg border border-card-border rounded-xl p-4 mb-6">
      <button className="text-star-gold font-semibold" onClick={() => setOpen(!open)} aria-expanded={open}>Parear Android</button>
      {open && (
        <div className="mt-3 text-sm text-text-secondary">
          <p>No Android, informe o endereço desta instalação e o código do dispositivo.</p>
          <p className="my-2 break-all text-text-primary">{window.location.origin}</p>
          <div className="flex gap-2 flex-wrap">
            <button className="rounded-lg border border-star-gold px-3 py-2 text-star-gold"
              disabled={busy} onClick={() => pair('child')}>Dispositivo da criança</button>
            <button className="rounded-lg border border-star-gold px-3 py-2 text-star-gold"
              disabled={busy} onClick={() => pair('parent')}>Dispositivo dos pais</button>
          </div>
          {pairing && (
            <p aria-live="polite" className="mt-3">
              Código {pairing.role === 'parent' ? 'dos pais' : 'da criança'}
              <strong className="block my-1 text-xl tracking-widest text-star-gold">{pairing.code}</strong>
              Use uma vez em até cinco minutos.
            </p>
          )}
          {error && <p role="alert" className="mt-3 text-accent-red">{error}</p>}
        </div>
      )}
    </section>
  );
}
