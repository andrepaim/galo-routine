import type { OfficialState } from './contract';
import { AccessScreen } from './ui/AccessScreen';
import { Button } from './ui/Button';

interface AuthScreenProps {
  state: OfficialState;
  authenticated?: boolean;
  onCheckInvite?: () => void;
  onPrimary?: () => void;
  onSignOut?: () => void;
  onSwitchAccount?: () => void;
  detail?: string;
}

const tagline = 'Complete tarefas, ganhe estrelas, conquiste recompensas!';

const messages = {
  boot: ['Carregando…', 'Aguarde enquanto a rotina abre.'],
  choosing: ['Escolha sua conta', 'Continue na janela do Google.'],
  checking: ['Verificando acesso…', 'Aguarde enquanto buscamos a rotina da família.'],
  connecting: ['Conectando…', 'Precisamos de uma conexão para abrir a rotina da família.'],
  denied: ['Conta sem acesso', 'Peça a um responsável para liberar esta Conta do Google.'],
  offline: ['Sem conexão', 'Conecte-se à internet para ver as tarefas de hoje.'],
  unpublished: ['Rotina ainda não publicada', 'A rotina aparecerá aqui quando estiver disponível.'],
  error: ['Não foi possível abrir a rotina', 'Verifique a conexão e tente novamente.'],
  loginError: ['Não foi possível entrar', 'Verifique a conexão e tente entrar com o Google novamente.'],
  popupBlocked: ['Abra a janela do Google', 'Permita janelas pop-up para este site e tente novamente.'],
  loggingOut: ['Saindo…', 'Aguarde enquanto encerramos a sessão.'],
  logoutError: ['Não foi possível sair', 'Tente encerrar a sessão novamente.'],
  setupError: ['Aplicativo indisponível', 'Tente abrir a rotina novamente em alguns instantes.'],
} satisfies Record<Exclude<OfficialState, 'login' | 'today'>, [string, string]>;

const primaryLabels: Partial<Record<OfficialState, string>> = {
  connecting: 'Tentar novamente',
  denied: 'Usar outra conta',
  offline: 'Tentar novamente',
  unpublished: 'Atualizar',
  error: 'Tentar novamente',
  logoutError: 'Sair',
  setupError: 'Recarregar',
};

export function AuthScreen({ state, authenticated, onCheckInvite, onPrimary, onSignOut, onSwitchAccount, detail }: AuthScreenProps) {
  if (state === 'today') return null;
  if (state === 'login') {
    return <AccessScreen description={tagline} detail={detail} onGoogleSignIn={onPrimary} showFamilyNote />;
  }

  const [title, description] = messages[state];
  const offerGoogle = state === 'loginError' || state === 'popupBlocked';
  const primaryLabel = primaryLabels[state];
  const primaryAction = state === 'denied' ? onSwitchAccount ?? onPrimary : onPrimary;
  const showSignOut = authenticated && onSignOut && !['denied', 'loggingOut', 'logoutError'].includes(state);

  return (
    <AccessScreen
      title={title}
      description={state === 'setupError' && detail ? detail : description}
      detail={state === 'setupError' ? undefined : detail}
      onGoogleSignIn={offerGoogle ? onPrimary : undefined}
    >
      {primaryAction && primaryLabel && (
        <Button size="lg" className="w-full" onClick={primaryAction}>{primaryLabel}</Button>
      )}
      {state === 'denied' && onCheckInvite && (
        <Button variant="secondary" className="w-full" onClick={onCheckInvite}>Verificar convite</Button>
      )}
      {showSignOut && (
        <Button variant="secondary" size="lg" className="w-full" id="logout" onClick={onSignOut}>Sair</Button>
      )}
    </AccessScreen>
  );
}
