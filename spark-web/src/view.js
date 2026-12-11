import googleLogo from '../../android/spark/src/main/res/drawable-nodpi/spark_google_g.png';
import crest from '../../frontend/public/atletico-badge.svg?url';

const text = (tag, value, className = '') => {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
};
const content = document.querySelector('#content');
const greeting = document.querySelector('#greeting');
const balance = document.querySelector('#balance');
const logout = document.querySelector('#logout');
document.querySelector('#crest').src = crest;
const messages = {
  login: ['A rotina da família', 'Use a Conta do Google que recebeu acesso para ver as tarefas de hoje e o saldo de estrelas.'],
  choosing: ['Escolha sua conta', 'Continue na janela do Google.'],
  checking: ['Verificando acesso…', 'Aguarde enquanto buscamos a rotina da família.'],
  connecting: ['Conectando…', 'Precisamos de uma conexão para abrir a rotina da família.'],
  denied: ['Conta sem acesso', 'Peça a um responsável para liberar esta Conta do Google.'],
  offline: ['Sem conexão', 'Conecte-se à internet para ver as tarefas de hoje.'],
  unpublished: ['Rotina ainda não publicada', 'A rotina aparecerá aqui quando estiver disponível.'],
  error: ['Não foi possível abrir a rotina', 'Verifique a conexão e tente novamente.'],
  loginError: ['Não foi possível entrar', 'Verifique a conexão e tente entrar com o Google novamente.'],
  popupBlocked: ['Abra a janela do Google', 'Permita janelas pop-up para este site e tente novamente.'],
  loggingOut: ['Saindo…'],
  logoutError: ['Não foi possível sair', 'Tente encerrar a sessão novamente.'],
  setupError: ['Site indisponível', 'Tente abrir a página novamente em alguns instantes.']
};

function stars(number) {
  const node = text('span', '', 'task-value');
  const star = text('span', '★', 'star');
  star.setAttribute('aria-hidden', 'true');
  node.append(star, String(number));
  node.setAttribute('aria-label', number + (number === 1 ? ' estrela' : ' estrelas'));
  return node;
}

function today(data) {
  greeting.textContent = 'Olá, ' + data.childName + '!';
  greeting.hidden = false;
  const amount = text('strong', '');
  amount.append(stars(data.starBalance));
  balance.replaceChildren(text('small', 'Saldo de estrelas'), amount);
  balance.hidden = false;
  content.append(text('h2', 'Tarefas de hoje'));
  if (!data.tasks.length) {
    content.append(text('p', 'Nenhuma tarefa para hoje.', 'empty'));
    return;
  }
  const list = text('ul', '', 'tasks');
  for (const task of data.tasks) {
    const item = document.createElement('li');
    const detail = text('div', task.name, 'task-name');
    if (task.status === 'done' || task.status === 'pending') {
      detail.append(text('small', task.status === 'done' ? 'Concluída' : 'A fazer', 'task-status'));
    }
    item.append(detail, stars(task.starValue));
    list.append(item);
  }
  content.append(list);
}

export function render(state, data, actions) {
  // Remove the previous account's text and accessible labels before every transition.
  greeting.replaceChildren();
  balance.replaceChildren();
  greeting.hidden = balance.hidden = true;
  content.replaceChildren();
  logout.hidden = !actions.logout;
  logout.onclick = actions.logout ?? null;
  if (state === 'today') return today(data);
  const [title, description] = messages[state];
  const section = text('section', '', 'message');
  section.append(text('h2', title));
  if (description) section.append(text('p', description));
  if (actions.primary) {
    const row = text('div', '', 'actions');
    const button = text('button', '', 'action');
    button.type = 'button';
    if (actions.primary === 'Entrar com Google') {
      button.classList.add('google');
      const icon = new Image();
      icon.src = googleLogo;
      icon.alt = '';
      button.append(icon);
    }
    button.append(actions.primary);
    button.onclick = actions.run;
    row.append(button);
    section.append(row);
  }
  content.append(section);
}
