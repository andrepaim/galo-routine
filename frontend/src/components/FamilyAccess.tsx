import type { ReactNode } from 'react';
import crest from '../../public/atletico-badge.svg?url';
import googleMark from '../assets/google-g.png';
import './family-access.css';

interface FamilyAccessProps {
  title?: string;
  description?: string;
  detail?: string;
  googleHref?: string;
  onGoogleSignIn?: () => void;
  showFamilyNote?: boolean;
  children?: ReactNode;
}

export function FamilyAccess({
  title = 'Galo Stars ⭐',
  description = 'Complete tarefas, ganhe estrelas, conquiste recompensas!',
  detail,
  googleHref,
  onGoogleSignIn,
  showFamilyNote = false,
  children,
}: FamilyAccessProps) {
  const googleContent = (
    <>
      <img className="family-access__google-mark" src={googleMark} alt="" />
      <span>Entrar com Google</span>
    </>
  );

  return (
    <main className="family-access">
      <div className="family-access__halo">
        <img src={crest} alt="Atlético" />
      </div>
      <div className="family-access__message" aria-live="polite" aria-atomic="true">
        <h1>{title}</h1>
        <p>{description}</p>
        {detail && <p className="family-access__detail">{detail}</p>}
      </div>
      {googleHref && <a className="family-access__google" href={googleHref}>{googleContent}</a>}
      {onGoogleSignIn && (
        <button className="family-access__google" type="button" onClick={onGoogleSignIn}>
          {googleContent}
        </button>
      )}
      {children}
      {showFamilyNote && <p className="family-access__note">Acesso restrito a membros da família</p>}
    </main>
  );
}
