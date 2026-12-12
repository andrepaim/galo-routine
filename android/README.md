# Rotina do Atleticano para Android

O build padrão gera o APK oficial do Galo Stars para Android 11 ou mais recente. Prepare o projeto com Node.js 22, JDK 21, Android SDK Platform 36 e Build Tools 35.0.0.

```sh
npm --prefix frontend ci
cd android
./prepare-omnishell
```

## Firebase Spark

O Galo Stars usa Firebase Authentication e Firestore. A versão `1.0.0-spark.10` mantém o pacote `br.com.andrepaim.galoroutine.spark` e pode atualizar a edição Spark anterior com a mesma assinatura. Entrar, Hoje, Prêmios, Notícias, a comemoração e a área dos responsáveis usam o visual de dia de jogo (preto, branco e dourado) compartilhado com a web. O Gradle compila essa interface com `npm run build:official` e inclui o resultado no APK.

No projeto Firebase de teste, registre esse pacote Android e o SHA-1 do certificado que assina o APK. Habilite o provedor Google no Firebase Authentication e baixe novamente o `google-services.json` do aplicativo Android. O arquivo precisa incluir a chave da API, o ID do aplicativo e um cliente OAuth do tipo Web (`client_type: 3`). Mantenha o arquivo fora do repositório.

```sh
npm --prefix ../frontend ci
./gradlew assembleDebug testDebugUnitTest
./gradlew -PgaloSparkFirebaseConfig=/caminho/google-services.json :spark:assembleRelease
```

Também é possível informar o arquivo usando `GALO_SPARK_FIREBASE_CONFIG`. O APK de release precisa da configuração do Firebase e fica em `spark/build/outputs/apk/release/spark-release-unsigned.apk` para assinatura externa. Um APK de debug sem o arquivo exibe o aviso de configuração. Para testar o login de um APK de debug configurado, registre também o SHA-1 desse certificado no projeto de teste.

O host Kotlin mantém a sessão de Credential Manager/Google e Firebase, consulta a associação da conta ao abrir, atualizar ou reconectar e monitora alterações enquanto a atividade está visível. A interface usa os rótulos do [programa Pronto do Spark](../pronto/spark.cue). O cache do Firestore fica em memória. O Android salva a rotina infantil, as notícias e os envios pendentes em um arquivo cifrado com uma chave do Android Keystore. A rotina salva pode ser aberta na mesma sessão autenticada por até 12 horas, até meia-noite em São Paulo ou até reiniciar o aparelho, o que ocorrer primeiro. Ao sair ou perder acesso, o aplicativo apaga o arquivo associado à conta.

O WebView abre os arquivos locais empacotados sob `https://appassets.androidplatform.net/official/`. A ponte `SparkNative` aceita ações específicas do documento principal. A interface recebe o estado da sessão e o modelo de apresentação, enquanto as credenciais e as operações do Firebase ficam no Kotlin. A ação de abrir uma notícia envia seu identificador. O Kotlin resolve a URL HTTPS a partir do artigo publicado e a entrega ao navegador do Android.

O documento envia `ready` após instalar o receptor `onmessage` e recebe um novo estado completo a cada atualização. O Android grava a conclusão e seu UUID antes do envio. Quando a conexão volta, verifica a associação à família e tenta a transação com o mesmo UUID. A comemoração offline indica **Tarefa salva · aguardando sincronização**. O saldo muda após a aprovação no Firestore. Ações de prêmios e da área dos pais exigem conexão.

Na área dos responsáveis, a conta com permissão de revisão usa a credencial do Android para gerenciar o catálogo e os pedidos de prêmio. A aprovação debita as estrelas do pedido uma vez. A recusa encerra o pedido, e o registro da entrega preserva o saldo. A criança acompanha o estado do pedido em **Prêmios**.

O APK de debug fica em `spark/build/outputs/apk/debug/spark-debug.apk`. Para executar a instrumentação com dados fictícios, inicie os emuladores locais de Authentication e Firestore no projeto `demo-galo-spark` e use um emulador Android. A variante `galoSparkEmulatorTest` usa um pacote separado.

```sh
adb -s emulator-5554 reverse tcp:9099 tcp:9099
adb -s emulator-5554 reverse tcp:8085 tcp:8085
ANDROID_SERIAL=emulator-5554 ./gradlew -PgaloSparkEmulatorTest=true :spark:connectedDebugAndroidTest
```

[Guia da edição Spark](../docs/android/spark-preview.md)

## Demonstração do design original

O módulo opcional `:original` usa dados fictícios em memória para demonstrar as tarefas com emojis, as estrelas animadas e a manchete. O menu oferece **Hoje**, **Prêmios** e **Notícias**. [APK e instruções de build](../docs/android/original-design.md)

## Aplicativo legado pareado

O módulo `:app` está descontinuado. Os comandos existentes com o caminho explícito continuam funcionando. Para usar comandos sem o nome do módulo neste build legado, passe `-PgaloLegacy=true`.

```sh
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

O Gradle inclui a árvore Android do Omnishell no commit fixado em `prepare-omnishell`. O APK incorpora o programa e os cartões em `../pronto/generated`. Consulte [o programa Pronto](../pronto/README.md) para regenerá-los.

O endereço do servidor é escolhido ao vincular um aparelho. Para preencher o campo no build de teste, passe `-PgaloApiOrigin=http://127.0.0.1:3203` e use `adb reverse tcp:3203 tcp:3203` com o servidor de teste. Instalações remotas usam HTTPS. Em um aparelho novo, abra o site da família para obter um código de pareamento. O código define se o aparelho pode desbloquear a área dos responsáveis.

O APK de teste legado fica em `app/build/outputs/apk/debug/app-debug.apk`. Para gerar um pacote para assinatura externa, execute `./gradlew :app:assembleRelease`.

[Instalação e operação do servidor legado](../docs/legacy-self-hosting.md)

## Visual oficial

O APK inclui os componentes React de `frontend/src/official/ui/`, os mesmos do site, com as fontes Nunito e Barlow Condensed empacotadas e ícones desenhados no lugar dos emojis da interface. Os emojis das tarefas e dos prêmios continuam. Firebase Authentication e Cloud Firestore continuam no Android nativo. As telas Hoje, Prêmios e Notícias compartilham a mesma barra inferior. O brasão no topo abre **Área dos pais**, **Atualizar** e **Sair**. A janela, as barras do sistema e a abertura usam o fundo `#0C0C0D`, e o ícone do aplicativo é adaptável: o Galo Estrela sobre fundo preto, com camada monocromática. [Referência visual](../docs/android/official-design.md)

## Código-fonte e licenças

A distribuição do aplicativo Android combinado usa a GNU GPL versão 3. O código-fonte correspondente está na tag de cada APK. O script `prepare-omnishell` fixa o código do host e prepara a dependência local do Gradle. O arquivo `omnishell-fonts.patch` permite registrar no DivKit as fontes do Android para a manchete e a comemoração. Os avisos e textos de licença acompanham o APK na pasta `assets/licenses`.
