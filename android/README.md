# Rotina do Atleticano para Android

O build padrão gera o APK do Firebase Spark para Android 11 ou mais recente. Prepare o projeto com JDK 21, Android SDK Platform 36 e Build Tools 35.0.0.

```sh
cd android
./prepare-omnishell
```

## Firebase Spark

O aplicativo oficial usa Firebase Authentication e Firestore. A versão piloto usa o pacote `br.com.andrepaim.galoroutine.spark` e pode ser instalada ao lado do aplicativo legado pareado. Inclui login com Google e a tela Hoje em modo de leitura. O host Kotlin cuida da autenticação e monta Hoje com os blocos, rótulos, paleta e tipografia do [programa Pronto do Spark](../pronto/spark.cue).

No projeto Firebase de teste, registre esse pacote Android e o SHA-1 do certificado que assina o APK. Habilite o provedor Google no Firebase Authentication e baixe novamente o `google-services.json` do aplicativo Android. O arquivo precisa incluir a chave da API, o ID do aplicativo e um cliente OAuth do tipo Web (`client_type: 3`). Mantenha o arquivo fora do repositório.

```sh
./gradlew assembleDebug testDebugUnitTest
./gradlew -PgaloSparkFirebaseConfig=/caminho/google-services.json :spark:assembleRelease
```

Também é possível informar o arquivo usando `GALO_SPARK_FIREBASE_CONFIG`. O APK de release precisa da configuração do Firebase e fica em `spark/build/outputs/apk/release/spark-release-unsigned.apk` para assinatura externa. Um APK de debug sem o arquivo exibe o aviso de configuração. Para testar o login de um APK de debug configurado, registre também o SHA-1 desse certificado no projeto de teste.

O Firebase identifica a conta por UID. Um responsável pelo ambiente libera uma associação ativa via os procedimentos em [Firebase](../firebase/README.md). O aplicativo consulta o servidor ao abrir, atualizar ou reconectar. Sem conexão, o conteúdo da família sai da tela. A sessão do Firebase fica no armazenamento privado do aplicativo e o cache do Firestore fica em memória.

O botão de login usa [a marca oficial do Google](https://developers.google.com/identity/branding-guidelines) e uma versão reduzida da [fonte Google Sans](https://github.com/google/fonts/tree/main/ofl/googlesans) no peso Medium. O texto da licença da fonte acompanha o APK.

O APK de debug fica em `spark/build/outputs/apk/debug/spark-debug.apk`. O parâmetro antigo `-PgaloSpark=true` continua disponível. [Guia do piloto e APK assinado](../docs/android/spark-preview.md)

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

## Código-fonte e licenças

A distribuição do aplicativo Android combinado usa a GNU GPL versão 3. O código-fonte correspondente está na tag de cada APK. O script `prepare-omnishell` fixa o código do host e prepara a dependência local do Gradle. O arquivo `omnishell-fonts.patch` permite registrar no DivKit as fontes do Android para a manchete e a comemoração. Os avisos e textos de licença acompanham o APK na pasta `assets/licenses`.
