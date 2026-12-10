import { DevicePairing } from '../components/galo/DevicePairing';
import { Link } from 'react-router-dom';

export default function PairDevice() {
  return (
    <main className="min-h-screen bg-galo-black p-6">
      <div className="mx-auto max-w-md">
        <h1 className="text-2xl text-text-primary font-bold mb-4">Conectar dispositivo Android</h1>
        <DevicePairing initiallyOpen />
        <Link to="/parent" className="text-star-gold">Voltar ao painel dos pais</Link>
      </div>
    </main>
  );
}
