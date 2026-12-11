# Hoje na web · Firebase Spark

Cliente de leitura da Rotina do Atleticano. O Google autentica a conta. A página acompanha `memberships/{uid}` e abre `families/{familyId}/views/today` quando o servidor confirma que o vínculo está ativo. “Sair” encerra as assinaturas e descarta a instância do Firestore com seu cache em memória. A sessão do Firebase Auth permite voltar à página e validar o acesso novamente.

## Firebase Hosting

Na raiz do repositório, execute:

```sh
npm --prefix spark-web ci
npm --prefix spark-web run build
```

O `firebase.json` da raiz serve `spark-web/dist`. Cada instalação lê o registro público do aplicativo web do próprio Hosting em `/__/firebase/init.json`. Registre um aplicativo web no projeto Galo, habilite Google no Firebase Authentication e confirme o domínio do Hosting na lista de domínios autorizados. O primeiro acesso cria o UID no Authentication. O responsável pelo projeto usa esse UID para liberar a família pelo procedimento de cadastro em `firebase/`. [Configuração automática do Hosting](https://firebase.google.com/docs/hosting/reserved-urls#sdk_auto-configuration) · [Provedor Google no Firebase](https://firebase.google.com/docs/auth/web/google-signin)

## Verificação local

Com Node 22 e Java 21, execute na raiz do repositório:

```sh
npm --prefix spark-web ci
npm --prefix firebase ci
npm --prefix spark-web test
(cd spark-web && npx playwright install chromium)
firebase/node_modules/.bin/firebase emulators:exec --config firebase.json --project demo-galo-spark --only auth,firestore 'npm --prefix spark-web run test:browser'
```

O teste de navegador abre o seletor Google do Auth Emulator, cadastra uma família sintética com o procedimento administrativo, verifica Hoje, reinicia a página e testa perda de conexão, revogação e troca de conta. As capturas de celular ficam em `spark-web/test-results/`.

Para navegar manualmente, inicie os emuladores com `firebase/node_modules/.bin/firebase emulators:start --config firebase.json --project demo-galo-spark --only auth,firestore`. Em outro terminal, rode `npm --prefix spark-web run dev:emulator`. O modo local usa Auth em `127.0.0.1:9099` e Firestore em `127.0.0.1:8085` e exige um navegador no endereço de loopback. Para verificar o login Google pela internet, abra a URL do Hosting com uma conta autorizada e repita com outra conta sem vínculo.
