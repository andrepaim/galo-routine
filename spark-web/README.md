# Galo Stars na web

O site e o APK oficial usam as mesmas telas de Hoje, Prêmios e Notícias. O Google autentica a conta e o Firestore confirma o vínculo ativo antes de exibir a rotina da família. Sair encerra as assinaturas e descarta o cache em memória. Ao perder a conexão, o app oculta a rotina até o servidor confirmar o vínculo novamente.

Hoje aceita envios para tarefas publicadas na data de São Paulo. O envio concluído aciona a comemoração, com o visto dourado e a explosão de estrelas, e abre uma manchete do Galo. A tarefa fica como Aguardando aprovação, e o saldo muda quando um responsável aprova. Em Prêmios, Resgatar registra um pedido pendente no catálogo da família. O cartão mostra Pedido!, Aprovado, Prêmio entregue ou Pedido recusado, e o saldo permanece disponível para consulta. Notícias destaca uma manchete, lista as demais em Mais notícias e abre os links das fontes publicadas. O brasão no topo abre Atualizar e Sair.

## Painel dos pais

Abra o brasão, escolha **Área dos pais** e confirme a mesma conta do Google na janela de autenticação. O painel fica disponível por até 15 minutos e bloqueia ao ocultar a aba. O responsável pode analisar comprovantes, aprovar tarefas e gerenciar prêmios e estornos. O titular também pode editar o perfil e gerenciar o acesso da família. Para uma criança, use uma conta separada com o papel **Filho**.

## Firebase Hosting

Na raiz do repositório, execute:

```sh
npm --prefix frontend ci
npm --prefix spark-web ci
sh scripts/build-hosting.sh
```

O `firebase.json` da raiz serve `spark-web/dist`. A raiz usa a autenticação oficial. A comparação independente de design continua em `/original/`. Cada instalação lê o registro público do aplicativo web do próprio Hosting em `/__/firebase/init.json`. Registre um aplicativo web no projeto Galo, habilite Google no Firebase Authentication e confirme o domínio do Hosting na lista de domínios autorizados. Siga o guia do Firebase para liberar a conta e publicar tarefas, prêmios e notícias. [Cadastro e publicação](../firebase/README.md) · [Configuração automática do Hosting](https://firebase.google.com/docs/hosting/reserved-urls#sdk_auto-configuration)

## Verificação local

Com Node 22 e Java 21, execute na raiz do repositório:

```sh
npm --prefix frontend ci
npm --prefix spark-web ci
npm --prefix firebase ci
npm --prefix spark-web test
(cd spark-web && npx playwright install chromium)
firebase/node_modules/.bin/firebase emulators:exec --config firebase.json --project demo-galo-spark --only auth,firestore 'npm --prefix spark-web run test:browser'
```

O teste de navegador usa o seletor Google do Auth Emulator, cadastra uma família de teste e verifica o envio de uma tarefa, o pedido de um prêmio e o link da notícia. Também testa perda de conexão, revogação, saída em duas abas e troca de conta. As capturas ficam em `spark-web/test-results/`.

Para navegar manualmente, inicie os emuladores com `firebase/node_modules/.bin/firebase emulators:start --config firebase.json --project demo-galo-spark --only auth,firestore`. Em outro terminal, rode `npm --prefix spark-web run dev:emulator`. O modo local usa Auth em `127.0.0.1:9099` e Firestore em `127.0.0.1:8085` e exige um navegador no endereço de loopback.
